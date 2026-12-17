import { describe, it, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import Trip from '../src/models/Trip.js';
import User from '../src/models/User.js';
import Message from '../src/models/Message.js';
import Usage from '../src/models/Usage.js';
import { BUDGETS, LIMITS } from '../src/config/plans.js';
import { dayKey } from '../src/utils/days.js';
import { startTestApp, assertNoRealFetch, ipFactory, TEST_JOBS_TOKEN } from './helpers/testApp.js';
import { brevoAccepted } from './helpers/users.js';
import { chatHelpers, nextEvent } from './helpers/chat.js';

const ctx = await startTestApp({
  sockets: true,
  env: { CLIENT_ORIGIN: 'http://localhost:5173,https://wandr.test' },
});
const { pushProvider } = await import('../src/services/pushProvider.js');
const tripService = await import('../src/services/tripService.js');
const nextIp = ipFactory(31);
const { newUser, plusUser, joined, unreadOf, closeAll } = chatHelpers(ctx, nextIp, 'alerts');

after(() => ctx.stop());
afterEach(async () => {
  closeAll();
  mock.restoreAll();
  assertNoRealFetch();
  await ctx.clearDb();
});

const DAY = 24 * 60 * 60 * 1000;
const PLACE = { name: 'Gdansk', latitude: 54.3512, longitude: 18.6466 };
const KEY = '54.35,18.65,auto';
const isoDay = (offset) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);
const utc = (offset) => new Date(`${isoDay(offset)}T00:00:00Z`);

const dbTrip = async (
  owner,
  { members = [], start = 1, end = 3, alerts = true, ...fields } = {},
) => {
  const trip = await Trip.create({
    user: owner.id,
    owner: owner.id,
    origin: 'manual',
    title: 'Gdansk weekend',
    destination: PLACE,
    startDate: utc(start),
    endDate: utc(end),
    members: [
      { user: owner.id, role: 'owner', addedAt: new Date(), seenAt: new Date() },
      ...members.map(([m, role]) => ({ user: m.id, role, addedAt: new Date() })),
    ],
    alerts: { enabled: alerts, since: alerts ? new Date() : null },
    ...fields,
  });
  await User.updateOne({ _id: owner.id }, { $inc: { 'ownedTrips.manual': 1 } });
  return trip;
};

// Seven days from today (UTC); `wet` days get a 90% rain chance, the rest 10%.
const forecast = ({ key = KEY, wet = [], snow = [], tempMax = 8 } = {}) => ({
  key,
  daily: Array.from({ length: 7 }, (_, i) => ({
    date: isoDay(i),
    tempMax,
    precipitationProb: wet.includes(i) ? 90 : 10,
    weatherCode: snow.includes(i) ? 73 : 3,
  })),
});

const job = (method, path) =>
  ctx
    .api(nextIp())
    [method](`/api/jobs/alerts/${path}`)
    .set('Authorization', `Bearer ${TEST_JOBS_TOKEN}`);
const runJob = async (...forecasts) => {
  const res = await job('post', 'forecasts').send({ forecasts });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
};

const device = (n) => ({
  endpoint: `https://push.example.com/send/device-${n}`,
  p256dh: Buffer.alloc(65, n).toString('base64url'),
  auth: Buffer.alloc(16, n).toString('base64url'),
  createdAt: new Date(),
});
const giveDevices = (user, count) =>
  User.updateOne(
    { _id: user.id },
    { $set: { pushSubscriptions: Array.from({ length: count }, (_, i) => device(i + 1)) } },
  );
const devicesOf = async (user) =>
  (await User.findById(user.id).select('pushSubscriptions').lean()).pushSubscriptions;

const pushStub = (impl = async () => ({ statusCode: 201 })) =>
  mock.method(pushProvider, 'send', impl);
const pushError = (statusCode) => Object.assign(new Error('push refused'), { statusCode });
const brevoStub = (impl = async () => brevoAccepted()) => mock.method(globalThis, 'fetch', impl);
const sentEmails = (fetchMock) => fetchMock.mock.calls.map((c) => JSON.parse(c.arguments[1].body));

const savedDays = async (trip) => (await Trip.findById(trip._id).lean()).alerts.days;
const codeOf = (res) => [res.status, res.body.error?.code];

