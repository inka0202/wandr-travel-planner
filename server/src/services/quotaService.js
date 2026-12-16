import { ApiError } from '../utils/ApiError.js';
import { BUDGETS } from '../config/plans.js';
import { dayKey, nextMidnight, WARSAW } from '../utils/days.js';
import * as usage from './usage.js';
import * as cache from './cacheStore.js';

const HOUR = 60 * 60 * 1000;
// Budget counters stay 31 days for the admin panel's usage history.
const BUDGET_KEEP_MS = 31 * 24 * HOUR;

const BUDGET_CODES = {
  geocode: 'GEOCODE_BUDGET_EXHAUSTED',
  opentripmap: 'OPENTRIPMAP_BUDGET_EXHAUSTED',
  gemini: 'AI_BUDGET_EXHAUSTED',
  email: 'EMAIL_BUDGET_EXHAUSTED',
};

// Identical cold requests share one provider call. Losing this on a restart costs nothing.
const inFlight = new Map();

const budgetId = (name, now = new Date()) => `budget:${name}:${dayKey(BUDGETS[name].zone, now)}`;

// `limit` lets email stop lower priorities early; the default is the whole budget.
export const spendBudget = async (name, limit = BUDGETS[name].perDay) => {
  const now = new Date();
  const resetsAt = nextMidnight(BUDGETS[name].zone, now);
  const result = await usage.incrementIfBelow(
    budgetId(name, now),
    limit,
    new Date(resetsAt.getTime() + BUDGET_KEEP_MS),
  );
  if (!result.ok) {
    throw new ApiError(503, `Daily ${name} budget used up`, BUDGET_CODES[name], { resetsAt });
  }
};

// Only for requests that never reached the provider's quota (e.g. an email Brevo refused).
export const refundBudget = (name) => usage.decrement(budgetId(name));

export const budgetUsed = (name) => usage.getCount(budgetId(name));

export const budgetStatus = async (name) => ({
  available: (await budgetUsed(name)) < BUDGETS[name].perDay,
  resetsAt: nextMidnight(BUDGETS[name].zone),
});

const notFoundError = (notFound) => new ApiError(404, 'Nothing found', notFound.code);

/**
 * @param {object} options
 * @param {string} options.budget  a BUDGETS key
 * @param {string} options.cacheKey
 * @param {number} options.ttlMs
 * @param {{ code: string, ttlMs: number }} [options.notFound]  provider 404 worth caching
 * @param {() => Promise<any>} options.fetch
 */
export const callProvider = async ({ budget, cacheKey, ttlMs, notFound, fetch }) => {
  const cached = await cache.get(cacheKey);
  if (cached.hit) {
    if (cached.notFound) throw notFoundError(notFound);
    return cached.value;
  }

  const pending = inFlight.get(cacheKey);
  if (pending) return pending;

  const call = (async () => {
    await spendBudget(budget);
    try {
      const value = await fetch();
      await cache.set(cacheKey, value, ttlMs);
      return value;
    } catch (err) {
      if (notFound && err instanceof ApiError && err.code === notFound.code) {
        await cache.setNotFound(cacheKey, notFound.ttlMs);
      }
      throw err;
    }
  })();
  inFlight.set(cacheKey, call);
  try {
    return await call;
  } finally {
    inFlight.delete(cacheKey);
  }
};

const personalKey = (metric, subject) => `${metric}:${subject}:${dayKey(WARSAW)}`;

// Personal daily limits reset at Warsaw midnight. The caller decides the code.
export const consumePersonal = async ({ metric, subject, limit, code, plan }) => {
  const resetsAt = nextMidnight(WARSAW);
  const result = await usage.incrementIfBelow(personalKey(metric, subject), limit, resetsAt);
  if (!result.ok) throw new ApiError(429, 'Daily limit reached', code, { plan, resetsAt });
  return { counted: true, count: result.count };
};

// A request that failed because of the provider doesn't count.
export const refundPersonal = ({ metric, subject }) =>
  usage.decrement(personalKey(metric, subject));

export const personalUsed = ({ metric, subject }) => usage.getCount(personalKey(metric, subject));
