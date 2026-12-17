import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runAlerts } from '../scripts/jobs/alerts.js';

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const openMeteo = {
  daily: {
    time: ['2026-12-17', '2026-12-18'],
    temperature_2m_max: [3.6, null],
    precipitation_probability_max: [null, 80],
    weather_code: [71, 3],
  },
};

const locations = [
  { key: '54.35,18.65,auto', latitude: 54.35, longitude: 18.65, timezone: 'auto' },
  { key: '1.00,2.00,Europe/Warsaw', latitude: 1, longitude: 2, timezone: 'Europe/Warsaw' },
];

const fakeServer = ({ failMeteo = () => false, failPostOnce = false } = {}) => {
  const calls = [];
  let posts = 0;
  const fetchFn = async (url, init = {}) => {
    calls.push({ url, init });
    if (url.endsWith('/jobs/alerts/locations')) return json({ locations });
    if (url.endsWith('/jobs/alerts/forecasts')) {
      posts += 1;
      if (failPostOnce && posts === 1) return json({}, 503);
      return json({ trips: 2, alerts: 1 });
    }
    const lat = new URL(url).searchParams.get('latitude');
    if (failMeteo(lat)) throw new TypeError('fetch failed');
    return json(openMeteo);
  };
  return { fetchFn, calls };
};

const run = (fetchFn) =>
  runAlerts({ apiBaseUrl: 'https://api.test/api', token: 'secret', fetchFn, wait: async () => {} });

describe('alerts runner', () => {
  it('locations → one forecast each → one POST with the days, nulls kept', async () => {
    const { fetchFn, calls } = fakeServer();
    const result = await run(fetchFn);
    assert.deepEqual(result, { locations: 2, failed: 0, trips: 2, alerts: 1 });

    assert.equal(calls[0].init.headers.authorization, 'Bearer secret');
    const meteo = new URL(calls[1].url);
    assert.equal(meteo.origin + meteo.pathname, 'https://api.open-meteo.com/v1/forecast');
    assert.equal(meteo.searchParams.get('timezone'), 'auto');
    assert.equal(meteo.searchParams.get('forecast_days'), '7');

    const post = calls.at(-1);
    assert.equal(post.init.method, 'POST');
    const { forecasts } = JSON.parse(post.init.body);
    assert.equal(forecasts.length, 2);
    assert.deepEqual(forecasts[0].daily, [
      { date: '2026-12-17', tempMax: 4, precipitationProb: null, weatherCode: 71 },
      { date: '2026-12-18', tempMax: null, precipitationProb: 80, weatherCode: 3 },
    ]);
  });

  it('a failed location is skipped; a 5xx POST is retried once', async () => {
    const { fetchFn, calls } = fakeServer({ failMeteo: (lat) => lat === '1', failPostOnce: true });
    const result = await run(fetchFn);
    assert.equal(result.failed, 1);
    const posts = calls.filter((c) => c.url.endsWith('/forecasts'));
    assert.equal(posts.length, 2);
    assert.deepEqual(
      JSON.parse(posts[1].init.body).forecasts.map((f) => f.key),
      ['54.35,18.65,auto'],
    );
  });

  it('a refused token stops the run', async () => {
    const fetchFn = async () => json({ error: { code: 'NOT_FOUND' } }, 404);
    await assert.rejects(run(fetchFn), /Locations: 404/);
  });
});
