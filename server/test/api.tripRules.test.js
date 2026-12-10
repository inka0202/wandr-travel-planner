import { describe, it, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import Trip from '../src/models/Trip.js';
import User from '../src/models/User.js';
import { startTestApp, assertNoRealFetch, ipFactory } from './helpers/testApp.js';

const ctx = await startTestApp();
const nextIp = ipFactory(9);

after(() => ctx.stop());
afterEach(() => assertNoRealFetch());

const isoDay = (offsetDays) => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offsetDays))
    .toISOString()
    .slice(0, 10);
};

const tripBody = () => ({
  destination: { name: 'Krakow', country: 'Poland', latitude: 50.06, longitude: 19.94 },
  startDate: isoDay(7),
  endDate: isoDay(9),
});

const editBody = (trip, overrides = {}) => ({
  version: trip.version,
  title: trip.title,
  startDate: new Date(trip.startDate).toISOString().slice(0, 10),
  endDate: new Date(trip.endDate).toISOString().slice(0, 10),
  notes: trip.notes ?? '',
  savedAttractions: trip.savedAttractions ?? [],
  ...overrides,
});

let userNo = 0;
const newUser = async (fields = {}) => {
  const ip = nextIp();
  const res = await ctx
    .api(ip)
    .post('/api/auth/register')
    .send({ email: `rules${++userNo}@example.com`, password: 'correct-horse-battery' });
  assert.equal(res.status, 201);
  const id = res.body.user._id;
  if (Object.keys(fields).length) await User.updateOne({ _id: id }, { $set: fields });
  const auth = `Bearer ${res.body.token}`;
  const api = () => ctx.api(ip);
  return {
    id,
    get: (url) => api().get(url).set('Authorization', auth),
    post: (url, body) => api().post(url).set('Authorization', auth).send(body),
    patch: (url, body) => api().patch(url).set('Authorization', auth).send(body),
    delete: (url) => api().delete(url).set('Authorization', auth),
  };
};

const counts = async (id) => (await User.findById(id).lean()).ownedTrips;

let minute = 0;
// A trip written straight to the database, one minute newer than the last.
const dbTrip = async (owner, { origin = 'manual', members = [], startDate } = {}) => {
  const trip = await Trip.create({
    user: owner.id,
    owner: owner.id,
    origin,
    title: 'Seeded',
    destination: { name: 'Gdansk', latitude: 54.35, longitude: 18.65 },
    startDate: startDate ?? new Date(isoDay(5)),
    endDate: new Date((startDate ?? new Date(isoDay(5))).getTime() + 2 * 24 * 60 * 60 * 1000),
    members: [
      { user: owner.id, role: 'owner', addedAt: new Date() },
      ...members.map(([m, role]) => ({ user: m.id, role, addedAt: new Date() })),
    ],
    createdAt: new Date(Date.UTC(2026, 0, 1, 0, ++minute)),
  });
  await User.updateOne(
    { _id: owner.id },
    { $inc: { [`ownedTrips.${origin === 'ai' ? 'ai' : 'manual'}`]: 1 } },
  );
  return trip.toJSON();
};

