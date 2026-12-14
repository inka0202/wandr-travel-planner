import SearchKey from '../models/SearchKey.js';
import SearchLog from '../models/SearchLog.js';
import SearchDaily from '../models/SearchDaily.js';
import { PLANS } from '../config/plans.js';
import { planKeyOf } from '../utils/plan.js';
import { keyedHash } from '../utils/ipHash.js';
import { dayKey, nextMidnight, WARSAW } from '../utils/days.js';
import * as quota from './quotaService.js';

const METRIC = 'search';
const NO_DATE = '-';

export const searchSubject = (user, ip) => (user ? `u:${user._id}` : `g:${keyedHash(ip)}`);

export const placeKeyOf = ({ place, lat, lng }) =>
  place ? `om:${place}` : `ll:${lat.toFixed(2)},${lng.toFixed(2)}`;

const logSearch = async ({ placeKey, day, start, end }) => {
  await SearchLog.create({ placeKey, searchedOn: day, startDate: start, endDate: end });
  await SearchDaily.updateOne(
    { day, placeKey, travelMonth: start ? start.slice(0, 7) : NO_DATE },
    { $inc: { count: 1 } },
    { upsert: true },
  );
};

// A search already counted today passes even at the limit.
export const countSearch = async ({ user, ip, lat, lng, place, start, end }) => {
  const plan = planKeyOf(user);
  const subject = searchSubject(user, ip);
  const placeKey = placeKeyOf({ place, lat, lng });
  const now = new Date();
  const day = dayKey(WARSAW, now);
  const onceKey = keyedHash([subject, placeKey, start ?? NO_DATE, end ?? NO_DATE, day].join('|'));

  try {
    await SearchKey.create({ _id: onceKey, expiresAt: nextMidnight(WARSAW, now) });
  } catch (err) {
    if (err.code !== 11000) throw err;
    return { counted: false, subject, refund: async () => {} };
  }

  try {
    await quota.consumePersonal({
      metric: METRIC,
      subject,
      limit: PLANS[plan].searchesPerDay,
      code: 'DAILY_SEARCH_LIMIT',
      plan,
    });
  } catch (err) {
    await SearchKey.deleteOne({ _id: onceKey });
    throw err;
  }

  await logSearch({ placeKey, day, start: start ?? null, end: end ?? null });
  // The key stays: a retry today is free, and the refunded search isn't counted again.
  return {
    counted: true,
    subject,
    refund: () => quota.refundPersonal({ metric: METRIC, subject }),
  };
};

export const searchesToday = (user) =>
  quota.personalUsed({ metric: METRIC, subject: searchSubject(user) });
