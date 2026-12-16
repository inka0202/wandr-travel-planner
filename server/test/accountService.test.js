import { describe, it, after, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import Trip from '../src/models/Trip.js';
import User from '../src/models/User.js';
import AuthToken from '../src/models/AuthToken.js';
import AiMessage from '../src/models/AiMessage.js';
import Rating from '../src/models/Rating.js';
import Folder from '../src/models/Folder.js';
import { startTestApp } from './helpers/testApp.js';

const ctx = await startTestApp();
const { deleteAccount } = await import('../src/services/accountService.js');
const tripService = await import('../src/services/tripService.js');
const { issue } = await import('../src/utils/authTokens.js');

after(() => ctx.stop());
beforeEach(() => ctx.clearDb());
afterEach(() => mock.restoreAll());

const HOUR = 60 * 60 * 1000;

let emailNo = 0;
const newUser = (fields = {}) =>
  User.create({
    email: `deleting${++emailNo}@example.com`,
    passwordHash: 'x',
    emailVerifiedAt: new Date(),
    ...fields,
  });

const newTrip = (owner, { origin = 'manual', members = [] } = {}) =>
  Trip.create({
    user: owner._id,
    owner: owner._id,
    origin,
    title: 'Trip',
    destination: { name: 'Warsaw', latitude: 52.2, longitude: 21 },
    startDate: new Date('2027-05-01'),
    endDate: new Date('2027-05-02'),
    members: [
      { user: owner._id, role: 'owner', addedAt: new Date() },
      ...members.map(([user, role]) => ({ user: user._id, role, addedAt: new Date() })),
    ],
  });

// A user who owns a manual and an AI trip, is an editor in another user's trip and has
// both kinds of auth token. Both rated the same place and have a folder. The other owner has a
// token of their own.
const scenario = async () => {
  const user = await newUser({ ownedTrips: { manual: 1, ai: 1 } });
  const other = await newUser({ ownedTrips: { manual: 1, ai: 0 } });
  const owned = [await newTrip(user), await newTrip(user, { origin: 'ai' })];
  const shared = await newTrip(other, { members: [[user, 'editor']] });
  await issue(user._id, 'verify', HOUR);
  await issue(user._id, 'reset', HOUR);
  await issue(other._id, 'reset', HOUR);
  await Rating.create([
    { user: user._id, xid: 'N1', rating: 5, review: 'Great' },
    { user: other._id, xid: 'N1', rating: 3 },
  ]);
  await Folder.create([
    { user: user._id, name: 'Summer' },
    { user: other._id, name: 'Summer' },
  ]);
  return { user, other, owned, shared };
};

const exists = async (Model, id) => Boolean(await Model.exists({ _id: id }));

// Makes `Model.method` throw `failures` times, then behave normally again.
const failTimes = (Model, method, failures) =>
  mock.method(
    Model,
    method,
    () => {
      throw new Error('simulated database failure');
    },
    { times: failures },
  );

const isIncomplete = (err) => err.statusCode === 500 && err.code === 'ACCOUNT_DELETION_INCOMPLETE';

describe('deleteAccount', () => {
  it('deletes owned trips, leaves shared ones, deletes ratings, folders, tokens and the user', async () => {
    const { user, other, owned, shared } = await scenario();
    await deleteAccount(user._id);

    assert.equal(await exists(User, user._id), false);
    for (const trip of owned) assert.equal(await exists(Trip, trip._id), false);

    const sharedAfter = await Trip.findById(shared._id).lean();
    assert.ok(sharedAfter, 'the shared trip stays for its owner');
    assert.deepEqual(
      sharedAfter.members.map((m) => String(m.user)),
      [String(other._id)],
    );
    assert.equal(sharedAfter.formerMembers?.length ?? 0, 0, 'not added to formerMembers');

    assert.equal(await AuthToken.countDocuments({ user: user._id }), 0);
    assert.equal(await AuthToken.countDocuments({ user: other._id }), 1);
    assert.equal(await Rating.countDocuments({ user: user._id }), 0);
    assert.equal(await Rating.countDocuments({ user: other._id }), 1);
    assert.equal(await Folder.countDocuments({ user: user._id }), 0);
    assert.equal(await Folder.countDocuments({ user: other._id }), 1);
    const otherAfter = await User.findById(other._id).lean();
    assert.deepEqual(otherAfter.ownedTrips, { manual: 1, ai: 0 });
  });

  it('a user without trips or tokens (Partner, unverified) is deleted too', async () => {
    const partner = await newUser({ accountType: 'partner' });
    const unverified = await newUser({ emailVerifiedAt: null });
    for (const user of [partner, unverified]) {
      await deleteAccount(user._id);
      assert.equal(await exists(User, user._id), false);
    }
  });

  it('can run again after it finished (nothing left to do)', async () => {
    const { user, shared } = await scenario();
    await deleteAccount(user._id);
    await deleteAccount(user._id);
    assert.ok(await exists(Trip, shared._id));
  });

  it('owned trips go through tripService: the trip counters are released', async () => {
    const user = await newUser({ ownedTrips: { manual: 1, ai: 1 } });
    await newTrip(user);
    await newTrip(user, { origin: 'ai' });
    // Stop before the user is deleted, so the counters can be read.
    failTimes(User, 'deleteOne', 2);
    mock.method(console, 'error', () => {});
    await assert.rejects(deleteAccount(user._id), isIncomplete);
    assert.deepEqual((await User.findById(user._id).lean()).ownedTrips, { manual: 0, ai: 0 });
  });

  for (const [Model, method, step] of [
    [Trip, 'find', 'ownedTrips'],
    [Trip, 'updateMany', 'sharedTrips'],
    [AiMessage, 'updateMany', 'aiMessages'],
    [Rating, 'deleteMany', 'ratings'],
    [Folder, 'deleteMany', 'folders'],
    [AuthToken, 'deleteMany', 'authTokens'],
    [User, 'deleteOne', 'user'],
  ]) {
    it(`step ${step}: one failure is retried and the deletion completes`, async () => {
      const { user, shared } = await scenario();
      failTimes(Model, method, 1);
      await deleteAccount(user._id);
      assert.equal(await exists(User, user._id), false);
      assert.equal((await Trip.findById(shared._id).lean()).members.length, 1);
    });

    it(`step ${step}: two failures → 500 ACCOUNT_DELETION_INCOMPLETE, user locked out`, async () => {
      const { user } = await scenario();
      failTimes(Model, method, 2);
      const log = mock.method(console, 'error', () => {});

      await assert.rejects(deleteAccount(user._id), isIncomplete);

      const stored = await User.findById(user._id).lean();
      assert.ok(stored.deletingAt instanceof Date, 'deletingAt stays set');
      assert.equal(log.mock.callCount(), 1);
      const line = log.mock.calls[0].arguments.join(' ');
      assert.equal(line, `[account] deletion incomplete step=${step}`);
      assert.ok(!line.includes(String(user._id)) && !line.includes(user.email));

      // Finishing by hand: the same function again completes it.
      mock.restoreAll();
      await deleteAccount(user._id);
      assert.equal(await exists(User, user._id), false);
    });
  }

  it('an earlier deletingAt is kept on a retry', async () => {
    const earlier = new Date('2026-12-01T10:00:00Z');
    const user = await newUser({ deletingAt: earlier });
    failTimes(User, 'deleteOne', 2);
    mock.method(console, 'error', () => {});
    await assert.rejects(deleteAccount(user._id), isIncomplete);
    assert.deepEqual((await User.findById(user._id).lean()).deletingAt, earlier);
  });

  it('the lock failing twice changes nothing and throws the error as it is', async () => {
    const { user, owned } = await scenario();
    failTimes(User, 'updateOne', 2);
    const log = mock.method(console, 'error', () => {});

    await assert.rejects(deleteAccount(user._id), (err) => !isIncomplete(err));

    assert.equal(log.mock.callCount(), 0);
    assert.equal((await User.findById(user._id).lean()).deletingAt, null);
    for (const trip of owned) assert.ok(await exists(Trip, trip._id));
  });
});

describe('tripService.create for an account being deleted', () => {
  const fields = {
    destination: { name: 'Warsaw', latitude: 52.2, longitude: 21 },
    startDate: '2027-05-01',
    endDate: '2027-05-02',
    savedAttractions: [],
  };

  for (const [label, extra] of [
    ['Free', {}],
    ['Plus', { stripe: { status: 'active' } }],
  ]) {
    it(`${label}: 401 USER_NOT_FOUND, no trip, counters unchanged`, async () => {
      const user = await newUser({ deletingAt: new Date(), ...extra });
      await assert.rejects(
        tripService.create({ user, fields }),
        (err) => err.statusCode === 401 && err.code === 'USER_NOT_FOUND',
      );
      assert.equal(await Trip.countDocuments({ owner: user._id }), 0);
      assert.deepEqual((await User.findById(user._id).lean()).ownedTrips, { manual: 0, ai: 0 });
    });
  }

  it('a user already deleted: 401 USER_NOT_FOUND', async () => {
    const user = await newUser();
    await User.deleteOne({ _id: user._id });
    await assert.rejects(
      tripService.create({ user, fields }),
      (err) => err.statusCode === 401 && err.code === 'USER_NOT_FOUND',
    );
  });

  it('an active user still saves', async () => {
    const user = await newUser();
    const trip = await tripService.create({ user, fields });
    assert.equal(String(trip.owner), String(user._id));
  });
});