describe('PATCH /trips/:id/alerts', () => {
  it('a Plus owner turns alerts on: a fresh start with no references', async () => {
    const owner = await plusUser();
    const trip = await dbTrip(owner, { alerts: false, start: 10, end: 12 });
    const res = await owner.patch(`/api/trips/${trip._id}/alerts`, { enabled: true });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.alerts, {
      enabled: true,
      canToggle: true,
      deniedCode: null,
      window: 'before',
    });
    const stored = (await Trip.findById(trip._id).lean()).alerts;
    assert.ok(stored.since);
    assert.deepEqual(stored.days, []);
    const view = await owner.get(`/api/trips/${trip._id}`);
    assert.deepEqual(view.body.alerts, res.body.alerts);
  });

  it('a Free owner is refused with PLUS_REQUIRED and sees a locked switch', async () => {
    const owner = await newUser();
    const trip = await dbTrip(owner, { alerts: true });
    const res = await owner.patch(`/api/trips/${trip._id}/alerts`, { enabled: true });
    assert.deepEqual(codeOf(res), [403, 'PLUS_REQUIRED']);
    const view = await owner.get(`/api/trips/${trip._id}`);
    assert.deepEqual(view.body.alerts, {
      enabled: true,
      canToggle: false,
      deniedCode: 'PLUS_REQUIRED',
      window: 'checking',
    });
  });

  it('editors, viewers and strangers: 403 NOT_TRIP_OWNER or 404, and no alerts view', async () => {
    const owner = await plusUser();
    const editor = await plusUser();
    const viewer = await newUser();
    const stranger = await plusUser();
    const trip = await dbTrip(owner, {
      members: [
        [editor, 'editor'],
        [viewer, 'viewer'],
      ],
    });
    const url = `/api/trips/${trip._id}/alerts`;
    assert.deepEqual(codeOf(await editor.patch(url, { enabled: false })), [403, 'NOT_TRIP_OWNER']);
    assert.deepEqual(codeOf(await viewer.patch(url, { enabled: false })), [403, 'NOT_TRIP_OWNER']);
    assert.deepEqual(codeOf(await stranger.patch(url, { enabled: false })), [
      404,
      'TRIP_NOT_FOUND',
    ]);
    assert.equal((await editor.get(`/api/trips/${trip._id}`)).body.alerts, null);
    assert.equal((await Trip.findById(trip._id).lean()).alerts.enabled, true);
  });

  it('an ended trip can be turned off but not on (409 TRIP_ENDED)', async () => {
    const owner = await plusUser();
    const trip = await dbTrip(owner, { start: -5, end: -2 });
    const url = `/api/trips/${trip._id}/alerts`;
    assert.deepEqual(codeOf(await owner.patch(url, { enabled: true })), [409, 'TRIP_ENDED']);
    const off = await owner.patch(url, { enabled: false });
    assert.equal(off.status, 200);
    assert.equal(off.body.alerts.window, 'ended');
  });

  it("the stored alert state never leaves the server, only the owner's switch", async () => {
    const owner = await plusUser();
    const editor = await newUser();
    const trip = await dbTrip(owner, { members: [[editor, 'editor']] });
    await Trip.updateOne(
      { _id: trip._id },
      { $set: { 'alerts.planRef': 'sub_secret', 'alerts.days': [{ date: isoDay(1) }] } },
    );
    for (const user of [owner, editor]) {
      const one = await user.get(`/api/trips/${trip._id}`);
      const list = await user.get('/api/trips');
      assert.equal(one.body.trip.alerts, undefined);
      assert.equal(list.body.trips[0].alerts, undefined);
      assert.ok(!JSON.stringify([one.body, list.body]).includes('sub_secret'));
    }
  });

  it('only a real boolean is accepted', async () => {
    const owner = await plusUser();
    const trip = await dbTrip(owner, { alerts: false });
    for (const enabled of ['true', 'false', 1, null]) {
      const res = await owner.patch(`/api/trips/${trip._id}/alerts`, { enabled });
      assert.deepEqual(codeOf(res), [400, 'VALIDATION_ERROR'], String(enabled));
    }
  });

  it('turning off the last trip with alerts on deletes the push subscriptions (A14)', async () => {
    const owner = await plusUser();
    const first = await dbTrip(owner);
    const second = await dbTrip(owner);
    await giveDevices(owner, 2);
    await owner.patch(`/api/trips/${first._id}/alerts`, { enabled: false });
    assert.equal((await devicesOf(owner)).length, 2);
    await owner.patch(`/api/trips/${second._id}/alerts`, { enabled: false });
    assert.deepEqual(await devicesOf(owner), []);
  });
});

