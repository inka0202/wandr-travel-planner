import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createBurst } from '../src/socket/burst.js';

describe('chat send burst (in memory, sliding window)', () => {
  it('allows `limit` in the window, refuses the next, and frees up as the window slides', () => {
    const take = createBurst({ limit: 3, windowMs: 10_000, pruneAbove: 100 });
    assert.deepEqual(
      [0, 1, 2].map((t) => take('u1', t)),
      [true, true, true],
    );
    assert.equal(take('u1', 9_999), false);
    assert.equal(take('u2', 9_999), true, 'per key');
    assert.equal(take('u1', 10_000), true, 'the first hit has left the window');
    assert.equal(take('u1', 10_001), true);
    assert.equal(take('u1', 10_002), true);
    assert.equal(take('u1', 10_003), false);
  });

  it('drops idle users only once more than pruneAbove are tracked, keeping active ones', () => {
    const take = createBurst({ limit: 1, windowMs: 1_000, pruneAbove: 2 });
    take('a', 0);
    take('b', 0);
    take('c', 500);
    // Over the cap at 1,200: a and b are idle and dropped, c's hit is still in its window.
    assert.equal(take('d', 1_200), true);
    assert.equal(take('c', 1_200), false);
    assert.equal(take('a', 1_200), true);
  });

  it('a refused attempt does not extend the wait', () => {
    const take = createBurst({ limit: 1, windowMs: 1_000, pruneAbove: 100 });
    assert.equal(take('u', 0), true);
    assert.equal(take('u', 500), false);
    assert.equal(take('u', 1_000), true);
  });
});
