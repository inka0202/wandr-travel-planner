// API_BASE_URL=… JOBS_TOKEN=… node scripts/jobs/alerts.js. Its logs are public: counts only.
import { pathToFileURL } from 'node:url';
import { FORECAST_PARAMS } from '../../src/utils/forecast.js';

const OPEN_METEO = 'https://api.open-meteo.com/v1/forecast';
const REQUEST_MS = 30_000;
const PAUSE_MS = 1000;

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// One retry on a network error or 5xx (e.g. a deploy restart).
const request = async (fetchFn, url, init) => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const res = await fetchFn(url, { ...init, signal: AbortSignal.timeout(REQUEST_MS) });
      if (res.status < 500 || attempt === 2) return res;
    } catch (err) {
      if (attempt === 2) throw err;
    }
  }
};

const valueOr = (list, i) => list?.[i] ?? null;

const toDaily = (data) =>
  data.daily.time.map((date, i) => {
    const temp = valueOr(data.daily.temperature_2m_max, i);
    return {
      date,
      tempMax: temp === null ? null : Math.round(temp),
      precipitationProb: valueOr(data.daily.precipitation_probability_max, i),
      weatherCode: valueOr(data.daily.weather_code, i),
    };
  });

const forecastFor = async (fetchFn, { latitude, longitude, timezone }) => {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    timezone,
    forecast_days: FORECAST_PARAMS.forecast_days,
    daily: FORECAST_PARAMS.daily,
  });
  const res = await request(fetchFn, `${OPEN_METEO}?${params}`);
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}`);
  return toDaily(await res.json());
};

export const runAlerts = async ({ apiBaseUrl, token, fetchFn = fetch, wait = pause }) => {
  const headers = { authorization: `Bearer ${token}` };
  const listed = await request(fetchFn, `${apiBaseUrl}/jobs/alerts/locations`, { headers });
  if (!listed.ok) throw new Error(`Locations: ${listed.status}`);
  const { locations } = await listed.json();

  const forecasts = [];
  let failed = 0;
  for (const [i, location] of locations.entries()) {
    if (i > 0) await wait(PAUSE_MS);
    try {
      forecasts.push({ key: location.key, daily: await forecastFor(fetchFn, location) });
    } catch {
      failed += 1;
    }
  }

  const sent = await request(fetchFn, `${apiBaseUrl}/jobs/alerts/forecasts`, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({ forecasts }),
  });
  if (!sent.ok) throw new Error(`Forecasts: ${sent.status}`);
  return { locations: locations.length, failed, ...(await sent.json()) };
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { API_BASE_URL, JOBS_TOKEN } = process.env;
  if (!API_BASE_URL || !JOBS_TOKEN) {
    console.error('API_BASE_URL and JOBS_TOKEN are required');
    process.exit(1);
  }
  runAlerts({ apiBaseUrl: API_BASE_URL.replace(/\/$/, ''), token: JOBS_TOKEN })
    .then((counts) => console.log('[alerts]', JSON.stringify(counts)))
    .catch((err) => {
      console.error('[alerts] failed:', err.message);
      process.exit(1);
    });
}
