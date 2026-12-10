import { describe, it, before, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import supertest from 'supertest';
import RateLimit from '../src/models/RateLimit.js';
import { BURST } from '../src/config/plans.js';
import { startTestApp, assertNoRealFetch, ipFactory } from './helpers/testApp.js';

const ctx = await startTestApp();
const nextIp = ipFactory(11);
const { MongoRateLimitStore } = await import('../src/middleware/rateLimitStore.js');

after(() => ctx.stop());
afterEach(() => {
  mock.restoreAll();
  assertNoRealFetch();
});

describe('loginLimiter', () => {
  let app;

  before(async () => {
    const { loginLimiter } = await import('../src/middleware/rateLimit.js');
    app = express();
    app.post('/login', loginLimiter, (req, res) =>
      req.query.ok ? res.json({ ok: true }) : res.status(401).json({ ok: false }),
    );
  });

  it('never blocks successful logins, blocks the 11th failure', async () => {
    for (let i = 0; i < 15; i++) {
      assert.equal((await supertest(app).post('/login?ok=1')).status, 200);
    }
    for (let i = 0; i < 10; i++) {
      assert.equal((await supertest(app).post('/login')).status, 401);
    }
    const blocked = await supertest(app).post('/login');
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.error.code, 'RATE_LIMITED');
  });
});

describe('registerLimiter and tripLimiter', () => {
  it(`blocks registration number ${BURST.register.limit + 1} from one IP`, async () => {
    const api = ctx.api(nextIp());
    for (let i = 0; i < BURST.register.limit; i++) {
      const res = await api
        .post('/api/auth/register')
        .send({ email: `limit${i}@example.com`, password: 'correct-horse-battery' });
      assert.equal(res.status, 201);
    }
    const blocked = await api
      .post('/api/auth/register')
      .send({ email: 'one-too-many@example.com', password: 'correct-horse-battery' });
    assert.deepEqual([blocked.status, blocked.body.error.code], [429, 'RATE_LIMITED']);
  });

  it(`blocks trip request number ${BURST.trips.limit + 1}, counting bad tokens too`, async () => {
    const api = ctx.api(nextIp());
    for (let i = 0; i < BURST.trips.limit; i++) {
      assert.equal((await api.get('/api/trips')).status, 401);
    }
    const blocked = await api.get('/api/trips');
    assert.deepEqual([blocked.status, blocked.body.error.code], [429, 'RATE_LIMITED']);
  });
});

describe('MongoRateLimitStore', () => {
  const newStore = (name = 'probe', windowMs = 60_000) => {
    const store = new MongoRateLimitStore(name);
    store.init({ windowMs });
    return store;
  };

  it('counts within a window, and survives a restart (a new store instance)', async () => {
    const first = newStore('restart');
    await first.increment('1.2.3.4');
    await first.increment('1.2.3.4');
    const afterRestart = newStore('restart');
    const { totalHits, resetTime } = await afterRestart.increment('1.2.3.4');
    assert.equal(totalHits, 3);
    assert.ok(resetTime > new Date());
  });

  it('starts a new window once the old one has passed', async () => {
    const store = newStore('window');
    await store.increment('5.6.7.8');
    await store.increment('5.6.7.8');
    await RateLimit.updateOne(
      { _id: store.id('5.6.7.8') },
      { $set: { resetAt: new Date(Date.now() - 1) } },
    );
    assert.equal((await store.increment('5.6.7.8')).totalHits, 1);
  });

  it('limiters and IPs have separate counters; decrement and reset work', async () => {
    const a = newStore('a');
    const b = newStore('b');
    await a.increment('9.9.9.9');
    await a.increment('9.9.9.9');
    assert.equal((await b.increment('9.9.9.9')).totalHits, 1);
    assert.equal((await a.increment('8.8.8.8')).totalHits, 1);

    await a.decrement('9.9.9.9');
    assert.equal((await a.get('9.9.9.9')).totalHits, 1);
    await a.resetKey('9.9.9.9');
    assert.equal(await a.get('9.9.9.9'), undefined);
  });

  it('never stores a raw IP', async () => {
    const store = newStore('privacy');
    await store.increment('203.0.113.77');
    await ctx.api('10.0.11.250').get('/api/trips');
    const text = JSON.stringify(
      await mongoose.connection.collection('ratelimits').find().toArray(),
    );
    for (const ip of ['203.0.113.77', '10.0.11.250']) assert.ok(!text.includes(ip), ip);
  });

  it('a database error fails the request (500), it does not let it through', async () => {
    mock.method(RateLimit.collection, 'findOneAndUpdate', async () => {
      throw new Error('db down');
    });
    mock.method(console, 'error', () => {});
    const res = await ctx.api(nextIp()).get('/api/trips');
    assert.equal(res.status, 500);
  });
});
