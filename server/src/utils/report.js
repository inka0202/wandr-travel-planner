import { LIMITS } from '../config/plans.js';

const DAY_MS = 24 * 60 * 60 * 1000;
export const NO_DATE = '-';

// Days are UTC labels, so a daylight-saving change can't double or drop one.
const toMs = (day) => Date.parse(`${day}T00:00:00Z`);
const fromMs = (ms) => new Date(ms).toISOString().slice(0, 10);

export const addDays = (day, n) => fromMs(toMs(day) + n * DAY_MS);
export const dayCount = (from, to) => Math.round((toMs(to) - toMs(from)) / DAY_MS) + 1;

export const daysBetween = (from, to) =>
  Array.from({ length: dayCount(from, to) }, (_, i) => addDays(from, i));

export const checkReportPeriod = (from, to, yesterday) => {
  if (to > yesterday) return 'to must be yesterday or earlier';
  if (from > to) return 'from must not be after to';
  if (dayCount(from, to) > LIMITS.reports.maxDays) {
    return `Period max ${LIMITS.reports.maxDays} days`;
  }
  return null;
};

export const groupingFor = (days) => (days <= 31 ? 'day' : days <= 92 ? 'week' : 'month');

// Weeks run Monday to Sunday.
const bucketEnd = (day, grouping, to) => {
  let end = day;
  if (grouping === 'week') {
    const weekday = new Date(toMs(day)).getUTCDay(); // 0 = Sunday
    end = addDays(day, (7 - weekday) % 7);
  } else if (grouping === 'month') {
    const d = new Date(toMs(day));
    end = fromMs(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
  }
  return end < to ? end : to;
};

const percent = (count, total) => (total ? Math.round((count / total) * 100) : 0);

export const buildReport = ({ from, to, rows }) => {
  const byDay = new Map();
  const byMonth = new Map();
  for (const { day, travelMonth, count } of rows) {
    byDay.set(day, (byDay.get(day) ?? 0) + count);
    byMonth.set(travelMonth, (byMonth.get(travelMonth) ?? 0) + count);
  }

  const days = daysBetween(from, to).map((day) => ({ day, count: byDay.get(day) ?? 0 }));
  const total = days.reduce((sum, d) => sum + d.count, 0);
  const busiest = days.reduce((best, d) => (d.count > (best?.count ?? 0) ? d : best), null);

  const grouping = groupingFor(days.length);
  const overTime = [];
  for (let i = 0; i < days.length;) {
    const end = bucketEnd(days[i].day, grouping, to);
    const bucket = { from: days[i].day, to: end, count: 0 };
    while (i < days.length && days[i].day <= end) bucket.count += days[i++].count;
    overTime.push(bucket);
  }

  // Oldest month first; searches without dates last.
  const travelMonths = [...byMonth]
    .filter(([, count]) => count > 0)
    .sort(([a], [b]) => (a === NO_DATE) - (b === NO_DATE) || a.localeCompare(b))
    .map(([month, count]) => ({
      month: month === NO_DATE ? null : month,
      count,
      share: percent(count, total),
    }));

  return {
    from,
    to,
    grouping,
    summary: {
      total,
      dailyAverage: Math.round((total / days.length) * 10) / 10,
      busiestDay: busiest && { day: busiest.day, count: busiest.count },
    },
    overTime,
    travelMonths,
    days,
  };
};

const ASCII = { ł: 'l', Ł: 'l', ß: 'ss', æ: 'ae', Æ: 'ae', ø: 'o', Ø: 'o', đ: 'd', Đ: 'd' };

export const citySlug = (name) =>
  name
    .replace(/[łŁßæÆøØđĐ]/g, (c) => ASCII[c])
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'city';

export const reportFileName = ({ name, from, to }, ext) =>
  `wandr-report-${citySlug(name)}-${from}-${to}.${ext}`;

// A leading = + - @ (or tab, carriage return) would run as a formula in a spreadsheet.
export const csvCell = (value) => {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
