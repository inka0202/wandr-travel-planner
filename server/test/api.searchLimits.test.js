import { describe, it, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, assertNoRealFetch, ipFactory } from './helpers/testApp.js';
import { registerUser } from './helpers/users.js';
import User from '../src/models/User.js';
import Usage from '../src/models/Usage.js';
import SearchKey from '../src/models/SearchKey.js';
import SearchLog from '../src/models/SearchLog.js';
import SearchDaily from '../src/models/SearchDaily.js';
import { PLANS, BUDGETS } from '../src/config/plans.js';
import { dayKey, WARSAW } from '../src/utils/days.js';

const ctx = await startTestApp();
const { searchSubject } = await import('../src/services/searchCounter.js');
const nextIp = ipFactory(18);

after(() => ctx.stop());
afterEach(async () => {
  mock.restoreAll();
  assertNoRealFetch();
  await ctx.clearDb();
});

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const ATTRACTIONS = [
  { xid: 'N1', name: 'Old Town', kinds: 'historic', point: { lat: 52.25, lon: 21.01 }, dist: 1 },
];

const stubOtm = (response = () => json(ATTRACTIONS)) =>
  mock.method(globalThis, 'fetch', async () => response());

const search = ({
  lat = 52.23,
  lng = 21.01,
  start = '2027-05-01',
  end = '2027-05-03',
  ...rest
} = {}) => {
  const params = new URLSearchParams({ lat, lng, ...rest });
  if (start !== null) params.set('start', start);
  if (end !== null) params.set('end', end);
  return `/api/attractions?${params}`;
};

let emailNo = 0;
const newUser = async ({ verified = true, fields } = {}) => {
  const res = await registerUser(ctx.api(nextIp()), {
    email: `search${++emailNo}@example.com`,
    verified,
  });
  assert.equal(res.status, 201);
  if (fields) await User.updateOne({ _id: res.body.user._id }, { $set: fields });
  return { id: res.body.user._id, auth: `Bearer ${res.body.token}` };
};

const counterId = (subject) => `search:${subject}:${dayKey(WARSAW)}`;
const countOf = async (subject) => (await Usage.findById(counterId(subject)).lean())?.count ?? 0;
const seed = (subject, count) =>
  Usage.updateOne(
    { _id: counterId(subject) },
    { $set: { count, expiresAt: new Date(Date.now() + 86_400_000) } },
    { upsert: true },
  );

const asUser = (user, ip = nextIp()) => ({
  get: (url) => ctx.api(ip).get(url).set('Authorization', user.auth),
});

describe('counting', () => {
  it('counts the same search once; other dates or another place count again', async () => {
    stubOtm();
    const user = await newUser();
    const api = asUser(user);
    for (let i = 0; i < 3; i++) assert.equal((await api.get(search())).status, 200);
    assert.equal(await countOf(`u:${user.id}`), 1);

    await api.get(search({ end: '2027-05-04' }));
    await api.get(search({ lat: 48.85, lng: 2.35 }));
    assert.equal(await countOf(`u:${user.id}`), 3);
  });

  it('a user is counted per account, whatever the IP', async () => {
    stubOtm();
    const user = await newUser();
    await asUser(user, nextIp()).get(search());
    await asUser(user, nextIp()).get(search());
    await asUser(user, nextIp()).get(search({ start: '2027-06-01', end: '2027-06-02' }));
    assert.equal(await countOf(`u:${user.id}`), 2);
  });

  it('a guest is counted per IP, and the account starts its own count after login', async () => {
    stubOtm();
    const ip = nextIp();
    await ctx.api(ip).get(search());
    await ctx.api(nextIp()).get(search());
    assert.equal(await countOf(searchSubject(null, ip)), 1);

    const user = await newUser();
    await asUser(user, ip).get(search());
    assert.equal(await countOf(`u:${user.id}`), 1);
    assert.equal(await countOf(searchSubject(null, ip)), 1);
  });

  it('a search served from the cache still counts', async () => {
    const fetchMock = stubOtm();
    const a = await newUser();
    const b = await newUser();
    await asUser(a).get(search());
    await asUser(b).get(search());
    assert.equal(fetchMock.mock.callCount(), 1);
    assert.equal(await countOf(`u:${b.id}`), 1);
  });

  it('an invalid or expired token searches as a guest: 200, never 401', async () => {
    stubOtm();
    const ip = nextIp();
    const res = await ctx.api(ip).get(search()).set('Authorization', 'Bearer not-a-token');
    assert.equal(res.status, 200);
    assert.equal(res.body.usage, undefined);
    assert.equal(await countOf(searchSubject(null, ip)), 1);
  });

  it('without dates (old client) it counts once per place, with "-" for the dates', async () => {
    stubOtm();
    const user = await newUser();
    const api = asUser(user);
    await api.get(search({ start: null, end: null }));
    await api.get(search({ start: null, end: null }));
    assert.equal(await countOf(`u:${user.id}`), 1);
    const log = await SearchLog.findOne().lean();
    assert.equal(log.startDate, null);
    assert.equal((await SearchDaily.findOne().lean()).travelMonth, '-');
  });

  it('uses the place id when there is one, else the rounded location', async () => {
    stubOtm();
    const user = await newUser();
    const api = asUser(user);
    await api.get(search({ place: '756135' }));
    await api.get(search({ lat: 52.231, lng: 21.012 }));
    const keys = (await SearchLog.find().lean()).map((l) => l.placeKey).sort();
    assert.deepEqual(keys, ['ll:52.23,21.01', 'om:756135']);
  });
});

