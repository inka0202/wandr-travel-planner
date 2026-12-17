import { describe, it, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import User from '../src/models/User.js';
import { startTestApp, assertNoRealFetch, ipFactory } from './helpers/testApp.js';
import { registerUser } from './helpers/users.js';

const ctx = await startTestApp();
const nextIp = ipFactory(16);

after(() => ctx.stop());
afterEach(() => assertNoRealFetch());

// The same safe fields as register, login and /me (test/api.me.test.js).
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
const newUser = async ({ verified = true } = {}) => {
  const email = `account${++emailNo}@example.com`;
  const res = await registerUser(ctx.api(nextIp()), { email, verified });
  assert.equal(res.status, 201);
  return { email, id: res.body.user._id, auth: `Bearer ${res.body.token}` };
};

const patch = (auth, body) =>
  ctx.api(nextIp()).patch('/api/account').set('Authorization', auth).send(body);
const stored = (id) => User.findById(id).lean();

const assertValidationError = (res, label) =>
  assert.deepEqual([res.status, res.body.error?.code], [400, 'VALIDATION_ERROR'], label);

describe('PATCH /api/account: displayName', () => {
  it('sets, changes and returns the safe user object', async () => {
    const { id, auth } = await newUser();
    let res = await patch(auth, { displayName: 'Ana' });
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body), ['user']);
    assert.deepEqual(Object.keys(res.body.user).sort(), USER_KEYS);
    assert.equal(res.body.user.displayName, 'Ana');

    res = await patch(auth, { displayName: 'Ana Maria' });
    assert.equal(res.body.user.displayName, 'Ana Maria');
    assert.equal((await stored(id)).displayName, 'Ana Maria');
  });

  it('trims spaces; spaces only, an empty string or null save no name', async () => {
    const { id, auth } = await newUser();
    assert.equal((await patch(auth, { displayName: '  Ana  ' })).body.user.displayName, 'Ana');
    for (const displayName of ['   ', '', null]) {
      await patch(auth, { displayName: 'Ana' });
      const res = await patch(auth, { displayName });
      assert.equal(res.status, 200, JSON.stringify(displayName));
      assert.equal(res.body.user.displayName, null, JSON.stringify(displayName));
      assert.equal((await stored(id)).displayName, null, JSON.stringify(displayName));
    }
  });

  it('allows 60 characters after trimming, refuses 61', async () => {
    const { id, auth } = await newUser();
    const sixty = 'x'.repeat(60);
    assert.equal((await patch(auth, { displayName: ` ${sixty} ` })).body.user.displayName, sixty);
    assertValidationError(await patch(auth, { displayName: 'x'.repeat(61) }), '61');
    assert.equal((await stored(id)).displayName, sixty);
  });

  it('refuses line breaks, control characters and non-strings', async () => {
    const { id, auth } = await newUser();
    await patch(auth, { displayName: 'Ana' });
    for (const displayName of ['Ana\nB', 'Ana\n', 'A\u0000', 'A\u007f', 'A\tB', 42, ['Ana'], {}]) {
      const res = await patch(auth, { displayName });
      assertValidationError(res, JSON.stringify(displayName));
      assert.ok(!JSON.stringify(res.body).includes('Ana'), 'never echoes the input');
    }
    assert.equal((await stored(id)).displayName, 'Ana');
  });

  it('allows emoji, letters from any language and text that looks like markup or an email', async () => {
    const { auth } = await newUser();
    for (const displayName of ['Zoë 🌍', 'Łukasz Żółć', '李小龍', '<b>Ana</b>', 'a@b.com']) {
      const res = await patch(auth, { displayName });
      assert.equal(res.body.user.displayName, displayName, displayName);
    }
  });

  it('names are not unique', async () => {
    const a = await newUser();
    const b = await newUser();
    assert.equal((await patch(a.auth, { displayName: 'Same' })).status, 200);
    assert.equal((await patch(b.auth, { displayName: 'Same' })).status, 200);
  });
});

