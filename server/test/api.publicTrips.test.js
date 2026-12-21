import { describe, it, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import Trip from '../src/models/Trip.js';
import User from '../src/models/User.js';
import { BURST } from '../src/config/plans.js';
import { startTestApp, assertNoRealFetch, ipFactory } from './helpers/testApp.js';
import { registerUser } from './helpers/users.js';

const ctx = await startTestApp();
const nextIp = ipFactory(10);

after(() => ctx.stop());
afterEach(() => assertNoRealFetch());

let userNo = 0;
const newUser = async (fields = {}) => {
  const res = await registerUser(ctx.api(nextIp()), { email: `public${++userNo}@example.com` });
  assert.equal(res.status, 201);
  if (Object.keys(fields).length) {
    await User.updateOne({ _id: res.body.user._id }, { $set: fields });
  }
  return { id: res.body.user._id, auth: `Bearer ${res.body.token}` };
};

let tokenNo = 0;
const sharedTrip = async (owner, members = []) => {
  const token = `share-token-${++tokenNo}`;
  const trip = await Trip.create({
    owner: owner.id,
    origin: 'manual',
    title: 'Weekend in Gdansk',
    destination: {
      name: 'Gdansk',
      country: 'Poland',
      latitude: 54.35,
      longitude: 18.65,
      timezone: 'Europe/Warsaw',
      placeId: '3099434',
    },
    startDate: new Date('2027-06-01'),
    endDate: new Date('2027-06-03'),
    notes: 'door code 1234',
    savedAttractions: [{ xid: 'N1', name: 'Crane', latitude: 54.35, longitude: 18.66 }],
    members: [
      { user: owner.id, role: 'owner', addedAt: new Date() },
      ...members.map(([m, role]) => ({ user: m.id, role, addedAt: new Date() })),
    ],
    shareLink: { token, createdAt: new Date() },
  });
  return { token, trip };
};

const view = (token, auth) => {
  const req = ctx.api(nextIp()).get(`/api/public/trips/${token}`);
  return auth ? req.set('Authorization', auth) : req;
};
const copy = (token, auth) => {
  const req = ctx.api(nextIp()).post(`/api/public/trips/${token}/copy`);
  return auth ? req.set('Authorization', auth) : req;
};

describe('GET /api/public/trips/:token', () => {
  it('shows only title, dates, destination and attractions, to anyone', async () => {
    const owner = await newUser();
    const { token } = await sharedTrip(owner);

    for (const auth of [undefined, 'Bearer not.a.jwt', (await newUser()).auth]) {
      const res = await view(token, auth);
      assert.equal(res.status, 200);
      assert.deepEqual(Object.keys(res.body.trip).sort(), [
        'destination',
        'endDate',
        'savedAttractions',
        'startDate',
        'title',
      ]);
      assert.equal(res.body.trip.title, 'Weekend in Gdansk');
      assert.deepEqual(res.body.trip.savedAttractions, [
        { xid: 'N1', name: 'Crane', latitude: 54.35, longitude: 18.66 },
      ]);
      const text = JSON.stringify(res.body);
      for (const hidden of ['door code', owner.id, token, 'members', 'placeId']) {
        assert.ok(!text.includes(hidden), hidden);
      }
    }
  });

  it('404 for an unknown or revoked link', async () => {
    const owner = await newUser();
    const { token, trip } = await sharedTrip(owner);
    await Trip.updateOne({ _id: trip._id }, { $set: { shareLink: null } });
    for (const t of [token, 'no-such-token']) {
      const res = await view(t);
      assert.deepEqual([res.status, res.body.error.code], [404, 'TRIP_NOT_FOUND']);
    }
  });
});

describe('POST /api/public/trips/:token/copy', () => {
  it('a verified user gets their own copy: counted as manual, without the notes', async () => {
    const owner = await newUser();
    const visitor = await newUser();
    const { token, trip } = await sharedTrip(owner);

    const res = await copy(token, visitor.auth);
    assert.equal(res.status, 201);
    for (const key of ['owner', 'shareLink', 'alerts', 'formerMembers']) {
      assert.equal(key in res.body.trip, false, key);
    }
    assert.deepEqual(
      res.body.trip.members.map((m) => [m.userId, m.role]),
      [[visitor.id, 'owner']],
    );
    const saved = await Trip.findById(res.body.trip._id).lean();
    assert.equal(String(saved.owner), visitor.id);
    assert.equal('user' in saved, false);
    assert.equal(saved.origin, 'copy');
    assert.equal(String(saved.copiedFrom), String(trip._id));
    assert.equal(saved.title, 'Weekend in Gdansk');
    assert.equal(saved.savedAttractions.length, 1);
    assert.equal(saved.notes, undefined);
    assert.equal(saved.shareLink, null);
    assert.deepEqual(
      saved.members.map((m) => [String(m.user), m.role]),
      [[visitor.id, 'owner']],
    );
    assert.deepEqual((await User.findById(visitor.id).lean()).ownedTrips, { manual: 1, ai: 0 });
  });

  it('keeps past dates as they are', async () => {
    const visitor = await newUser();
    const { token, trip } = await sharedTrip(await newUser());
    const startDate = new Date('2020-05-01');
    const endDate = new Date('2020-05-04');
    await Trip.updateOne({ _id: trip._id }, { $set: { startDate, endDate } });

    const res = await copy(token, visitor.auth);
    assert.equal(res.status, 201);
    const saved = await Trip.findById(res.body.trip._id).lean();
    assert.deepEqual([saved.startDate, saved.endDate], [startDate, endDate]);
  });

  it('needs a login', async () => {
    const { token } = await sharedTrip(await newUser());
    const res = await copy(token);
    assert.deepEqual([res.status, res.body.error.code], [401, 'NO_TOKEN']);
  });

  it('refuses unverified users, Partners, members and a full manual slot', async () => {
    const owner = await newUser({ 'stripe.status': 'active' });
    const editor = await newUser();
    const { token, trip } = await sharedTrip(owner, [[editor, 'editor']]);
    const cases = [
      [await newUser({ emailVerifiedAt: null }), 'EMAIL_NOT_VERIFIED'],
      [await newUser({ accountType: 'partner' }), 'PARTNER_NO_TRIPS'],
      [editor, 'COPY_NOT_ALLOWED'],
      [await newUser({ ownedTrips: { manual: 2, ai: 0 } }), 'TRIP_LIMIT_MANUAL'],
    ];
    for (const [user, code] of cases) {
      const res = await copy(token, user.auth);
      assert.deepEqual([res.status, res.body.error.code], [403, code]);
    }
    assert.equal(await Trip.countDocuments({ copiedFrom: trip._id }), 0);
  });

  it('404 for an unknown link', async () => {
    const res = await copy('no-such-token', (await newUser()).auth);
    assert.deepEqual([res.status, res.body.error.code], [404, 'TRIP_NOT_FOUND']);
  });
});

describe('public limiter', () => {
  it('has its own counter and blocks after its limit', async () => {
    const api = ctx.api(nextIp());
    for (let i = 0; i < BURST.public.limit; i++) {
      assert.equal((await api.get('/api/public/trips/none')).status, 404);
    }
    const blocked = await api.get('/api/public/trips/none');
    assert.deepEqual([blocked.status, blocked.body.error.code], [429, 'RATE_LIMITED']);
  });
});