describe('the daily limit', () => {
  it('a new search over the limit → 429 DAILY_SEARCH_LIMIT, without calling OpenTripMap', async () => {
    const fetchMock = stubOtm();
    const user = await newUser();
    await seed(`u:${user.id}`, PLANS.free.searchesPerDay);
    const res = await asUser(user).get(search());
    assert.equal(res.status, 429);
    assert.equal(res.body.error.code, 'DAILY_SEARCH_LIMIT');
    assert.equal(res.body.error.details.plan, 'free');
    assert.ok(new Date(res.body.error.details.resetsAt) > new Date());
    assert.equal(fetchMock.mock.callCount(), 0);
    assert.equal(await SearchKey.countDocuments(), 0);
    assert.equal(await SearchLog.countDocuments(), 0);
  });

  it('a search already counted today still works at the limit', async () => {
    stubOtm();
    const user = await newUser();
    const api = asUser(user);
    await api.get(search());
    await seed(`u:${user.id}`, PLANS.free.searchesPerDay);
    assert.equal((await api.get(search())).status, 200);
    assert.equal((await api.get(search({ end: '2027-05-04' }))).status, 429);
  });

  const plans = [
    ['guest', null],
    ['unverified', { verified: false }],
    ['free', {}],
    ['plus', { fields: { 'stripe.status': 'active' } }],
  ];
  for (const [plan, options] of plans) {
    it(`${plan}: ${PLANS[plan].searchesPerDay} a day`, async () => {
      stubOtm();
      const ip = nextIp();
      const user = options && (await newUser(options));
      const subject = user ? `u:${user.id}` : searchSubject(null, ip);
      const get = (url) => (user ? asUser(user, ip).get(url) : ctx.api(ip).get(url));

      await seed(subject, PLANS[plan].searchesPerDay - 1);
      assert.equal((await get(search())).status, 200);
      const over = await get(search({ end: '2027-05-04' }));
      assert.equal(over.status, 429);
      assert.equal(over.body.error.details.plan, plan);
    });
  }

  for (const verified of [true, false]) {
    it(`a${verified ? '' : 'n unverified'} Partner is refused before counting: nothing counted or logged`, async () => {
      const fetchMock = stubOtm();
      const user = await newUser({ verified, fields: { accountType: 'partner' } });
      const res = await asUser(user).get(search({ place: '3081368' }));
      assert.equal(res.status, 403);
      assert.equal(res.body.error.code, 'PARTNER_NO_SEARCH');
      assert.equal(fetchMock.mock.callCount(), 0);
      assert.equal(await countOf(`u:${user.id}`), 0);
      assert.equal(await SearchKey.countDocuments(), 0);
      assert.equal(await SearchLog.countDocuments(), 0);
      assert.equal(await SearchDaily.countDocuments(), 0);
    });
  }

  it('parallel searches for the last one: exactly one passes', async () => {
    stubOtm();
    const user = await newUser();
    await seed(`u:${user.id}`, PLANS.free.searchesPerDay - 1);
    const days = ['02', '03', '04', '05', '06'];
    const results = await Promise.all(
      days.map((d) => asUser(user).get(search({ end: `2027-05-${d}` }))),
    );
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 429, 429, 429, 429]);
    assert.equal(await countOf(`u:${user.id}`), PLANS.free.searchesPerDay);
  });

  it('the burst limit answers first and leaves the daily count alone', async () => {
    stubOtm();
    const user = await newUser();
    const api = asUser(user, nextIp());
    for (let i = 0; i < 30; i++) await api.get(search());
    const res = await api.get(search({ end: '2027-05-04' }));
    assert.equal(res.status, 429);
    assert.equal(res.body.error.code, 'RATE_LIMITED');
    assert.equal(await countOf(`u:${user.id}`), 1);
  });
});