describe('PATCH /api/account: termsAccepted', () => {
  it('sets termsAcceptedAt once; true again keeps the date', async () => {
    const { id, auth } = await newUser();
    await User.updateOne({ _id: id }, { $set: { termsAcceptedAt: null } });

    const first = await patch(auth, { termsAccepted: true });
    assert.equal(first.status, 200);
    assert.equal(first.body.user.needsTerms, false);
    const acceptedAt = (await stored(id)).termsAcceptedAt;
    assert.ok(acceptedAt instanceof Date);

    const again = await patch(auth, { termsAccepted: true });
    assert.equal(again.status, 200);
    assert.deepEqual((await stored(id)).termsAcceptedAt, acceptedAt);
  });

  it('refuses false, "true", null and 1', async () => {
    const { id, auth } = await newUser();
    await User.updateOne({ _id: id }, { $set: { termsAcceptedAt: null } });
    for (const termsAccepted of [false, 'true', null, 1]) {
      assertValidationError(await patch(auth, { termsAccepted }), JSON.stringify(termsAccepted));
    }
    assert.equal((await stored(id)).termsAcceptedAt, null);
  });

  it('a name and the terms can be saved together', async () => {
    const { id, auth } = await newUser();
    await User.updateOne({ _id: id }, { $set: { termsAcceptedAt: null } });
    const res = await patch(auth, { displayName: 'Ana', termsAccepted: true });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.displayName, 'Ana');
    assert.equal(res.body.user.needsTerms, false);
  });

  it('an invalid name saves nothing, the terms included', async () => {
    const { id, auth } = await newUser();
    await User.updateOne({ _id: id }, { $set: { termsAcceptedAt: null } });
    assertValidationError(await patch(auth, { displayName: 'A\nB', termsAccepted: true }));
    assert.equal((await stored(id)).termsAcceptedAt, null);
  });
});

describe('PATCH /api/account: body and access', () => {
  it('an empty body, or only unknown fields, is 400', async () => {
    const { auth } = await newUser();
    for (const body of [{}, { email: 'other@example.com' }]) {
      assertValidationError(await patch(auth, body), JSON.stringify(body));
    }
  });

  it('ignores every other field', async () => {
    const { id, email, auth } = await newUser({ verified: false });
    const res = await patch(auth, {
      displayName: 'Ana',
      email: 'other@example.com',
      isAdmin: true,
      emailVerifiedAt: new Date().toISOString(),
      accountType: 'partner',
      tokenVersion: 5,
      deletingAt: new Date().toISOString(),
      ownedTrips: { manual: 99, ai: 99 },
      stripe: { status: 'active' },
    });
    assert.equal(res.status, 200);
    const user = await stored(id);
    assert.equal(user.email, email);
    assert.equal(user.isAdmin, false);
    assert.equal(user.emailVerifiedAt, null);
    assert.equal(user.accountType, 'user');
    assert.equal(user.tokenVersion, 0);
    assert.equal(user.deletingAt, null);
    assert.deepEqual(user.ownedTrips, { manual: 0, ai: 0 });
    assert.equal(user.stripe?.status, undefined);
  });

  it('an unverified user can save a name', async () => {
    const { auth } = await newUser({ verified: false });
    assert.equal((await patch(auth, { displayName: 'Ana' })).status, 200);
  });

  it('needs a login: no token or a bad token is 401', async () => {
    for (const auth of [undefined, 'Bearer not-a-token']) {
      const req = ctx.api(nextIp()).patch('/api/account');
      if (auth) req.set('Authorization', auth);
      const res = await req.send({ displayName: 'Ana' });
      assert.equal(res.status, 401, String(auth));
    }
  });

  it('a user being deleted is 401 and nothing is saved', async () => {
    const { id, auth } = await newUser();
    await User.updateOne({ _id: id }, { $set: { deletingAt: new Date() } });
    const res = await patch(auth, { displayName: 'Ana' });
    assert.equal(res.status, 401);
    assert.equal((await stored(id)).displayName ?? null, null);
  });
});
