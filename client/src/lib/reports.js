import { MESSAGES as M } from './messages.js';
import { formatDay } from './reportText.js';

export const PRESETS = [7, 30, 90];
export const DEFAULT_PRESET = 30;

const DAY_MS = 24 * 60 * 60 * 1000;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const PLACE = /^\d{1,12}$/;
const LABEL_MAX = 100;

// Days are UTC labels, as on the server.
const toMs = (day) => Date.parse(`${day}T00:00:00Z`);
export const addDays = (day, n) => new Date(toMs(day) + n * DAY_MS).toISOString().slice(0, 10);
export const dayCount = (from, to) => Math.round((toMs(to) - toMs(from)) / DAY_MS) + 1;

const isDay = (value) =>
  typeof value === 'string' && ISO_DAY.test(value) && addDays(value, 0) === value;

// The server moves a start before the first data day up to it; the presets do the same.
export const presetPeriod = (days, { firstDay, lastDay }) => {
  const from = addDays(lastDay, -(days - 1));
  return {
    from: firstDay && from < firstDay && firstDay <= lastDay ? firstDay : from,
    to: lastDay,
  };
};

export const periodKind = ({ from, to }, range) =>
  PRESETS.find((days) => {
    const preset = presetPeriod(days, range);
    return preset.from === from && preset.to === to;
  }) ?? 'custom';

export const customError = ({ from, to }, { firstDay, lastDay }, maxDays) => {
  if (!isDay(from) || !isDay(to)) return M.M94c;
  if (to > lastDay) return M.M94b;
  if (firstDay && from < firstDay) return M.M94a(formatDay(firstDay));
  if (from > to) return M.M45;
  if (dayCount(from, to) > maxDays) return M.M94;
  return null;
};

const label = (value, optional) =>
  value === null ? optional : value.trim().length > 0 && value.length <= LABEL_MAX;

export const readReportQuery = (params) => {
  const q = Object.fromEntries(
    ['place', 'name', 'region', 'country', 'from', 'to'].map((key) => [key, params.get(key)]),
  );
  const valid =
    PLACE.test(q.place ?? '') &&
    label(q.name, false) &&
    label(q.region, true) &&
    label(q.country, true) &&
    isDay(q.from) &&
    isDay(q.to) &&
    q.from <= q.to;
  return valid ? q : null;
};

export const reportQueryString = ({ place, name, region, country, from, to }) => {
  const params = new URLSearchParams({ place, name });
  if (region) params.set('region', region);
  if (country) params.set('country', country);
  params.set('from', from);
  params.set('to', to);
  return params.toString();
};

export const placeLine = ({ name, region, country }) =>
  [name, region, country].filter(Boolean).join(', ');

export const organisationNameError = (value, fixed) => {
  const name = value.trim();
  if (name.length < (fixed?.organisationNameMinChars ?? 1)) return M.M98;
  if (fixed && name.length > fixed.organisationNameMaxChars) {
    return M.M98a(fixed.organisationNameMaxChars);
  }
  return null;
};

export const landingPath = (user) => (user?.accountType === 'partner' ? '/reports' : '/trips');