describe('input', () => {
  for (const [label, params] of [
    ['only a start date', { end: null }],
    ['end before start', { start: '2027-05-03', end: '2027-05-01' }],
    ['31 days', { start: '2027-05-01', end: '2027-05-31' }],
    ['start more than 2 years ahead', { start: '2099-01-01', end: '2099-01-02' }],
    ['not a real date', { start: '2027-02-30', end: '2027-03-01' }],
    ['a place that is not an id', { place: 'paris' }],
    ['a radius that is not allowed', { radius: '20000' }],
  ]) {
    it(`${label} → 400, not counted`, async () => {
      const fetchMock = stubOtm();
      const ip = nextIp();
      const res = await ctx.api(ip).get(search(params));
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, 'VALIDATION_ERROR');
      assert.equal(fetchMock.mock.callCount(), 0);
      assert.equal(await countOf(searchSubject(null, ip)), 0);
    });
  }

  it('a past start is allowed (searching for a past trip)', async () => {
    stubOtm();
    const res = await ctx.api(nextIp()).get(search({ start: '2020-01-01', end: '2020-01-05' }));
    assert.equal(res.status, 200);
  });

  it('30 days and the default radius are fine', async () => {
    stubOtm();
    const res = await ctx
      .api(nextIp())
      .get(search({ start: '2027-05-01', end: '2027-05-30', radius: '5000' }));
    assert.equal(res.status, 200);
  });
});

describe('anonymous search log', () => {
  it('written once per first count, never for a repeat or a refused search', async () => {
    stubOtm();
    const user = await newUser();
    const api = asUser(user);
    await api.get(search());
    await api.get(search());
    await seed(`u:${user.id}`, PLANS.free.searchesPerDay);
    await api.get(search({ end: '2027-05-04' }));

    const logs = await SearchLog.find().lean();
    assert.equal(logs.length, 1);
    assert.deepEqual(Object.keys(logs[0]).sort(), [
      '_id',
      'createdAt',
      'endDate',
      'placeKey',
      'searchedOn',
      'startDate',
    ]);
    const daily = await SearchDaily.find().lean();
    assert.equal(daily.length, 1);
    assert.equal(daily[0].count, 1);
    assert.equal(daily[0].travelMonth, '2027-05');
    assert.ok(!JSON.stringify([logs, daily]).includes(user.id));
  });
});

