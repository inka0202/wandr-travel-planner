import { describe, it, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import {
  startTestApp,
  assertNoRealFetch,
  ipFactory,
  ALLOWED_ORIGIN,
  TEST_OTM_KEY,
} from './helpers/testApp.js';

const ctx = await startTestApp();
const nextIp = ipFactory(3);

after(() => ctx.stop());
afterEach(() => {
  mock.restoreAll();
  assertNoRealFetch();
});

// --- canned upstream responses ------------------------------------------------

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const GEOCODE_OK = {
  results: [
    {
      name: 'Warsaw',
      country: 'Poland',
      country_code: 'PL',
      admin1: 'Masovia',
      id: 756135,
      latitude: 52.23,
      longitude: 21.01,
      timezone: 'Europe/Warsaw',
    },
  ],
};

const ATTRACTIONS_OK = [
  {
    xid: 'N1',
    name: 'Old Town',
    kinds: 'historic_districts,interesting_places',
    point: { lat: 52.25, lon: 21.01 },
    dist: 120.4,
    rate: 3,
  },
  { xid: 'N2', name: '', kinds: 'other', point: { lat: 1, lon: 1 }, dist: 1, rate: 1 },
];

/** Stubs fetch with a fixed response and returns the mock (for call counts and URLs). */
const stubFetch = (impl) => mock.method(globalThis, 'fetch', impl);

// --- geocode --------------------------------------------------------------------

describe('GET /api/geocode', () => {
  it('returns matches, and caches by lower-cased query', async () => {
    const fetchMock = stubFetch(async () => json(GEOCODE_OK));
    const api = ctx.api(nextIp());
    const first = await api.get('/api/geocode?q=Warsaw');
    const second = await api.get('/api/geocode?q=warsaw');
    assert.equal(first.status, 200);
    assert.equal(first.body.results[0].timezone, 'Europe/Warsaw');
    assert.equal(first.body.results[0].placeId, '756135');
    assert.deepEqual(second.body, first.body);
    assert.equal(fetchMock.mock.callCount(), 1);
  });

  it('404 GEOCODE_NO_RESULTS when nothing matches, and the miss is cached too', async () => {
    const fetchMock = stubFetch(async () => json({}));
    const api = ctx.api(nextIp());
    for (const q of ['Qwxzzy', 'qwxzzy', '  QWXZZY ']) {
      const res = await api.get(`/api/geocode?q=${encodeURIComponent(q)}`);
      assert.equal(res.status, 404);
      assert.equal(res.body.error.code, 'GEOCODE_NO_RESULTS');
    }
    assert.equal(fetchMock.mock.callCount(), 1);
  });

  it('spaces inside the query are collapsed for the cache key', async () => {
    const fetchMock = stubFetch(async () => json(GEOCODE_OK));
    const api = ctx.api(nextIp());
    await api.get(`/api/geocode?q=${encodeURIComponent('New   York')}`);
    await api.get(`/api/geocode?q=${encodeURIComponent('new york')}`);
    assert.equal(fetchMock.mock.callCount(), 1);
    assert.equal(
      new URL(fetchMock.mock.calls[0].arguments[0]).searchParams.get('name'),
      'New York',
    );
  });

  it('400 for a missing or too long query, without calling upstream', async () => {
    const fetchMock = stubFetch(async () => json(GEOCODE_OK));
    const api = ctx.api(nextIp());
    assert.equal((await api.get('/api/geocode')).body.error.code, 'MISSING_QUERY');
    assert.equal((await api.get('/api/geocode?q=%20%20')).body.error.code, 'MISSING_QUERY');
    const long = await api.get(`/api/geocode?q=${'a'.repeat(101)}`);
    assert.equal(long.status, 400);
    assert.equal(long.body.error.code, 'QUERY_TOO_LONG');
    assert.equal(fetchMock.mock.callCount(), 0);
  });
});

// --- attractions ----------------------------------------------------------------

describe('GET /api/attractions', () => {
  it('uses the configured key, filters unnamed places, and caches', async () => {
    const fetchMock = stubFetch(async () => json(ATTRACTIONS_OK));
    const api = ctx.api(nextIp());
    const res = await api.get('/api/attractions?lat=52.23&lng=21.01');
    assert.equal(res.status, 200);
    assert.deepEqual(
      res.body.attractions.map((a) => a.name),
      ['Old Town'],
    );
    assert.equal(res.body.attractions[0].kind, 'historic districts');
    assert.ok(!JSON.stringify(res.body).includes(TEST_OTM_KEY));

    const url = new URL(fetchMock.mock.calls[0].arguments[0]);
    assert.equal(url.hostname, 'api.opentripmap.com');
    assert.equal(url.searchParams.get('apikey'), TEST_OTM_KEY);

    await api.get('/api/attractions?lat=52.23&lng=21.01');
    assert.equal(fetchMock.mock.callCount(), 1);
  });

  it('400 INVALID_COORD for empty, missing or out-of-range coords, without calling upstream', async () => {
    const fetchMock = stubFetch(async () => json(ATTRACTIONS_OK));
    const api = ctx.api(nextIp());
    for (const qs of ['lat=&lng=', 'lng=1', 'lat=1', 'lat=91&lng=1', 'lat=1&lng=abc']) {
      const res = await api.get(`/api/attractions?${qs}`);
      assert.equal(res.status, 400, qs);
      assert.equal(res.body.error.code, 'INVALID_COORD');
    }
    assert.equal(fetchMock.mock.callCount(), 0);
  });

  it('504 UPSTREAM_TIMEOUT when the upstream call times out', async () => {
    stubFetch(async () => {
      throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    });
    const res = await ctx.api(nextIp()).get('/api/attractions?lat=30.1&lng=30.1');
    assert.equal(res.status, 504);
    assert.equal(res.body.error.code, 'UPSTREAM_TIMEOUT');
  });

  it('502 UPSTREAM_UNAVAILABLE on a network error', async () => {
    stubFetch(async () => {
      throw new TypeError('fetch failed');
    });
    const res = await ctx.api(nextIp()).get('/api/attractions?lat=30.2&lng=30.2');
    assert.equal(res.status, 502);
    assert.equal(res.body.error.code, 'UPSTREAM_UNAVAILABLE');
  });

  it('upstream errors are not cached: the next request tries again', async () => {
    const fetchMock = stubFetch(async () => json({ error: 'boom' }, 500));
    const api = ctx.api(nextIp());
    assert.equal((await api.get('/api/attractions?lat=30.3&lng=30.3')).status, 502);
    assert.equal((await api.get('/api/attractions?lat=30.3&lng=30.3')).status, 502);
    assert.equal(fetchMock.mock.callCount(), 2);
  });

  it('502 ATTRACTIONS_UPSTREAM without leaking the upstream URL or key', async () => {
    stubFetch(async () => json({ error: 'Invalid API key' }, 403));
    const res = await ctx.api(nextIp()).get('/api/attractions?lat=40.1&lng=40.1');
    assert.equal(res.status, 502);
    assert.equal(res.body.error.code, 'ATTRACTIONS_UPSTREAM');
    assert.ok(!JSON.stringify(res.body).includes(TEST_OTM_KEY));
  });
});

// --- rate limit -----------------------------------------------------------------

describe('geocode and search rate limits', () => {
  it('geocode and attractions have separate limits', async () => {
    stubFetch(async (url) =>
      String(url).includes('opentripmap') ? json(ATTRACTIONS_OK) : json(GEOCODE_OK),
    );
    const api = ctx.api(nextIp());
    for (let i = 0; i < 30; i++) await api.get('/api/geocode?q=Warsaw');
    assert.equal((await api.get('/api/geocode?q=Warsaw')).status, 429);
    assert.equal((await api.get('/api/attractions?lat=52.23&lng=21.01')).status, 200);
  });

  it('blocks the 31st request from one IP in the window, not other IPs', async () => {
    stubFetch(async () => json(GEOCODE_OK));
    const api = ctx.api(nextIp());
    for (let i = 1; i <= 30; i++) {
      assert.equal((await api.get('/api/geocode?q=Warsaw')).status, 200, `request #${i}`);
    }
    const blocked = await api.get('/api/geocode?q=Warsaw');
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.error.code, 'RATE_LIMITED');
    assert.equal((await ctx.api(nextIp()).get('/api/geocode?q=Warsaw')).status, 200);
  });
});

