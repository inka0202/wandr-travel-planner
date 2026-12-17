import { describe, it, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import User from '../src/models/User.js';
import { PLANS } from '../src/config/plans.js';
import { startTestApp, assertNoRealFetch, ipFactory, TEST_STRIPE } from './helpers/testApp.js';
import { registerUser, PASSWORD } from './helpers/users.js';

const ctx = await startTestApp();
const nextIp = ipFactory(8);

after(() => ctx.stop());
afterEach(() => assertNoRealFetch());

const USER_KEYS = [
  '_id',
  'accountType',
  'displayName',
  'email',
  'emailVerified',
  'isAdmin',
  'needsTerms',
  'organisationName',
];
let emailNo = 0;

const register = async ({ verified = true } = {}) => {
  const email = `me${++emailNo}@example.com`;
  const res = await registerUser(ctx.api(nextIp()), { email, verified });
  assert.equal(res.status, 201);
  return { email, token: res.body.token, id: res.body.user._id, body: res.body };
};

const me = async (token) => {
  const res = await ctx.api(nextIp()).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
  assert.equal(res.status, 200);
  return res.body;
};

const setUser = (id, fields) => User.updateOne({ _id: id }, { $set: fields });

describe('user object in auth responses', () => {
  it('register, login and /me send the same safe fields only', async () => {
    const reg = await register();
    const login = await ctx
      .api(nextIp())
      .post('/api/auth/login')
      .send({ email: reg.email, password: PASSWORD });
    assert.equal(login.status, 200);

    for (const user of [reg.body.user, login.body.user, (await me(reg.token)).user]) {
      assert.deepEqual(Object.keys(user).sort(), USER_KEYS);
      assert.equal(user.email, reg.email);
      assert.equal(user.displayName, null);
    }
  });
});

describe('GET /api/auth/me', () => {
  it('a new user is unverified and has accepted the terms', async () => {
    const { token } = await register({ verified: false });
    const body = await me(token);
    assert.equal(body.user.emailVerified, false);
    assert.equal(body.user.needsTerms, false);
    assert.equal(body.plan.key, 'unverified');
    assert.deepEqual(body.plan.limits, PLANS.unverified);
  });

  it('a verified user is Free', async () => {
    const { token } = await register();
    const body = await me(token);
    assert.deepEqual(Object.keys(body).sort(), ['billing', 'plan', 'trips', 'usage', 'user']);
    assert.equal(body.usage.searchesToday, 0);
    assert.equal(body.usage.aiMessagesToday, 0);
    assert.ok(new Date(body.usage.resetsAt) > new Date());
    assert.equal(body.user.emailVerified, true);
    assert.equal(body.user.accountType, 'user');
    assert.equal(body.user.isAdmin, false);
    assert.equal(body.plan.key, 'free');
    assert.deepEqual(body.plan.limits, PLANS.free);
    assert.equal(body.plan.fixed.aiMessageMaxChars, 2000);
    assert.equal(body.plan.fixed.chatCounterFromChars, 900);
    assert.equal(body.plan.fixed.aiCounterFromChars, 1800);
    assert.equal(body.plan.fixed.reviewCounterFromChars, 450);
    assert.equal(body.plan.fixed.aiClientWaitMs, 75_000);
    assert.deepEqual(body.plan.fixed.aiTripPrompt, { perSearch: 1, notNowPerSession: 2 });
    assert.equal(body.plan.fixed.tripTitleMaxChars, 100);
    assert.deepEqual(body.trips, {
      manual: 0,
      ai: 0,
      overFreeLimit: false,
      sharedOwned: 0,
      hasFolders: false,
    });
    assert.deepEqual(body.billing, {
      status: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      paymentFailed: false,
      interval: null,
      currentPeriodEndDay: null,
      endedAt: null,
    });
  });

  it('needsTerms is true until an account without the terms accepts them', async () => {
    const { token, id } = await register();
    await setUser(id, { termsAcceptedAt: null });
    assert.equal((await me(token)).user.needsTerms, true);
    await setUser(id, { termsAcceptedAt: new Date() });
    assert.equal((await me(token)).user.needsTerms, false);
  });

  it('follows the plan: unverified, partner, Plus, payment failing, canceled', async () => {
    const { token, id } = await register();
    const periodEnd = new Date('2027-01-01T00:00:00Z');
    const cases = [
      [{ emailVerifiedAt: null }, 'unverified'],
      [{ emailVerifiedAt: new Date(), accountType: 'partner' }, 'partner'],
      [
        { accountType: 'user', 'stripe.status': 'active', 'stripe.currentPeriodEnd': periodEnd },
        'plus',
      ],
      [{ 'stripe.status': 'past_due' }, 'plus'],
      [{ 'stripe.status': 'canceled' }, 'free'],
    ];
    for (const [fields, key] of cases) {
      await setUser(id, fields);
      const body = await me(token);
      assert.equal(body.plan.key, key, JSON.stringify(fields));
      assert.deepEqual(body.plan.limits, PLANS[key]);
    }

    await setUser(id, {
      'stripe.status': 'past_due',
      'stripe.cancelAtPeriodEnd': true,
      'stripe.priceId': TEST_STRIPE.priceYearly,
    });
    const { billing } = await me(token);
    assert.deepEqual(billing, {
      status: 'past_due',
      currentPeriodEnd: periodEnd.toISOString(),
      cancelAtPeriodEnd: true,
      paymentFailed: true,
      interval: 'year',
      currentPeriodEndDay: '2027-01-01',
      endedAt: null,
    });
  });

  it('overFreeLimit only for a Free user above a Free trip limit', async () => {
    const { token, id } = await register();
    await setUser(id, { ownedTrips: { manual: 2, ai: 1 } });
    assert.deepEqual((await me(token)).trips, {
      manual: 2,
      ai: 1,
      overFreeLimit: false,
      sharedOwned: 0,
      hasFolders: false,
    });

    await setUser(id, { ownedTrips: { manual: 3, ai: 0 } });
    assert.equal((await me(token)).trips.overFreeLimit, true);
    await setUser(id, { ownedTrips: { manual: 0, ai: 2 } });
    assert.equal((await me(token)).trips.overFreeLimit, true);

    await setUser(id, { 'stripe.status': 'active' });
    assert.equal((await me(token)).trips.overFreeLimit, false);
  });

  it('never sends Stripe IDs, the token version or the password hash', async () => {
    const { token, id } = await register();
    await setUser(id, {
      stripe: {
        customerId: 'cus_SECRET',
        subscriptionId: 'sub_SECRET',
        priceId: 'price_SECRET',
        status: 'active',
      },
      tokenVersion: 0,
    });
    const text = JSON.stringify(await me(token));
    for (const secret of ['SECRET', 'tokenVersion', 'passwordHash', 'stripe']) {
      assert.ok(!text.includes(secret), secret);
    }
  });
});
