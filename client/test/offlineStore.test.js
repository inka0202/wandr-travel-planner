import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  dropTrip,
  keepList,
  keepTrip,
  memoryStore,
  readList,
  readTrip,
  savedTripIds,
  sessionFor,
  sessionFromMe,
  tripCopy,
  userIdFromToken,
} from '../src/lib/offlineStore.js';

const view = (id, extra = {}) => ({
  trip: {
    _id: id,
    title: `Trip ${id}`,
    version: 3,
    link: { token: 'secret-link', createdAt: '2026-12-01' },
    members: [
      { userId: 'u1', name: 'Ann', role: 'owner', email: 'ann@example.com' },
      { userId: 'u2', name: 'Bob', role: 'editor', email: 'bob@example.com' },
    ],
    savedAttractions: [{ xid: 'A' }, { xid: 'B' }],
    ...extra,
  },
  access: { role: 'owner', canEdit: true },
  chat: { unread: 2, lastReadId: 'm1' },
  ai: { canSend: true },
});

const token = (sub) => `h.${btoa(JSON.stringify({ sub, tv: 0 })).replace(/=+$/, '')}.sig`;

describe('tripCopy', () => {
  it('keeps the trip details and drops emails, the link, chat and AI', () => {
    const copy = tripCopy(view('t1'));
    assert.deepEqual(Object.keys(copy).sort(), ['access', 'trip']);
    assert.equal(copy.trip.link, undefined);
    assert.ok(copy.trip.members.every((m) => !('email' in m)));
    assert.deepEqual(
      copy.trip.members.map((m) => m.name),
      ['Ann', 'Bob'],
    );
    assert.deepEqual(copy.trip.savedAttractions, [{ xid: 'A' }, { xid: 'B' }]);
    assert.equal(copy.trip.version, 3);
    assert.ok(!JSON.stringify(copy).includes('@example.com'));
  });
});

describe('offline trips', () => {
  it('keeps a copy and reads it back for the same user only', async () => {
    const store = memoryStore();
    await keepTrip(store, 'u1', view('t1'), { max: 10, now: 1000 });
    const copy = await readTrip(store, 'u1', 't1', 2000);
    assert.equal(copy.trip.title, 'Trip t1');
    assert.equal(copy.savedAt, 1000);
    assert.equal(await readTrip(store, 'u2', 't1'), null);
    assert.deepEqual([...(await savedTripIds(store, 'u2'))], []);
  });

  it('a fresh load replaces the copy', async () => {
    const store = memoryStore();
    await keepTrip(store, 'u1', view('t1'), { max: 10, now: 1000 });
    await keepTrip(store, 'u1', view('t1', { title: 'Renamed' }), { max: 10, now: 3000 });
    const copy = await readTrip(store, 'u1', 't1');
    assert.equal(copy.trip.title, 'Renamed');
    assert.equal(copy.savedAt, 3000);
  });

  it('the 11th trip drops the least recently opened', async () => {
    const store = memoryStore();
    for (let n = 1; n <= 10; n += 1) {
      await keepTrip(store, 'u1', view(`t${n}`), { max: 10, now: n });
    }
    // Opening t1 again makes t2 the least recently opened.
    await readTrip(store, 'u1', 't1', 20);
    await keepTrip(store, 'u1', view('t11'), { max: 10, now: 30 });
    const ids = await savedTripIds(store, 'u1');
    assert.equal(ids.size, 10);
    assert.ok(ids.has('t1'));
    assert.ok(!ids.has('t2'));
    assert.ok(ids.has('t11'));
  });

  it("the limit counts each user's copies on their own", async () => {
    const store = memoryStore();
    await keepTrip(store, 'u2', view('other'), { max: 1, now: 1 });
    await keepTrip(store, 'u1', view('t1'), { max: 1, now: 2 });
    assert.ok((await savedTripIds(store, 'u2')).has('other'));
    assert.ok((await savedTripIds(store, 'u1')).has('t1'));
  });

  it('dropTrip deletes the copy (404 after deletion or lost access)', async () => {
    const store = memoryStore();
    await keepTrip(store, 'u1', view('t1'), { max: 10 });
    await dropTrip(store, 'u1', 't1');
    assert.equal(await readTrip(store, 'u1', 't1'), null);
  });

  it('lists are kept per user with the time they were loaded', async () => {
    const store = memoryStore();
    await keepList(store, 'u1', 'trips', [{ _id: 't1' }], 5000);
    assert.deepEqual(await readList(store, 'u1', 'trips'), {
      items: [{ _id: 't1' }],
      savedAt: 5000,
    });
    assert.equal(await readList(store, 'u2', 'trips'), null);
  });
});

describe('offline session', () => {
  const me = {
    user: {
      _id: 'u1',
      email: 'ann@example.com',
      displayName: 'Ann',
      emailVerified: true,
      accountType: 'user',
      isAdmin: false,
    },
    plan: { key: 'plus', limits: { folders: true }, fixed: { offlineTrips: 10 } },
    usage: { searchesToday: 3 },
    billing: { interval: 'month' },
    trips: { hasFolders: true },
  };

  it('keeps only the ID, name, verified flag, account type and the plan', () => {
    const session = sessionFromMe(me, 42);
    assert.deepEqual(session, {
      userId: 'u1',
      user: { _id: 'u1', displayName: 'Ann', emailVerified: true, accountType: 'user' },
      plan: me.plan,
      savedAt: 42,
    });
    assert.ok(!JSON.stringify(session).includes('@'));
  });

  it("is used only with the same account's token", () => {
    const session = sessionFromMe(me);
    assert.equal(userIdFromToken(token('u1')), 'u1');
    assert.equal(sessionFor(session, token('u1')), session);
    assert.equal(sessionFor(session, token('u2')), null);
    assert.equal(sessionFor(session, null), null);
    assert.equal(sessionFor(session, 'not-a-jwt'), null);
    assert.equal(sessionFor(null, token('u1')), null);
  });
});
