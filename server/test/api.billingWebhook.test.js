import { describe, it, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import User from '../src/models/User.js';
import StripeEvent from '../src/models/StripeEvent.js';
import { startTestApp, assertNoRealFetch, ipFactory } from './helpers/testApp.js';
import { registerUser } from './helpers/users.js';
import { createStripeStub, signedEvent } from './helpers/stripeStub.js';

// Through the real app.js, so a JSON parser before the webhook would break every test here.
const ctx = await startTestApp();
const nextIp = ipFactory(21);

after(() => ctx.stop());
afterEach(async () => {
  mock.restoreAll();
  assertNoRealFetch();
  await ctx.clearDb();
});

let emailNo = 0;
let eventNo = 0;

const customerUser = async () => {
  const res = await registerUser(ctx.api(nextIp()), { email: `hook${++emailNo}@example.com` });
  const stub = createStripeStub();
  const customer = stub.addCustomer({ userId: res.body.user._id });
  await User.updateOne({ _id: res.body.user._id }, { $set: { 'stripe.customerId': customer.id } });
  stub.install();
  return { id: res.body.user._id, auth: `Bearer ${res.body.token}`, customer: customer.id, stub };
};

const event = (type, object, id = `evt_test_${++eventNo}`) => ({
  id,
  object: 'event',
  type,
  data: { object },
});

const deliver = (evt, { signature } = {}) => {
  const signed = signedEvent(evt);
  return ctx
    .api(nextIp())
    .post('/api/billing/webhook')
    .set('Content-Type', 'application/json')
    .set('Stripe-Signature', signature ?? signed.signature)
    .send(signed.payload);
};

const stored = async (id) => (await User.findById(id).lean()).stripe;
const planOf = async (user) =>
  (await ctx.api(nextIp()).get('/api/auth/me').set('Authorization', user.auth)).body.plan.key;

describe('POST /api/billing/webhook: signature', () => {
  it('a wrong or missing signature → 400 INVALID_SIGNATURE, nothing read or stored', async () => {
    const user = await customerUser();
    const evt = event('customer.subscription.updated', { customer: user.customer });
    const forged = signedEvent(evt, 'whsec_someone_else').signature;
    for (const signature of [forged, 't=1,v1=00']) {
      const res = await deliver(evt, { signature });
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, 'INVALID_SIGNATURE');
    }
    const unsigned = await ctx
      .api(nextIp())
      .post('/api/billing/webhook')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify(evt));
    assert.equal(unsigned.status, 400);
    assert.equal(user.stub.calls.length, 0);
    assert.equal(await StripeEvent.countDocuments(), 0);
  });
});