describe('job routes: the token', () => {
  it('no token or a wrong one looks like a missing route; the right one works', async () => {
    const url = '/api/jobs/alerts/locations';
    const none = await ctx.api(nextIp()).get(url);
    assert.deepEqual(codeOf(none), [404, 'NOT_FOUND']);
    const wrong = await ctx.api(nextIp()).get(url).set('Authorization', 'Bearer nope');
    assert.deepEqual(codeOf(wrong), [404, 'NOT_FOUND']);
    assert.equal((await job('get', 'locations')).status, 200);
  });

  it('a bad body is a 400', async () => {
    const res = await job('post', 'forecasts').send({ forecasts: 'nope' });
    assert.deepEqual(codeOf(res), [400, 'VALIDATION_ERROR']);
  });
});

describe('GET /jobs/alerts/locations', () => {
  it('only Plus owners, alerts on, in the window; grouped; no user data', async () => {
    const plus = await plusUser();
    const free = await newUser();
    await dbTrip(plus);
    await dbTrip(plus, { destination: { ...PLACE, latitude: 54.349 } });
    await dbTrip(plus, { alerts: false, destination: { ...PLACE, latitude: 1 } });
    await dbTrip(plus, { start: 20, end: 22, destination: { ...PLACE, latitude: 2 } });
    await dbTrip(plus, { start: -9, end: -3, destination: { ...PLACE, latitude: 3 } });
    await dbTrip(free, { destination: { ...PLACE, latitude: 4 } });
    await dbTrip(plus, { destination: { ...PLACE, latitude: 5, timezone: 'Europe/Warsaw' } });

    const res = await job('get', 'locations');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.locations.map((l) => l.key).sort(), [
      '5.00,18.65,Europe/Warsaw',
      KEY,
    ]);
    assert.deepEqual(
      res.body.locations.find((l) => l.key === KEY),
      {
        key: KEY,
        latitude: 54.35,
        longitude: 18.65,
        timezone: 'auto',
      },
    );
  });

  it('above the cap, the soonest trips come first (A11)', async () => {
    const owner = await plusUser();
    const base = {
      user: owner.id,
      owner: owner.id,
      origin: 'manual',
      title: 'Trip',
      members: [{ user: owner.id, role: 'owner', addedAt: new Date() }],
      alerts: { enabled: true, since: new Date() },
    };
    const many = Array.from({ length: LIMITS.alerts.maxLocations + 1 }, (_, i) => ({
      ...base,
      destination: { name: 'Place', latitude: -60 + i * 0.1, longitude: 10 },
      startDate: utc(i === 0 ? 5 : 1),
      endDate: utc(6),
    }));
    await Trip.insertMany(many);
    const { body } = await job('get', 'locations');
    assert.equal(body.locations.length, LIMITS.alerts.maxLocations);
    assert.ok(!body.locations.some((l) => l.latitude === -60));
  });
});