// --- CORS -----------------------------------------------------------------------

describe('CORS', () => {
  it('echoes an allowed origin', async () => {
    const res = await ctx.api(nextIp()).get('/health').set('Origin', ALLOWED_ORIGIN);
    assert.equal(res.headers['access-control-allow-origin'], ALLOWED_ORIGIN);
    assert.equal(res.headers['access-control-allow-credentials'], 'true');
  });

  it('sends no allow-origin header for a foreign origin', async () => {
    for (const origin of ['https://evil.example', `${ALLOWED_ORIGIN}.evil.example`, 'null']) {
      const res = await ctx.api(nextIp()).get('/health').set('Origin', origin);
      assert.equal(res.headers['access-control-allow-origin'], undefined, origin);
    }
  });

  it('preflight: allowed origin gets the allowed methods and headers, foreign does not', async () => {
    const preflight = (origin) =>
      ctx
        .api(nextIp())
        .options('/api/trips')
        .set('Origin', origin)
        .set('Access-Control-Request-Method', 'DELETE')
        .set('Access-Control-Request-Headers', 'Authorization, Content-Type');

    const ok = await preflight(ALLOWED_ORIGIN);
    assert.equal(ok.status, 204);
    assert.equal(ok.headers['access-control-allow-origin'], ALLOWED_ORIGIN);
    assert.match(ok.headers['access-control-allow-methods'], /DELETE/);
    assert.match(ok.headers['access-control-allow-headers'], /Authorization/);

    const foreign = await preflight('https://evil.example');
    assert.equal(foreign.headers['access-control-allow-origin'], undefined);
  });
});