describe('POST /api/billing/webhook: plan changes', () => {
  it('a new subscription makes the user Plus; the event is recorded', async () => {
    const user = await customerUser();
    const sub = user.stub.addSubscription({ customer: user.customer });
    const res = await deliver(event('customer.subscription.created', sub));
    assert.equal(res.status, 200);
    assert.equal(await planOf(user), 'plus');
    assert.equal((await stored(user.id)).subscriptionId, sub.id);
    const recorded = await StripeEvent.findOne().lean();
    assert.equal(recorded.type, 'customer.subscription.created');
    assert.ok(recorded.expiresAt > new Date(Date.now() + 29 * 86_400_000));
  });

  it('checkout.session.completed for a subscription syncs; for a one-off payment it does not', async () => {
    const user = await customerUser();
    user.stub.addSubscription({ customer: user.customer });
    await deliver(
      event('checkout.session.completed', { customer: user.customer, mode: 'payment' }),
    );
    assert.equal(user.stub.callsTo(/^GET \/v1\/subscriptions$/).length, 0);
    await deliver(
      event('checkout.session.completed', { customer: user.customer, mode: 'subscription' }),
    );
    assert.equal(await planOf(user), 'plus');
  });

  it('a failed renewal keeps Plus with paymentFailed; the end makes the user Free with endedAt', async () => {
    const user = await customerUser();
    const sub = user.stub.addSubscription({ customer: user.customer });
    await deliver(event('invoice.paid', { customer: user.customer }));

    sub.status = 'past_due';
    await deliver(event('invoice.payment_failed', { customer: user.customer }));
    assert.equal(await planOf(user), 'plus');
    const me = await ctx.api(nextIp()).get('/api/auth/me').set('Authorization', user.auth);
    assert.equal(me.body.billing.paymentFailed, true);

    Object.assign(sub, { status: 'canceled', ended_at: Math.floor(Date.now() / 1000) });
    await deliver(event('customer.subscription.deleted', sub));
    assert.equal(await planOf(user), 'free');
    assert.ok((await stored(user.id)).endedAt instanceof Date);
  });

  it('events out of order still leave the state Stripe has now', async () => {
    const user = await customerUser();
    const sub = user.stub.addSubscription({ customer: user.customer, status: 'canceled' });
    // "deleted" arrives first, the older "created" after it: both re-read the canceled state.
    await deliver(event('customer.subscription.deleted', sub));
    await deliver(event('customer.subscription.created', { ...sub, status: 'active' }));
    assert.equal(await planOf(user), 'free');
  });

  it('two live subscriptions: the same one is kept every time', async () => {
    const user = await customerUser();
    const older = user.stub.addSubscription({ customer: user.customer, created: 1000 });
    user.stub.addSubscription({ customer: user.customer, created: 2000 });
    for (let i = 0; i < 3; i++) {
      await deliver(event('customer.subscription.updated', { customer: user.customer }));
      assert.equal((await stored(user.id)).subscriptionId, older.id);
    }
  });

  it('a cancellation in the portal keeps Plus and marks it as not renewing', async () => {
    const user = await customerUser();
    const sub = user.stub.addSubscription({ customer: user.customer, cancelAtPeriodEnd: true });
    await deliver(event('customer.subscription.updated', sub));
    assert.equal(await planOf(user), 'plus');
    assert.equal((await stored(user.id)).cancelAtPeriodEnd, true);
  });
});

describe('POST /api/billing/webhook: delivery', () => {
  it('a redelivered event is skipped without calling Stripe', async () => {
    const user = await customerUser();
    user.stub.addSubscription({ customer: user.customer });
    const evt = event('customer.subscription.updated', { customer: user.customer });
    assert.equal((await deliver(evt)).status, 200);
    const calls = user.stub.calls.length;
    assert.equal((await deliver(evt)).status, 200);
    assert.equal(user.stub.calls.length, calls);
    assert.equal(await StripeEvent.countDocuments(), 1);
  });

  it('Stripe failing while handling → an error status, not recorded, so Stripe retries', async () => {
    const user = await customerUser();
    user.stub.addSubscription({ customer: user.customer });
    user.stub.fail(/^GET \/v1\/subscriptions$/);
    mock.method(console, 'error', () => {});
    const evt = event('customer.subscription.updated', { customer: user.customer });
    assert.equal((await deliver(evt)).status, 503);
    assert.equal(await StripeEvent.countDocuments(), 0);

    user.stub.heal();
    assert.equal((await deliver(evt)).status, 200);
    assert.equal(await planOf(user), 'plus');
  });

  it('an unknown customer and an unhandled type → 200, nothing changes', async () => {
    const user = await customerUser();
    assert.equal(
      (await deliver(event('customer.subscription.updated', { customer: 'cus_deleted' }))).status,
      200,
    );
    assert.equal(
      (await deliver(event('payment_intent.created', { customer: user.customer }))).status,
      200,
    );
    assert.equal(user.stub.callsTo(/^GET \/v1\/subscriptions$/).length, 1);
    assert.equal(await planOf(user), 'free');
    assert.equal(await StripeEvent.countDocuments(), 2);
  });
});
