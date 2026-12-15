import { describe, it, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import Trip from '../src/models/Trip.js';
import User from '../src/models/User.js';
import { LIMITS } from '../src/config/plans.js';
import { startTestApp, assertNoRealFetch, ipFactory } from './helpers/testApp.js';
import { registerUser } from './helpers/users.js';

const ctx = await startTestApp();
const nextIp = ipFactory(19);

after(() => ctx.stop());
afterEach(() => {
  mock.restoreAll();
  assertNoRealFetch();
});

const DAY = 24 * 60 * 60 * 1000;
const isoDay = (offsetDays) => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offsetDays))
    .toISOString()
    .slice(0, 10);
};

const place = (i) => ({ xid: `N${i}`, name: `Place ${i}`, latitude: 50, longitude: 19 });

let userNo = 0;
const newUser = async (fields = {}) => {
  const ip = nextIp();
  const res = await registerUser(ctx.api(ip), { email: `editing${++userNo}@example.com` });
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
const plusUser = () => newUser({ 'stripe.status': 'active' });

let minute = 0;
const dbTrip = async (owner, { members = [], start = isoDay(5) } = {}) => {
  const startDate = new Date(start);
  const trip = await Trip.create({
    user: owner.id,
    owner: owner.id,
    origin: 'manual',
    title: 'Seeded',
    destination: { name: 'Gdansk', latitude: 54.35, longitude: 18.65 },
    startDate,
    endDate: new Date(startDate.getTime() + 2 * DAY),
    members: [
      { user: owner.id, role: 'owner', addedAt: new Date() },
      ...members.map(([m, role]) => ({ user: m.id, role, addedAt: new Date() })),
    ],
    createdAt: new Date(Date.UTC(2026, 0, 1, 0, ++minute)),
  });
  await User.updateOne({ _id: owner.id }, { $inc: { 'ownedTrips.manual': 1 } });
  return trip.toJSON();
};

const editBody = (trip, overrides = {}) => ({
  version: trip.version,
  title: trip.title,
  startDate: new Date(trip.startDate).toISOString().slice(0, 10),
  endDate: new Date(trip.endDate).toISOString().slice(0, 10),
  notes: trip.notes ?? '',
  savedAttractions: trip.savedAttractions ?? [],
  ...overrides,
});

describe('GET /trips/:id access', () => {
  it('owner: can edit and delete', async () => {
    const owner = await newUser();
    const trip = await dbTrip(owner);
    const res = await owner.get(`/api/trips/${trip._id}`);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.access, {
      role: 'owner',
      canEdit: true,
      editDeniedCode: null,
      canDelete: true,
      canShare: false,
      shareDeniedCode: 'PLUS_REQUIRED',
      canLeave: false,
    });
  });

  it("editor of a Plus owner's trip: can edit, can't delete", async () => {
    const owner = await plusUser();
    const editor = await newUser();
    const trip = await dbTrip(owner, { members: [[editor, 'editor']] });
    const { access } = (await editor.get(`/api/trips/${trip._id}`)).body;
    assert.deepEqual(access, {
      role: 'editor',
      canEdit: true,
      editDeniedCode: null,
      canDelete: false,
      canShare: false,
      shareDeniedCode: null,
      canLeave: true,
    });
  });

  it('viewer: read only', async () => {
    const owner = await plusUser();
    const viewer = await newUser();
    const trip = await dbTrip(owner, { members: [[viewer, 'viewer']] });
    const { access } = (await viewer.get(`/api/trips/${trip._id}`)).body;
    assert.equal(access.canEdit, false);
    assert.equal(access.editDeniedCode, 'TRIP_VIEWER_READ_ONLY');
    assert.equal(access.canDelete, false);
  });

  it("editor of a Free owner's trip: frozen", async () => {
    const owner = await newUser();
    const editor = await newUser();
    const trip = await dbTrip(owner, { members: [[editor, 'editor']] });
    const { access } = (await editor.get(`/api/trips/${trip._id}`)).body;
    assert.equal(access.canEdit, false);
    assert.equal(access.editDeniedCode, 'TRIP_FROZEN');
  });

  it('owner over the Free limit: read only but deletable, editable again after a deletion', async () => {
    const owner = await newUser();
    const oldest = await dbTrip(owner);
    await dbTrip(owner);
    const third = await dbTrip(owner);
    const before = (await owner.get(`/api/trips/${third._id}`)).body.access;
    assert.equal(before.canEdit, false);
    assert.equal(before.editDeniedCode, 'TRIP_OVER_FREE_LIMIT');
    assert.equal(before.canDelete, true);

    assert.equal((await owner.delete(`/api/trips/${oldest._id}`)).status, 204);
    assert.equal((await owner.get(`/api/trips/${third._id}`)).body.access.canEdit, true);
  });

  it('a non-member gets 404, and opening a trip never calls a provider', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async () => new Response('{}'));
    const owner = await newUser();
    const stranger = await newUser();
    const trip = await dbTrip(owner);
    assert.equal((await stranger.get(`/api/trips/${trip._id}`)).status, 404);
    assert.equal((await owner.get(`/api/trips/${trip._id}`)).status, 200);
    assert.equal(fetchMock.mock.callCount(), 0);
  });
});