describe('provider failures', () => {
  it("Wandr's OpenTripMap budget used up → 503 and the search is refunded", async () => {
    const fetchMock = stubOtm();
    const user = await newUser();
    const budgetDay = dayKey(BUDGETS.opentripmap.zone);
    await Usage.create({
      _id: `budget:opentripmap:${budgetDay}`,
      count: BUDGETS.opentripmap.perDay,
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    const res = await asUser(user).get(search());
    assert.equal(res.status, 503);
    assert.equal(res.body.error.code, 'OPENTRIPMAP_BUDGET_EXHAUSTED');
    assert.equal(fetchMock.mock.callCount(), 0);
    assert.equal(await countOf(`u:${user.id}`), 0);
  });

  it('OpenTripMap down → 502 and the search stays counted', async () => {
    stubOtm(() => {
      throw new TypeError('fetch failed');
    });
    const user = await newUser();
    const res = await asUser(user).get(search());
    assert.equal(res.status, 502);
    assert.equal(await countOf(`u:${user.id}`), 1);
  });
});

describe('usage', () => {
  it('the response and /me report searchesToday; opening a trip changes nothing', async () => {
    stubOtm();
    const user = await newUser();
    const api = asUser(user);
    assert.deepEqual((await api.get(search())).body.usage, { searchesToday: 1 });
    assert.deepEqual((await api.get(search())).body.usage, { searchesToday: 1 });

    const trip = await ctx
      .api(nextIp())
      .post('/api/trips')
      .set('Authorization', user.auth)
      .send({
        destination: { name: 'Warsaw', latitude: 52.23, longitude: 21.01 },
        startDate: '2027-05-01',
        endDate: '2027-05-03',
      });
    assert.equal(trip.status, 201);
    assert.equal((await api.get(`/api/trips/${trip.body.trip._id}`)).status, 200);

    const me = await api.get('/api/auth/me');
    assert.equal(me.body.usage.searchesToday, 1);
  });
});

describe('geocoding', () => {
  it('a result without an id has no placeId, also from the cache', async () => {
    mock.method(globalThis, 'fetch', async () =>
      json({ results: [{ name: 'Nowhere', latitude: 1, longitude: 2, timezone: 'UTC' }] }),
    );
    const api = ctx.api(nextIp());
    const first = await api.get('/api/geocode?q=Nowhere');
    const cached = await api.get('/api/geocode?q=nowhere');
    assert.equal('placeId' in first.body.results[0], false);
    assert.equal('placeId' in cached.body.results[0], false);
  });

  it('a cached result is the same as the fresh one, without null fields', async () => {
    mock.method(globalThis, 'fetch', async () =>
      json({ results: [{ name: 'Nowhere', latitude: 1, longitude: 2, timezone: 'UTC' }] }),
    );
    const api = ctx.api(nextIp());
    const first = await api.get('/api/geocode?q=Nowhere');
    const cached = await api.get('/api/geocode?q=nowhere');
    assert.deepEqual(cached.body, first.body);
    assert.equal('country' in cached.body.results[0], false);
  });

  it('cached attractions are the same as fresh ones, without null fields', async () => {
    stubOtm();
    const first = await ctx.api(nextIp()).get(search());
    const cached = await ctx.api(nextIp()).get(search());
    assert.deepEqual(cached.body, first.body);
    assert.equal('rate' in cached.body.attractions[0], false);
  });
});

describe("plan changes keep today's count", () => {
  it('100 searches on Plus, then Plus ends: the next new search is over the Free limit', async () => {
    stubOtm();
    const user = await newUser({ fields: { 'stripe.status': 'active' } });
    await seed(`u:${user.id}`, 100);
    assert.equal((await asUser(user).get(search())).status, 200);

    await User.updateOne({ _id: user.id }, { $set: { 'stripe.status': 'canceled' } });
    const over = await asUser(user).get(search({ end: '2027-05-04' }));
    assert.equal(over.status, 429);
    assert.equal(over.body.error.code, 'DAILY_SEARCH_LIMIT');
    assert.equal(over.body.error.details.plan, 'free');
  });

  it('a Free user at the limit who upgrades can search again the same day', async () => {
    stubOtm();
    const user = await newUser();
    await seed(`u:${user.id}`, PLANS.free.searchesPerDay);
    assert.equal((await asUser(user).get(search())).status, 429);
    await User.updateOne({ _id: user.id }, { $set: { 'stripe.status': 'active' } });
    assert.equal((await asUser(user).get(search())).status, 200);
    assert.equal(await countOf(`u:${user.id}`), PLANS.free.searchesPerDay + 1);
  });
});
