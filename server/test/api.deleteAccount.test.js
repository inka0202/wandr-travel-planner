import { describe, it, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import Trip from '../src/models/Trip.js';
import User from '../src/models/User.js';
import AuthToken from '../src/models/AuthToken.js';
import { BURST } from '../src/config/plans.js';
import { startTestApp, assertNoRealFetch, ipFactory } from './helpers/testApp.js';
import { registerUser, PASSWORD, brevoAccepted } from './helpers/users.js';
import { createStripeStub } from './helpers/stripeStub.js';

const ctx = await startTestApp();
const nextIp = ipFactory(17);
const { whenIdle } = await import('../src/services/passwordResetService.js');
const { issue } = await import('../src/utils/authTokens.js');

after(() => ctx.stop());
afterEach(async () => {
  await whenIdle();
  mock.restoreAll();
  assertNoRealFetch();
});

const HOUR = 60 * 60 * 1000;

let emailNo = 0;
const newUser = async ({ verified = true } = {}) => {
  const email = `delete${++emailNo}@example.com`;
  const res = await registerUser(ctx.api(nextIp()), { email, verified });
  assert.equal(res.status, 201);
  return { email, id: res.body.user._id, auth: `Bearer ${res.body.token}` };
};

const newTrip = (ownerId, members = []) =>
  Trip.create({
    user: ownerId,
    owner: ownerId,
    origin: 'manual',
    title: 'Trip',
    destination: { name: 'Warsaw', latitude: 52.2, longitude: 21 },
    startDate: new Date('2027-05-01'),
    endDate: new Date('2027-05-02'),
    members: [
      { user: ownerId, role: 'owner', addedAt: new Date() },
      ...members.map(([user, role]) => ({ user, role, addedAt: new Date() })),
    ],
  });

const del = (auth, body, ip = nextIp()) => {
  const req = ctx.api(ip).delete('/api/account');
  if (auth) req.set('Authorization', auth);
  return req.send(body);
};
const me = (auth) => ctx.api(nextIp()).get('/api/auth/me').set('Authorization', auth);
const login = (email, password, ip = nextIp()) =>
  ctx.api(ip).post('/api/auth/login').send({ email, password });
const exists = async (Model, id) => Boolean(await Model.exists({ _id: id }));

describe('DELETE /api/account: password check', () => {
  it('a wrong password is 400 WRONG_PASSWORD, never 401, and deletes nothing', async () => {
    const { email, id, auth } = await newUser();
    const trip = await newTrip(id);
    const res = await del(auth, { password: 'not-my-password' });
    assert.deepEqual([res.status, res.body.error.code], [400, 'WRONG_PASSWORD']);
    assert.equal((await User.findById(id).lean()).deletingAt, null);
    assert.ok(await exists(Trip, trip._id));
    assert.equal((await me(auth)).status, 200);
    assert.equal((await login(email, PASSWORD)).status, 200);
  });

  it('a missing, empty or non-string password is 400 VALIDATION_ERROR', async () => {
    const { id, auth } = await newUser();
    for (const body of [{}, { password: '' }, { password: 12345678 }, { password: null }]) {
      const res = await del(auth, body);
      assert.deepEqual(
        [res.status, res.body.error.code],
        [400, 'VALIDATION_ERROR'],
        JSON.stringify(body),
      );
    }
    assert.ok(await exists(User, id));
  });

  it('wrong passwords and failed logins share the login limiter', async () => {
    const { email, id, auth } = await newUser();
    const ip = nextIp();
    const half = BURST.login.limit / 2;
    for (let i = 1; i <= half; i++) {
      assert.equal((await del(auth, { password: 'wrong' }, ip)).status, 400, `wrong #${i}`);
      assert.equal((await login(email, 'wrong', ip)).status, 401, `failed login #${i}`);
    }
    const blocked = await del(auth, { password: PASSWORD }, ip);
    assert.deepEqual([blocked.status, blocked.body.error.code], [429, 'RATE_LIMITED']);
    assert.ok(await exists(User, id), 'nothing deleted while blocked');
    assert.equal((await login(email, PASSWORD, ip)).status, 429, 'login is blocked too');
  });

  it("needs a login; a bad token is 401 and doesn't use up password attempts", async () => {
    const { auth } = await newUser();
    assert.equal((await del(undefined, { password: PASSWORD })).status, 401);
    const ip = nextIp();
    for (let i = 1; i <= BURST.login.limit + 2; i++) {
      const res = await del('Bearer not-a-token', { password: 'x' }, ip);
      assert.equal(res.status, 401, `bad token #${i}`);
    }
    assert.equal((await del(auth, { password: 'wrong' }, ip)).body.error.code, 'WRONG_PASSWORD');
  });
});

describe('DELETE /api/account: deletion', () => {
  it('deletes the account, its owned trips, its memberships and its tokens', async () => {
    const user = await newUser();
    const other = await newUser();
    const owned = [await newTrip(user.id), await newTrip(user.id)];
    const shared = await newTrip(other.id, [[user.id, 'editor']]);
    await issue(user.id, 'reset', HOUR);
    const otherDevice = `Bearer ${(await login(user.email, PASSWORD)).body.token}`;

    const res = await del(user.auth, { password: PASSWORD });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {});

    // Every session is gone, and login answers like a wrong password.
    for (const auth of [user.auth, otherDevice]) assert.equal((await me(auth)).status, 401);
    const loginRes = await login(user.email, PASSWORD);
    assert.deepEqual([loginRes.status, loginRes.body.error.code], [401, 'INVALID_CREDENTIALS']);

    assert.equal(await exists(User, user.id), false);
    for (const trip of owned) assert.equal(await exists(Trip, trip._id), false);
    const sharedAfter = await Trip.findById(shared._id).lean();
    assert.deepEqual(
      sharedAfter.members.map((m) => String(m.user)),
      [other.id],
    );
    assert.equal(await AuthToken.countDocuments({ user: user.id }), 0);

    // The other member is unaffected.
    assert.equal((await me(other.auth)).status, 200);

    // The email is free again.
    const again = await registerUser(ctx.api(nextIp()), { email: user.email });
    assert.equal(again.status, 201);
  });

  it('an unverified account can delete itself (the way out of a typo in the email)', async () => {
    const { id, auth } = await newUser({ verified: false });
    assert.equal((await del(auth, { password: PASSWORD })).status, 200);
    assert.equal(await exists(User, id), false);
  });

  it('a step that fails once is retried and the deletion completes', async () => {
    const { id, auth } = await newUser();
    mock.method(
      Trip,
      'updateMany',
      () => {
        throw new Error('simulated database failure');
      },
      { times: 1 },
    );
    assert.equal((await del(auth, { password: PASSWORD })).status, 200);
    assert.equal(await exists(User, id), false);
  });
});

