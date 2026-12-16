import { MESSAGES as M } from './messages.js';

// A 403 with one of these means the plan may have changed: /me is read again.
export const PLAN_CHANGE_CODES = new Set([
  'PLUS_REQUIRED',
  'TRIP_FROZEN',
  'TRIP_OVER_FREE_LIMIT',
  'TRIP_LIMIT_OVER_FREE',
  'SHARING_FROZEN',
  'CHAT_READ_ONLY',
  'AI_FREE_SCOPE',
  'AI_EDITORS_WITH_PLUS_ONLY',
]);

export const isPlanChange = (err) =>
  err?.response?.status === 403 && PLAN_CHANGE_CODES.has(err.response.data?.error?.code);

// Rounded down: the badge never promises more than the prices give.
export const savePercent = (month, year) => {
  if (!month?.amount || !year?.amount) return null;
  return Math.floor((1 - year.amount / (month.amount * 12)) * 100);
};

export const formatPrice = ({ amount, currency }) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format(
    amount / 100,
  );

export const billingState = (user, planKey, billing) => {
  if (!user.emailVerified) return 'unverified';
  if (user.accountType === 'partner') return 'partner';
  if (planKey !== 'plus') return 'free';
  if (billing?.paymentFailed) return 'pastDue';
  if (billing?.cancelAtPeriodEnd) return 'cancelled';
  return 'renewing';
};

export const upgradeAction = (user, planKey) => {
  if (!user) return 'login';
  if (!user.emailVerified) return user.accountType === 'partner' ? 'none' : 'verify';
  return planKey === 'free' ? 'picker' : 'none';
};

// The owner counts as one of maxMembers.
const people = (plus) => plus.maxMembers - 1;

export const benefitLines = (plus) => [
  M.BENEFIT_SEARCHES(plus.searchesPerDay),
  M.BENEFIT_TRIPS(plus.trips.total),
  M.BENEFIT_SHARING(people(plus)),
  M.BENEFIT_AI(plus.aiMessagesPerDay),
  M.BENEFIT_EXTRAS,
];

const included = (on) => (on ? M.INCLUDED : M.NOT_INCLUDED);

export const comparisonRows = (free, plus) => [
  { label: M.ROW_SEARCHES, free: String(free.searchesPerDay), plus: String(plus.searchesPerDay) },
  { label: M.ROW_TRIPS, free: String(free.trips.total), plus: String(plus.trips.total) },
  {
    label: M.ROW_SHARING,
    free: free.canShare ? M.CELL_PEOPLE(people(free)) : M.NOT_INCLUDED,
    plus: plus.canShare ? M.CELL_PEOPLE(people(plus)) : M.NOT_INCLUDED,
  },
  {
    label: M.ROW_AI,
    free: M.CELL_AI_OWN(free.aiMessagesPerDay),
    plus: M.CELL_AI_ALL(plus.aiMessagesPerDay),
  },
  { label: M.ROW_FOLDERS, free: included(free.folders), plus: included(plus.folders) },
  { label: M.ROW_COMPARE, free: included(free.compare), plus: included(plus.compare) },
  { label: M.ROW_ALERTS, free: included(free.alerts), plus: included(plus.alerts) },
];

// One dismissal per downgrade: a later downgrade has another end date.
export const downgradeKey = (planKey, billing) =>
  planKey === 'free' && billing?.endedAt ? billing.endedAt : null;