describe('POST /jobs/alerts/forecasts', () => {
  it('the first run only stores a baseline; a change pushes once to every device', async () => {
    const owner = await plusUser();
    const trip = await dbTrip(owner);
    await giveDevices(owner, 2);
    const push = pushStub();

    const first = await runJob(forecast());
    assert.equal(first.alerts, 0);
    assert.equal(push.mock.callCount(), 0);
    assert.deepEqual(
      (await savedDays(trip)).map((d) => d.date),
      [isoDay(1), isoDay(2), isoDay(3)],
    );

    const second = await runJob(forecast({ wet: [2] }));
    assert.deepEqual(
      { alerts: second.alerts, pushes: second.pushes, emails: second.emails },
      { alerts: 1, pushes: 1, emails: 0 },
    );
    assert.equal(push.mock.callCount(), 2);
    const [subscription, payload, options] = push.mock.calls[0].arguments;
    assert.equal(subscription.endpoint, device(1).endpoint);
    assert.deepEqual(Object.keys(payload).sort(), ['body', 'title', 'tripId', 'userId']);
    assert.equal(payload.userId, owner.id);
    assert.equal(payload.tripId, String(trip._id));
    assert.equal(payload.title, 'Gdansk weekend');
    assert.match(payload.body, /^Forecast update: rain is now expected on \w{3}, \w{3} \d{1,2}\.$/);
    assert.equal(options.ttlSeconds, LIMITS.alerts.pushTtlHours * 3600);

    const third = await runJob(forecast({ wet: [2] }));
    assert.equal(third.alerts, 0, 'the same forecast again sends nothing');
    assert.equal(push.mock.callCount(), 2);
  });

  it('without push: one digest email for every changed trip (A2)', async () => {
    const owner = await plusUser();
    const trips = [await dbTrip(owner), await dbTrip(owner), await dbTrip(owner)];
    await Trip.updateOne({ _id: trips[1]._id }, { $set: { title: 'Second' } });
    pushStub();
    await runJob(forecast());
    const brevo = brevoStub();
    const result = await runJob(forecast({ wet: [1, 2, 3] }));
    assert.deepEqual([result.alerts, result.emails, result.pushes], [3, 1, 0]);
    const [email] = sentEmails(brevo);
    assert.equal(brevo.mock.callCount(), 1);
    assert.equal(email.to[0].email, owner.email);
    assert.equal(email.subject, 'Forecast updates for 3 of your trips');
    assert.match(email.textContent, /Second\n/);
    assert.match(email.textContent, /and 1 more change\./);
    assert.match(
      email.textContent,
      new RegExp(`Open trip: http://localhost:5173/trips/${trips[0]._id}`),
    );
    assert.match(email.textContent, /notifications are off on your devices/);
  });

  it('every device gone (410): removed, and the digest goes out in the same run (A8)', async () => {
    const owner = await plusUser();
    await dbTrip(owner);
    await giveDevices(owner, 2);
    pushStub(async () => {
      throw pushError(410);
    });
    await runJob(forecast());
    const brevo = brevoStub();
    const result = await runJob(forecast({ wet: [1] }));
    assert.deepEqual([result.pushes, result.emails], [0, 1]);
    assert.deepEqual(await devicesOf(owner), []);
    assert.equal(sentEmails(brevo)[0].subject, 'Forecast update for "Gdansk weekend"');
  });

  it('one device gone, one working: push only, the gone one removed', async () => {
    const owner = await plusUser();
    await dbTrip(owner);
    await giveDevices(owner, 2);
    pushStub(async (sub) => {
      if (sub.endpoint === device(1).endpoint) throw pushError(404);
      return { statusCode: 201 };
    });
    await runJob(forecast());
    const result = await runJob(forecast({ wet: [1] }));
    assert.deepEqual([result.pushes, result.emails], [1, 0]);
    assert.deepEqual(
      (await devicesOf(owner)).map((d) => d.endpoint),
      [device(2).endpoint],
    );
  });

  it('a temporary push failure: no email, pushed on the next run, chat posted once (A12)', async () => {
    const owner = await plusUser();
    const editor = await newUser();
    const trip = await dbTrip(owner, { members: [[editor, 'editor']] });
    await giveDevices(owner, 1);
    const push = pushStub(async () => {
      throw pushError(503);
    });
    await runJob(forecast());
    const failed = await runJob(forecast({ wet: [1] }));
    assert.deepEqual([failed.pushes, failed.emails, failed.chatMessages], [0, 0, 1]);

    push.mock.mockImplementation(async () => ({ statusCode: 201 }));
    const retried = await runJob(forecast({ wet: [1] }));
    assert.deepEqual([retried.pushes, retried.chatMessages], [1, 0]);
    assert.equal(await Message.countDocuments({ trip: trip._id }), 1);

    const after = await runJob(forecast({ wet: [1] }));
    assert.equal(after.alerts, 0);
  });

  it('shared trip: a system message, live in the open chat and unread for every member', async () => {
    const owner = await plusUser();
    const editor = await newUser();
    const trip = await dbTrip(owner, { members: [[editor, 'editor']] });
    pushStub();
    await runJob(forecast());
    const socket = await joined(editor, String(trip._id));
    const live = nextEvent(socket, 'chat:message');
    brevoStub();
    await runJob(forecast({ snow: [3] }));

    const { message } = await live;
    assert.equal(message.kind, 'system');
    assert.equal(message.sender, null);
    assert.match(message.text, /^Forecast update: snow is now expected on /);
    const stored = await Message.findOne({ trip: trip._id }).lean();
    assert.deepEqual([stored.kind, stored.sender], ['system', null]);
    assert.equal(await unreadOf(editor, trip._id), 1);
    assert.equal(await unreadOf(owner, trip._id), 1);
  });

  it('a trip that becomes shared later: the chat gets a baseline first', async () => {
    const owner = await plusUser();
    const editor = await newUser();
    const trip = await dbTrip(owner);
    pushStub();
    await runJob(forecast());
    await Trip.updateOne(
      { _id: trip._id },
      { $push: { members: { user: editor.id, role: 'editor', addedAt: new Date() } } },
    );
    brevoStub();
    const result = await runJob(forecast({ wet: [1] }));
    assert.deepEqual([result.alerts, result.chatMessages], [1, 0]);
  });

  it('a Free owner (downgraded) gets nothing; alerts off gets nothing', async () => {
    const free = await newUser({ 'stripe.status': 'canceled' });
    const plus = await plusUser();
    await dbTrip(free);
    await dbTrip(plus, { alerts: false });
    const push = pushStub();
    await runJob(forecast());
    const result = await runJob(forecast({ wet: [1, 2, 3] }));
    assert.deepEqual([result.trips, result.alerts], [0, 0]);
    assert.equal(push.mock.callCount(), 0);
  });

  it('Plus back with a new subscription: a new baseline, nothing about the gap (A6, A10)', async () => {
    const owner = await plusUser();
    await User.updateOne({ _id: owner.id }, { $set: { 'stripe.subscriptionId': 'sub_old' } });
    await dbTrip(owner);
    pushStub();
    await runJob(forecast());
    await User.updateOne({ _id: owner.id }, { $set: { 'stripe.subscriptionId': 'sub_new' } });
    const back = await runJob(forecast({ wet: [1, 2, 3] }));
    assert.equal(back.alerts, 0);
  });

  it('turning alerts on again during a run wins over the run', async () => {
    const owner = await plusUser();
    const trip = await dbTrip(owner);
    const stale = await Trip.findById(trip._id).lean();
    await owner.patch(`/api/trips/${trip._id}/alerts`, { enabled: true });
    const saved = await tripService.saveAlertState(stale, {
      days: [{ date: isoDay(1), owner: { rain: true }, chat: null }],
      planRef: null,
      checkedAt: new Date(),
    });
    assert.equal(saved.modifiedCount, 0);
    assert.deepEqual(await savedDays(trip), []);
  });

  it('the email budget for alerts is used up: no email, the chat still gets it', async () => {
    const owner = await plusUser();
    const editor = await newUser();
    await dbTrip(owner, { members: [[editor, 'editor']] });
    pushStub();
    await runJob(forecast());
    await Usage.updateOne(
      { _id: `budget:email:${dayKey(BUDGETS.email.zone)}` },
      { $set: { count: BUDGETS.email.stopAfter[3], expiresAt: new Date(Date.now() + DAY) } },
      { upsert: true },
    );
    const brevo = brevoStub();
    const result = await runJob(forecast({ wet: [1] }));
    assert.deepEqual([result.emails, result.chatMessages], [0, 1]);
    assert.equal(brevo.mock.callCount(), 0);
    const again = await runJob(forecast({ wet: [1] }));
    assert.equal(again.alerts, 0, 'references were updated anyway');
  });

  it('one alert email a day; a refused email does not use it up', async () => {
    const owner = await plusUser();
    await dbTrip(owner);
    pushStub();
    await runJob(forecast());

    const refused = brevoStub(async () => new Response('{}', { status: 500 }));
    assert.equal((await runJob(forecast({ wet: [1] }))).emails, 0);
    refused.mock.restore();

    const brevo = brevoStub();
    assert.equal((await runJob(forecast({ wet: [1], snow: [2] }))).emails, 1);
    assert.equal((await runJob(forecast({ wet: [1], snow: [2], tempMax: 20 }))).emails, 0);
    assert.equal(brevo.mock.callCount(), 1);
  });

  it('days outside the trip are dropped; a location without a forecast keeps its references', async () => {
    const owner = await plusUser();
    const trip = await dbTrip(owner);
    pushStub();
    await runJob(forecast());
    await Trip.updateOne({ _id: trip._id }, { $set: { startDate: utc(2), endDate: utc(5) } });
    await runJob(forecast({ wet: [1] }));
    assert.deepEqual(
      (await savedDays(trip)).map((d) => d.date),
      [isoDay(2), isoDay(3), isoDay(4), isoDay(5)],
    );

    const before = await savedDays(trip);
    const bad = forecast({ wet: [2, 3] });
    bad.daily[0].precipitationProb = 500;
    const result = await runJob(bad);
    assert.equal(result.trips, 0);
    assert.deepEqual(await savedDays(trip), before);
  });

  it('push subscriptions of users with no trip that has alerts on are deleted (A14)', async () => {
    const owner = await plusUser();
    const idle = await plusUser();
    await dbTrip(owner);
    await dbTrip(idle, { start: -5, end: -2 });
    await giveDevices(owner, 1);
    await giveDevices(idle, 1);
    pushStub();
    await runJob(forecast());
    assert.equal((await devicesOf(owner)).length, 1);
    assert.deepEqual(await devicesOf(idle), []);
  });
});
