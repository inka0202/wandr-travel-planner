import { describe, it, after, afterEach, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import Usage from '../src/models/Usage.js';
import { BUDGETS } from '../src/config/plans.js';
import { dayKey, WARSAW } from '../src/utils/days.js';
import { ApiError } from '../src/utils/ApiError.js';
import { startTestApp, assertNoRealFetch, ipFactory } from './helpers/testApp.js';

const ctx = await startTestApp();
const nextIp = ipFactory(12);
const quota = await import('../src/services/quotaService.js');

after(() => ctx.stop());
beforeEach(() => ctx.clearDb());
afterEach(() => {
  mock.restoreAll();
  assertNoRealFetch();
});

const HOUR = 60 * 60 * 1000;
const budgetId = (name) => `budget:${name}:${dayKey(BUDGETS[name].zone)}`;
const budgetUsed = async (name) => (await Usage.findById(budgetId(name)).lean())?.count ?? 0;

const counter = (value) => {
  let calls = 0;
  const fetch = async () => {
    calls += 1;
    return value;
  };
  return { fetch, calls: () => calls };
};

const call = (fetch, extra = {}) =>
  quota.callProvider({ budget: 'geocode', cacheKey: 'geo:test', ttlMs: HOUR, fetch, ...extra });

describe('callProvider', () => {
  it('first call fetches and spends budget; a cached call spends nothing', async () => {
    const provider = counter(['Warsaw']);
    assert.deepEqual(await call(provider.fetch), ['Warsaw']);
    assert.deepEqual(await call(provider.fetch), ['Warsaw']);
    assert.equal(provider.calls(), 1);
    assert.equal(await budgetUsed('geocode'), 1);
  });

  it('identical requests at the same time share one provider call', async () => {
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    let calls = 0;
    const slow = async () => {
      calls += 1;
      await gate;
      return ['shared'];
    };
    const all = Promise.all(Array.from({ length: 5 }, () => call(slow)));
    await new Promise((resolve) => setTimeout(resolve, 50));
    release();
    assert.deepEqual(await all, Array(5).fill(['shared']));
    assert.equal(calls, 1);
    assert.equal(await budgetUsed('geocode'), 1);
  });

  it('a used-up budget gives 503 with resetsAt, and the provider is not called', async () => {
    await Usage.create({
      _id: budgetId('geocode'),
      count: BUDGETS.geocode.perDay,
      expiresAt: new Date(Date.now() + 24 * HOUR),
    });
    const provider = counter(['never']);
    await assert.rejects(call(provider.fetch), (err) => {
      assert.equal(err.statusCode, 503);
      assert.equal(err.code, 'GEOCODE_BUDGET_EXHAUSTED');
      assert.ok(err.details.resetsAt > new Date());
      return true;
    });
    assert.equal(provider.calls(), 0);
  });

  it('"not found" is cached and answered again without the provider', async () => {
    let calls = 0;
    const missing = async () => {
      calls += 1;
      throw new ApiError(404, 'No results', 'GEOCODE_NO_RESULTS');
    };
    const notFound = { code: 'GEOCODE_NO_RESULTS', ttlMs: HOUR };
    for (let i = 0; i < 3; i++) {
      await assert.rejects(call(missing, { notFound }), {
        statusCode: 404,
        code: 'GEOCODE_NO_RESULTS',
      });
    }
    assert.equal(calls, 1);
    assert.equal(await budgetUsed('geocode'), 1);
  });

  it('an upstream error is not cached, but its budget stays spent', async () => {
    let calls = 0;
    const failing = async () => {
      calls += 1;
      throw new ApiError(502, 'down', 'GEOCODE_UPSTREAM');
    };
    await assert.rejects(call(failing), { code: 'GEOCODE_UPSTREAM' });
    await assert.rejects(call(failing), { code: 'GEOCODE_UPSTREAM' });
    assert.equal(calls, 2);
    assert.equal(await budgetUsed('geocode'), 2);
  });

  it('the budget counter is kept past midnight for the usage history', async () => {
    await call(counter(['x']).fetch);
    const doc = await Usage.findById(budgetId('geocode')).lean();
    assert.ok(doc.expiresAt - Date.now() > 30 * 24 * HOUR);
  });
});

describe('consumePersonal and refundPersonal', () => {
  const args = { metric: 'ai', subject: 'u:1', limit: 2, code: 'AI_DAILY_LIMIT', plan: 'free' };

  it('counts up to the limit, then 429 with plan and resetsAt', async () => {
    assert.deepEqual(await quota.consumePersonal(args), { counted: true, count: 1 });
    assert.deepEqual(await quota.consumePersonal(args), { counted: true, count: 2 });
    await assert.rejects(quota.consumePersonal(args), (err) => {
      assert.equal(err.statusCode, 429);
      assert.equal(err.code, 'AI_DAILY_LIMIT');
      assert.equal(err.details.plan, 'free');
      assert.ok(err.details.resetsAt > new Date());
      return true;
    });
  });

  it('a refund gives one back, so the next request counts again', async () => {
    await quota.consumePersonal(args);
    await quota.consumePersonal(args);
    await quota.refundPersonal(args);
    assert.deepEqual(await quota.consumePersonal(args), { counted: true, count: 2 });
    assert.equal((await Usage.findById(`ai:u:1:${dayKey(WARSAW)}`).lean()).count, 2);
  });
});

describe('through the API', () => {
  it('geocode with a used-up budget: 503 GEOCODE_BUDGET_EXHAUSTED with resetsAt', async () => {
    await Usage.create({
      _id: budgetId('geocode'),
      count: BUDGETS.geocode.perDay,
      expiresAt: new Date(Date.now() + 24 * HOUR),
    });
    mock.method(console, 'error', () => {});
    const res = await ctx.api(nextIp()).get('/api/geocode?q=Torun');
    assert.equal(res.status, 503);
    assert.equal(res.body.error.code, 'GEOCODE_BUDGET_EXHAUSTED');
    assert.equal(res.body.error.message, 'Internal Server Error');
    assert.ok(new Date(res.body.error.details.resetsAt) > new Date());
  });
});
