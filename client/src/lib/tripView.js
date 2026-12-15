import { addDaysISO, toDateOnly, todayISO } from './dates.js';
import { memberCount } from './sharing.js';

// The browser's forecast covers today and the next 6 days.
const FORECAST_DAYS = 7;

// passed → M40a, later → M40; judged in the user's own time zone.
export const forecastState = (trip, now = new Date()) => {
  const today = todayISO(now);
  if (toDateOnly(trip.endDate) < today) return 'passed';
  if (toDateOnly(trip.startDate) > addDaysISO(today, FORECAST_DAYS - 1)) return 'later';
  return 'forecast';
};

export const collaboratorCount = (trip) => Math.max(memberCount(trip) - 1, 0);
