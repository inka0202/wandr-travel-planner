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
import { brevoAccepted, registerUser } from './helpers/users.js';

const ctx = await startTestApp();
const nextIp = ipFactory(14);
const { whenIdle } = await import('../src/services/passwordResetService.js');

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
  return { email, id };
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
