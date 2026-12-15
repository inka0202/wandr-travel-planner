import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const envModule = pathToFileURL(path.join(here, '..', 'src', 'config', 'env.js')).href;

// Loads env.js in a fresh process, never reading server/.env.
const loadEnv = (stripeKey) =>
  spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `const { env } = await import(${JSON.stringify(envModule)}); console.log(env.STRIPE_TEST_MODE);`,
    ],
    {
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        SYSTEMROOT: process.env.SYSTEMROOT,
        DOTENV_CONFIG_PATH: path.join(here, 'no-such-file.env'),
        DOTENV_CONFIG_QUIET: 'true',
        MONGODB_URI: 'mongodb://127.0.0.1:1/wandr-test',
        JWT_SECRET: crypto.randomBytes(32).toString('hex'),
        SEARCH_IP_HASH_KEY: crypto.randomBytes(32).toString('hex'),
        CLIENT_ORIGIN: 'http://localhost:5173',
        ...(stripeKey !== undefined && { STRIPE_SECRET_KEY: stripeKey }),
      },
    },
  );

describe('STRIPE_SECRET_KEY at startup', () => {
  it('a live key stops the server', () => {
    for (const key of ['sk_live_abc', 'rk_live_abc']) {
      const run = loadEnv(key);
      assert.equal(run.status, 1, key);
      assert.match(run.stderr, /live key/);
      assert.doesNotMatch(run.stderr, /abc/);
    }
  });

  it('a test key starts in test mode; no key starts without it', () => {
    const test = loadEnv('sk_test_abc');
    assert.equal(test.status, 0, test.stderr);
    assert.equal(test.stdout.trim(), 'true');
    const none = loadEnv(undefined);
    assert.equal(none.status, 0, none.stderr);
    assert.equal(none.stdout.trim(), 'false');
  });
});
