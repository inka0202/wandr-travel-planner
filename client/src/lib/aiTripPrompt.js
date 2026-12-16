import { todayISO } from './dates.js';

export const NOT_NOW_KEY = 'wandr:aiPromptNotNow';

/**
 * @param {object} args
 * @param {object|null} args.user
 * @param {object|null} args.plan  `/me` plan: key, limits (PLANS), fixed (LIMITS)
 * @param {object|null} args.trips  `/me` trips: manual, ai, overFreeLimit
 * @param {string} args.startDate  the searched start, YYYY-MM-DD
 * @param {number} args.notNow  "Not now" presses in this browser session
 * @returns {'popup' | 'small' | null}
 */
export const promptKind = ({ user, plan, trips, startDate, notNow, now = new Date() }) => {
  if (!user?.emailVerified || !plan || !trips) return null;
  if (startDate < todayISO(now)) return null;
  if (notNow >= plan.fixed.aiTripPrompt.notNowPerSession) return null;
  const kind = plan.limits.aiTripPrompt;
  const { ai, total } = plan.limits.trips;
  if (kind === 'popup') {
    return !trips.overFreeLimit && trips.ai < ai ? 'popup' : null;
  }
  if (kind === 'small') {
    return total === null || trips.manual + trips.ai < total ? 'small' : null;
  }
  return null;
};
