import { describe, it, before, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from '../src/models/User.js';
import { startTestApp, assertNoRealFetch, ipFactory } from './helpers/testApp.js';

const ctx = await startTestApp();
const nextIp = ipFactory(6);

// Load after startTestApp(): these import config/env.js.
const { authenticate } = await import('../src/utils/authenticate.js');
const { optionalAuth } = await import('../src/middleware/auth.js');
const { generateToken } = await import('../src/utils/generateToken.js');

after(() => ctx.stop());
afterEach(() => {
  mock.restoreAll();
  assertNoRealFetch();
});

let emailNo = 0;
const newUser = (fields = {}) =>
  User.create({ email: `auth${++emailNo}@example.com`, passwordHash: 'x', ...fields });

const sign = (payload, options = {}) =>
  jwt.sign(payload, ctx.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h', ...options });

const rejectsWith = (promise, code) =>
  assert.rejects(promise, (err) => err.statusCode === 401 && err.code === code);

/** Runs optionalAuth like Express would; resolves with { req, err }. */
const runOptional = (authorization) =>
  new Promise((resolve) => {
    const req = { headers: authorization === undefined ? {} : { authorization } };
    optionalAuth(req, {}, (err) => resolve({ req, err }));
  });

describe('User schema: tokenVersion and deletingAt', () => {
  it('defaults new users to version 0 and not deleting', async () => {
    const user = await newUser();
    assert.equal(user.tokenVersion, 0);
    assert.equal(user.deletingAt, null);
  });

  it('reads old documents without the fields as version 0 (no migration needed)', async () => {
    const { insertedId } = await mongoose.connection
      .collection('users')
      .insertOne({ email: `old${++emailNo}@example.com`, passwordHash: 'x' });
    const user = await User.findById(insertedId);
    assert.equal(user.tokenVersion, 0);
    assert.equal(user.deletingAt, null);
    // A token issued before `tv` existed still works for such a user.
    assert.equal(
      String((await authenticate(sign({ sub: String(insertedId) })))._id),
      String(insertedId),
    );
  });

  it('never sends tokenVersion to the client', async () => {
    const user = await newUser({ tokenVersion: 4 });
    assert.ok(!('tokenVersion' in user.toJSON()));
  });
});

describe('authenticate(token)', () => {
  it('returns the user for a valid token', async () => {
    const user = await newUser();
    const result = await authenticate(generateToken(user));
    assert.equal(String(result._id), String(user._id));
  });

  it('NO_TOKEN for a missing or non-string token', async () => {
    for (const token of [undefined, null, '', 42])
      await rejectsWith(authenticate(token), 'NO_TOKEN');
  });

  it('TOKEN_EXPIRED for an expired token', async () => {
    const user = await newUser();
    await rejectsWith(
      authenticate(sign({ sub: String(user._id), tv: 0 }, { expiresIn: -10 })),
      'TOKEN_EXPIRED',
    );
  });

  it('INVALID_TOKEN for garbage, a foreign secret or a non-id subject', async () => {
    const user = await newUser();
    const foreign = jwt.sign({ sub: String(user._id) }, 'y'.repeat(64), { algorithm: 'HS256' });
    for (const token of ['not.a.jwt', foreign, sign({ sub: 'nope' })]) {
      await rejectsWith(authenticate(token), 'INVALID_TOKEN');
    }
  });

  it('USER_NOT_FOUND for a deleted user or one being deleted', async () => {
    const gone = await newUser();
    const goneToken = generateToken(gone);
    await User.deleteOne({ _id: gone._id });
    await rejectsWith(authenticate(goneToken), 'USER_NOT_FOUND');

    const deleting = await newUser({ deletingAt: new Date() });
    await rejectsWith(authenticate(generateToken(deleting)), 'USER_NOT_FOUND');
  });

  it('INVALID_TOKEN once tokenVersion moves on; a new token works', async () => {
    const user = await newUser();
    const oldToken = generateToken(user);
    await User.updateOne({ _id: user._id }, { $inc: { tokenVersion: 1 } });

    await rejectsWith(authenticate(oldToken), 'INVALID_TOKEN');
    const fresh = await User.findById(user._id);
    assert.equal(String((await authenticate(generateToken(fresh)))._id), String(user._id));
    // A token without `tv` counts as version 0, so it's revoked too.
    await rejectsWith(authenticate(sign({ sub: String(user._id) })), 'INVALID_TOKEN');
  });
});

describe('verifyJWT through the API', () => {
  it('401 INVALID_TOKEN for a revoked token, USER_NOT_FOUND while deleting', async () => {
    const reg = await ctx
      .api(nextIp())
      .post('/api/auth/register')
      .send({ email: `api${++emailNo}@example.com`, password: 'correct-horse-battery' });
    assert.equal(reg.status, 201);
    assert.ok(!('tokenVersion' in reg.body.user));
    const id = new mongoose.Types.ObjectId(reg.body.user._id);
    const me = () =>
      ctx.api(nextIp()).get('/api/auth/me').set('Authorization', `Bearer ${reg.body.token}`);

    assert.equal((await me()).status, 200);

    await User.updateOne({ _id: id }, { $inc: { tokenVersion: 1 } });
    let res = await me();
    assert.deepEqual([res.status, res.body.error.code], [401, 'INVALID_TOKEN']);

    await User.updateOne({ _id: id }, { $set: { tokenVersion: 0, deletingAt: new Date() } });
    res = await me();
    assert.deepEqual([res.status, res.body.error.code], [401, 'USER_NOT_FOUND']);
  });
});

describe('optionalAuth', () => {
  let user;
  before(async () => {
    user = await newUser();
  });

  it('sets req.user for a valid token', async () => {
    const { req, err } = await runOptional(`Bearer ${generateToken(user)}`);
    assert.equal(err, undefined);
    assert.equal(String(req.user._id), String(user._id));
  });

  it('treats a missing or non-Bearer header as a guest', async () => {
    for (const header of [undefined, '', `Basic ${generateToken(user)}`]) {
      const { req, err } = await runOptional(header);
      assert.equal(err, undefined);
      assert.equal(req.user, undefined);
    }
  });

  it('never fails with 401: bad, expired, revoked and deleted tokens are guests', async () => {
    const revoked = await newUser();
    const revokedToken = generateToken(revoked);
    await User.updateOne({ _id: revoked._id }, { $inc: { tokenVersion: 1 } });
    const deleting = await newUser({ deletingAt: new Date() });

    for (const token of [
      'not.a.jwt',
      sign({ sub: String(user._id), tv: 0 }, { expiresIn: -10 }),
      revokedToken,
      generateToken(deleting),
    ]) {
      const { req, err } = await runOptional(`Bearer ${token}`);
      assert.equal(err, undefined);
      assert.equal(req.user, undefined);
    }
  });

  it('passes other errors (e.g. the database) to the error handler', async () => {
    const boom = new Error('db down');
    mock.method(User, 'findById', async () => {
      throw boom;
    });
    const { req, err } = await runOptional(`Bearer ${generateToken(user)}`);
    assert.equal(err, boom);
    assert.equal(req.user, undefined);
  });
});
