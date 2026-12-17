import SearchDaily from '../models/SearchDaily.js';
import { dayKey, WARSAW } from '../utils/days.js';
import { addDays, buildReport } from '../utils/report.js';

export const yesterday = (now = new Date()) => addDays(dayKey(WARSAW, now), -1);

export const range = async () => {
  const first = await SearchDaily.findOne({}, { day: 1 }).sort({ day: 1 }).lean();
  return { firstDay: first?.day ?? null, lastDay: yesterday() };
};

// A start before the first logged day moves up to it, unless the whole period is before it.
export const report = async ({ place, from, to }) => {
  const { firstDay } = await range();
  const start = firstDay && firstDay > from && firstDay <= to ? firstDay : from;
  const rows = await SearchDaily.find(
    { placeKey: `om:${place}`, day: { $gte: start, $lte: to } },
    { _id: 0, day: 1, travelMonth: 1, count: 1 },
  ).lean();
  return { ...buildReport({ from: start, to, rows }), firstDay };
};