describe('saving trips within plan limits', () => {
  it('Free: 2 trips by hand, then TRIP_LIMIT_MANUAL with whether the AI slot is free', async () => {
    const user = await newUser();
    for (let i = 0; i < 2; i++)
      assert.equal((await user.post('/api/trips', tripBody())).status, 201);

    let res = await user.post('/api/trips', tripBody());
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'TRIP_LIMIT_MANUAL');
    assert.deepEqual(res.body.error.details, { aiSlotFree: true });

    await dbTrip(user, { origin: 'ai' });
    res = await user.post('/api/trips', tripBody());
    assert.deepEqual(res.body.error.details, { aiSlotFree: false });
    assert.deepEqual(await counts(user.id), { manual: 2, ai: 1 });
  });

  it('Free user over the limit: TRIP_LIMIT_OVER_FREE', async () => {
    const user = await newUser({ ownedTrips: { manual: 4, ai: 0 } });
    const res = await user.post('/api/trips', tripBody());
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'TRIP_LIMIT_OVER_FREE');
    assert.deepEqual(await counts(user.id), { manual: 4, ai: 0 });
  });

  it('Plus: up to 100 in total, then TRIP_LIMIT_PLUS', async () => {
    const user = await newUser({ 'stripe.status': 'active', ownedTrips: { manual: 60, ai: 39 } });
    assert.equal((await user.post('/api/trips', tripBody())).status, 201);
    const res = await user.post('/api/trips', tripBody());
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'TRIP_LIMIT_PLUS');
    assert.deepEqual(await counts(user.id), { manual: 61, ai: 39 });
  });

  it('unverified users and Partners cannot save trips', async () => {
    const unverified = await newUser({ emailVerifiedAt: null });
    const partner = await newUser({ accountType: 'partner' });
    for (const [user, code] of [
      [unverified, 'EMAIL_NOT_VERIFIED'],
      [partner, 'PARTNER_NO_TRIPS'],
    ]) {
      const res = await user.post('/api/trips', tripBody());
      assert.equal(res.status, 403);
      assert.equal(res.body.error.code, code);
      assert.deepEqual(await counts(user.id), { manual: 0, ai: 0 });
    }
  });

  it('two saves at once for the last slot: exactly one succeeds', async () => {
    const user = await newUser({ ownedTrips: { manual: 1, ai: 0 } });
    const results = await Promise.all([
      user.post('/api/trips', tripBody()),
      user.post('/api/trips', tripBody()),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 403]);
    assert.deepEqual(await counts(user.id), { manual: 2, ai: 0 });
  });

  it('deleting a trip frees its slot in the right bucket', async () => {
    const user = await newUser();
    const ai = await dbTrip(user, { origin: 'ai' });
    const manual = (await user.post('/api/trips', tripBody())).body.trip;
    assert.deepEqual(await counts(user.id), { manual: 1, ai: 1 });

    assert.equal((await user.delete(`/api/trips/${ai._id}`)).status, 204);
    assert.deepEqual(await counts(user.id), { manual: 1, ai: 0 });
    assert.equal((await user.delete(`/api/trips/${manual._id}`)).status, 204);
    assert.deepEqual(await counts(user.id), { manual: 0, ai: 0 });
  });
});

describe('who can see, edit and delete', () => {
  it('members see the trip and it is in their list; others get 404', async () => {
    const owner = await newUser();
    const viewer = await newUser();
    const stranger = await newUser();
    const trip = await dbTrip(owner, { members: [[viewer, 'viewer']] });

    assert.equal((await viewer.get(`/api/trips/${trip._id}`)).status, 200);
    const list = (await viewer.get('/api/trips')).body.trips.map((t) => t._id);
    assert.deepEqual(list, [String(trip._id)]);
    const res = await stranger.get(`/api/trips/${trip._id}`);
    assert.deepEqual([res.status, res.body.error.code], [404, 'TRIP_NOT_FOUND']);
  });

  it('editing: editor of a Plus owner yes; viewer, frozen editor and stranger no', async () => {
    const plusOwner = await newUser({ 'stripe.status': 'active' });
    const freeOwner = await newUser();
    const editor = await newUser();
    const viewer = await newUser();
    const stranger = await newUser();
    const plusTrip = await dbTrip(plusOwner, {
      members: [
        [editor, 'editor'],
        [viewer, 'viewer'],
      ],
    });
    const freeTrip = await dbTrip(freeOwner, { members: [[editor, 'editor']] });

    const ok = await editor.patch(
      `/api/trips/${plusTrip._id}`,
      editBody(plusTrip, { title: 'Ours' }),
    );
    assert.deepEqual([ok.status, ok.body.trip.title, ok.body.trip.version], [200, 'Ours', 1]);

    const denials = [
      [viewer, plusTrip, 403, 'TRIP_VIEWER_READ_ONLY'],
      [editor, freeTrip, 403, 'TRIP_FROZEN'],
      [stranger, freeTrip, 404, 'TRIP_NOT_FOUND'],
    ];
    for (const [user, trip, status, code] of denials) {
      const res = await user.patch(`/api/trips/${trip._id}`, editBody(trip));
      assert.deepEqual([res.status, res.body.error.code], [status, code]);
    }
  });

  it('only the owner deletes: members get 403 NOT_TRIP_OWNER', async () => {
    const owner = await newUser({ 'stripe.status': 'active' });
    const editor = await newUser();
    const trip = await dbTrip(owner, { members: [[editor, 'editor']] });
    const res = await editor.delete(`/api/trips/${trip._id}`);
    assert.deepEqual([res.status, res.body.error.code], [403, 'NOT_TRIP_OWNER']);
    assert.ok(await Trip.exists({ _id: trip._id }));
  });
});

