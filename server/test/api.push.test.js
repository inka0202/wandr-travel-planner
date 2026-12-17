import { describe, it, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import User from '../src/models/User.js';
import { LIMITS } from '../src/config/plans.js';
import {
  startTestApp,
  assertNoRealFetch,
  ipFactory,
  TEST_VAPID_PUBLIC_KEY,
} from './helpers/testApp.js';
import { registerUser, PASSWORD } from './helpers/users.js';

const ctx = await startTestApp();
const nextIp = ipFactory(29);

after(() => ctx.stop());
afterEach(async () => {
  mock.restoreAll();
  assertNoRealFetch();
  await ctx.clearDb();
});

let userNo = 0;
const newUser = async ({ verified = true } = {}) => {
  const ip = nextIp();
  const res = await registerUser(ctx.api(ip), { email: `push${++userNo}@example.com`, verified });
  assert.equal(res.status, 201);
  return { id: res.body.user._id, token: res.body.token, email: res.body.user.email, ip };
};

const device = (n) => ({
  endpoint: `https://push.example.com/send/device-${n}`,
  keys: {
    p256dh: Buffer.alloc(65, n).toString('base64url'),
    auth: Buffer.alloc(16, n).toString('base64url'),
  },
});

const subscribe = (u, body) =>
  ctx
    .api(u.ip)
    .post('/api/push/subscriptions')
    .set('Authorization', `Bearer ${u.token}`)
    .send(body);

const unsubscribe = (u, endpoint) =>
  ctx
    .api(u.ip)
    .delete('/api/push/subscriptions')
    .set('Authorization', `Bearer ${u.token}`)
    .send({ endpoint });

const stored = async (id) => (await User.findById(id).lean()).pushSubscriptions;

describe('GET /api/push/key', () => {
  it('answers the VAPID public key without login', async () => {
    const res = await ctx.api(nextIp()).get('/api/push/key');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { key: TEST_VAPID_PUBLIC_KEY });
  });
});

describe('POST /api/push/subscriptions', () => {
  it('saves the device for the caller', async () => {
    const u = await newUser();
    const res = await subscribe(u, device(1));
    assert.equal(res.status, 201);
    assert.deepEqual(res.body, {});
    const subs = await stored(u.id);
    assert.equal(subs.length, 1);
    assert.equal(subs[0].endpoint, device(1).endpoint);
    assert.equal(subs[0].p256dh, device(1).keys.p256dh);
    assert.equal(subs[0].auth, device(1).keys.auth);
    assert.ok(subs[0].createdAt instanceof Date);
  });

  it('works for an unverified user too', async () => {
    const u = await newUser({ verified: false });
    assert.equal((await subscribe(u, device(1))).status, 201);
    assert.equal((await stored(u.id)).length, 1);
  });

  it('the same device twice keeps one entry with the newest keys', async () => {
    const u = await newUser();
    await subscribe(u, device(1));
    const renewed = { ...device(1), keys: device(2).keys };
    assert.equal((await subscribe(u, renewed)).status, 201);
    const subs = await stored(u.id);
    assert.equal(subs.length, 1);
    assert.equal(subs[0].p256dh, device(2).keys.p256dh);
  });

  it(`keeps at most ${LIMITS.pushSubscriptionsPerUser} devices; a new one replaces the oldest`, async () => {
    const u = await newUser();
    const max = LIMITS.pushSubscriptionsPerUser;
    for (let n = 1; n <= max + 1; n += 1) {
      assert.equal((await subscribe(u, device(n))).status, 201);
    }
    const endpoints = (await stored(u.id)).map((s) => s.endpoint);
    assert.equal(endpoints.length, max);
    assert.ok(!endpoints.includes(device(1).endpoint));
    assert.equal(endpoints.at(-1), device(max + 1).endpoint);
  });

  it('two users on the same browser each keep their own entry', async () => {
    const a = await newUser();
    const b = await newUser();
    await subscribe(a, device(1));
    await subscribe(b, device(1));
    assert.equal((await stored(a.id)).length, 1);
    assert.equal((await stored(b.id)).length, 1);
  });

  it('needs a login (401 NO_TOKEN)', async () => {
    const res = await ctx.api(nextIp()).post('/api/push/subscriptions').send(device(1));
    assert.equal(res.status, 401);
    assert.equal(res.body.error.code, 'NO_TOKEN');
  });

  for (const [name, body] of [
    ['an http endpoint', { ...device(1), endpoint: 'http://push.example.com/x' }],
    ['a missing endpoint', { keys: device(1).keys }],
    [
      'an endpoint over 2,048 characters',
      { ...device(1), endpoint: `https://push.example.com/${'a'.repeat(2048)}` },
    ],
    ['missing keys', { endpoint: device(1).endpoint }],
    ['a short p256dh', { ...device(1), keys: { ...device(1).keys, p256dh: 'abc' } }],
    [
      'a p256dh that is not base64url',
      { ...device(1), keys: { ...device(1).keys, p256dh: '$'.repeat(87) } },
    ],
    ['a long auth', { ...device(1), keys: { ...device(1).keys, auth: 'a'.repeat(40) } }],
    ['a non-string endpoint', { ...device(1), endpoint: { $gt: '' } }],
  ]) {
    it(`rejects ${name} (400 VALIDATION_ERROR), nothing saved`, async () => {
      const u = await newUser();
      const res = await subscribe(u, body);
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, 'VALIDATION_ERROR');
      assert.deepEqual(await stored(u.id), []);
    });
  }
});