describe('DELETE /api/account: incomplete deletion', () => {
  const failUserDelete = () =>
    mock.method(
      User,
      'deleteOne',
      () => {
        throw new Error('simulated database failure');
      },
      { times: 2 },
    );

  it('500 ACCOUNT_DELETION_INCOMPLETE; the user stays locked out and the email taken', async () => {
    const { email, id, auth } = await newUser();
    await issue(id, 'verify', HOUR);
    failUserDelete();
    const log = mock.method(console, 'error', () => {});

    const res = await del(auth, { password: PASSWORD });
    assert.equal(res.status, 500);
    assert.equal(res.body.error.code, 'ACCOUNT_DELETION_INCOMPLETE');
    assert.equal(res.body.error.message, 'Internal Server Error');

    const lines = log.mock.calls.map((call) => call.arguments.map(String).join(' '));
    assert.ok(lines.includes('[account] deletion incomplete step=user'));
    for (const line of lines) assert.ok(!line.includes(email) && !line.includes(id), line);
    log.mock.restore();

    assert.ok((await User.findById(id).lean()).deletingAt instanceof Date);
    assert.equal((await me(auth)).status, 401);
    const loginRes = await login(email, PASSWORD);
    assert.deepEqual([loginRes.status, loginRes.body.error.code], [401, 'INVALID_CREDENTIALS']);

    const register = await registerUser(ctx.api(nextIp()), { email });
    assert.deepEqual([register.status, register.body.error.code], [409, 'EMAIL_EXISTS']);

    // Forgot password answers as always but sends nothing.
    const brevo = mock.method(globalThis, 'fetch', async () => brevoAccepted());
    const forgot = await ctx.api(nextIp()).post('/api/auth/forgot-password').send({ email });
    assert.equal(forgot.status, 200);
    await whenIdle();
    assert.equal(brevo.mock.callCount(), 0);
  });

  it('a failed lock deletes nothing: a plain 500 and the account still works', async () => {
    const { email, id, auth } = await newUser();
    const trip = await newTrip(id);
    mock.method(
      User,
      'updateOne',
      () => {
        throw new Error('simulated database failure');
      },
      { times: 2 },
    );
    mock.method(console, 'error', () => {});

    const res = await del(auth, { password: PASSWORD });
    assert.deepEqual([res.status, res.body.error.code], [500, 'INTERNAL']);

    mock.restoreAll();
    assert.equal((await User.findById(id).lean()).deletingAt, null);
    assert.ok(await exists(Trip, trip._id));
    assert.equal((await me(auth)).status, 200);
    assert.equal((await login(email, PASSWORD)).status, 200);
  });
});

