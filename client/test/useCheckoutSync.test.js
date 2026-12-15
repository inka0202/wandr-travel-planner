import { describe, it, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers'; // the client ESLint config only knows browser globals
import { renderHook, act, cleanup } from '@testing-library/react';
import { useCheckoutSync } from '../src/hooks/useCheckoutSync.js';

afterEach(() => {
  cleanup();
  mock.timers.reset();
});

const notFound = Object.assign(new Error('404'), {
  response: { data: { error: { code: 'CHECKOUT_SESSION_NOT_FOUND' } } },
});

// setImmediate isn't mocked: it lets the pending sync settle before and after the clock moves.
const settle = () => new Promise((resolve) => setImmediate(resolve));
const advance = async (ms) => {
  await act(async () => {
    await settle();
    mock.timers.tick(ms);
    await settle();
  });
};

const start = (sync) => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  return renderHook(() => useCheckoutSync('cs_test_1', sync));
};

describe('useCheckoutSync', () => {
  it('asks every 5 s and stops at Plus', async () => {
    const answers = ['free', 'free', 'plus'];
    const sync = mock.fn(async () => answers.shift());
    const { result } = start(sync);
    assert.equal(result.current.state, 'syncing');
    await advance(0);
    await advance(5000);
    await advance(5000);
    assert.equal(result.current.state, 'plus');
    assert.equal(sync.mock.callCount(), 3);
    await advance(20_000);
    assert.equal(sync.mock.callCount(), 3);
    assert.deepEqual(sync.mock.calls[0].arguments, ['cs_test_1']);
  });

  it('gives up after 30 s: 7 calls in all, then "timeout"', async () => {
    const sync = mock.fn(async () => 'free');
    const { result } = start(sync);
    for (let i = 0; i < 8; i++) await advance(5000);
    assert.equal(result.current.state, 'timeout');
    assert.equal(sync.mock.callCount(), 7);
  });

  it("errors keep it asking; a session that is not the user's stops at once", async () => {
    const answers = [new Error('Network Error'), notFound];
    const sync = mock.fn(async () => {
      throw answers.shift();
    });
    const { result } = start(sync);
    await advance(0);
    assert.equal(result.current.state, 'syncing');
    await advance(5000);
    assert.equal(result.current.state, 'notFound');
  });

  it('"Check again" asks once more', async () => {
    let plan = 'free';
    const sync = mock.fn(async () => plan);
    const { result } = start(sync);
    for (let i = 0; i < 8; i++) await advance(5000);
    assert.equal(result.current.state, 'timeout');

    await act(async () => result.current.retry());
    assert.equal(result.current.state, 'timeout');
    plan = 'plus';
    await act(async () => result.current.retry());
    assert.equal(result.current.state, 'plus');
    assert.equal(sync.mock.callCount(), 9);
  });

  it('nothing runs after unmount', async () => {
    const sync = mock.fn(async () => 'free');
    const { unmount } = start(sync);
    await advance(0);
    unmount();
    await advance(30_000);
    assert.equal(sync.mock.callCount(), 1);
  });
});