describe('editing with version (409)', () => {
  it('the second save with the same version gets 409 and changes nothing', async () => {
    const user = await newUser();
    const trip = (await user.post('/api/trips', tripBody())).body.trip;

    const first = await user.patch(`/api/trips/${trip._id}`, editBody(trip, { notes: 'first' }));
    assert.equal(first.status, 200);
    const second = await user.patch(`/api/trips/${trip._id}`, editBody(trip, { notes: 'second' }));
    assert.deepEqual([second.status, second.body.error.code], [409, 'TRIP_VERSION_CONFLICT']);

    const saved = (await user.get(`/api/trips/${trip._id}`)).body.trip;
    assert.deepEqual([saved.notes, saved.version], ['first', 1]);
  });

  it('a past trip stays editable; only a new start date must not be in the past', async () => {
    const user = await newUser();
    const past = await dbTrip(user, { startDate: new Date(isoDay(-10)) });

    const keep = await user.patch(`/api/trips/${past._id}`, editBody(past, { notes: 'memories' }));
    assert.equal(keep.status, 200);

    const moved = await user.patch(
      `/api/trips/${past._id}`,
      editBody(keep.body.trip, { startDate: isoDay(-5) }),
    );
    assert.deepEqual([moved.status, moved.body.error.code], [400, 'VALIDATION_ERROR']);
  });

  it('ignores fields that are not editable (owner, members, version bump by client)', async () => {
    const user = await newUser();
    const other = await newUser();
    const trip = (await user.post('/api/trips', tripBody())).body.trip;
    const res = await user.patch(
      `/api/trips/${trip._id}`,
      editBody(trip, { owner: other.id, members: [], origin: 'ai', destination: { name: 'X' } }),
    );
    assert.equal(res.status, 200);
    const saved = await Trip.findById(trip._id).lean();
    assert.equal(String(saved.owner), user.id);
    assert.equal(saved.members.length, 1);
    assert.equal(saved.origin, 'manual');
    assert.equal(saved.destination.name, 'Krakow');
  });
});

describe('Free owner over the limit (oldest trips stay editable)', () => {
  it('the newest trip is read-only until an older one is deleted', async () => {
    const user = await newUser();
    const t1 = await dbTrip(user);
    const t2 = await dbTrip(user);
    const t3 = await dbTrip(user);

    assert.equal((await user.patch(`/api/trips/${t2._id}`, editBody(t2))).status, 200);
    const frozen = await user.patch(`/api/trips/${t3._id}`, editBody(t3));
    assert.deepEqual([frozen.status, frozen.body.error.code], [403, 'TRIP_OVER_FREE_LIMIT']);

    assert.equal((await user.delete(`/api/trips/${t1._id}`)).status, 204);
    assert.equal((await user.patch(`/api/trips/${t3._id}`, editBody(t3))).status, 200);
  });
});