describe('DELETE /api/account: Wandr Plus', () => {
  const plusUser = async (status = 'active') => {
    const user = await newUser();
    const stub = createStripeStub();
    const customer = stub.addCustomer({ userId: user.id });
    const live = stub.addSubscription({ customer: customer.id, status });
    const ended = stub.addSubscription({ customer: customer.id, status: 'canceled', created: 1 });
    await User.updateOne(
      { _id: user.id },
      { $set: { 'stripe.customerId': customer.id, 'stripe.status': status } },
    );
    stub.install();
    return { ...user, stub, live, ended };
  };

  it('Plus or past_due: every live subscription is cancelled at once, then the account goes', async () => {
    for (const status of ['active', 'past_due']) {
      const { id, auth, stub, live } = await plusUser(status);
      const res = await del(auth, { password: PASSWORD });
      assert.equal(res.status, 200, status);
      assert.equal(live.status, 'canceled');
      // Only the live one: an ended subscription is never cancelled again.
      assert.deepEqual(
        stub.callsTo(/^DELETE \/v1\/subscriptions\//).map((c) => c.path),
        [`/v1/subscriptions/${live.id}`],
      );
      assert.equal(await exists(User, id), false);
      mock.restoreAll();
    }
  });

  it('Stripe down: 503 PAYMENTS_UNAVAILABLE, the lock is lifted and nothing is deleted', async () => {
    const { email, id, auth, stub } = await plusUser();
    const trip = await newTrip(id);
    stub.fail(/^DELETE \/v1\/subscriptions\//);
    mock.method(console, 'error', () => {});

    const res = await del(auth, { password: PASSWORD });
    assert.deepEqual([res.status, res.body.error.code], [503, 'PAYMENTS_UNAVAILABLE']);
    // Tried twice within the request.
    assert.equal(stub.callsTo(/^DELETE /).length, 2);
    assert.equal((await User.findById(id).lean()).deletingAt, null);
    assert.ok(await exists(Trip, trip._id));
    assert.equal((await me(auth)).status, 200);
    stub.heal();
    assert.equal((await login(email, PASSWORD)).status, 200);
  });

  it('a Free user without a Stripe customer never calls Stripe', async () => {
    const { id, auth } = await newUser();
    const stub = createStripeStub();
    stub.install();
    assert.equal((await del(auth, { password: PASSWORD })).status, 200);
    assert.equal(stub.calls.length, 0);
    assert.equal(await exists(User, id), false);
  });
});
