import { WMO_CODES } from './weatherCodeMap.js';
import { isValidTimeZone } from './timezone.js';
import { dayKey } from './days.js';

export const FORECAST_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export const addDaysISO = (iso, days) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

export const dateOnly = (d) => new Date(d).toISOString().slice(0, 10);

const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

const DAY_FIELDS = {
  tempMax: [-90, 60],
  tempMin: [-90, 60],
  precipitationProb: [0, 100],
  windMax: [0, 500],
};

// Dates in UTC from yesterday to today + 7, which covers every time zone.
export const checkForecast = (forecast, now = new Date()) => {
  if (forecast === null || forecast === undefined) return null;
  if (typeof forecast !== 'object' || Array.isArray(forecast)) return 'Invalid forecast';
  if (!isValidTimeZone(forecast.timezone)) return 'Invalid forecast timezone';
  const { daily } = forecast;
  if (!Array.isArray(daily) || daily.length > FORECAST_DAYS) return 'Invalid forecast days';

  const today = dayKey('UTC', now);
  const first = addDaysISO(today, -1);
  const last = addDaysISO(today, FORECAST_DAYS);
  let previous = '';
  for (const day of daily) {
    if (!day || typeof day !== 'object') return 'Invalid forecast day';
    const { date, weatherCode } = day;
    const ms =
      typeof date === 'string' && DATE_ONLY.test(date) ? Date.parse(`${date}T00:00:00Z`) : NaN;
    if (Number.isNaN(ms) || dateOnly(ms) !== date) return 'Invalid forecast date';
    if (date <= previous || date < first || date > last) return 'Invalid forecast date';
    previous = date;
    if (!Number.isInteger(weatherCode) || !(weatherCode in WMO_CODES)) {
      return 'Invalid weather code';
    }
    for (const [field, [min, max]] of Object.entries(DAY_FIELDS)) {
      if (!isInt(day[field], min, max)) return `Invalid ${field}`;
    }
  }
  return null;
};
