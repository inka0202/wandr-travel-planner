import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PLANS, LIMITS, BUDGETS, BURST } from '../src/config/plans.js';
import { planKeyOf } from '../src/utils/plan.js';
import { WARSAW, PACIFIC } from '../src/utils/days.js';

describe('PLANS', () => {
  it('has the five plans, each with the same keys', () => {
    assert.deepEqual(Object.keys(PLANS).sort(), ['free', 'guest', 'partner', 'plus', 'unverified']);
    const keys = Object.keys(PLANS.guest).sort();
    for (const [name, plan] of Object.entries(PLANS)) {
      assert.deepEqual(Object.keys(plan).sort(), keys, name);
    }
  });

  it('unverified accounts get exactly what guests get', () => {
    assert.deepEqual(PLANS.unverified, PLANS.guest);
  });

  it('has the agreed per-plan limits', () => {
    const searches = Object.fromEntries(
      Object.entries(PLANS).map(([k, p]) => [k, p.searchesPerDay]),
    );
    assert.deepEqual(searches, { guest: 30, unverified: 30, free: 60, plus: 150, partner: 0 });

    assert.deepEqual(PLANS.free.trips, { manual: 2, ai: 1, total: 3 });
    assert.deepEqual(PLANS.plus.trips, { manual: null, ai: null, total: 100 });
    for (const k of ['guest', 'unverified', 'partner']) {
      assert.deepEqual(PLANS[k].trips, { manual: 0, ai: 0, total: 0 }, k);
    }

    assert.equal(PLANS.free.aiMessagesPerDay, 5);
    assert.equal(PLANS.plus.aiMessagesPerDay, 25);
    assert.equal(PLANS.plus.maxMembers, 8);
    assert.deepEqual(PLANS.plus.compare, { min: 2, max: 3 });
  });

  it('only Plus shares, has folders, compares and gets alerts', () => {
    for (const [name, plan] of Object.entries(PLANS)) {
      const isPlus = name === 'plus';
      assert.equal(plan.canShare, isPlus, name);
      assert.equal(plan.folders, isPlus, name);
      assert.equal(plan.alerts, isPlus, name);
      assert.equal(plan.compare !== null, isPlus, name);
    }
  });

  it('only Partners see reports; only Free buys Plus', () => {
    for (const [name, plan] of Object.entries(PLANS)) {
      assert.equal(plan.reports, name === 'partner', name);
      assert.equal(plan.canBuyPlus, name === 'free', name);
    }
  });

  it('cannot be changed at runtime, nested objects included', () => {
    assert.throws(() => {
      PLANS.free.searchesPerDay = 999;
    }, TypeError);
    assert.throws(() => {
      PLANS.free.trips.manual = 999;
    }, TypeError);
    assert.throws(() => {
      LIMITS.alerts.tempDeltaC = 1;
    }, TypeError);
    assert.throws(() => {
      BURST.login.limit = 1000;
    }, TypeError);
  });
});

describe('LIMITS, BUDGETS and BURST', () => {
  it('has the agreed fixed limits', () => {
    assert.equal(LIMITS.chatMessageMaxChars, 1000);
    assert.equal(LIMITS.aiMessageMaxChars, 2000);
    assert.equal(LIMITS.reviewMaxChars, 500);
    assert.equal(LIMITS.verifyTokenHours, 24);
    assert.equal(LIMITS.resetTokenMinutes, 30);
    assert.equal(LIMITS.organisationNameMinChars, 2);
    assert.equal(LIMITS.organisationNameMaxChars, 100);
    assert.deepEqual(LIMITS.reports, { maxDays: 366 });
    assert.deepEqual(BURST.reports, { limit: 60, windowMs: 15 * 60 * 1000 });
  });

  it('budgets use the right day: Gemini on Pacific time, the rest on Warsaw', () => {
    assert.equal(BUDGETS.gemini.zone, PACIFIC);
    for (const k of ['geocode', 'opentripmap', 'email']) assert.equal(BUDGETS[k].zone, WARSAW, k);
    assert.deepEqual(
      [BUDGETS.geocode.perDay, BUDGETS.opentripmap.perDay, BUDGETS.gemini.perDay],
      [8000, 4500, 400],
    );
  });

  it('email priorities stop early, so priority 1 can use the whole budget', () => {
    const { perDay, stopAfter } = BUDGETS.email;
    assert.equal(stopAfter[1], perDay);
    assert.ok(stopAfter[1] > stopAfter[2] && stopAfter[2] > stopAfter[3]);
  });

  it('every burst limiter has a positive limit and window', () => {
    for (const [name, b] of Object.entries(BURST)) {
      assert.ok(b.windowMs > 0 && b.windowMs <= 60 * 60 * 1000, name);
      const limits = name === 'resendVerification' ? [b.perUser, b.perIp] : [b.limit];
      for (const n of limits) assert.ok(Number.isInteger(n) && n > 0, name);
    }
    assert.equal(BURST.trips.limit, 200);
  });
});

describe('planKeyOf', () => {
  const verified = { emailVerifiedAt: new Date(), accountType: 'user' };

  it('picks the plan in the documented order', () => {
    const cases = [
      [null, 'guest'],
      [undefined, 'guest'],
      [{ ...verified, emailVerifiedAt: null }, 'unverified'],
      [{ emailVerifiedAt: null, accountType: 'partner' }, 'unverified'],
      [{ ...verified, accountType: 'partner' }, 'partner'],
      [{ ...verified, accountType: 'partner', stripe: { status: 'active' } }, 'partner'],
      [{ ...verified, emailVerifiedAt: null, stripe: { status: 'active' } }, 'unverified'],
      [verified, 'free'],
      [{ ...verified, stripe: {} }, 'free'],
    ];
    for (const [user, expected] of cases) {
      assert.equal(planKeyOf(user), expected, JSON.stringify(user));
    }
  });

  it('Plus while Stripe treats the subscription as active, Free otherwise', () => {
    const plus = ['active', 'trialing', 'past_due'];
    const free = ['unpaid', 'canceled', 'incomplete', 'incomplete_expired', 'paused'];
    for (const status of plus) {
      assert.equal(planKeyOf({ ...verified, stripe: { status } }), 'plus', status);
    }
    for (const status of free) {
      assert.equal(planKeyOf({ ...verified, stripe: { status } }), 'free', status);
    }
  });

  it('isAdmin never changes the plan', () => {
    assert.equal(planKeyOf({ ...verified, isAdmin: true }), 'free');
    assert.equal(planKeyOf({ ...verified, isAdmin: true, emailVerifiedAt: null }), 'unverified');
  });
});
