// A copy of server/src/utils/reportText.js, kept equal by test/reportText.parity.test.js.

const LOCALE = 'en-US';
const fmt = (options) => new Intl.DateTimeFormat(LOCALE, { ...options, timeZone: 'UTC' });
const FULL = fmt({ month: 'short', day: 'numeric', year: 'numeric' });
const MONTH_DAY = fmt({ month: 'short', day: 'numeric' });
const MONTH_YEAR = fmt({ month: 'short', year: 'numeric' });

const asDate = (day) => new Date(`${day}T00:00:00Z`);

export const RANGE_SEPARATOR = ' – ';

export const formatDay = (day) => FULL.format(asDate(day));

export const formatPeriod = (from, to) => {
  if (from === to) return formatDay(from);
  const start =
    from.slice(0, 4) === to.slice(0, 4) ? MONTH_DAY.format(asDate(from)) : formatDay(from);
  return `${start}${RANGE_SEPARATOR}${formatDay(to)}`;
};

export const formatMonth = (month) => MONTH_YEAR.format(asDate(`${month}-01`));

const nextDay = (day) => new Date(asDate(day).getTime() + 24 * 60 * 60 * 1000);

// Buckets never cross months.
const isWholeMonth = ({ from, to }) => from.endsWith('-01') && nextDay(to).getUTCDate() === 1;

// A cut week or month shows its real dates.
export const bucketLabel = (bucket, grouping) => {
  if (grouping === 'day') return formatDay(bucket.from);
  if (grouping === 'month' && isWholeMonth(bucket)) return formatMonth(bucket.from.slice(0, 7));
  return formatPeriod(bucket.from, bucket.to);
};

export const REPORT_TEXT = Object.freeze({
  BRAND: 'Wandr',
  TITLE: 'Planning-trend report',
  PREPARED: (organisation) => `Prepared for ${organisation}`,
  GENERATED: (date) => `Generated ${date}`,
  DATA_FROM: (date) => `Data available from ${date}`,
  TOTAL: 'Total searches',
  AVERAGE: 'Daily average',
  BUSIEST: 'Busiest day',
  OVER_TIME: 'Searches over time',
  GROUPING: Object.freeze({ day: 'By day', week: 'By week', month: 'By month' }),
  PLAN_TO_GO: 'When travellers plan to go',
  BUCKET_HEADER: Object.freeze({ day: 'Date', week: 'Week', month: 'Month' }),
  SEARCHES: 'Searches',
  TRAVEL_MONTH: 'Travel month',
  SHARE: 'Share',
  NO_DATES: 'No dates',
  NOTE: 'A search counts once per person, place and travel dates each day. Searches are anonymous: Wandr stores no names, accounts or IP addresses with them.',
  M97: (city) => `No searches for ${city} in this period.`,
});
