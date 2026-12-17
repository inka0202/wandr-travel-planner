import { describe, it, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import User from '../src/models/User.js';
import { BURST, PLANS } from '../src/config/plans.js';
import {
  startTestApp,
  assertNoRealFetch,
  ipFactory,
  ALLOWED_ORIGIN,
  TEST_STRIPE,
} from './helpers/testApp.js';
import { registerUser } from './helpers/users.js';
import { createStripeStub } from './helpers/stripeStub.js';

const ctx = await startTestApp();
const nextIp = ipFactory(20);

after(() => ctx.stop());
afterEach(async () => {
  mock.restoreAll();
  assertNoRealFetch();
  await ctx.clearDb();
});

let emailNo = 0;
const newUser = async ({ verified = true, fields } = {}) => {
  const res = await registerUser(ctx.api(nextIp()), {
    email: `billing${++emailNo}@example.com`,
    verified,
  });
  assert.equal(res.status, 201);
  if (fields) await User.updateOne({ _id: res.body.user._id }, { $set: fields });
  return { id: res.body.user._id, auth: `Bearer ${res.body.token}` };
};

const post = (user, path, body = {}, ip = nextIp()) => {
  const req = ctx.api(ip).post(`/api/billing${path}`);
  if (user) req.set('Authorization', user.auth);
  return req.send(body);
};
const checkout = (user, body = { interval: 'year' }, ip) => post(user, '/checkout', body, ip);
const stored = async (user) => (await User.findById(user.id).lean()).stripe ?? {};

const withStripe = () => {
  const stub = createStripeStub();
  stub.install();
  return stub;
};

describe('POST /api/billing/checkout: who can buy', () => {
  it('a verified Free user gets a Checkout URL; the customer holds only the user ID', async () => {
    const user = await newUser();
    const stub = withStripe();
    const res = await checkout(user, { interval: 'year', next: '/search?name=Rome&lat=1' });
    assert.equal(res.status, 200);
    assert.equal(res.body.reused, false);
    assert.match(res.body.url, /^https:\/\/checkout\.stripe\.test\/cs_test_/);

    const [customer] = stub.state.customers.values();
    assert.deepEqual(customer.metadata, { userId: user.id });
    assert.equal(stub.callsTo(/^POST \/v1\/customers$/)[0].params.has('email'), false);
    assert.equal((await stored(user)).customerId, customer.id);

    const [session] = stub.state.sessions;
    assert.equal(session.customer, customer.id);
    assert.equal(session.client_reference_id, user.id);
    assert.equal(session.price, TEST_STRIPE.priceYearly);
    const back = encodeURIComponent('/search?name=Rome&lat=1');
    assert.equal(
      session.success_url,
      `${ALLOWED_ORIGIN}/billing/success?session_id={CHECKOUT_SESSION_ID}&next=${back}`,
    );
    assert.equal(session.cancel_url, `${ALLOWED_ORIGIN}/billing/cancelled?next=${back}`);
    const minutesLeft = (session.expires_at * 1000 - Date.now()) / 60_000;
    assert.ok(minutesLeft > 31 && minutesLeft <= 62, `${minutesLeft} minutes`);
  });

  it('monthly uses the monthly price', async () => {
    const user = await newUser();
    const stub = withStripe();
    assert.equal((await checkout(user, { interval: 'month' })).status, 200);
    assert.equal(stub.state.sessions[0].price, TEST_STRIPE.priceMonthly);
  });

  it('a return address outside the site becomes /trips', async () => {
    for (const next of ['https://evil.example', '//evil.example', '/\\evil.example', 'trips']) {
      const user = await newUser();
      const stub = withStripe();
      assert.equal((await checkout(user, { interval: 'year', next })).status, 200, next);
      assert.match(stub.state.sessions[0].cancel_url, /\/billing\/cancelled\?next=%2Ftrips$/, next);
      mock.restoreAll();
    }
  });

  it('unverified → 403 EMAIL_NOT_VERIFIED, Partner → 403 PARTNER_CANNOT_BUY_PLUS; no Stripe call', async () => {
    const cases = [
      [{ verified: false }, 403, 'EMAIL_NOT_VERIFIED'],
      [{ fields: { accountType: 'partner' } }, 403, 'PARTNER_CANNOT_BUY_PLUS'],
    ];
    for (const [options, status, code] of cases) {
      const user = await newUser(options);
      const stub = withStripe();
      const res = await checkout(user);
      assert.equal(res.status, status, code);
      assert.equal(res.body.error.code, code);
      assert.equal(stub.calls.length, 0);
      mock.restoreAll();
    }
  });

  it('Plus, cancelled-until-period-end and past_due → 409 ALREADY_PLUS', async () => {
    const states = [
      { 'stripe.status': 'active' },
      { 'stripe.status': 'active', 'stripe.cancelAtPeriodEnd': true },
      { 'stripe.status': 'past_due' },
    ];
    for (const fields of states) {
      const user = await newUser({ fields });
      const stub = withStripe();
      const res = await checkout(user);
      assert.equal(res.status, 409, JSON.stringify(fields));
      assert.equal(res.body.error.code, 'ALREADY_PLUS');
      assert.equal(stub.calls.length, 0);
      mock.restoreAll();
    }
  });

  it('an admin follows their own plan', async () => {
    const free = await newUser({ fields: { isAdmin: true } });
    withStripe();
    assert.equal((await checkout(free)).status, 200);
    const plus = await newUser({ fields: { isAdmin: true, 'stripe.status': 'active' } });
    assert.equal((await checkout(plus)).status, 409);
  });

  it('a former subscriber (canceled) can buy again with the same customer', async () => {
    const stub = createStripeStub();
    const customer = stub.addCustomer({});
    const user = await newUser({
      fields: { 'stripe.customerId': customer.id, 'stripe.status': 'canceled' },
    });
    stub.install();
    assert.equal((await checkout(user)).status, 200);
    assert.equal(stub.callsTo(/^POST \/v1\/customers$/).length, 0);
    assert.equal(stub.state.sessions[0].customer, customer.id);
  });

  it('bad interval → 400; no token → 401', async () => {
    const user = await newUser();
    withStripe();
    for (const body of [{}, { interval: 'week' }, { interval: 'year', next: 5 }]) {
      const res = await checkout(user, body);
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    }
    assert.equal((await checkout(null)).status, 401);
  });

  it('Stripe down → 503 PAYMENTS_UNAVAILABLE, logged without IDs', async () => {
    const user = await newUser();
    const stub = withStripe();
    stub.fail(/^POST \/v1\/checkout\/sessions$/);
    const log = mock.method(console, 'error', () => {});
    const res = await checkout(user);
    assert.equal(res.status, 503);
    assert.equal(res.body.error.code, 'PAYMENTS_UNAVAILABLE');
    const lines = log.mock.calls.map((c) => c.arguments.join(' '));
    assert.ok(lines.some((l) => l.startsWith('[stripe] create session failed')));
    for (const line of lines) assert.doesNotMatch(line, /cus_|cs_test|@/);
  });
});

describe('POST /api/billing/checkout: one Checkout at a time', () => {
  it('an open Checkout is returned again, even for the other interval', async () => {
    const user = await newUser();
    const stub = withStripe();
    const first = await checkout(user, { interval: 'year', next: '/trips/1' });
    const second = await checkout(user, { interval: 'month', next: '/search' });
    assert.equal(second.status, 200);
    assert.deepEqual(second.body, { url: first.body.url, reused: true });
    assert.equal(stub.state.sessions.length, 1);
    assert.equal(stub.callsTo(/^POST \/v1\/customers$/).length, 1);
  });

  it('an expired or finished Checkout is not reused', async () => {
    const user = await newUser();
    const stub = withStripe();
    await checkout(user);
    stub.state.sessions[0].status = 'expired';
    const again = await checkout(user, { interval: 'month' });
    assert.equal(again.body.reused, false);
    assert.equal(stub.state.sessions.length, 2);
  });

  it('two requests for the same page and interval send the same idempotency keys', async () => {
    const user = await newUser();
    const stub = withStripe();
    const [a, b] = await Promise.all([checkout(user), checkout(user)]);
    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
    assert.equal(a.body.url, b.body.url);
    const keys = stub.callsTo(/^POST \/v1\/checkout\/sessions$/).map((c) => c.idempotencyKey);
    assert.equal(new Set(keys).size, 1);
    assert.equal(stub.state.sessions.length, 1);
    assert.equal(stub.state.customers.size, 1);
  });
});

describe('POST /api/billing/sync', () => {
  const paidUser = async () => {
    const user = await newUser();
    const stub = withStripe();
    await checkout(user);
    const [session] = stub.state.sessions;
    return { user, stub, session };
  };

  it('own session, subscription live → Plus, saved from Stripe', async () => {
    const { user, stub, session } = await paidUser();
    stub.addSubscription({ customer: session.customer, price: TEST_STRIPE.priceYearly });
    const res = await post(user, '/sync', { sessionId: session.id });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { plan: 'plus' });
    const s = await stored(user);
    assert.equal(s.status, 'active');
    assert.equal(s.priceId, TEST_STRIPE.priceYearly);
    assert.ok(s.currentPeriodEnd > new Date());
  });

  it('own session, not paid yet → still Free (the page keeps polling)', async () => {
    const { user, session } = await paidUser();
    const res = await post(user, '/sync', { sessionId: session.id });
    assert.deepEqual(res.body, { plan: 'free' });
  });

  it("another user's session or an unknown one → 404, nothing changes", async () => {
    const { stub, session } = await paidUser();
    stub.addSubscription({ customer: session.customer });
    const other = await newUser({ fields: { 'stripe.customerId': 'cus_other' } });
    for (const sessionId of [session.id, 'cs_test_unknown']) {
      const res = await post(other, '/sync', { sessionId });
      assert.equal(res.status, 404, sessionId);
      assert.equal(res.body.error.code, 'CHECKOUT_SESSION_NOT_FOUND');
    }
    assert.equal((await stored(other)).status, undefined);
    const noCustomer = await newUser();
    assert.equal((await post(noCustomer, '/sync', { sessionId: session.id })).status, 404);
  });

  it('a malformed sessionId → 400 without calling Stripe', async () => {
    const user = await newUser();
    const stub = withStripe();
    for (const sessionId of [undefined, 'pi_123', 'cs_test_a/../x', 12]) {
      assert.equal((await post(user, '/sync', { sessionId })).status, 400, String(sessionId));
    }
    assert.equal(stub.calls.length, 0);
  });

  it('checkout + 7 polls + "Check again" fit the billing limit; the next request is 429', async () => {
    const user = await newUser();
    const stub = withStripe();
    const ips = Array.from({ length: BURST.billing.limit + 1 }, () => nextIp());
    const first = await checkout(user, undefined, ips[0]);
    assert.equal(first.status, 200);
    const { id: sessionId } = stub.state.sessions[0];
    for (let i = 1; i < BURST.billing.limit; i++) {
      assert.equal((await post(user, '/sync', { sessionId }, ips[i])).status, 200, `call ${i}`);
    }
    const over = await post(user, '/sync', { sessionId }, ips.at(-1));
    assert.equal(over.status, 429);
    assert.equal(over.body.error.code, 'RATE_LIMITED');
  });
});

