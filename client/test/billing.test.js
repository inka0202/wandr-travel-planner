import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MESSAGES as M } from '../src/lib/messages.js';
import {
  benefitLines,
  billingState,
  comparisonRows,
  downgradeKey,
  formatPrice,
  isPlanChange,
  savePercent,
  upgradeAction,
} from '../src/lib/billing.js';

// Shaped like /plans; numbers differ from PLANS on purpose, so nothing is hard-coded.
const free = {
  searchesPerDay: 61,
  trips: { total: 4 },
  aiMessagesPerDay: 6,
  canShare: false,
  maxMembers: 0,
  folders: false,
  compare: null,
  alerts: false,
};
const plus = {
  searchesPerDay: 151,
  trips: { total: 101 },
  aiMessagesPerDay: 26,
  canShare: true,
  maxMembers: 9,
  folders: true,
  compare: { min: 2, max: 3 },
  alerts: true,
};

const user = (fields = {}) => ({ emailVerified: true, accountType: 'user', ...fields });

describe('prices', () => {
  it('Save [n]% is rounded down from the two prices', () => {
    const month = { amount: 299, currency: 'eur' };
    assert.equal(savePercent(month, { amount: 2499, currency: 'eur' }), 30);
    assert.equal(savePercent(month, { amount: 2690, currency: 'eur' }), 25);
    assert.equal(savePercent(null, { amount: 2499 }), null);
  });

  it('formats euros from cents', () => {
    assert.equal(formatPrice({ amount: 299, currency: 'eur' }), '€2.99');
    assert.equal(formatPrice({ amount: 2499, currency: 'eur' }), '€24.99');
  });
});

describe('billingState', () => {
  it('one state per account and subscription', () => {
    const cases = [
      [user({ emailVerified: false }), 'unverified', null, 'unverified'],
      [user({ accountType: 'partner' }), 'partner', null, 'partner'],
      [user({ accountType: 'partner', emailVerified: false }), 'unverified', null, 'partner'],
      [user(), 'free', null, 'free'],
      [user(), 'free', { status: 'canceled', endedAt: '2026-12-01' }, 'free'],
      [user(), 'plus', { paymentFailed: false, cancelAtPeriodEnd: false }, 'renewing'],
      [user(), 'plus', { paymentFailed: false, cancelAtPeriodEnd: true }, 'cancelled'],
      [user(), 'plus', { paymentFailed: true, cancelAtPeriodEnd: true }, 'pastDue'],
    ];
    for (const [u, key, billing, state] of cases) {
      assert.equal(billingState(u, key, billing), state, state);
    }
  });
});

describe('upgradeAction', () => {
  it('guest → login, unverified → verify, Free → picker, Plus and Partner → none', () => {
    assert.equal(upgradeAction(null, 'guest'), 'login');
    assert.equal(upgradeAction(user({ emailVerified: false }), 'unverified'), 'verify');
    assert.equal(upgradeAction(user(), 'free'), 'picker');
    assert.equal(upgradeAction(user({ isAdmin: true }), 'free'), 'picker');
    assert.equal(upgradeAction(user(), 'plus'), 'none');
    assert.equal(upgradeAction(user({ accountType: 'partner' }), 'partner'), 'none');
    assert.equal(
      upgradeAction(user({ accountType: 'partner', emailVerified: false }), 'unverified'),
      'none',
    );
  });
});

describe('copy from PLANS', () => {
  it('benefits take every number from the plan; people exclude the owner', () => {
    assert.deepEqual(benefitLines(plus), [
      M.BENEFIT_SEARCHES(151),
      M.BENEFIT_TRIPS(101),
      M.BENEFIT_SHARING(8),
      M.BENEFIT_AI(26),
      M.BENEFIT_EXTRAS,
    ]);
  });

  it('comparison rows', () => {
    assert.deepEqual(comparisonRows(free, plus), [
      { label: M.ROW_SEARCHES, free: '61', plus: '151' },
      { label: M.ROW_TRIPS, free: '4', plus: '101' },
      { label: M.ROW_SHARING, free: M.NOT_INCLUDED, plus: M.CELL_PEOPLE(8) },
      { label: M.ROW_AI, free: M.CELL_AI_OWN(6), plus: M.CELL_AI_ALL(26) },
      { label: M.ROW_FOLDERS, free: M.NOT_INCLUDED, plus: M.INCLUDED },
      { label: M.ROW_COMPARE, free: M.NOT_INCLUDED, plus: M.INCLUDED },
      { label: M.ROW_ALERTS, free: M.NOT_INCLUDED, plus: M.INCLUDED },
    ]);
  });
});

describe('downgrade banner and plan changes', () => {
  it('a key only for a Free user whose subscription ended', () => {
    assert.equal(
      downgradeKey('free', { endedAt: '2026-12-01T10:00:00.000Z' }),
      '2026-12-01T10:00:00.000Z',
    );
    assert.equal(downgradeKey('free', { endedAt: null }), null);
    assert.equal(downgradeKey('plus', { endedAt: '2026-12-01T10:00:00.000Z' }), null);
    assert.equal(downgradeKey('free', null), null);
  });

  it('only plan-related 403s count as a plan change', () => {
    const err = (status, code) => ({ response: { status, data: { error: { code } } } });
    assert.equal(isPlanChange(err(403, 'TRIP_OVER_FREE_LIMIT')), true);
    assert.equal(isPlanChange(err(403, 'PLUS_REQUIRED')), true);
    assert.equal(isPlanChange(err(403, 'SHARING_FROZEN')), true);
    assert.equal(isPlanChange(err(403, 'TRIP_VIEWER_READ_ONLY')), false);
    assert.equal(isPlanChange(err(409, 'TRIP_OVER_FREE_LIMIT')), false);
    assert.equal(isPlanChange(new Error('Network Error')), false);
  });
});
