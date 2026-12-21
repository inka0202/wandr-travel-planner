import { describe, it, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { startTestApp } from './helpers/testApp.js';

const ctx = await startTestApp();
const { contractTripUser } = await import('../scripts/contract-trip-user.js');

after(() => ctx.stop());

const trips = () => mongoose.connection.collection('trips');
const userIndexes = async () =>
  (await trips().indexes()).map((i) => i.name).filter((n) => n.startsWith('user_1'));

// Trips as production holds them before the contract: user next to owner, plus both indexes.
const seedOld = async (count = 2) => {
  await ctx.clearDb();
  for (let i = 0; i < count; i++) {
    const owner = new mongoose.Types.ObjectId();
    await trips().insertOne({
      user: owner,
      owner,
      members: [{ user: owner, role: 'owner' }],
      destination: { name: 'Warsaw', latitude: 52.23, longitude: 21.01 },
    });
  }
  await trips().createIndex({ user: 1 }, { name: 'user_1' });
  await trips().createIndex({ user: 1, createdAt: -1 }, { name: 'user_1_createdAt_-1' });
};

describe('contract-trip-user', () => {
  beforeEach(() => seedOld());

  it('dry run reports and changes nothing', async () => {
    const r = await contractTripUser();
    assert.equal(r.withoutOwner, 0);
    assert.equal(r.ownerNotUser, 0);
    assert.equal(r.withUser, 2);
    assert.deepEqual(r.indexes.sort(), ['user_1', 'user_1_createdAt_-1']);
    assert.equal(await trips().countDocuments({ user: { $exists: true } }), 2);
    assert.equal((await userIndexes()).length, 2);
  });

  it('--apply removes user and both indexes; a second run changes nothing', async () => {
    const r = await contractTripUser({ mode: 'apply' });
    assert.equal(r.refused, false);
    assert.deepEqual(r.after, { withUser: 0, indexes: [] });
    assert.equal(await trips().countDocuments({ user: { $exists: true } }), 0);
    assert.equal(await trips().countDocuments({ owner: { $exists: true } }), 2);
    assert.deepEqual(await userIndexes(), []);

    const again = await contractTripUser({ mode: 'apply' });
    assert.equal(again.refused, false);
    assert.equal(again.withUser, 0);
    assert.deepEqual(again.after, { withUser: 0, indexes: [] });
  });

  it('--apply refuses when a trip has no owner or owner differs from user', async () => {
    await trips().insertOne({ user: new mongoose.Types.ObjectId(), members: [] });
    const noOwner = await contractTripUser({ mode: 'apply' });
    assert.equal(noOwner.refused, true);
    assert.equal(await trips().countDocuments({ user: { $exists: true } }), 3);

    await seedOld();
    await trips().updateOne({}, { $set: { owner: new mongoose.Types.ObjectId() } });
    const mismatch = await contractTripUser({ mode: 'apply' });
    assert.equal(mismatch.ownerNotUser, 1);
    assert.equal(mismatch.refused, true);
    assert.equal((await userIndexes()).length, 2);
  });

  it('--restore puts user = owner back and rebuilds the indexes', async () => {
    await contractTripUser({ mode: 'apply' });
    const r = await contractTripUser({ mode: 'restore' });
    assert.equal(r.after.withUser, 2);
    assert.deepEqual(r.after.indexes.sort(), ['user_1', 'user_1_createdAt_-1']);
    const sameAsOwner = await trips().countDocuments({ $expr: { $eq: ['$owner', '$user'] } });
    assert.equal(sameAsOwner, 2);
  });
});
