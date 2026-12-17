import { describe, it, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import Trip from '../src/models/Trip.js';
import User from '../src/models/User.js';
import Rating from '../src/models/Rating.js';
import { LIMITS } from '../src/config/plans.js';
import { startTestApp, assertNoRealFetch, ipFactory } from './helpers/testApp.js';
import { registerUser } from './helpers/users.js';

const ctx = await startTestApp();
const nextIp = ipFactory(28);

after(() => ctx.stop());
afterEach(async () => {
  mock.restoreAll();
  assertNoRealFetch();
  await ctx.clearDb();
});

const DAY = 24 * 60 * 60 * 1000;
const PLUS = { 'stripe.status': 'active' };
const ENDED = { 'stripe.status': 'canceled' };

let userNo = 0;
const newUser = async (fields = {}, { verified = true, displayName } = {}) => {
  const n = ++userNo;
  const ip = nextIp();
  const res = await registerUser(ctx.api(ip), {
    email: `compare${n}@example.com`,
    verified,
    ...(displayName && { displayName }),
  });
  assert.equal(res.status, 201);
  const id = res.body.user._id;
  if (Object.keys(fields).length) await User.updateOne({ _id: id }, { $set: fields });
  const auth = `Bearer ${res.body.token}`;
  return {
    id,
    get: (url) => ctx.api(ip).get(url).set('Authorization', auth),
  };
};
const plusUser = (opts) => newUser(PLUS, opts);

const place = (xid) => ({ xid, name: `Place ${xid}`, latitude: 54.35, longitude: 18.65 });

let tripNo = 0;
const dbTrip = async (owner, { members = [], attractions = [], title = 'Trip' } = {}) => {
  const startDate = new Date(Date.now() + 5 * DAY);
  return Trip.create({
    user: owner.id,
    owner: owner.id,
    origin: 'manual',
    title,
    notes: 'private notes',
    destination: {
      name: 'Gdansk',
      country: 'Poland',
      latitude: 54.35,
      longitude: 18.65,
      timezone: 'Europe/Warsaw',
    },
    startDate,
    endDate: new Date(startDate.getTime() + 2 * DAY),
    savedAttractions: attractions.map(place),
    members: [
      { user: owner.id, role: 'owner', addedAt: new Date() },
      ...members.map(([m, role]) => ({ user: m.id, role, addedAt: new Date() })),
    ],
    shareLink: { token: `link-token-${++tripNo}`.padEnd(43, 'x'), createdAt: new Date() },
  });
};

const compare = (user, ids) => user.get(`/api/trips/compare?ids=${ids.map(String).join(',')}`);
const codeOf = (res) => [res.status, res.body.error?.code];
const seed = (xid, stars) =>
  Rating.create(stars.map((rating) => ({ user: new mongoose.Types.ObjectId(), xid, rating })));

describe('GET /trips/compare: who can compare', () => {
  it('guest → 401; unverified, Free and Partner → 403 PLUS_REQUIRED, even with bad ids', async () => {
    const plus = await plusUser();
    const a = await dbTrip(plus);
    const b = await dbTrip(plus);
    assert.equal(
      (await ctx.api(nextIp()).get(`/api/trips/compare?ids=${a._id},${b._id}`)).status,
      401,
    );

    const refused = [
      await newUser({}, { verified: false }),
      await newUser(),
      await newUser({ ...PLUS, accountType: 'partner' }),
    ];
    for (const user of refused) {
      assert.deepEqual(codeOf(await compare(user, [a._id, b._id])), [403, 'PLUS_REQUIRED']);
      assert.deepEqual(codeOf(await user.get('/api/trips/compare?ids=x')), [403, 'PLUS_REQUIRED']);
      assert.deepEqual(codeOf(await user.get('/api/trips/compare')), [403, 'PLUS_REQUIRED']);
    }
  });

  it('Plus that has ended → 403 PLUS_REQUIRED for its own trips', async () => {
    const user = await plusUser();
    const a = await dbTrip(user);
    const b = await dbTrip(user);
    assert.equal((await compare(user, [a._id, b._id])).status, 200);
    await User.updateOne({ _id: user.id }, { $set: ENDED });
    assert.deepEqual(codeOf(await compare(user, [a._id, b._id])), [403, 'PLUS_REQUIRED']);
  });
});

describe('GET /trips/compare: the ids', () => {
  it('fewer than 2, more than 3, duplicates, bad ids or none → 400', async () => {
    const user = await plusUser();
    const [a, b, c, d] = await Promise.all([1, 2, 3, 4].map(() => dbTrip(user)));
    const upper = String(a._id).toUpperCase();
    for (const res of [
      await compare(user, [a._id]),
      await compare(user, [a._id, b._id, c._id, d._id]),
      await compare(user, [a._id, a._id]),
      await compare(user, [a._id, upper]),
      await compare(user, [a._id, 'not-an-id']),
      await compare(user, [a._id, '']),
      await user.get('/api/trips/compare'),
      await user.get(`/api/trips/compare?ids=${a._id}&ids=${b._id}`),
    ]) {
      assert.deepEqual(codeOf(res), [400, 'VALIDATION_ERROR']);
    }
  });

  it('2 and 3 trips, in the order asked', async () => {
    const user = await plusUser();
    const [a, b, c] = await Promise.all(['A', 'B', 'C'].map((title) => dbTrip(user, { title })));
    const two = await compare(user, [b._id, a._id]);
    assert.equal(two.status, 200);
    assert.deepEqual(
      two.body.trips.map((t) => t.title),
      ['B', 'A'],
    );
    const three = await compare(user, [c._id, a._id, b._id]);
    assert.deepEqual(
      three.body.trips.map((t) => t.title),
      ['C', 'A', 'B'],
    );
  });
});

describe('GET /trips/compare: access per trip', () => {
  it('owner, editor and viewer on Plus get their trips, also from a Free owner', async () => {
    const me = await plusUser();
    const freeOwner = await newUser({}, { displayName: 'Ola' });
    const mine = await dbTrip(me, { title: 'Mine' });
    const asEditor = await dbTrip(freeOwner, { members: [[me, 'editor']], title: 'Edit' });
    const asViewer = await dbTrip(freeOwner, { members: [[me, 'viewer']], title: 'View' });

    const res = await compare(me, [mine._id, asEditor._id, asViewer._id]);
    assert.equal(res.status, 200);
    const [own, edit, view] = res.body.trips;
    assert.equal(own.role, 'owner');
    assert.equal('ownerName' in own, false);
    assert.deepEqual([edit.role, edit.ownerName], ['editor', 'Ola']);
    assert.deepEqual([view.role, view.ownerName], ['viewer', 'Ola']);
  });

  it('sends only what the page needs: no members, emails, link or notes', async () => {
    const me = await plusUser();
    const other = await newUser();
    const a = await dbTrip(me, { members: [[other, 'viewer']], attractions: ['N1'] });
    const b = await dbTrip(me);
    const [trip] = (await compare(me, [a._id, b._id])).body.trips;
    assert.deepEqual(Object.keys(trip).sort(), [
      '_id',
      'attractionCount',
      'destination',
      'endDate',
      'ratings',
      'role',
      'startDate',
      'title',
    ]);
    assert.deepEqual(trip.destination, {
      name: 'Gdansk',
      country: 'Poland',
      latitude: 54.35,
      longitude: 18.65,
      timezone: 'Europe/Warsaw',
    });
    assert.doesNotMatch(JSON.stringify(trip), /@example\.com|private notes|link-token/);
  });

  it("someone else's trip and a missing one answer the same, and the rest still compare", async () => {
    const me = await plusUser();
    const stranger = await plusUser();
    const mine = await dbTrip(me);
    const theirs = await dbTrip(stranger);
    const missing = new mongoose.Types.ObjectId();

    const res = await compare(me, [mine._id, theirs._id, missing]);
    assert.equal(res.status, 200);
    const [ok, notMine, gone] = res.body.trips;
    assert.equal(ok._id, String(mine._id));
    assert.deepEqual(notMine, { _id: String(theirs._id), gone: true });
    assert.deepEqual(gone, { _id: String(missing), gone: true });
  });

  it('a member who left is answered like a stranger', async () => {
    const me = await plusUser();
    const owner = await plusUser();
    const mine = await dbTrip(me);
    const shared = await dbTrip(owner, { members: [[me, 'editor']] });
    await Trip.updateOne({ _id: shared._id }, { $pull: { members: { user: me.id } } });
    const [, left] = (await compare(me, [mine._id, shared._id])).body.trips;
    assert.deepEqual(left, { _id: String(shared._id), gone: true });
  });
});

describe('GET /trips/compare: attractions and ratings', () => {
  it('adds up every rating of the saved places, unrounded', async () => {
    const me = await plusUser();
    const rated = await dbTrip(me, { attractions: ['N1', 'N2', 'N3'] });
    const empty = await dbTrip(me);
    await seed('N1', [5, 4]);
    await seed('N2', [3]);
    await seed('OTHER', [1, 1, 1]);

    const [a, b] = (await compare(me, [rated._id, empty._id])).body.trips;
    assert.equal(a.attractionCount, 3);
    assert.deepEqual(a.ratings, { sum: 12, count: 3, ratedPlaces: 2 });
    assert.equal(b.attractionCount, 0);
    assert.deepEqual(b.ratings, { sum: 0, count: 0, ratedPlaces: 0 });
  });

  it('the same place in two trips counts in each', async () => {
    const me = await plusUser();
    const a = await dbTrip(me, { attractions: ['N1'] });
    const b = await dbTrip(me, { attractions: ['N1', 'N2'] });
    await seed('N1', [2, 3]);
    const [ra, rb] = (await compare(me, [a._id, b._id])).body.trips.map((t) => t.ratings);
    assert.deepEqual(ra, { sum: 5, count: 2, ratedPlaces: 1 });
    assert.deepEqual(rb, { sum: 5, count: 2, ratedPlaces: 1 });
  });
});

describe('/me: the comfort range', () => {
  it('is in plan.fixed for every plan', async () => {
    const user = await newUser();
    const me = (await user.get('/api/auth/me')).body;
    assert.deepEqual(me.plan.fixed.compareComfortC, LIMITS.compareComfortC);
    assert.deepEqual(me.plan.limits.compare, null);
  });
});
