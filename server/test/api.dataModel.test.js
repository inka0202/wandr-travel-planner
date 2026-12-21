import { describe, it, after, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import User from '../src/models/User.js';
import Trip from '../src/models/Trip.js';
import { migrateModel } from '../scripts/migrate-2026-12-model.js';
import { startTestApp, assertNoRealFetch, ipFactory } from './helpers/testApp.js';
import { registerUser } from './helpers/users.js';

const ctx = await startTestApp();
const nextIp = ipFactory(7);

after(() => ctx.stop());
afterEach(() => assertNoRealFetch());

let emailNo = 0;

const register = async ({ verified = true } = {}) => {
  const res = await registerUser(ctx.api(nextIp()), {
    email: `model${++emailNo}@example.com`,
    verified,
  });
  assert.equal(res.status, 201);
  return { token: res.body.token, id: res.body.user._id };
};

const isoDay = (offsetDays) => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offsetDays))
    .toISOString()
    .slice(0, 10);
};

const tripBody = {
  destination: { name: 'Warsaw', country: 'Poland', latitude: 52.23, longitude: 21.01 },
  startDate: isoDay(7),
  endDate: isoDay(9),
};

const ownedTrips = async (id) => (await User.findById(id).lean()).ownedTrips;

describe('User fields', () => {
  it('registration leaves the email unverified, records the terms, hides stripe and tokenVersion', async () => {
    const { id } = await register({ verified: false });
    const user = await User.findById(id);
    assert.equal(user.emailVerifiedAt, null);
    assert.ok(user.termsAcceptedAt instanceof Date);
    assert.equal(user.accountType, 'user');
    assert.equal(user.isAdmin, false);
    assert.deepEqual(user.toObject().ownedTrips, { manual: 0, ai: 0 });

    user.stripe = { customerId: 'cus_1', status: 'active' };
    const json = user.toJSON();
    assert.ok(!('stripe' in json));
    assert.ok(!('tokenVersion' in json));
  });

  it('two users without a Stripe customer are allowed; the same customer twice is not', async () => {
    const a = await register();
    const b = await register();
    await User.updateOne({ _id: a.id }, { $set: { 'stripe.customerId': 'cus_dup' } });
    await assert.rejects(
      User.updateOne({ _id: b.id }, { $set: { 'stripe.customerId': 'cus_dup' } }),
      { code: 11000 },
    );
  });
});

describe('Saving and deleting trips', () => {
  it('a new trip gets owner, members, title, origin and version; counters follow', async () => {
    const { token, id } = await register();
    const api = ctx.api(nextIp());
    const res = await api.post('/api/trips').set('Authorization', `Bearer ${token}`).send(tripBody);
    assert.equal(res.status, 201);

    const trip = await Trip.findById(res.body.trip._id).lean();
    assert.equal(String(trip.owner), id);
    assert.equal('user' in trip, false);
    assert.equal(trip.origin, 'manual');
    assert.equal(trip.title, 'Warsaw');
    assert.equal(trip.version, 0);
    assert.equal(trip.shareLink, null);
    assert.equal(trip.alerts.enabled, false);
    assert.equal(trip.members.length, 1);
    assert.equal(String(trip.members[0].user), id);
    assert.equal(trip.members[0].role, 'owner');
    assert.ok(trip.members[0].seenAt instanceof Date);
    assert.deepEqual(await ownedTrips(id), { manual: 1, ai: 0 });

    const del = await api.delete(`/api/trips/${trip._id}`).set('Authorization', `Bearer ${token}`);
    assert.equal(del.status, 204);
    assert.deepEqual(await ownedTrips(id), { manual: 0, ai: 0 });
  });

  it('client-sent owner, members and version are ignored', async () => {
    const { token, id } = await register();
    const other = new mongoose.Types.ObjectId();
    const res = await ctx
      .api(nextIp())
      .post('/api/trips')
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...tripBody,
        owner: other,
        version: 7,
        members: [{ user: other, role: 'owner' }],
      });
    assert.equal(res.status, 201);
    const trip = await Trip.findById(res.body.trip._id).lean();
    assert.equal(String(trip.owner), id);
    assert.equal(trip.origin, 'manual');
    assert.equal(trip.version, 0);
    assert.deepEqual(
      trip.members.map((m) => String(m.user)),
      [id],
    );
  });

  it('deleting never makes a counter negative (user not migrated yet)', async () => {
    const { token, id } = await register();
    const api = ctx.api(nextIp());
    const res = await api.post('/api/trips').set('Authorization', `Bearer ${token}`).send(tripBody);
    await User.updateOne({ _id: id }, { $set: { 'ownedTrips.manual': 0 } });
    await api.delete(`/api/trips/${res.body.trip._id}`).set('Authorization', `Bearer ${token}`);
    assert.deepEqual(await ownedTrips(id), { manual: 0, ai: 0 });
  });

  it('share link tokens are unique, but any number of trips can have none', async () => {
    const owner = new mongoose.Types.ObjectId();
    const base = { ...tripBody, owner };
    await Trip.create([base, base]);
    const createdAt = new Date();
    await Trip.create({ ...base, shareLink: { token: 'tok', createdAt } });
    await assert.rejects(Trip.create({ ...base, shareLink: { token: 'tok', createdAt } }), {
      code: 11000,
    });
  });

  it('an old trip that still stores user loads, edits and deletes; user is never sent', async () => {
    const { token, id } = await register();
    const api = ctx.api(nextIp());
    const auth = `Bearer ${token}`;
    const created = await api.post('/api/trips').set('Authorization', auth).send(tripBody);
    const tripId = created.body.trip._id;
    // As on production between the code release and the contract script.
    await mongoose.connection
      .collection('trips')
      .updateOne(
        { _id: new mongoose.Types.ObjectId(tripId) },
        { $set: { user: new mongoose.Types.ObjectId(id) } },
      );

    const list = await api.get('/api/trips').set('Authorization', auth);
    assert.equal(list.status, 200);
    assert.equal('user' in list.body.trips[0], false);
    const one = await api.get(`/api/trips/${tripId}`).set('Authorization', auth);
    assert.equal(one.status, 200);
    assert.equal('user' in one.body.trip, false);

    const { trip } = one.body;
    const edit = await api.patch(`/api/trips/${tripId}`).set('Authorization', auth).send({
      version: trip.version,
      title: 'Renamed',
      startDate: tripBody.startDate,
      endDate: tripBody.endDate,
      notes: '',
      savedAttractions: [],
    });
    assert.equal(edit.status, 200);
    assert.equal(edit.body.trip.title, 'Renamed');
    assert.equal('user' in edit.body.trip, false);

    const del = await api.delete(`/api/trips/${tripId}`).set('Authorization', auth);
    assert.equal(del.status, 204);
    assert.deepEqual(await ownedTrips(id), { manual: 0, ai: 0 });
  });
});

