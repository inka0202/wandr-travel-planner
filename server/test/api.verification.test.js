import { describe, it, after, afterEach, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import User from '../src/models/User.js';
import AuthToken from '../src/models/AuthToken.js';
import RateLimit from '../src/models/RateLimit.js';
import Usage from '../src/models/Usage.js';
import { BUDGETS, BURST } from '../src/config/plans.js';
import { dayKey } from '../src/utils/days.js';
import { startTestApp, assertNoRealFetch, ipFactory, ALLOWED_ORIGIN } from './helpers/testApp.js';
import { brevoAccepted, PASSWORD } from './helpers/users.js';

const ctx = await startTestApp();
const nextIp = ipFactory(13);
const { issue } = await import('../src/utils/authTokens.js');

let emailNo = 0;
const newEmail = () => `verify${++emailNo}@example.com`;

// Every console line, so tests can check that no address or token is logged.
let logged = [];
beforeEach(() => {
  logged = [];
  for (const level of ['log', 'warn', 'error']) {
    mock.method(console, level, (...args) => logged.push(args.join(' ')));
  }
});
after(() => ctx.stop());
afterEach(() => {
  mock.restoreAll();
  assertNoRealFetch();
});

const sent = [];
const brevo = (status = 201) => {
  sent.length = 0;
  return mock.method(globalThis, 'fetch', async (_url, init) => {
    sent.push(JSON.parse(init.body));
    return status === 201 ? brevoAccepted() : new Response('{}', { status });
  });
};
const tokenIn = (email) => email.textContent.match(/\/verify-email#token=([\w-]+)/)[1];
const lastToken = () => tokenIn(sent.at(-1));

const useUpEmailBudget = () =>
  Usage.updateOne(
    { _id: `budget:email:${dayKey(BUDGETS.email.zone)}` },
    { $set: { count: BUDGETS.email.perDay, expiresAt: new Date(Date.now() + 86_400_000) } },
    { upsert: true },
  );

const register = (fields = {}) =>
  ctx
    .api(nextIp())
    .post('/api/auth/register')
    .send({ email: newEmail(), password: PASSWORD, termsAccepted: true, ...fields });

const newUser = async (fields = {}) => {
  const email = newEmail();
  brevo();
  const res = await register({ email, ...fields });
  assert.equal(res.status, 201);
  return { email, id: res.body.user._id, auth: `Bearer ${res.body.token}`, token: lastToken() };
};

const verify = (token, ip = nextIp()) => ctx.api(ip).post('/api/auth/verify-email').send({ token });
const resend = (auth, ip = nextIp()) =>
  ctx.api(ip).post('/api/auth/resend-verification').set('Authorization', auth);
const isVerified = async (id) => Boolean((await User.findById(id).lean()).emailVerifiedAt);
const assertTokenInvalid = (res) =>
  assert.deepEqual([res.status, res.body.error.code], [400, 'TOKEN_INVALID']);

describe('POST /api/auth/register', () => {
  // TODO(contract): add `undefined` back to the refused values once termsAccepted is required.
  it('refuses termsAccepted false or "true"', async () => {
    for (const termsAccepted of [false, 'true']) {
      const email = newEmail();
      const res = await ctx
        .api(nextIp())
        .post('/api/auth/register')
        .send({ email, password: PASSWORD, termsAccepted });
      assert.deepEqual([res.status, res.body.error.code], [400, 'VALIDATION_ERROR'], termsAccepted);
      assert.equal(await User.exists({ email }), null);
    }
  });

  // TODO(contract): remove once termsAccepted is required again (the deployed client doesn't send it).
  it('registers without termsAccepted, with needsTerms like MVP users', async () => {
    brevo();
    const res = await register({ termsAccepted: undefined });
    assert.equal(res.status, 201);
    assert.equal(res.body.user.needsTerms, true);
    assert.equal((await User.findById(res.body.user._id).lean()).termsAcceptedAt, null);
  });

  it('creates an unverified user and emails a 24-hour link to the client address', async () => {
    const before = Date.now();
    const { email, id, token } = await newUser();
    const user = await User.findById(id).lean();
    assert.equal(user.emailVerifiedAt, null);
    assert.ok(user.termsAcceptedAt >= new Date(before));

    const [mail] = sent;
    assert.deepEqual(mail.to, [{ email }]);
    assert.equal(mail.subject, 'Confirm your Wandr email');
    assert.ok(mail.textContent.startsWith('Hi, please confirm'));
    assert.ok(mail.textContent.includes(`${ALLOWED_ORIGIN}/verify-email#token=${token}`));

    const stored = await AuthToken.findOne({ user: id }).lean();
    assert.equal(stored.purpose, 'verify');
    assert.equal(stored.tokenHash, crypto.createHash('sha256').update(token).digest('hex'));
    const hours = (stored.expiresAt - before) / 3_600_000;
    assert.ok(hours > 23.9 && hours <= 24.01, String(hours));
  });

  it('reports emailSent', async () => {
    brevo();
    const res = await register();
    assert.equal(res.body.emailSent, true);
    assert.equal(res.body.emailError, undefined);
  });

  it('still creates the account when Brevo fails or the budget is used up', async () => {
    for (const [setup, code] of [
      [() => brevo(500), 'EMAIL_UNAVAILABLE'],
      [async () => (await useUpEmailBudget(), brevo()), 'EMAIL_BUDGET_EXHAUSTED'],
    ]) {
      await setup();
      const res = await register();
      assert.equal(res.status, 201);
      assert.equal(res.body.emailSent, false);
      assert.equal(res.body.emailError, code);
      assert.equal(await AuthToken.countDocuments({ user: res.body.user._id }), 0);
      mock.restoreAll();
      await Usage.deleteMany({});
    }
  });

  it('uses the display name in the email, escaped in HTML', async () => {
    await newUser({ displayName: '  Ana <b>  ' });
    assert.ok(sent[0].textContent.startsWith('Hi Ana <b>, please confirm'));
    assert.ok(sent[0].htmlContent.includes('Hi Ana &lt;b&gt;,'));
  });

  it('display name: spaces only save no name; line breaks and control characters are refused', async () => {
    const { id } = await newUser({ displayName: '   ' });
    assert.equal((await User.findById(id).lean()).displayName, null);

    for (const displayName of ['Ana\nB', 'Ana\n', 'A\u0000', 42]) {
      const res = await register({ displayName });
      assert.deepEqual([res.status, res.body.error.code], [400, 'VALIDATION_ERROR'], displayName);
    }
  });
});

describe('POST /api/auth/verify-email', () => {
  it('verifies once, logs nobody in, and makes the user Free', async () => {
    const { id, auth, token } = await newUser();
    const res = await verify(token);
    assert.equal(res.status, 200);
    assert.equal(res.body.token, undefined);
    assert.ok(await isVerified(id));

    const me = await ctx.api(nextIp()).get('/api/auth/me').set('Authorization', auth);
    assert.equal(me.body.plan.key, 'free');
    assertTokenInvalid(await verify(token));
  });

  it('expired, unknown, malformed, missing and reset tokens all get the same TOKEN_INVALID', async () => {
    const { id, token } = await newUser();
    await AuthToken.updateOne({ user: id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    const { token: resetToken } = await issue(id, 'reset', 60_000);

    const bodies = [];
    for (const t of [token, resetToken, 'unknown', 'x'.repeat(500), 'äöü', 42, null, undefined]) {
      const res = await verify(t);
      assertTokenInvalid(res);
      bodies.push(JSON.stringify(res.body));
    }
    assert.equal(new Set(bodies).size, 1);
    assert.equal(await isVerified(id), false);
  });

  it('an account being deleted or deleted gets TOKEN_INVALID', async () => {
    const deleting = await newUser();
    await User.updateOne({ _id: deleting.id }, { $set: { deletingAt: new Date() } });
    assertTokenInvalid(await verify(deleting.token));
    assert.equal(await isVerified(deleting.id), false);

    const deleted = await newUser();
    await User.deleteOne({ _id: deleted.id });
    assertTokenInvalid(await verify(deleted.token));
  });

  it('an already verified account gets 200, and the token is used up', async () => {
    const { id, token } = await newUser();
    await User.updateOne({ _id: id }, { $set: { emailVerifiedAt: new Date() } });
    assert.equal((await verify(token)).status, 200);
    assert.equal(await AuthToken.countDocuments({ user: id }), 0);
  });

  it('confirms the account the link belongs to, not the session sending it', async () => {
    const owner = await newUser();
    const other = await newUser();
    const res = await ctx
      .api(nextIp())
      .post('/api/auth/verify-email')
      .set('Authorization', other.auth)
      .send({ token: owner.token });
    assert.equal(res.status, 200);
    assert.ok(await isVerified(owner.id));
    assert.equal(await isVerified(other.id), false);
  });

  it('two presses at once: one wins, the other gets TOKEN_INVALID', async () => {
    const { id, token } = await newUser();
    const results = await Promise.all([verify(token), verify(token)]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
    assert.ok(await isVerified(id));
  });

  it('an unverified user can save a trip with the same session right after verifying', async () => {
    const { auth, token } = await newUser();
    const start = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
    const save = () =>
      ctx
        .api(nextIp())
        .post('/api/trips')
        .set('Authorization', auth)
        .send({
          destination: { name: 'Warsaw', country: 'Poland', latitude: 52.23, longitude: 21.01 },
          startDate: start,
          endDate: start,
        });

    const denied = await save();
    assert.deepEqual([denied.status, denied.body.error.code], [403, 'EMAIL_NOT_VERIFIED']);
    assert.equal((await verify(token)).status, 200);
    assert.equal((await save()).status, 201);
  });

  it(`blocks attempt number ${BURST.authToken.limit + 1} from one IP`, async () => {
    const ip = nextIp();
    for (let i = 0; i < BURST.authToken.limit; i++) assertTokenInvalid(await verify('nope', ip));
    const blocked = await verify('nope', ip);
    assert.deepEqual([blocked.status, blocked.body.error.code], [429, 'RATE_LIMITED']);
  });
});

describe('POST /api/auth/resend-verification', () => {
  it('sends a new link; the older link stops working', async () => {
    const { id, auth, token: oldToken } = await newUser();
    brevo();
    assert.equal((await resend(auth)).status, 200);
    const newToken = lastToken();
    assert.notEqual(newToken, oldToken);

    assertTokenInvalid(await verify(oldToken));
    assert.equal((await verify(newToken)).status, 200);
    assert.ok(await isVerified(id));
  });

  it('a failed send keeps the older link working', async () => {
    for (const [setup, code] of [
      [() => brevo(500), 'EMAIL_UNAVAILABLE'],
      [async () => (await useUpEmailBudget(), brevo()), 'EMAIL_BUDGET_EXHAUSTED'],
    ]) {
      const { id, auth, token } = await newUser();
      await setup();
      const res = await resend(auth);
      assert.deepEqual([res.status, res.body.error.code], [503, code]);
      assert.equal(await AuthToken.countDocuments({ user: id }), 1);
      assert.equal((await verify(token)).status, 200);
      mock.restoreAll();
      await Usage.deleteMany({});
    }
  });

  it('an already verified user gets 409 and no email', async () => {
    const { id, auth } = await newUser();
    await User.updateOne({ _id: id }, { $set: { emailVerifiedAt: new Date() } });
    const fetchMock = brevo();
    const res = await resend(auth);
    assert.deepEqual([res.status, res.body.error.code], [409, 'ALREADY_VERIFIED']);
    assert.equal(fetchMock.mock.callCount(), 0);
  });

  it(`allows ${BURST.resendVerification.perUser} an hour per user from any IP, failed sends included`, async () => {
    const { auth } = await newUser();
    brevo(500);
    for (let i = 0; i < BURST.resendVerification.perUser; i++) {
      assert.equal((await resend(auth)).status, 503);
    }
    const blocked = await resend(auth);
    assert.deepEqual([blocked.status, blocked.body.error.code], [429, 'RATE_LIMITED']);
  });

  it(`allows ${BURST.resendVerification.perIp} an hour per IP`, async () => {
    const users = [];
    for (let i = 0; i <= BURST.resendVerification.perIp; i++) users.push(await newUser());
    const ip = nextIp();
    brevo();
    for (const user of users.slice(0, -1)) assert.equal((await resend(user.auth, ip)).status, 200);
    const blocked = await resend(users.at(-1).auth, ip);
    assert.deepEqual([blocked.status, blocked.body.error.code], [429, 'RATE_LIMITED']);
  });

  it('needs a login', async () => {
    const res = await ctx.api(nextIp()).post('/api/auth/resend-verification');
    assert.deepEqual([res.status, res.body.error.code], [401, 'NO_TOKEN']);
  });
});

describe('privacy', () => {
  it('logs no address or token, and stores no user ID in clear in ratelimits', async () => {
    const ok = await newUser();
    brevo(500);
    const failed = await register();
    await resend(ok.auth);
    await verify(ok.token);
    await verify('not-a-token');

    assert.ok(logged.length > 0, 'the failed sends should be logged');
    for (const line of logged) {
      for (const secret of [ok.email, ok.token, failed.body.user.email]) {
        assert.ok(!line.includes(secret), line);
      }
    }
    const keys = (await RateLimit.find().lean()).map((d) => d._id).join(' ');
    assert.ok(!keys.includes(ok.id), keys);
  });
});