describe('POST /api/billing/portal', () => {
  it('a user without a Stripe customer → 409 NO_BILLING_ACCOUNT', async () => {
    const user = await newUser();
    const stub = withStripe();
    const res = await post(user, '/portal');
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'NO_BILLING_ACCOUNT');
    assert.equal(stub.calls.length, 0);
  });

  it('a customer gets the portal, returning to /billing?from=portal', async () => {
    const user = await newUser({ fields: { 'stripe.customerId': 'cus_portal' } });
    const stub = withStripe();
    const res = await post(user, '/portal');
    assert.equal(res.status, 200);
    assert.equal(res.body.url, 'https://billing.stripe.test/cus_portal');
    const [call] = stub.callsTo(/^POST \/v1\/billing_portal\/sessions$/);
    assert.equal(call.params.get('return_url'), `${ALLOWED_ORIGIN}/billing?from=portal`);
  });

  it('Stripe down → 503', async () => {
    const user = await newUser({ fields: { 'stripe.customerId': 'cus_portal' } });
    const stub = withStripe();
    stub.fail(/billing_portal/);
    mock.method(console, 'error', () => {});
    const res = await post(user, '/portal');
    assert.equal(res.status, 503);
    assert.equal(res.body.error.code, 'PAYMENTS_UNAVAILABLE');
  });
});

