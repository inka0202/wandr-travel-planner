import { describe, it, after, afterEach, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import User from '../src/models/User.js';
import AuthToken from '../src/models/AuthToken.js';
import RateLimit from '../src/models/RateLimit.js';
import Usage from '../src/models/Usage.js';
import { BUDGETS, BURST, LIMITS } from '../src/config/plans.js';
import { dayKey } from '../src/utils/days.js';
import { startTestApp, assertNoRealFetch, ipFactory, ALLOWED_ORIGIN } from './helpers/testApp.js';
import { brevoAccepted, registerUser, PASSWORD } from './helpers/users.js';

const ctx = await startTestApp();
const nextIp = ipFactory(14);
const { whenIdle } = await import('../src/services/passwordResetService.js');
const { issue } = await import('../src/utils/authTokens.js');

let emailNo = 0;
const newEmail = () => `reset${++emailNo}@example.com`;

// Every console line, so tests can check that no address or token is logged.
let logged = [];
beforeEach(() => {
  logged = [];
  for (const level of ['log', 'warn', 'error']) {
    mock.method(console, level, (...args) => logged.push(args.join(' ')));
  }
});
after(() => ctx.stop());
afterEach(async () => {
  // Background resets must finish while their fetch stub is still in place.
  await whenIdle();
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
const recipients = () => sent.map((mail) => mail.to[0].email);
const tokenIn = (mail) => mail.textContent.match(/\/reset-password#token=([\w-]+)/)[1];
const hashOf = (token) => crypto.createHash('sha256').update(token).digest('hex');

const newUser = async ({ verified = true, ...fields } = {}) => {
  const email = newEmail();
  const res = await registerUser(ctx.api(nextIp()), { email, verified });
  assert.equal(res.status, 201);
  const id = res.body.user._id;
  if (Object.keys(fields).length) await User.updateOne({ _id: id }, { $set: fields });
  return { email, id, auth: `Bearer ${res.body.token}` };
};

const forgot = (email, ip = nextIp()) =>
  ctx.api(ip).post('/api/auth/forgot-password').send({ email });

/** Sends the request and waits for the background part, like a full round. */
const forgotAndWait = async (email, ip) => {
  const res = await forgot(email, ip);
  await whenIdle();
  return res;
};

const resetTokens = (id) => AuthToken.find({ user: id, purpose: 'reset' }).lean();

const useUpEmailBudget = () =>
  Usage.updateOne(
    { _id: `budget:email:${dayKey(BUDGETS.email.zone)}` },
    { $set: { count: BUDGETS.email.perDay, expiresAt: new Date(Date.now() + 86_400_000) } },
    { upsert: true },
  );
const restoreEmailBudget = () =>
  Usage.deleteOne({ _id: `budget:email:${dayKey(BUDGETS.email.zone)}` });

describe('POST /api/auth/forgot-password', () => {
  it('answers 200 {} for known, unknown, malformed and deleting addresses alike', async () => {
    const known = await newUser();
    const deleting = await newUser({ deletingAt: new Date() });
    brevo();

    const bodies = [known.email, newEmail(), 'not-an-email', 42, [known.email], { $ne: null }];
    for (const email of [...bodies, deleting.email]) {
      const res = await forgotAndWait(email);
      assert.deepEqual([res.status, res.body], [200, {}], JSON.stringify(email));
    }
    const missing = await ctx.api(nextIp()).post('/api/auth/forgot-password').send({});
    assert.deepEqual([missing.status, missing.body], [200, {}]);
    await whenIdle();

    assert.deepEqual(recipients(), [known.email]);
  });

  it('answers before the lookup runs, so a slow lookup costs the request nothing', async () => {
    const SLOW_MS = 1000;
    const findOne = mock.method(User, 'findOne', () => ({
      select: () => ({ lean: () => new Promise((r) => setTimeout(() => r(null), SLOW_MS)) }),
    }));
    const started = Date.now();
    const res = await forgot(newEmail());
    const took = Date.now() - started;
    assert.equal(res.status, 200);
    assert.ok(took < SLOW_MS / 2, `answered after ${took} ms`);
    await whenIdle();
    assert.equal(findOne.mock.callCount(), 1);
  });

  it('with the email budget used up: 503 EMAIL_BUDGET_EXHAUSTED for everyone, no lookup', async () => {
    const known = await newUser();
    await useUpEmailBudget();
    try {
      const findOne = mock.method(User, 'findOne');
      for (const email of [known.email, newEmail()]) {
        const res = await forgotAndWait(email);
        assert.deepEqual([res.status, res.body.error.code], [503, 'EMAIL_BUDGET_EXHAUSTED']);
      }
      assert.equal(findOne.mock.callCount(), 0);
      assert.equal((await resetTokens(known.id)).length, 0);
    } finally {
      await restoreEmailBudget();
    }
  });

  it('emails a single-use 30-minute link to the client address; only the hash is stored', async () => {
    const { email, id } = await newUser();
    brevo();
    const before = Date.now();
    await forgotAndWait(email);

    const [mail] = sent;
    assert.deepEqual(mail.to, [{ email }]);
    assert.equal(mail.subject, 'Reset your Wandr password');
    assert.ok(mail.textContent.includes(`${ALLOWED_ORIGIN}/reset-password#token=`));
    assert.ok(mail.textContent.includes('valid for 30 minutes and works once'));

    const token = tokenIn(mail);
    const [stored] = await resetTokens(id);
    assert.equal(stored.tokenHash, hashOf(token));
    const minutes = (stored.expiresAt - before) / 60_000;
    assert.ok(Math.abs(minutes - LIMITS.resetTokenMinutes) < 1, `${minutes} min`);
  });

  it('sends to unverified, Partner and admin accounts too', async () => {
    const accounts = [
      await newUser({ verified: false }),
      await newUser({ accountType: 'partner' }),
      await newUser({ isAdmin: true }),
    ];
    brevo();
    for (const { email } of accounts) await forgotAndWait(email);
    assert.deepEqual(
      recipients(),
      accounts.map((a) => a.email),
    );
  });

  it('per account: the 4th request in an hour answers 200 and sends nothing', async () => {
    const { email } = await newUser();
    brevo();
    const limit = BURST.forgotPasswordAccount.limit;
    for (let i = 1; i <= limit + 1; i++) {
      const res = await forgotAndWait(email);
      assert.deepEqual([res.status, res.body], [200, {}], `request #${i}`);
    }
    assert.equal(sent.length, limit);
  });

  it('per IP: the 6th request in an hour gets 429 RATE_LIMITED', async () => {
    const ip = nextIp();
    for (let i = 1; i <= BURST.forgotPassword.limit; i++) {
      assert.equal((await forgotAndWait(newEmail(), ip)).status, 200, `request #${i}`);
    }
    const blocked = await forgotAndWait(newEmail(), ip);
    assert.deepEqual([blocked.status, blocked.body.error.code], [429, 'RATE_LIMITED']);
    assert.equal((await forgotAndWait(newEmail())).status, 200, 'other IPs are not blocked');
  });

  it('a failed send keeps the older link; a successful one revokes it', async () => {
    const { email, id } = await newUser();
    brevo();
    await forgotAndWait(email);
    const first = hashOf(tokenIn(sent[0]));

    brevo(500);
    await forgotAndWait(email);
    assert.deepEqual(
      (await resetTokens(id)).map((t) => t.tokenHash),
      [first],
    );

    brevo();
    await forgotAndWait(email);
    assert.deepEqual(
      (await resetTokens(id)).map((t) => t.tokenHash),
      [hashOf(tokenIn(sent[0]))],
    );
  });

  it('logs no address or token, and stores no user ID in clear', async () => {
    const { email, id } = await newUser();
    brevo(500);
    await forgotAndWait(email);
    brevo();
    await forgotAndWait(email);
    const token = tokenIn(sent[0]);

    assert.ok(logged.length > 0, 'the failed send is logged');
    for (const line of logged) {
      assert.ok(!line.includes(email), line);
      assert.ok(!line.includes(token), line);
    }
    const keys = (await RateLimit.find().lean()).map((doc) => doc._id);
    assert.ok(keys.some((key) => key.startsWith('forgotPasswordAccount:')));
    assert.ok(!keys.some((key) => key.includes(id)));
  });
});

const NEW_PASSWORD = 'a-brand-new-password';
const MINUTE = 60_000;

/** A user with a reset link from a real forgot-password round. */
const userWithLink = async (fields) => {
  const user = await newUser(fields);
  brevo();
  await forgotAndWait(user.email);
  return { ...user, token: tokenIn(sent[0]) };
};

const reset = (token, password = NEW_PASSWORD) =>
  ctx.api(nextIp()).post('/api/auth/reset-password').send({ token, password });
const login = (email, password) =>
  ctx.api(nextIp()).post('/api/auth/login').send({ email, password });
const assertTokenInvalid = (res, label) =>
  assert.deepEqual([res.status, res.body.error?.code], [400, 'TOKEN_INVALID'], label);

describe('POST /api/auth/reset-password', () => {
  it('sets the new password once; the link then stops working', async () => {
    const { email, token } = await userWithLink();
    const res = await reset(token);
    assert.deepEqual([res.status, res.body], [200, {}]);

    assert.equal((await login(email, NEW_PASSWORD)).status, 200);
    assert.equal((await login(email, PASSWORD)).status, 401);
    assertTokenInvalid(await reset(token, 'yet-another-password'), 'second use');
    assert.equal((await login(email, NEW_PASSWORD)).status, 200);
  });

  it('refuses unknown, malformed, missing, expired and verify-purpose tokens the same way', async () => {
    const { id } = await newUser();
    const expired = await issue(id, 'reset', -MINUTE);
    const verify = await issue(id, 'verify', 60 * MINUTE);
    const tokens = [
      crypto.randomBytes(32).toString('base64url'),
      'not a token!',
      '',
      42,
      undefined,
      expired.token,
      verify.token,
    ];
    for (const token of tokens) assertTokenInvalid(await reset(token), JSON.stringify(token));
    assert.ok(await AuthToken.exists({ tokenHash: verify.tokenHash }), 'verify token untouched');
  });

  it('refuses the link of an account being deleted and changes nothing', async () => {
    const { id, email, token } = await userWithLink();
    await User.updateOne({ _id: id }, { $set: { deletingAt: new Date() } });
    assertTokenInvalid(await reset(token));
    const user = await User.findById(id).lean();
    assert.equal(user.tokenVersion, 0);
    await User.updateOne({ _id: id }, { $set: { deletingAt: null } });
    assert.equal((await login(email, PASSWORD)).status, 200);
  });

  it('a too short or too long password is a 400 and keeps the link usable', async () => {
    const { token } = await userWithLink();
    for (const password of ['short', 'x'.repeat(129), undefined, 12345678]) {
      // Not reset(): its default would replace a missing password.
      const res = await ctx
        .api(nextIp())
        .post('/api/auth/reset-password')
        .send({ token, password });
      assert.deepEqual(
        [res.status, res.body.error.code],
        [400, 'VALIDATION_ERROR'],
        String(password),
      );
    }
    assert.equal((await reset(token)).status, 200);
  });

  it('two parallel uses of one link: exactly one succeeds', async () => {
    const { token } = await userWithLink();
    const results = await Promise.all([reset(token), reset(token)]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
  });

  it('logs out every session, drops other reset links, keeps verify links and verification', async () => {
    const { id, auth, token } = await userWithLink({ verified: false });
    const otherReset = await issue(id, 'reset', 30 * MINUTE);
    const verify = await issue(id, 'verify', 60 * MINUTE);
    assert.equal(
      (await ctx.api(nextIp()).get('/api/auth/me').set('Authorization', auth)).status,
      200,
    );

    assert.equal((await reset(token)).status, 200);

    const me = await ctx.api(nextIp()).get('/api/auth/me').set('Authorization', auth);
    assert.deepEqual([me.status, me.body.error.code], [401, 'INVALID_TOKEN']);
    assert.equal(await AuthToken.exists({ tokenHash: otherReset.tokenHash }), null);
    assert.ok(await AuthToken.exists({ tokenHash: verify.tokenHash }));
    const user = await User.findById(id).lean();
    assert.equal(user.tokenVersion, 1);
    assert.equal(user.emailVerifiedAt, null);
  });

  it('logs neither the token nor the password', async () => {
    const { token } = await userWithLink();
    await reset(token);
    await reset(token);
    for (const line of logged) {
      assert.ok(!line.includes(token), line);
      assert.ok(!line.includes(NEW_PASSWORD), line);
    }
  });
});