describe('GET /trips role', () => {
  it("each trip carries the caller's role", async () => {
    const owner = await plusUser();
    const editor = await newUser();
    const trip = await dbTrip(owner, { members: [[editor, 'editor']] });
    const mine = (await owner.get('/api/trips')).body.trips.find((t) => t._id === String(trip._id));
    const theirs = (await editor.get('/api/trips')).body.trips.find(
      (t) => t._id === String(trip._id),
    );
    assert.equal(mine.role, 'owner');
    assert.equal(theirs.role, 'editor');
  });
});

describe('PATCH /trips/:id validation', () => {
  const rejects = async (owner, trip, overrides) => {
    const res = await owner.patch(`/api/trips/${trip._id}`, editBody(trip, overrides));
    assert.equal(res.status, 400, JSON.stringify(overrides).slice(0, 80));
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  };

  it('title: required, not only spaces, at most the limit', async () => {
    const owner = await newUser();
    const trip = await dbTrip(owner);
    await rejects(owner, trip, { title: '' });
    await rejects(owner, trip, { title: '   ' });
    await rejects(owner, trip, { title: 'x'.repeat(LIMITS.tripTitleMaxChars + 1) });
    const ok = await owner.patch(
      `/api/trips/${trip._id}`,
      editBody(trip, { title: 'x'.repeat(LIMITS.tripTitleMaxChars) }),
    );
    assert.equal(ok.status, 200);
  });

  it('notes: at most the limit after trimming, saved trimmed', async () => {
    const owner = await newUser();
    const trip = await dbTrip(owner);
    await rejects(owner, trip, { notes: 'x'.repeat(LIMITS.tripNotesMaxChars + 1) });
    const notes = `  ${'x'.repeat(LIMITS.tripNotesMaxChars)}  `;
    const res = await owner.patch(`/api/trips/${trip._id}`, editBody(trip, { notes }));
    assert.equal(res.status, 200);
    assert.equal(res.body.trip.notes, notes.trim());
  });

  it('dates: end before start, too long, too far ahead, start moved into the past', async () => {
    const owner = await newUser();
    const trip = await dbTrip(owner);
    await rejects(owner, trip, { startDate: isoDay(10), endDate: isoDay(9) });
    await rejects(owner, trip, { startDate: isoDay(10), endDate: isoDay(10 + LIMITS.tripMaxDays) });
    await rejects(owner, trip, { startDate: isoDay(366 * 3), endDate: isoDay(366 * 3 + 1) });
    await rejects(owner, trip, { startDate: isoDay(-5), endDate: isoDay(-3) });
    const longest = await owner.patch(
      `/api/trips/${trip._id}`,
      editBody(trip, { startDate: isoDay(10), endDate: isoDay(10 + LIMITS.tripMaxDays - 1) }),
    );
    assert.equal(longest.status, 200);
  });

  it('a past trip saves when only the notes change', async () => {
    const owner = await newUser();
    const trip = await dbTrip(owner, { start: isoDay(-20) });
    const res = await owner.patch(`/api/trips/${trip._id}`, editBody(trip, { notes: 'memories' }));
    assert.equal(res.status, 200);
  });

  it('attractions: at most the limit, each once', async () => {
    const owner = await newUser();
    const trip = await dbTrip(owner);
    const tooMany = Array.from({ length: LIMITS.attractionsPerTrip + 1 }, (_, i) => place(i));
    await rejects(owner, trip, { savedAttractions: tooMany });
    await rejects(owner, trip, { savedAttractions: [place(1), place(2), place(1)] });
    await rejects(owner, trip, { savedAttractions: [place(1), { ...place(1), xid: ' N1 ' }] });

    const ordered = [place(3), place(1), place(2)];
    const res = await owner.patch(
      `/api/trips/${trip._id}`,
      editBody(trip, { savedAttractions: ordered }),
    );
    assert.equal(res.status, 200);
    assert.deepEqual(
      res.body.trip.savedAttractions.map((a) => a.xid),
      ['N3', 'N1', 'N2'],
    );
  });
});

describe('POST /trips', () => {
  it('rejects the same attraction twice', async () => {
    const owner = await newUser();
    const res = await owner.post('/api/trips', {
      destination: { name: 'Krakow', latitude: 50.06, longitude: 19.94 },
      startDate: isoDay(7),
      endDate: isoDay(9),
      savedAttractions: [place(1), place(1)],
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  });
});

describe('/me fixed limits', () => {
  it('sends the trip limits the edit form needs', async () => {
    const user = await newUser();
    const { fixed } = (await user.get('/api/auth/me')).body.plan;
    assert.equal(fixed.tripTitleMaxChars, LIMITS.tripTitleMaxChars);
    assert.equal(fixed.tripNotesMaxChars, LIMITS.tripNotesMaxChars);
    assert.equal(fixed.tripMaxDays, LIMITS.tripMaxDays);
    assert.equal(fixed.tripMaxYearsAhead, LIMITS.tripMaxYearsAhead);
    assert.equal(fixed.attractionsPerTrip, LIMITS.attractionsPerTrip);
  });
});
