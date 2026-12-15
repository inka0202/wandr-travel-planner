import { TRIP_DRAFT_KEY } from './constants.js';
import { toDateOnly, todayISO } from './dates.js';

const VERSION = 1;
const QUERY_KEYS = ['name', 'country', 'lat', 'lng', 'tz', 'start', 'end', 'place'];
// Drafts stored before `place` existed are still valid.
const OPTIONAL_KEYS = new Set(['place']);
const MATCH_KEYS = ['name', 'lat', 'lng', 'start', 'end'];

// Even reading `localStorage` can throw when storage is blocked.
const defaultStorage = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

const isString = (v) => typeof v === 'string';
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);

export const queryFromParams = (params) =>
  Object.fromEntries(QUERY_KEYS.map((key) => [key, params.get(key) ?? '']));

export const draftSearch = (draft) =>
  new URLSearchParams(
    QUERY_KEYS.filter((key) => draft.query[key]).map((key) => [key, draft.query[key]]),
  ).toString();

export const pickAttraction = ({ xid, name, kind, latitude, longitude }) => ({
  xid,
  name,
  kind,
  latitude,
  longitude,
});

const isTimeZone = (tz) => {
  if (!tz || tz === 'auto') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

export const tripPayload = (query, attractions) => ({
  destination: {
    name: query.name,
    country: query.country || undefined,
    latitude: Number(query.lat),
    longitude: Number(query.lng),
    placeId: /^\d{1,12}$/.test(query.place ?? '') ? query.place : undefined,
    timezone: isTimeZone(query.tz) ? query.tz : undefined,
  },
  startDate: query.start,
  endDate: query.end,
  notes: '',
  savedAttractions: attractions.map(pickAttraction),
});

const validAttraction = (a) =>
  a !== null &&
  typeof a === 'object' &&
  isString(a.xid) &&
  a.xid !== '' &&
  isString(a.name) &&
  (a.kind === undefined || isString(a.kind)) &&
  isNumber(a.latitude) &&
  isNumber(a.longitude);

const validDraft = (d) =>
  d !== null &&
  typeof d === 'object' &&
  d.v === VERSION &&
  d.query !== null &&
  typeof d.query === 'object' &&
  QUERY_KEYS.every(
    (key) => isString(d.query[key]) || (OPTIONAL_KEYS.has(key) && d.query[key] === undefined),
  ) &&
  Array.isArray(d.attractions) &&
  d.attractions.every(validAttraction);

export const clearDraft = (storage = defaultStorage()) => {
  try {
    storage?.removeItem(TRIP_DRAFT_KEY);
  } catch {
    // storage blocked: nothing to clear
  }
};

export const readDraft = (storage = defaultStorage()) => {
  let raw;
  try {
    raw = storage?.getItem(TRIP_DRAFT_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const draft = JSON.parse(raw);
    if (validDraft(draft)) return draft;
  } catch {
    // broken JSON: deleted below
  }
  clearDraft(storage);
  return null;
};

export const writeDraft = ({ query, attractions }, storage = defaultStorage()) => {
  const draft = {
    v: VERSION,
    query: Object.fromEntries(QUERY_KEYS.map((key) => [key, query[key] ?? ''])),
    attractions: attractions.map(pickAttraction),
    savedAt: Date.now(),
  };
  try {
    storage?.setItem(TRIP_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // private mode or quota: the user selects "Save trip" again after login
  }
};

export const draftMatches = (draft, query) =>
  MATCH_KEYS.every((key) => draft.query[key] === query[key]);

const startPassed = (draft, now) => {
  const start = toDateOnly(draft.query.start);
  return !start || start < todayISO(now);
};

export const draftAction = ({ draft, query, user, now = new Date() }) => {
  if (!draft) return 'none';
  if (!draftMatches(draft, query)) return 'clear';
  if (startPassed(draft, now)) return 'passed';
  if (!user) return 'restore';
  return user.emailVerified ? 'save' : 'verify';
};

// A save refused for one of these can't work until the plan changes; anything else can be retried.
const BLOCKING_CODES = new Set([
  'TRIP_LIMIT_MANUAL',
  'TRIP_LIMIT_AI',
  'TRIP_LIMIT_PLUS',
  'TRIP_LIMIT_OVER_FREE',
  'PARTNER_NO_TRIPS',
  'EMAIL_NOT_VERIFIED',
]);
export const blocksSaving = (code) => BLOCKING_CODES.has(code);
