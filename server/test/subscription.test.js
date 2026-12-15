import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  intervalOf,
  isCancellable,
  pickSubscription,
  subscriptionFields,
} from '../src/utils/subscription.js';
import { planKeyOf } from '../src/utils/plan.js';

const sub = (id, status, created, extra = {}) => ({ id, status, created, ...extra });

describe('pickSubscription', () => {
  it('two live subscriptions: always the oldest, in any order', () => {
    const a = sub('sub_a', 'active', 100);
    const b = sub('sub_b', 'past_due', 200);
    assert.equal(pickSubscription([a, b]).id, 'sub_a');
    assert.equal(pickSubscription([b, a]).id, 'sub_a');
  });

  it('a live one wins over a newer ended one', () => {
    const live = sub('sub_live', 'trialing', 100);
    const ended = sub('sub_ended', 'canceled', 300);
    assert.equal(pickSubscription([ended, live]).id, 'sub_live');
  });

  it('none live: the newest; nothing: null', () => {
    const old = sub('sub_old', 'canceled', 100);
    const recent = sub('sub_new', 'incomplete_expired', 200);
    assert.equal(pickSubscription([recent, old]).id, 'sub_new');
    assert.equal(pickSubscription([]), null);
  });

  it('same created second: decided by ID', () => {
    const x = sub('sub_x', 'active', 100);
    const y = sub('sub_y', 'active', 100);
    assert.equal(pickSubscription([y, x]).id, 'sub_x');
  });
});

describe('subscriptionFields', () => {
  it('reads price and period from the first item', () => {
    const fields = subscriptionFields(
      sub('sub_1', 'active', 1, {
        cancel_at_period_end: false,
        cancel_at: null,
        ended_at: null,
        items: { data: [{ price: { id: 'price_m' }, current_period_end: 1_800_000_000 }] },
      }),
    );
    assert.deepEqual(fields, {
      subscriptionId: 'sub_1',
      status: 'active',
      priceId: 'price_m',
      currentPeriodEnd: new Date(1_800_000_000 * 1000),
      cancelAtPeriodEnd: false,
      endedAt: null,
    });
  });

  it("cancel_at set without the flag still means it won't renew", () => {
    const fields = subscriptionFields(sub('sub_1', 'active', 1, { cancel_at: 1_800_000_000 }));
    assert.equal(fields.cancelAtPeriodEnd, true);
  });

  it('an ended subscription keeps when it ended', () => {
    const fields = subscriptionFields(sub('sub_1', 'canceled', 1, { ended_at: 1_700_000_000 }));
    assert.deepEqual(fields.endedAt, new Date(1_700_000_000 * 1000));
  });

  it('no subscription: the empty state', () => {
    assert.deepEqual(subscriptionFields(null), {
      subscriptionId: null,
      status: null,
      priceId: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      endedAt: null,
    });
  });
});

describe('intervalOf and isCancellable', () => {
  const prices = { month: 'price_m', year: 'price_y' };
  it('maps the configured prices only', () => {
    assert.equal(intervalOf('price_m', prices), 'month');
    assert.equal(intervalOf('price_y', prices), 'year');
    assert.equal(intervalOf('price_other', prices), null);
    assert.equal(intervalOf(null, prices), null);
    assert.equal(intervalOf(undefined, { month: undefined, year: undefined }), null);
  });

  it('only canceled and incomplete_expired are over', () => {
    for (const status of ['active', 'trialing', 'past_due', 'unpaid', 'incomplete', 'paused']) {
      assert.equal(isCancellable({ status }), true, status);
    }
    for (const status of ['canceled', 'incomplete_expired']) {
      assert.equal(isCancellable({ status }), false, status);
    }
  });
});

describe('planKeyOf and subscription status', () => {
  const user = (status) => ({
    emailVerifiedAt: new Date(),
    accountType: 'user',
    stripe: { status },
  });
  it('active, trialing and past_due are Plus', () => {
    for (const status of ['active', 'trialing', 'past_due']) {
      assert.equal(planKeyOf(user(status)), 'plus', status);
    }
  });
  it('unpaid, canceled, incomplete and incomplete_expired are Free', () => {
    for (const status of ['unpaid', 'canceled', 'incomplete', 'incomplete_expired', null]) {
      assert.equal(planKeyOf(user(status)), 'free', String(status));
    }
  });
});
