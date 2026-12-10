import { describe, it, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Usage from '../src/models/Usage.js';
import CacheEntry from '../src/models/CacheEntry.js';
import { startTestApp } from './helpers/testApp.js';

const ctx = await startTestApp();
const usage = await import('../src/services/usage.js');
const cache = await import('../src/services/cacheStore.js');

after(() => ctx.stop());
beforeEach(() => ctx.clearDb());

const tomorrow = () => new Date(Date.now() + 24 * 60 * 60 * 1000);
const HOUR = 60 * 60 * 1000;

describe('usage counters', () => {
  it('30 parallel increments with a limit of 10: exactly 10 succeed', async () => {
    const results = await Promise.all(
      Array.from({ length: 30 }, () =>
        usage.incrementIfBelow('search:u:1:2026-12-10', 10, tomorrow()),
      ),
    );
    const ok = results.filter((r) => r.ok);
    assert.equal(ok.length, 10);
    assert.deepEqual(
      ok.map((r) => r.count).sort((a, b) => a - b),
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    );
    assert.equal(await usage.getCount('search:u:1:2026-12-10'), 10);
  });

  it('each day is its own counter', async () => {
    const day1 = await usage.incrementIfBelow('ai:u:1:2026-12-10', 1, tomorrow());
    const full = await usage.incrementIfBelow('ai:u:1:2026-12-10', 1, tomorrow());
    const day2 = await usage.incrementIfBelow('ai:u:1:2026-12-11', 1, tomorrow());
    assert.deepEqual([day1.ok, full.ok, day2.ok], [true, false, true]);
  });

  it('decrement refunds one, never below 0', async () => {
    await usage.incrementIfBelow('x', 5, tomorrow());
    await usage.decrement('x');
    await usage.decrement('x');
    assert.equal(await usage.getCount('x'), 0);
    assert.equal((await Usage.findById('x').lean()).count, 0);
  });

  it('getCount ignores an expired counter MongoDB has not removed yet', async () => {
    await Usage.create({ _id: 'old', count: 7, expiresAt: new Date(Date.now() - 1000) });
    assert.equal(await usage.getCount('old'), 0);
    assert.equal(await usage.getCount('never-used'), 0);
  });
});

describe('cacheStore', () => {
  it('miss, then the stored value until it expires', async () => {
    assert.deepEqual(await cache.get('geo:paris'), { hit: false });
    await cache.set('geo:paris', [{ name: 'Paris' }], HOUR);
    assert.deepEqual(await cache.get('geo:paris'), {
      hit: true,
      value: [{ name: 'Paris' }],
      notFound: false,
    });

    await CacheEntry.updateOne(
      { _id: 'geo:paris' },
      { $set: { expiresAt: new Date(Date.now() - 1) } },
    );
    assert.deepEqual(await cache.get('geo:paris'), { hit: false });
  });

  it('remembers "not found", and a later value replaces it', async () => {
    await cache.setNotFound('geo:atlantis', HOUR);
    assert.deepEqual(await cache.get('geo:atlantis'), { hit: true, value: null, notFound: true });
    await cache.set('geo:atlantis', ['found'], HOUR);
    assert.deepEqual(await cache.get('geo:atlantis'), {
      hit: true,
      value: ['found'],
      notFound: false,
    });
  });
});
