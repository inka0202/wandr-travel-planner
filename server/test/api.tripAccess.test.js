import { describe, it, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Trip from '../src/models/Trip.js';
import User from '../src/models/User.js';
import { startTestApp } from './helpers/testApp.js';

const ctx = await startTestApp();
const { loadTripAccess, loadTripByShareToken } = await import('../src/access/tripAccess.js');

after(() => ctx.stop());
beforeEach(() => ctx.clearDb());

let emailNo = 0;
const newUser = (fields = {}) =>
  User.create({
    email: `access${++emailNo}@example.com`,
    passwordHash: 'x',
    emailVerifiedAt: new Date(),
    ...fields,
  });

let minute = 0;
// Each trip one minute newer than the last, so "oldest" is well defined.
const newTrip = (owner, { origin = 'manual', members = [], shareLink = null } = {}) =>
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
    shareLink,
    createdAt: new Date(Date.UTC(2026, 0, 1, 0, ++minute)),
  });

describe('loadTripAccess', () => {
  it('gives members their role and both plans', async () => {
    const owner = await newUser({ stripe: { status: 'active' } });
    const editor = await newUser();
    const trip = await newTrip(owner, { members: [[editor, 'editor']] });

    const asOwner = await loadTripAccess({ tripId: trip._id, user: owner });
    assert.deepEqual(
      [asOwner.role, asOwner.actorPlan, asOwner.ownerPlan],
      ['owner', 'plus', 'plus'],
    );

    const asEditor = await loadTripAccess({ tripId: trip._id, user: editor });
    assert.deepEqual(
      [asEditor.role, asEditor.actorPlan, asEditor.ownerPlan],
      ['editor', 'free', 'plus'],
    );
    assert.equal(String(asEditor.trip._id), String(trip._id));
  });

  it('a non-member gets nothing, as if the trip did not exist', async () => {
    const owner = await newUser();
    const stranger = await newUser();
    const trip = await newTrip(owner);
    const result = await loadTripAccess({ tripId: trip._id, user: stranger });
    assert.equal(result.role, 'none');
    assert.equal(result.trip, null);
  });
});

describe('ownerTripEditable (Free owner keeps the oldest trips editable)', () => {
  it('2 oldest by hand (copies included) and the oldest AI trip; deleting moves it on', async () => {
    const owner = await newUser();
    const t1 = await newTrip(owner);
    const t2 = await newTrip(owner, { origin: 'copy' });
    const t3 = await newTrip(owner);
    const ai1 = await newTrip(owner, { origin: 'ai' });
    const ai2 = await newTrip(owner, { origin: 'ai' });

    const editable = async (trip) =>
      (await loadTripAccess({ tripId: trip._id, user: owner })).ownerTripEditable();

    assert.deepEqual(await Promise.all([t1, t2, t3, ai1, ai2].map(editable)), [
      true,
      true,
      false,
      true,
      false,
    ]);

    await Trip.deleteOne({ _id: t1._id });
    await Trip.deleteOne({ _id: ai1._id });
    assert.deepEqual(await Promise.all([t2, t3, ai2].map(editable)), [true, true, true]);
  });

  it('every trip of a Plus owner is editable', async () => {
    const owner = await newUser({ stripe: { status: 'active' } });
    const trips = [];
    for (let i = 0; i < 4; i++) trips.push(await newTrip(owner));
    for (const trip of trips) {
      assert.equal(
        await (await loadTripAccess({ tripId: trip._id, user: owner })).ownerTripEditable(),
        true,
      );
    }
  });

  it("an editor's view of frozen depends on the owner's trips, not the editor's", async () => {
    const owner = await newUser();
    const editor = await newUser({ stripe: { status: 'active' } });
    await newTrip(owner);
    await newTrip(owner);
    const third = await newTrip(owner, { members: [[editor, 'editor']] });
    const asEditor = await loadTripAccess({ tripId: third._id, user: editor });
    assert.equal(await asEditor.ownerTripEditable(), false);
  });
});

describe('loadTripByShareToken', () => {
  it('guests and non-members are link visitors; members keep their role', async () => {
    const owner = await newUser();
    const viewer = await newUser();
    const stranger = await newUser();
    await newTrip(owner, {
      members: [[viewer, 'viewer']],
      shareLink: { token: 'tok123', createdAt: new Date() },
    });

    const guest = await loadTripByShareToken({ token: 'tok123', user: null });
    assert.deepEqual([guest.role, guest.actorPlan], ['link', 'guest']);
    assert.equal((await loadTripByShareToken({ token: 'tok123', user: stranger })).role, 'link');
    assert.equal((await loadTripByShareToken({ token: 'tok123', user: viewer })).role, 'viewer');
  });

  it('an unknown or malformed token gives nothing', async () => {
    for (const token of ['nope', '', undefined, { $ne: null }]) {
      const result = await loadTripByShareToken({ token, user: null });
      assert.equal(result.role, 'none');
      assert.equal(result.trip, null);
    }
  });
});