describe('migrate-2026-12-model', () => {
  const users = () => mongoose.connection.collection('users');
  const trips = () => mongoose.connection.collection('trips');
  const createdAt = new Date('2026-06-01T10:00:00Z');
  let legacyUser;

  // Documents shaped like the MVP data: none of the new fields.
  beforeEach(async () => {
    await ctx.clearDb();
    legacyUser = (
      await users().insertOne({
        email: 'legacy@example.com',
        passwordHash: 'x',
        createdAt,
        updatedAt: createdAt,
      })
    ).insertedId;
    await users().insertOne({ email: 'notrips@example.com', passwordHash: 'x', createdAt });
    const legacyTrip = {
      user: legacyUser,
      destination: { name: 'K'.repeat(100), latitude: 1, longitude: 2 },
      startDate: createdAt,
      endDate: createdAt,
      savedAttractions: [],
      createdAt,
      updatedAt: createdAt,
    };
    await trips().insertMany([{ ...legacyTrip }, { ...legacyTrip }]);
    // Already has the new fields: the migration must skip it and count it in the ai bucket.
    await trips().insertOne({ ...legacyTrip, owner: legacyUser, origin: 'ai', members: [] });
  });

  it('dry run reports and changes nothing', async () => {
    const before = await trips().find().toArray();
    const report = await migrateModel();
    assert.deepEqual(report, {
      tripsToBackfill: 2,
      usersToBackfill: 2,
      usersWithoutTokenVersion: 2,
      usersWithoutDeletingAt: 2,
      ownedTripsToRecount: 2,
      tripsPerUser: { 3: 1 },
    });
    assert.deepEqual(await trips().find().toArray(), before);
    assert.equal(await users().countDocuments({ accountType: { $exists: true } }), 0);
  });

  it('--apply backfills users and trips, and counts owned trips', async () => {
    await migrateModel({ apply: true });

    const user = await users().findOne({ _id: legacyUser });
    assert.equal(user.accountType, 'user');
    assert.deepEqual(user.emailVerifiedAt, createdAt);
    assert.equal(user.isAdmin, false);
    assert.equal(user.termsAcceptedAt, null);
    assert.equal(user.tokenVersion, 0);
    assert.equal(user.deletingAt, null);
    assert.deepEqual(user.ownedTrips, { manual: 2, ai: 1 });
    assert.deepEqual((await users().findOne({ email: 'notrips@example.com' })).ownedTrips, {
      manual: 0,
      ai: 0,
    });

    const backfilled = await trips().find({ origin: 'manual' }).toArray();
    assert.equal(backfilled.length, 2);
    for (const trip of backfilled) {
      assert.deepEqual(trip.owner, legacyUser);
      assert.equal(trip.title, 'K'.repeat(100));
      assert.equal(trip.version, 0);
      assert.equal(trip.shareLink, null);
      assert.deepEqual(trip.alerts, { enabled: false });
      assert.deepEqual(trip.members, [
        {
          user: legacyUser,
          role: 'owner',
          addedAt: createdAt,
          seenAt: createdAt,
          lastReadId: null,
          folder: null,
        },
      ]);
    }
    assert.deepEqual((await trips().findOne({ origin: 'ai' })).members, []);

    const doc = await Trip.findById(backfilled[0]._id);
    assert.equal(doc.validateSync(), undefined);
  });

  it('a second run changes nothing; a wrong counter is recounted', async () => {
    await migrateModel({ apply: true });
    const again = await migrateModel({ apply: true });
    assert.deepEqual(
      [again.tripsToBackfill, again.usersToBackfill, again.ownedTripsToRecount],
      [0, 0, 0],
    );

    await users().updateOne({ _id: legacyUser }, { $set: { 'ownedTrips.manual': 9 } });
    assert.equal((await migrateModel({ apply: true })).ownedTripsToRecount, 1);
    assert.deepEqual((await users().findOne({ _id: legacyUser })).ownedTrips, {
      manual: 2,
      ai: 1,
    });
  });
});
