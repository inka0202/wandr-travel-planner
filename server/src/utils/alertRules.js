import { LIMITS } from '../config/plans.js';
import { SNOW_CODES, STORM_CODES, WMO_CODES } from './weatherCodeMap.js';
import { isValidTimeZone } from './timezone.js';
import { dayKey } from './days.js';
import { FORECAST_DAYS, addDaysISO, dateOnly } from './aiForecast.js';

const RULES = LIMITS.alerts;
const SNOW = new Set(SNOW_CODES);
const STORM = new Set(STORM_CODES);
const ORDER = ['storm', 'snow', 'rain', 'tempMax'];
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const known = (v) => v !== null && v !== undefined;
const isIntIn = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

export const locationKey = ({ latitude, longitude, timezone }) =>
  `${latitude.toFixed(2)},${longitude.toFixed(2)},${isValidTimeZone(timezone) ? timezone : 'auto'}`;

export const alertWindow = (trip, now = new Date()) => {
  const zone = isValidTimeZone(trip.destination?.timezone) ? trip.destination.timezone : 'UTC';
  const today = dayKey(zone, now);
  if (dateOnly(trip.endDate) < today) return 'ended';
  if (dateOnly(trip.startDate) > addDaysISO(today, FORECAST_DAYS - 1)) return 'before';
  return 'checking';
};

// The runner's days: null for a value Open-Meteo didn't have.
export const checkAlertDaily = (daily, now = new Date()) => {
  if (!Array.isArray(daily) || daily.length > FORECAST_DAYS) return 'Invalid forecast days';
  const today = dayKey('UTC', now);
  const first = addDaysISO(today, -1);
  const last = addDaysISO(today, FORECAST_DAYS);
  let previous = '';
  for (const day of daily) {
    if (!day || typeof day !== 'object') return 'Invalid forecast day';
    const { date, tempMax, precipitationProb, weatherCode } = day;
    const valid =
      typeof date === 'string' && DATE_ONLY.test(date) && dateOnly(`${date}T00:00:00Z`) === date;
    if (!valid || date <= previous || date < first || date > last) return 'Invalid forecast date';
    previous = date;
    if (known(tempMax) && !isIntIn(tempMax, -90, 60)) return 'Invalid tempMax';
    if (known(precipitationProb) && !isIntIn(precipitationProb, 0, 100)) {
      return 'Invalid precipitationProb';
    }
    if (known(weatherCode) && !(Number.isInteger(weatherCode) && weatherCode in WMO_CODES)) {
      return 'Invalid weather code';
    }
  }
  return null;
};

const flip = (reference, next, changes, part, value) => {
  if (!known(reference[part])) next[part] = value;
  else if (reference[part] !== value) {
    next[part] = value;
    changes.push({ part, on: value });
  }
};

// One trip day against what its audience last heard. A part without a reference only gets one.
export const compareDay = (reference, day) => {
  const ref = reference ?? {};
  const next = {
    rain: ref.rain ?? null,
    tempMax: ref.tempMax ?? null,
    snow: ref.snow ?? null,
    storm: ref.storm ?? null,
  };
  const changes = [];

  if (Number.isInteger(day.weatherCode)) {
    flip(ref, next, changes, 'storm', STORM.has(day.weatherCode));
    flip(ref, next, changes, 'snow', SNOW.has(day.weatherCode));
  }

  const prob = day.precipitationProb;
  if (Number.isInteger(prob)) {
    if (!known(ref.rain)) next.rain = prob >= RULES.rainBaselineSplitPct;
    else if (!ref.rain && prob >= RULES.rainExpectedPct) next.rain = true;
    else if (ref.rain && prob <= RULES.rainNotExpectedPct) next.rain = false;
    // Snow is in the rain chance too, so a snow change says it alone.
    const snowChanged = changes.some((c) => c.part === 'snow');
    if (known(ref.rain) && next.rain !== ref.rain && !snowChanged) {
      changes.push({ part: 'rain', on: next.rain });
    }
  }

  if (Number.isInteger(day.tempMax)) {
    if (!known(ref.tempMax)) next.tempMax = day.tempMax;
    else if (Math.abs(day.tempMax - ref.tempMax) >= RULES.tempDeltaC) {
      changes.push({ part: 'tempMax', delta: day.tempMax - ref.tempMax, tempMax: day.tempMax });
      next.tempMax = day.tempMax;
    }
  }

  return { reference: next, changes: changes.map((c) => ({ ...c, date: day.date })) };
};

const dayLabel = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

const formatDay = (iso) => dayLabel.format(new Date(`${iso}T00:00:00Z`));

const NOUN = { rain: 'rain is', snow: 'snow is', storm: 'storms are' };

const partText = (c) => {
  const day = formatDay(c.date);
  if (c.part === 'tempMax') {
    const way = c.delta > 0 ? 'warmer' : 'colder';
    return `it will be ${Math.abs(c.delta)}° ${way} on ${day} (high ${c.tempMax} °C)`;
  }
  return `${NOUN[c.part]} ${c.on ? 'now' : 'no longer'} expected on ${day}`;
};

const byImportance = (a, b) =>
  ORDER.indexOf(a.part) - ORDER.indexOf(b.part) || a.date.localeCompare(b.date);

export const alertText = (changes) => {
  if (!changes.length) return null;
  const parts = [...changes].sort(byImportance).map(partText);
  const shown = RULES.changesInWords;
  if (parts.length <= shown) {
    return `Forecast update: ${parts.length === 1 ? parts[0] : `${parts[0]}, and ${parts[1]}`}.`;
  }
  const more = parts.length - shown;
  const tail = `${more} more ${more === 1 ? 'change' : 'changes'}`;
  return `Forecast update: ${parts.slice(0, shown).join(', ')}, and ${tail}.`;
};
