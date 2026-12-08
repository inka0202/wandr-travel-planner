export const WARSAW = 'Europe/Warsaw';
export const PACIFIC = 'America/Los_Angeles';

const formatters = new Map();

const wallClock = (zone, ms) => {
  let fmt = formatters.get(zone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    formatters.set(zone, fmt);
  }
  const p = {};
  for (const { type, value } of fmt.formatToParts(ms)) p[type] = Number(value);
  return p;
};

// Milliseconds ahead of UTC (opposite sign to getTimezoneOffset).
const offsetAt = (zone, ms) => {
  const p = wallClock(zone, ms);
  const wallAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return wallAsUtc - Math.floor(ms / 1000) * 1000;
};

export const dayKey = (zone, now = new Date()) => {
  const { year, month, day } = wallClock(zone, +now);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

// Offset is taken at the result, so 23- and 25-hour days work.
export const nextMidnight = (zone, now = new Date()) => {
  const { year, month, day } = wallClock(zone, +now);
  const midnightAsUtc = Date.UTC(year, month - 1, day + 1);
  const guess = midnightAsUtc - offsetAt(zone, midnightAsUtc);
  return new Date(midnightAsUtc - offsetAt(zone, guess));
};
