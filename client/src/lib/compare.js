import { addDaysISO, toDateOnly } from './dates.js';
import { forecastState } from './tripView.js';
import { errorMessage, MESSAGES as M } from './messages.js';

const OBJECT_ID = /^[a-f\d]{24}$/i;

export const parseIds = (value, range) => {
  if (!range || typeof value !== 'string' || !value) return null;
  const ids = value.split(',');
  if (ids.length < range.min || ids.length > range.max) return null;
  if (!ids.every((id) => OBJECT_ID.test(id))) return null;
  if (new Set(ids.map((id) => id.toLowerCase())).size !== ids.length) return null;
  return ids;
};

const tripDays = (trip) => {
  const days = [];
  const end = toDateOnly(trip.endDate);
  for (let day = toDateOnly(trip.startDate); day && day <= end; day = addDaysISO(day, 1)) {
    days.push(day);
  }
  return days;
};

const average = (values) => Math.round(values.reduce((a, b) => a + b, 0) / values.length);

// `result`: undefined while loading, then `{ error }` or `{ data }` (the forecast).
export const weatherCell = (trip, result, now = new Date()) => {
  const state = forecastState(trip, now);
  if (state !== 'forecast') return { state };
  if (!result) return { state: 'loading' };
  if (result.error || !result.data) return { state: 'error' };
  const all = tripDays(trip);
  const wanted = new Set(all);
  const days = result.data.daily.filter((d) => wanted.has(d.date));
  // The user's date and the destination's can differ by a day.
  if (!days.length) {
    const last = result.data.daily.at(-1)?.date;
    return { state: last && all[0] > last ? 'later' : 'passed' };
  }
  return {
    state: 'forecast',
    high: average(days.map((d) => d.tempMax)),
    low: average(days.map((d) => d.tempMin)),
    rain: Math.max(...days.map((d) => d.precipitationProb)),
    wind: Math.max(...days.map((d) => d.windMax)),
    days: days.length,
    total: all.length,
  };
};

export const comfortDistance = (high, { min, max }) => {
  if (high < min) return min - high;
  if (high > max) return high - max;
  return 0;
};

export const weightedRating = (ratings) =>
  ratings?.count ? Math.round((ratings.sum / ratings.count) * 10) / 10 : null;

// Nulls don't compete; fewer than two values or all equal → none, ties → all.
export const best = (values, { higher = false } = {}) => {
  const competing = values.filter((v) => v != null);
  if (competing.length < 2 || competing.every((v) => v === competing[0])) return new Set();
  const top = higher ? Math.max(...competing) : Math.min(...competing);
  return new Set(values.flatMap((v, i) => (v === top ? [i] : [])));
};

export const placesText = (n) => {
  if (n === 0) return M.NO_PLACES;
  return n === 1 ? M.ONE_PLACE : M.PLACES(n);
};

const LOAD_CODES = new Set(['PLUS_REQUIRED', 'RATE_LIMITED', 'VALIDATION_ERROR']);

// Any other answer from the server is M80.
export const loadErrorText = (err, range) => {
  const code = err?.response?.data?.error?.code;
  if (err?.response && !LOAD_CODES.has(code)) return M.M80;
  return errorMessage(err, { on: 'compare', compare: range });
};

// Selection on My Trips lives in the address, so "Change trips" can come back ticked.
export const selectionFrom = (params, tripIds) => {
  if (params.get('select') !== '1') return null;
  const known = new Set(tripIds);
  const picked = (params.get('trips') ?? '').split(',').filter((id) => known.has(id));
  return [...new Set(picked)];
};
