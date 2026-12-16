import { describe, it, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import Trip from '../src/models/Trip.js';
import User from '../src/models/User.js';
import Folder from '../src/models/Folder.js';
import { LIMITS } from '../src/config/plans.js';
import { startTestApp, assertNoRealFetch, ipFactory } from './helpers/testApp.js';
import { registerUser, brevoAccepted } from './helpers/users.js';

const ctx = await startTestApp();
const nextIp = ipFactory(27);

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
const newUser = async (fields = {}, { verified = true } = {}) => {
  const n = ++userNo;
  const ip = nextIp();
  const res = await registerUser(ctx.api(ip), { email: `folders${n}@example.com`, verified });
  assert.equal(res.status, 201);
  const id = res.body.user._id;
  if (Object.keys(fields).length) await User.updateOne({ _id: id }, { $set: fields });
  const auth = `Bearer ${res.body.token}`;
  const api = () => ctx.api(ip);
  return {
    id,
    email: res.body.user.email,
    get: (url) => api().get(url).set('Authorization', auth),
    post: (url, body) => api().post(url).set('Authorization', auth).send(body),
    patch: (url, body) => api().patch(url).set('Authorization', auth).send(body),
    delete: (url) => api().delete(url).set('Authorization', auth),
  };
};
const plusUser = () => newUser(PLUS);

const dbTrip = async (owner, { members = [] } = {}) => {
  const startDate = new Date(Date.now() + 5 * DAY);
  const trip = await Trip.create({
    user: owner.id,
    owner: owner.id,
    origin: 'manual',
    title: 'Trip',
    destination: { name: 'Gdansk', latitude: 54.35, longitude: 18.65 },
    startDate,
    endDate: new Date(startDate.getTime() + 2 * DAY),
    members: [
      { user: owner.id, role: 'owner', addedAt: new Date(), seenAt: new Date() },
      ...members.map(([m, role]) => ({ user: m.id, role, addedAt: new Date() })),
    ],
  });
  await User.updateOne({ _id: owner.id }, { $inc: { 'ownedTrips.manual': 1 } });
  return trip;
};

const codeOf = (res) => [res.status, res.body.error?.code];
const create = (user, name) => user.post('/api/folders', { name });
const file = (user, trip, folderId) =>
  user.patch(`/api/trips/${trip._id}/folder`, { folderId: folderId ?? null });
const folderIdIn = async (user, trip) =>
  (await user.get('/api/trips')).body.trips.find((t) => t._id === String(trip._id))?.folderId;
const memberFolder = async (trip, user) =>
  (await Trip.findById(trip._id).lean()).members.find((m) => String(m.user) === user.id)?.folder ??
  null;

describe('folder routes: who can use them', () => {
  it('guest → 401; unverified, Free and Partner → 403 PLUS_REQUIRED; nothing saved', async () => {
    assert.equal((await ctx.api(nextIp()).get('/api/folders')).status, 401);
    const refused = [
      await newUser({}, { verified: false }),
      await newUser(),
      await newUser({ ...PLUS, accountType: 'partner' }),
    ];
    for (const user of refused) {
      const someId = new mongoose.Types.ObjectId();
      for (const res of [
        await user.get('/api/folders'),
        await create(user, 'Summer'),
        await user.patch(`/api/folders/${someId}`, { name: 'x' }),
        await user.delete(`/api/folders/${someId}`),
      ]) {
        assert.deepEqual(codeOf(res), [403, 'PLUS_REQUIRED']);
      }
    }
    assert.equal(await Folder.countDocuments(), 0);
  });

  it('Plus creates, lists, renames and deletes', async () => {
    const user = await plusUser();
    const created = await create(user, '  Summer 2027  ');
    assert.equal(created.status, 201);
    assert.equal(created.body.folder.name, 'Summer 2027');
    const id = created.body.folder._id;

    assert.deepEqual((await user.get('/api/folders')).body.folders, [
      { _id: id, name: 'Summer 2027' },
    ]);

    const renamed = await user.patch(`/api/folders/${id}`, { name: 'Weekend ideas' });
    assert.equal(renamed.status, 200);
    assert.equal(renamed.body.folder.name, 'Weekend ideas');

    const deleted = await user.delete(`/api/folders/${id}`);
    assert.equal(deleted.status, 200);
    assert.deepEqual((await user.get('/api/folders')).body.folders, []);
  });

  it('has no limit on the number of folders', async () => {
    const user = await plusUser();
    for (let i = 0; i < 30; i++) assert.equal((await create(user, `Folder ${i}`)).status, 201);
    assert.equal((await user.get('/api/folders')).body.folders.length, 30);
  });

  it("only the user's own folders are listed; another user's ID is 404", async () => {
    const [a, b] = [await plusUser(), await plusUser()];
    const theirs = (await create(a, 'Mine')).body.folder._id;
    await create(b, 'Other');
    assert.deepEqual(
      (await b.get('/api/folders')).body.folders.map((f) => f.name),
      ['Other'],
    );
    assert.deepEqual(codeOf(await b.patch(`/api/folders/${theirs}`, { name: 'x' })), [
      404,
      'FOLDER_NOT_FOUND',
    ]);
    assert.deepEqual(codeOf(await b.delete(`/api/folders/${theirs}`)), [404, 'FOLDER_NOT_FOUND']);
    assert.equal((await Folder.findById(theirs).lean()).name, 'Mine');
  });

  it('a malformed folder ID is a validation error', async () => {
    const user = await plusUser();
    assert.deepEqual(codeOf(await user.patch('/api/folders/nope', { name: 'x' })), [
      400,
      'VALIDATION_ERROR',
    ]);
  });
});

describe('folder names', () => {
  it('empty, spaces only, too long, reserved → own codes; nothing saved', async () => {
    const user = await plusUser();
    for (const [name, code] of [
      ['', 'FOLDER_NAME_EMPTY'],
      ['   ', 'FOLDER_NAME_EMPTY'],
      ['x'.repeat(LIMITS.folderNameMaxChars + 1), 'FOLDER_NAME_TOO_LONG'],
      ['Unsorted', 'FOLDER_NAME_RESERVED'],
      [' UNSORTED ', 'FOLDER_NAME_RESERVED'],
      ['unsorted', 'FOLDER_NAME_RESERVED'],
    ]) {
      assert.deepEqual(codeOf(await create(user, name)), [400, code], name);
    }
    for (const name of [undefined, 42, ['a']]) {
      assert.deepEqual(codeOf(await create(user, name)), [400, 'VALIDATION_ERROR']);
    }
    assert.equal(await Folder.countDocuments(), 0);
  });

  it('the limit itself, emoji and non-Latin letters are allowed', async () => {
    const user = await plusUser();
    for (const name of ['x'.repeat(LIMITS.folderNameMaxChars), 'Łódź 🌊', 'Unsorted trips']) {
      assert.equal((await create(user, name)).status, 201, name);
    }
  });

  it('an exact duplicate (also with spaces around it) → 409; another case is allowed', async () => {
    const user = await plusUser();
    await create(user, 'Summer 2027');
    assert.deepEqual(codeOf(await create(user, 'Summer 2027')), [409, 'FOLDER_NAME_TAKEN']);
    assert.deepEqual(codeOf(await create(user, ' Summer 2027 ')), [409, 'FOLDER_NAME_TAKEN']);
    assert.equal((await create(user, 'summer 2027')).status, 201);
  });

  it("another user's name doesn't count", async () => {
    const [a, b] = [await plusUser(), await plusUser()];
    await create(a, 'Summer');
    assert.equal((await create(b, 'Summer')).status, 201);
  });

  it('rename: same rules; changing only the case of its own name is allowed', async () => {
    const user = await plusUser();
    const id = (await create(user, 'Summer')).body.folder._id;
    await create(user, 'Winter');
    const rename = (name) => user.patch(`/api/folders/${id}`, { name });

    assert.deepEqual(codeOf(await rename('Winter')), [409, 'FOLDER_NAME_TAKEN']);
    assert.deepEqual(codeOf(await rename(' ')), [400, 'FOLDER_NAME_EMPTY']);
    assert.deepEqual(codeOf(await rename('unSorted')), [400, 'FOLDER_NAME_RESERVED']);
    assert.equal((await rename('SUMMER')).body.folder.name, 'SUMMER');
    assert.equal((await rename('SUMMER')).status, 200);
  });

  it('parallel creates of the same name: one succeeds, the other is 409', async () => {
    const user = await plusUser();
    const results = await Promise.all([create(user, 'Summer'), create(user, 'Summer')]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
    assert.equal(await Folder.countDocuments({ user: user.id }), 1);
  });
});

describe('PATCH /trips/:id/folder', () => {
  it('files own and shared trips, moves between folders and back to Unsorted', async () => {
    const owner = await newUser();
    const user = await plusUser();
    const own = await dbTrip(user);
    const shared = await dbTrip(owner, { members: [[user, 'viewer']] });
    const summer = (await create(user, 'Summer')).body.folder._id;
    const winter = (await create(user, 'Winter')).body.folder._id;

    const res = await file(user, own, summer);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { folderId: summer });
    assert.equal((await file(user, shared, summer)).status, 200);
    assert.equal(await folderIdIn(user, own), summer);
    assert.equal(await folderIdIn(user, shared), summer);

    // At most one folder: moving takes it out of the old one.
    await file(user, own, winter);
    assert.equal(await folderIdIn(user, own), winter);

    await file(user, own, null);
    assert.equal(await folderIdIn(user, own), null);
  });

  it("doesn't change the trip's version", async () => {
    const user = await plusUser();
    const trip = await dbTrip(user);
    const folder = (await create(user, 'Summer')).body.folder._id;
    const before = (await Trip.findById(trip._id).lean()).version;
    await file(user, trip, folder);
    assert.equal((await Trip.findById(trip._id).lean()).version, before);
  });

  it('a frozen trip (owner on Free) can still be filed by a Plus member', async () => {
    const owner = await newUser(ENDED);
    const user = await plusUser();
    const trip = await dbTrip(owner, { members: [[user, 'editor']] });
    const folder = (await create(user, 'Summer')).body.folder._id;
    assert.equal((await file(user, trip, folder)).status, 200);
  });

  it("another user's folder, a gone folder or a trip the caller isn't in → 404", async () => {
    const [a, b] = [await plusUser(), await plusUser()];
    const trip = await dbTrip(a);
    const theirs = (await create(b, 'Theirs')).body.folder._id;
    assert.deepEqual(codeOf(await file(a, trip, theirs)), [404, 'FOLDER_NOT_FOUND']);
    assert.deepEqual(codeOf(await file(a, trip, String(new mongoose.Types.ObjectId()))), [
      404,
      'FOLDER_NOT_FOUND',
    ]);
    assert.equal((await file(b, trip, theirs)).status, 404);
    assert.equal(await memberFolder(trip, a), null);
  });

  it('a Free member → 403 PLUS_REQUIRED', async () => {
    const free = await newUser();
    const trip = await dbTrip(free);
    assert.deepEqual(codeOf(await file(free, trip, null)), [403, 'PLUS_REQUIRED']);
  });

  it('a bad folderId → validation error', async () => {
    const user = await plusUser();
    const trip = await dbTrip(user);
    for (const folderId of ['nope', 42, undefined]) {
      const res = await user.patch(`/api/trips/${trip._id}/folder`, { folderId });
      assert.deepEqual(codeOf(res), [400, 'VALIDATION_ERROR']);
    }
  });

  it('two members file the same trip in their own folders; each sees only their own', async () => {
    const owner = await plusUser();
    const friend = await plusUser();
    const trip = await dbTrip(owner, { members: [[friend, 'editor']] });
    const ownerFolder = (await create(owner, 'Owner folder')).body.folder._id;
    const friendFolder = (await create(friend, 'Friend folder')).body.folder._id;
    await file(owner, trip, ownerFolder);
    await file(friend, trip, friendFolder);

    assert.equal(await folderIdIn(owner, trip), ownerFolder);
    assert.equal(await folderIdIn(friend, trip), friendFolder);
    // The trip page never shows members' folders.
    const details = (await friend.get(`/api/trips/${trip._id}`)).body.trip;
    assert.ok(!JSON.stringify(details).includes(ownerFolder));
  });
});

describe('deleting a folder', () => {
  it("its trips go to Unsorted, no trip is deleted, other users' filing stays", async () => {
    const owner = await plusUser();
    const friend = await plusUser();
    const trip = await dbTrip(owner, { members: [[friend, 'editor']] });
    const other = await dbTrip(owner);
    const folder = (await create(owner, 'Summer')).body.folder._id;
    const keep = (await create(owner, 'Keep')).body.folder._id;
    const friendFolder = (await create(friend, 'Summer')).body.folder._id;
    await file(owner, trip, folder);
    await file(owner, other, keep);
    await file(friend, trip, friendFolder);

    assert.equal((await owner.delete(`/api/folders/${folder}`)).status, 200);

    assert.equal(await Trip.countDocuments(), 2);
    assert.equal(await folderIdIn(owner, trip), null);
    assert.equal(await folderIdIn(owner, other), keep);
    assert.equal(await folderIdIn(friend, trip), friendFolder);
    assert.equal(await memberFolder(trip, owner), null);
  });

  it('a trip still pointing at a gone folder (move raced the delete) lists as Unsorted', async () => {
    const user = await plusUser();
    const trip = await dbTrip(user);
    const gone = new mongoose.Types.ObjectId();
    await Trip.updateOne(
      { _id: trip._id, 'members.user': user.id },
      { $set: { 'members.$.folder': gone } },
    );
    assert.equal(await folderIdIn(user, trip), null);
  });
});

describe('membership changes', () => {
  it('leaving, being removed or the trip being deleted takes it out of the folder', async () => {
    const owner = await plusUser();
    const leaver = await plusUser();
    const removed = await plusUser();
    const trip = await dbTrip(owner, {
      members: [
        [leaver, 'editor'],
        [removed, 'viewer'],
      ],
    });
    for (const user of [owner, leaver, removed]) {
      const folder = (await create(user, 'Summer')).body.folder._id;
      await file(user, trip, folder);
    }

    assert.equal((await leaver.post(`/api/trips/${trip._id}/leave`)).status, 204);
    assert.equal((await owner.delete(`/api/trips/${trip._id}/members/${removed.id}`)).status, 204);
    for (const user of [leaver, removed]) {
      assert.equal((await user.get('/api/trips')).body.trips.length, 0);
    }

    assert.equal((await owner.delete(`/api/trips/${trip._id}`)).status, 204);
    assert.equal((await owner.get('/api/trips')).body.trips.length, 0);
    assert.equal(await Folder.countDocuments(), 3, 'folders themselves stay');
  });

  it('re-added after leaving → Unsorted', async () => {
    const owner = await plusUser();
    const friend = await plusUser();
    const trip = await dbTrip(owner, { members: [[friend, 'editor']] });
    const folder = (await create(friend, 'Summer')).body.folder._id;
    await file(friend, trip, folder);
    await friend.post(`/api/trips/${trip._id}/leave`);

    mock.method(globalThis, 'fetch', async () => brevoAccepted());
    const invited = await owner.post(`/api/trips/${trip._id}/members`, {
      email: friend.email,
      role: 'editor',
    });
    assert.equal(invited.status, 201);
    assert.equal(await folderIdIn(friend, trip), null);
  });

  it('a new trip lands in Unsorted', async () => {
    const user = await plusUser();
    await create(user, 'Summer');
    const trip = await dbTrip(user);
    assert.equal(await folderIdIn(user, trip), null);
  });
});

describe('downgrade and upgrade', () => {
  it('Free: folder routes refused, no folderId in the list, /me hasFolders; nothing deleted', async () => {
    const owner = await newUser();
    const user = await plusUser();
    const own = await dbTrip(user);
    const shared = await dbTrip(owner, { members: [[user, 'viewer']] });
    const folder = (await create(user, 'Summer')).body.folder._id;
    await file(user, own, folder);
    await file(user, shared, folder);
    assert.equal((await user.get('/api/auth/me')).body.trips.hasFolders, true);

    await User.updateOne({ _id: user.id }, { $set: ENDED });
    assert.deepEqual(codeOf(await user.get('/api/folders')), [403, 'PLUS_REQUIRED']);
    assert.deepEqual(codeOf(await file(user, own, null)), [403, 'PLUS_REQUIRED']);
    const listed = (await user.get('/api/trips')).body.trips;
    assert.equal(listed.length, 2);
    assert.ok(listed.every((t) => !('folderId' in t)));
    assert.equal((await user.get('/api/auth/me')).body.trips.hasFolders, true);
    assert.equal(await Folder.countDocuments({ user: user.id }), 1);

    // Upgrade again: both trips, shared one included, are back in the folder.
    await User.updateOne({ _id: user.id }, { $set: PLUS });
    assert.equal(await folderIdIn(user, own), folder);
    assert.equal(await folderIdIn(user, shared), folder);
  });

  it('/me: hasFolders false without folders; the name limit is in plan.fixed', async () => {
    const user = await newUser();
    const me = (await user.get('/api/auth/me')).body;
    assert.equal(me.trips.hasFolders, false);
    assert.equal(me.plan.fixed.folderNameMaxChars, LIMITS.folderNameMaxChars);
  });
});