describe('GET /api/plans', () => {
  it('guests get Free and Plus from PLANS, Stripe prices and the test flag; prices are cached', async () => {
    const stub = withStripe();
    const res = await ctx.api(nextIp()).get('/api/plans');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {
      free: PLANS.free,
      plus: PLANS.plus,
      prices: { month: { amount: 299, currency: 'eur' }, year: { amount: 2499, currency: 'eur' } },
      testMode: true,
      fixed: { organisationNameMinChars: 2, organisationNameMaxChars: 100 },
    });
    await ctx.api(nextIp()).get('/api/plans');
    assert.equal(stub.callsTo(/^GET \/v1\/prices/).length, 2);
  });

  it('Stripe down → prices null, still 200', async () => {
    const stub = withStripe();
    stub.fail(/^GET \/v1\/prices/);
    mock.method(console, 'error', () => {});
    const res = await ctx.api(nextIp()).get('/api/plans');
    assert.equal(res.status, 200);
    assert.equal(res.body.prices, null);
  });
});

describe('/me billing', () => {
  it('the renewal day is the Warsaw day', async () => {
    const user = await newUser({
      fields: {
        'stripe.status': 'active',
        'stripe.priceId': TEST_STRIPE.priceMonthly,
        'stripe.currentPeriodEnd': new Date('2027-01-14T23:30:00Z'),
      },
    });
    const res = await ctx.api(nextIp()).get('/api/auth/me').set('Authorization', user.auth);
    assert.equal(res.body.billing.currentPeriodEndDay, '2027-01-15');
    assert.equal(res.body.billing.interval, 'month');
  });
});
