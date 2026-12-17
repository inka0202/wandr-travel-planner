import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, ipFactory } from './helpers/testApp.js';

const ctx = await startTestApp({ env: { VAPID_PUBLIC_KEY: '' } });
const nextIp = ipFactory(30);

after(() => ctx.stop());

describe('push without VAPID settings', () => {
  it('GET /api/push/key answers 503 PUSH_UNAVAILABLE', async () => {
    const res = await ctx.api(nextIp()).get('/api/push/key');
    assert.equal(res.status, 503);
    assert.equal(res.body.error.code, 'PUSH_UNAVAILABLE');
  });

  it('the rest of the app still answers', async () => {
    const res = await ctx.api(nextIp()).get('/health');
    assert.equal(res.status, 200);
  });
});
