import { describe, it, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import Trip from '../src/models/Trip.js';
import User from '../src/models/User.js';
import Usage from '../src/models/Usage.js';
import { BUDGETS, BURST, PLANS } from '../src/config/plans.js';
import { dayKey } from '../src/utils/days.js';
import { startTestApp, assertNoRealFetch, ipFactory } from './helpers/testApp.js';
import { registerUser, brevoAccepted } from './helpers/users.js';

const ctx = await startTestApp();
const nextIp = ipFactory(22);

after(() => ctx.stop());
afterEach(() => {
  mock.restoreAll();
  assertNoRealFetch();
});

const DAY = 24 * 60 * 60 * 1000;

let userNo = 0;
const newUser = async (fields = {}, email = null) => {
  const n = ++userNo;
  const ip = nextIp();
  const res = await registerUser(ctx.api(ip), {
    email: email ?? `sharing${n}@example.com`,
    displayName: `User ${n}`,
  });
  assert.equal(res.status, 201);
  const id = res.body.user._id;
  if (Object.keys(fields).length) await User.updateOne({ _id: id }, { $set: fields });
  const auth = `Bearer ${res.body.token}`;
  const api = () => ctx.api(ip);
  return {
    id,
    email: res.body.user.email,
    name: 'displayName' in fields ? fields.displayName : `User ${n}`,
    get: (url) => api().get(url).set('Authorization', auth),
    post: (url, body) => api().post(url).set('Authorization', auth).send(body),
    patch: (url, body) => api().patch(url).set('Authorization', auth).send(body),
    delete: (url) => api().delete(url).set('Authorization', auth),
  };
};
const PLUS = { 'stripe.status': 'active' };
const plusUser = () => newUser(PLUS);

const dbTrip = async (owner, { members = [], shareLink = null } = {}) => {
  const startDate = new Date(Date.now() + 5 * DAY);
  const trip = await Trip.create({
    user: owner.id,
    owner: owner.id,
    origin: 'manual',
    title: 'Weekend <in> Gdansk',
    destination: { name: 'Gdansk', latitude: 54.35, longitude: 18.65 },
    startDate,
    endDate: new Date(startDate.getTime() + 2 * DAY),
    notes: 'door code 1234',
    members: [
      { user: owner.id, role: 'owner', addedAt: new Date(), seenAt: new Date() },
      ...members.map(([m, role]) => ({ user: m.id, role, addedAt: new Date() })),
    ],
    shareLink,
  });
  await User.updateOne({ _id: owner.id }, { $inc: { 'ownedTrips.manual': 1 } });
  return trip;
};

const brevo = () => mock.method(globalThis, 'fetch', async () => brevoAccepted());

const invite = (owner, trip, email, role = 'editor') =>
  owner.post(`/api/trips/${trip._id}/members`, { email, role });

const codeOf = (res) => [res.status, res.body.error?.code];

const stored = (trip) => Trip.findById(trip._id).lean();

describe('POST /trips/:id/members', () => {
  it('adds a verified user at once, emails them and shows the trip as "New"', async () => {
    const owner = await plusUser();
    const friend = await newUser();
    const trip = await dbTrip(owner);
    const fetchMock = brevo();

    const res = await invite(owner, trip, friend.email);
    assert.equal(res.status, 201);
    assert.equal(res.body.emailSent, true);
    assert.deepEqual(
      [res.body.member.userId, res.body.member.role, res.body.member.email],
      [friend.id, 'editor', friend.email],
    );

    const [, init] = fetchMock.mock.calls[0].arguments;
    const sent = JSON.parse(init.body);
    assert.deepEqual(sent.to, [{ email: friend.email }]);
    assert.equal(sent.subject, `${owner.name} shared "Weekend <in> Gdansk" with you`);
    assert.ok(sent.htmlContent.includes(`/trips/${trip._id}`));
    assert.ok(!sent.htmlContent.includes(owner.email));

    const listed = (await friend.get('/api/trips')).body.trips;
    assert.equal(listed.length, 1);
    assert.equal(listed[0].role, 'editor');
    assert.equal(listed[0].isNew, true);
    assert.equal(listed[0].ownerName, owner.name);

    assert.equal((await friend.get(`/api/trips/${trip._id}`)).status, 200);
    assert.equal((await friend.get('/api/trips')).body.trips[0].isNew, false);

    // A shared trip never counts against the collaborator's own trips.
    assert.deepEqual((await User.findById(friend.id).lean()).ownedTrips, { manual: 0, ai: 0 });
    assert.equal((await owner.get('/api/auth/me')).body.trips.sharedOwned, 1);
  });

  it('adds a viewer when asked', async () => {
    const owner = await plusUser();
    const friend = await newUser();
    const trip = await dbTrip(owner);
    brevo();
    const res = await invite(owner, trip, friend.email, 'viewer');
    assert.equal(res.body.member.role, 'viewer');
  });

  it('finds the account the way login does: trimmed, any case, Gmail dots and +tags', async () => {
    const owner = await plusUser();
    const jo = await newUser({}, 'jo.anna@gmail.com');
    const trip = await dbTrip(owner);
    brevo();
    const res = await invite(owner, trip, '  Jo.Anna+trips@GMAIL.com ');
    assert.equal(res.status, 201);
    assert.equal(res.body.member.userId, jo.id);
  });

  it('refuses unknown, deleting, member, own, unverified and Partner addresses', async () => {
    const owner = await plusUser();
    const editor = await newUser();
    const trip = await dbTrip(owner, { members: [[editor, 'editor']] });
    const deleting = await newUser({ deletingAt: new Date() });
    const unverified = await newUser({ emailVerifiedAt: null });
    const partner = await newUser({ accountType: 'partner' });

    const cases = [
      ['nobody@example.com', 404, 'INVITEE_NOT_FOUND'],
      [deleting.email, 404, 'INVITEE_NOT_FOUND'],
      [editor.email, 409, 'ALREADY_MEMBER'],
      [owner.email, 409, 'ALREADY_MEMBER'],
      [unverified.email, 409, 'INVITEE_UNVERIFIED'],
      [partner.email, 409, 'INVITEE_PARTNER'],
    ];
    for (const [email, status, code] of cases) {
      assert.deepEqual(codeOf(await invite(owner, trip, email)), [status, code], email);
    }
    assert.equal((await stored(trip)).members.length, 2);
  });

  it('400 for a malformed email or role', async () => {
    const owner = await plusUser();
    const trip = await dbTrip(owner);
    for (const body of [
      { email: 'not-an-email', role: 'editor' },
      { email: `${'a'.repeat(250)}@example.com`, role: 'editor' },
      { email: 'a@example.com', role: 'owner' },
    ]) {
      const res = await owner.post(`/api/trips/${trip._id}/members`, body);
      assert.deepEqual(codeOf(res), [400, 'VALIDATION_ERROR']);
    }
  });

  it(`stops at ${PLANS.plus.maxMembers} members, also for parallel invites`, async () => {
    const owner = await plusUser();
    const others = [];
    for (let i = 0; i < PLANS.plus.maxMembers - 2; i++) others.push([await newUser(), 'viewer']);
    const trip = await dbTrip(owner, { members: others });
    const [a, b] = [await newUser(), await newUser()];
    brevo();

    const results = await Promise.all([invite(owner, trip, a.email), invite(owner, trip, b.email)]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
    assert.equal(results.find((r) => r.status === 409).body.error.code, 'MEMBER_LIMIT');
    assert.equal((await stored(trip)).members.length, PLANS.plus.maxMembers);

    const late = await newUser();
    assert.deepEqual(codeOf(await invite(owner, trip, late.email)), [409, 'MEMBER_LIMIT']);
  });

  it('still adds the person when the email budget is used up or Brevo refuses', async () => {
    const owner = await plusUser();
    const trip = await dbTrip(owner);

    const refusing = mock.method(
      globalThis,
      'fetch',
      async () => new Response('{}', { status: 500 }),
    );
    const first = await invite(owner, trip, (await newUser()).email);
    assert.deepEqual([first.status, first.body.emailSent], [201, false]);
    refusing.mock.restore();

    await Usage.updateOne(
      { _id: `budget:email:${dayKey(BUDGETS.email.zone)}` },
      { $set: { count: BUDGETS.email.stopAfter[2], expiresAt: new Date(Date.now() + DAY) } },
      { upsert: true },
    );
    const friend = await newUser();
    const fetchMock = brevo();
    const second = await invite(owner, trip, friend.email);
    assert.deepEqual([second.status, second.body.emailSent], [201, false]);
    assert.equal(fetchMock.mock.callCount(), 0);
    await Usage.deleteMany({});
  });

  it('only a Plus owner can invite', async () => {
    const freeOwner = await newUser();
    const freeTrip = await dbTrip(freeOwner);
    const target = await newUser();
    assert.deepEqual(codeOf(await invite(freeOwner, freeTrip, target.email)), [
      403,
      'PLUS_REQUIRED',
    ]);

    const owner = await plusUser();
    const editor = await newUser();
    const trip = await dbTrip(owner, { members: [[editor, 'editor']] });
    assert.deepEqual(codeOf(await invite(editor, trip, target.email)), [403, 'NOT_TRIP_OWNER']);
    const stranger = await newUser();
    assert.deepEqual(codeOf(await invite(stranger, trip, target.email)), [404, 'TRIP_NOT_FOUND']);
  });

  it(`has its own limit per owner: ${BURST.invites.limit} per window`, async () => {
    const owner = await plusUser();
    const trip = await dbTrip(owner);
    for (let i = 0; i < BURST.invites.limit; i++) {
      assert.equal((await invite(owner, trip, `ghost${i}@example.com`)).status, 404);
    }
    const friend = await newUser();
    assert.deepEqual(codeOf(await invite(owner, trip, friend.email)), [429, 'RATE_LIMITED']);
    assert.equal((await stored(trip)).members.length, 1);
  });
});

describe('PATCH /trips/:id/members/:userId', () => {
  it('changes the role at once; a new viewer can no longer edit', async () => {
    const owner = await plusUser();
    const editor = await newUser();
    const trip = await dbTrip(owner, { members: [[editor, 'editor']] });

    const res = await owner.patch(`/api/trips/${trip._id}/members/${editor.id}`, {
      role: 'viewer',
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.member.role, 'viewer');

    const { access } = (await editor.get(`/api/trips/${trip._id}`)).body;
    assert.deepEqual([access.canEdit, access.editDeniedCode], [false, 'TRIP_VIEWER_READ_ONLY']);
  });

  it("can't change the owner or someone who isn't a member", async () => {
    const owner = await plusUser();
    const trip = await dbTrip(owner);
    const stranger = await newUser();
    for (const id of [owner.id, stranger.id]) {
      const res = await owner.patch(`/api/trips/${trip._id}/members/${id}`, { role: 'viewer' });
      assert.deepEqual(codeOf(res), [404, 'MEMBER_NOT_FOUND']);
    }
    assert.equal((await stored(trip)).members[0].role, 'owner');
  });
});

describe('DELETE /trips/:id/members/:userId and POST /trips/:id/leave', () => {
  it('removing takes the trip away at once and records the person', async () => {
    const owner = await plusUser();
    const viewer = await newUser();
    const trip = await dbTrip(owner, { members: [[viewer, 'viewer']] });

    assert.equal((await owner.delete(`/api/trips/${trip._id}/members/${viewer.id}`)).status, 204);
    assert.deepEqual(codeOf(await viewer.get(`/api/trips/${trip._id}`)), [404, 'TRIP_NOT_FOUND']);
    assert.deepEqual((await viewer.get('/api/trips')).body.trips, []);

    const { members, formerMembers } = await stored(trip);
    assert.equal(members.length, 1);
    assert.deepEqual(
      formerMembers.map((f) => [String(f.user), f.name, f.reason]),
      [[viewer.id, viewer.name, 'removed']],
    );

    const again = await owner.delete(`/api/trips/${trip._id}/members/${viewer.id}`);
    assert.deepEqual(codeOf(again), [404, 'MEMBER_NOT_FOUND']);
  });

  it("the owner can't be removed and can't leave", async () => {
    const owner = await plusUser();
    const trip = await dbTrip(owner);
    const removed = await owner.delete(`/api/trips/${trip._id}/members/${owner.id}`);
    assert.deepEqual(codeOf(removed), [404, 'MEMBER_NOT_FOUND']);
    const left = await owner.post(`/api/trips/${trip._id}/leave`);
    assert.deepEqual(codeOf(left), [403, 'OWNER_CANNOT_LEAVE']);
  });

  it('a collaborator leaves, also from a frozen trip', async () => {
    const owner = await newUser();
    const editor = await newUser();
    const trip = await dbTrip(owner, { members: [[editor, 'editor']] });

    assert.equal((await editor.post(`/api/trips/${trip._id}/leave`)).status, 204);
    assert.deepEqual(
      (await stored(trip)).formerMembers.map((f) => f.reason),
      ['left'],
    );
    assert.deepEqual(codeOf(await editor.get(`/api/trips/${trip._id}`)), [404, 'TRIP_NOT_FOUND']);
  });

  it('a former member added again is a normal member with "New"', async () => {
    const owner = await plusUser();
    const friend = await newUser();
    const trip = await dbTrip(owner, { members: [[friend, 'viewer']] });
    brevo();

    await friend.get(`/api/trips/${trip._id}`);
    await friend.post(`/api/trips/${trip._id}/leave`);
    assert.equal((await invite(owner, trip, friend.email)).status, 201);
    let saved = await stored(trip);
    assert.deepEqual(saved.formerMembers, []);
    assert.equal((await friend.get('/api/trips')).body.trips[0].isNew, true);

    // Removed twice: still one entry.
    await owner.delete(`/api/trips/${trip._id}/members/${friend.id}`);
    await invite(owner, trip, friend.email);
    await owner.delete(`/api/trips/${trip._id}/members/${friend.id}`);
    saved = await stored(trip);
    assert.deepEqual(
      saved.formerMembers.map((f) => [String(f.user), f.reason]),
      [[friend.id, 'removed']],
    );
  });
});

describe('POST and DELETE /trips/:id/link', () => {
  it('creates one link, revokes it, and a new link has a new address', async () => {
    const owner = await plusUser();
    const trip = await dbTrip(owner);
    const url = `/api/trips/${trip._id}/link`;

    const first = await owner.post(url);
    assert.equal(first.status, 200);
    assert.match(first.body.link.token, /^[A-Za-z0-9_-]{43}$/);
    assert.equal((await owner.post(url)).body.link.token, first.body.link.token);

    const publicUrl = `/api/public/trips/${first.body.link.token}`;
    assert.equal((await ctx.api(nextIp()).get(publicUrl)).status, 200);

    assert.equal((await owner.delete(url)).status, 204);
    assert.deepEqual(codeOf(await ctx.api(nextIp()).get(publicUrl)), [404, 'TRIP_NOT_FOUND']);

    const next = await owner.post(url);
    assert.notEqual(next.body.link.token, first.body.link.token);
  });

  it('only the owner manages the link', async () => {
    const owner = await plusUser();
    const editor = await newUser();
    const trip = await dbTrip(owner, { members: [[editor, 'editor']] });
    for (const send of [editor.post, editor.delete]) {
      const res = await send(`/api/trips/${trip._id}/link`);
      assert.deepEqual(codeOf(res), [403, 'NOT_TRIP_OWNER']);
    }
  });
});

describe('sharing after the owner loses Plus', () => {
  it('a shared trip is frozen: no invites, role changes or new links; remove and revoke work', async () => {
    const owner = await newUser();
    const editor = await newUser();
    const viewer = await newUser();
    const trip = await dbTrip(owner, {
      members: [
        [editor, 'editor'],
        [viewer, 'viewer'],
      ],
      shareLink: { token: 'frozen-link-token', createdAt: new Date() },
    });
    const base = `/api/trips/${trip._id}`;

    const { access } = (await owner.get(base)).body;
    assert.deepEqual([access.canShare, access.shareDeniedCode], [false, 'SHARING_FROZEN']);

    const denied = [
      await invite(owner, trip, (await newUser()).email),
      await owner.patch(`${base}/members/${editor.id}`, { role: 'viewer' }),
      await owner.post(`${base}/link`),
    ];
    for (const res of denied) assert.deepEqual(codeOf(res), [403, 'SHARING_FROZEN']);

    assert.equal((await owner.delete(`${base}/members/${viewer.id}`)).status, 204);
    assert.equal((await owner.delete(`${base}/link`)).status, 204);
    const saved = await stored(trip);
    assert.deepEqual([saved.members.length, saved.shareLink], [2, null]);
    // Still shared (the editor stays), so a new link is refused as frozen too.
    assert.deepEqual(codeOf(await owner.post(`${base}/link`)), [403, 'SHARING_FROZEN']);
  });

  it('an owner who never shared gets PLUS_REQUIRED', async () => {
    const owner = await newUser();
    const trip = await dbTrip(owner);
    const { access } = (await owner.get(`/api/trips/${trip._id}`)).body;
    assert.deepEqual([access.canShare, access.shareDeniedCode], [false, 'PLUS_REQUIRED']);
    assert.deepEqual(codeOf(await owner.post(`/api/trips/${trip._id}/link`)), [
      403,
      'PLUS_REQUIRED',
    ]);
  });

  it('sharing works again once Plus is back', async () => {
    const owner = await newUser();
    const editor = await newUser();
    const trip = await dbTrip(owner, { members: [[editor, 'editor']] });
    const url = `/api/trips/${trip._id}/link`;
    assert.equal((await owner.post(url)).status, 403);
    await User.updateOne({ _id: owner.id }, { $set: PLUS });
    assert.equal((await owner.post(url)).status, 200);
  });
});

describe('what members see of each other', () => {
  it('collaborators get names and roles, never emails or the link token', async () => {
    const owner = await plusUser();
    const editor = await newUser();
    const viewer = await newUser({ displayName: null });
    const trip = await dbTrip(owner, {
      members: [
        [editor, 'editor'],
        [viewer, 'viewer'],
      ],
      shareLink: { token: 'secret-link-token', createdAt: new Date() },
    });

    for (const member of [editor, viewer]) {
      const { body } = await member.get(`/api/trips/${trip._id}`);
      const text = JSON.stringify(body);
      for (const hidden of [owner.email, editor.email, viewer.email, 'secret-link-token']) {
        assert.ok(!text.includes(hidden), hidden);
      }
      assert.equal(body.trip.link, undefined);
      assert.deepEqual(
        body.trip.members.map((m) => [m.role, m.name]),
        [
          ['owner', owner.name],
          ['editor', editor.name],
          ['viewer', null],
        ],
      );
      for (const m of body.trip.members) assert.equal(m.email, undefined);

      const list = JSON.stringify((await member.get('/api/trips')).body);
      for (const hidden of ['secret-link-token', owner.email, '"members"', '"shareLink"']) {
        assert.ok(!list.includes(hidden), hidden);
      }
    }

    const { body } = await owner.get(`/api/trips/${trip._id}`);
    assert.deepEqual(
      body.trip.members.map((m) => m.email),
      [owner.email, editor.email, viewer.email],
    );
    assert.equal(body.trip.link.token, 'secret-link-token');
  });
});