describe('DELETE /api/push/subscriptions', () => {
  it("removes only the caller's entry for that device", async () => {
    const a = await newUser();
    const b = await newUser();
    await subscribe(a, device(1));
    await subscribe(a, device(2));
    await subscribe(b, device(1));

    const res = await unsubscribe(a, device(1).endpoint);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {});
    assert.deepEqual(
      (await stored(a.id)).map((s) => s.endpoint),
      [device(2).endpoint],
    );
    assert.equal((await stored(b.id)).length, 1);
  });

  it('an unknown device is fine (200)', async () => {
    const u = await newUser();
    assert.equal((await unsubscribe(u, device(9).endpoint)).status, 200);
  });

  it('needs a login (401 NO_TOKEN)', async () => {
    const res = await ctx
      .api(nextIp())
      .delete('/api/push/subscriptions')
      .send({ endpoint: device(1).endpoint });
    assert.equal(res.status, 401);
  });

  it('rejects a bad endpoint (400)', async () => {
    const u = await newUser();
    assert.equal((await unsubscribe(u, 'not a url')).status, 400);
  });
});

describe('subscriptions never leave the server', () => {
  it('register, login and /me send no pushSubscriptions', async () => {
    const u = await newUser();
    await subscribe(u, device(1));
    const login = await ctx
      .api(u.ip)
      .post('/api/auth/login')
      .send({ email: u.email, password: PASSWORD });
    assert.equal(login.status, 200);
    assert.ok(!('pushSubscriptions' in login.body.user));
    const me = await ctx.api(u.ip).get('/api/auth/me').set('Authorization', `Bearer ${u.token}`);
    assert.equal(me.status, 200);
    assert.ok(!JSON.stringify(me.body).includes('push.example.com'));
    assert.equal(me.body.plan.fixed.offlineTrips, LIMITS.offlineTrips);
  });

  it('toJSON drops them', async () => {
    const u = await newUser();
    await subscribe(u, device(1));
    const doc = await User.findById(u.id);
    assert.ok(!('pushSubscriptions' in doc.toJSON()));
  });

  it('deleting the account removes them with the user', async () => {
    const u = await newUser();
    await subscribe(u, device(1));
    const res = await ctx
      .api(u.ip)
      .delete('/api/account')
      .set('Authorization', `Bearer ${u.token}`)
      .send({ password: PASSWORD });
    assert.equal(res.status, 200);
    assert.equal(
      await User.countDocuments({ 'pushSubscriptions.endpoint': device(1).endpoint }),
      0,
    );
  });
});
