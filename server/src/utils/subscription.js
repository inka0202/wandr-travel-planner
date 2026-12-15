import { PLUS_STATUSES } from './plan.js';

const byCreatedThenId = (a, b) => a.created - b.created || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// The oldest live one, so two live subscriptions always give the same answer.
export const pickSubscription = (subscriptions) => {
  const sorted = [...subscriptions].sort(byCreatedThenId);
  return sorted.find((s) => PLUS_STATUSES.has(s.status)) ?? sorted.at(-1) ?? null;
};

const toDate = (seconds) => (seconds ? new Date(seconds * 1000) : null);

export const subscriptionFields = (sub) => {
  // The period moved from the subscription to its items in API 2025-03-31.
  const item = sub?.items?.data?.[0];
  return {
    subscriptionId: sub?.id ?? null,
    status: sub?.status ?? null,
    priceId: item?.price?.id ?? null,
    currentPeriodEnd: toDate(item?.current_period_end),
    // The portal may cancel at period end through cancel_at instead of the flag.
    cancelAtPeriodEnd: Boolean(sub && (sub.cancel_at_period_end || sub.cancel_at)),
    endedAt: toDate(sub?.ended_at),
  };
};

export const intervalOf = (priceId, prices) =>
  (priceId && Object.keys(prices).find((interval) => prices[interval] === priceId)) || null;

const ENDED = new Set(['canceled', 'incomplete_expired']);
export const isCancellable = (sub) => !ENDED.has(sub.status);
