// Starts the real Express app against an in-memory MongoDB, with test-only env vars.
//
// Rules for test files that use this helper:
// - Call startTestApp() BEFORE importing anything that loads src/config/env.js
//   (app, db, auth middleware, generateToken, services). env.js reads process.env
//   once at import time. Use the modules returned here, or import them dynamically
//   after startTestApp() has resolved. Models don't load env.js and can be imported
//   statically.
// - Every file runs in its own process (node --test), so env vars, the cache and
//   rate-limit counters never leak between files.
// - Send each test's requests from its own fake IP via api(ip). The app trusts
//   one proxy hop, so X-Forwarded-For becomes req.ip and each IP gets its own
//   rate-limit counters. The limiters stay exactly as in production.
// - fetch is replaced by a guard. Stub it per test with
//   mock.method(globalThis, 'fetch', impl) and call mock.restoreAll() in afterEach.
// - { sockets: true } adds Socket.IO on a free port; connect({ token, ip }) opens a client.

import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import supertest from 'supertest';

const here = path.dirname(fileURLToPath(import.meta.url));

export const ALLOWED_ORIGIN = 'http://localhost:5173';
export const TEST_OTM_KEY = 'test-opentripmap-key';
export const TEST_BREVO_KEY = 'test-brevo-key';
export const TEST_GEMINI = Object.freeze({ key: 'test-gemini-key', model: 'gemini-test-model' });
export const TEST_EMAIL_FROM = 'noreply@wandr.test';
// A real P-256 public key shape: 65 bytes, base64url without padding.
export const TEST_VAPID_PUBLIC_KEY = Buffer.alloc(65, 4).toString('base64url');
export const TEST_VAPID_PRIVATE_KEY = Buffer.alloc(32, 7).toString('base64url');
export const TEST_JOBS_TOKEN = 'test-jobs-token-0123456789abcdef-xyz';
export const TEST_STRIPE = Object.freeze({
  secretKey: 'sk_test_wandr_fake_key',
  webhookSecret: 'whsec_wandr_test_secret',
  priceMonthly: 'price_test_monthly',
  priceYearly: 'price_test_yearly',
});

/** URLs the app tried to fetch without a stub. Checked by assertNoRealFetch(). */
const unexpectedFetches = [];

const fetchGuard = async (url) => {
  unexpectedFetches.push(String(url));
  throw new TypeError('Real network access is blocked in tests: stub fetch with mock.method');
};

/** Call in afterEach: fails if any request reached the fetch guard. */
export const assertNoRealFetch = () => {
  if (unexpectedFetches.length) {
    const urls = unexpectedFetches.splice(0);
    throw new Error(`Unstubbed fetch call(s): ${urls.join(', ')}`);
  }
};

/**
 * @param {object} [options]
 * @param {string} [options.nodeEnv='test']  NODE_ENV for this test process
 * @param {Record<string,string>} [options.env]  extra env vars (override the defaults)
 * @param {boolean} [options.sockets=false]  listen on a free port with Socket.IO attached
 */
export const startTestApp = async ({ nodeEnv = 'test', env = {}, sockets = false } = {}) => {
  // Never load server/.env (it has the dev database URI and real API keys).
  // dotenv/config reads these options from the environment.
  process.env.DOTENV_CONFIG_PATH = path.join(here, 'no-such-file.env');
  process.env.DOTENV_CONFIG_QUIET = 'true';

  const mongod = await MongoMemoryServer.create();

  Object.assign(process.env, {
    NODE_ENV: nodeEnv,
    MONGODB_URI: mongod.getUri(),
    JWT_SECRET: crypto.randomBytes(32).toString('hex'),
    SEARCH_IP_HASH_KEY: crypto.randomBytes(32).toString('hex'),
    JWT_EXPIRES_IN: '1h',
    CLIENT_ORIGIN: ALLOWED_ORIGIN,
    OPENTRIPMAP_API_KEY: TEST_OTM_KEY,
    GEMINI_API_KEY: TEST_GEMINI.key,
    GEMINI_MODEL: TEST_GEMINI.model,
    BREVO_API_KEY: TEST_BREVO_KEY,
    EMAIL_FROM: TEST_EMAIL_FROM,
    STRIPE_SECRET_KEY: TEST_STRIPE.secretKey,
    STRIPE_WEBHOOK_SECRET: TEST_STRIPE.webhookSecret,
    STRIPE_PRICE_PLUS_MONTHLY: TEST_STRIPE.priceMonthly,
    STRIPE_PRICE_PLUS_YEARLY: TEST_STRIPE.priceYearly,
    VAPID_PUBLIC_KEY: TEST_VAPID_PUBLIC_KEY,
    VAPID_PRIVATE_KEY: TEST_VAPID_PRIVATE_KEY,
    JOBS_TOKEN: TEST_JOBS_TOKEN,
    ...env,
  });

  if (!/^mongodb:\/\/127\.0\.0\.1:\d+\//.test(process.env.MONGODB_URI)) {
    await mongod.stop();
    throw new Error('Refusing to run tests against a non-local database');
  }

  const { default: app } = await import('../../src/app.js');
  const { connectDB, disconnectDB } = await import('../../src/config/db.js');
  await connectDB();
  // autoIndex is off when NODE_ENV=production, so build indexes explicitly
  // (the unique email index matters for the duplicate-registration tests).
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).syncIndexes()));

  // Installed after mongod has started, so the binary download is not affected.
  globalThis.fetch = fetchGuard;

  const api = (ip = '10.255.255.1') => {
    const agent = supertest(app);
    const withIp =
      (method) =>
      (...args) =>
        agent[method](...args).set('X-Forwarded-For', ip);
    return {
      get: withIp('get'),
      post: withIp('post'),
      patch: withIp('patch'),
      delete: withIp('delete'),
      options: withIp('options'),
    };
  };

  let io = null;
  let socketUrl = null;
  if (sockets) {
    const http = await import('node:http');
    const { attachSocket } = await import('../../src/socket/index.js');
    const server = http.createServer(app);
    io = attachSocket(server);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    socketUrl = `http://127.0.0.1:${server.address().port}`;
  }
  const openClients = new Set();

  /** Resolves with the connected client; rejects with the handshake error's message. */
  const connect = async ({ token, ip = '10.255.255.1' }) => {
    const { io: client } = await import('socket.io-client');
    const socket = client(socketUrl, {
      path: '/socket.io',
      transports: ['websocket'],
      auth: { token },
      extraHeaders: { 'X-Forwarded-For': ip },
      reconnection: false,
      forceNew: true,
    });
    openClients.add(socket);
    await new Promise((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('connect_error', (err) => reject(new Error(err.message)));
    });
    return socket;
  };

  const clearDb = async () => {
    await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
  };

  const stop = async () => {
    for (const socket of openClients) socket.close();
    if (io) await new Promise((resolve) => io.close(() => resolve()));
    await disconnectDB();
    await mongod.stop();
  };

  return { app, api, clearDb, stop, connect, env: process.env };
};

/** A fresh fake client IP per call, so each test gets its own rate-limit counters. */
export const ipFactory = (fileNo) => {
  let n = 0;
  return () => `10.0.${fileNo}.${++n}`;
};
