import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { renderHook, act, cleanup } from '@testing-library/react';
import { useAction } from '../src/hooks/useAction.js';

afterEach(() => cleanup());

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const httpError = (code) =>
  Object.assign(new Error('Request failed'), { response: { data: { error: { code } } } });

describe('useAction', () => {
  it('calls nothing until run, then goes pending → done', async () => {
    const calls = [];
    const pending = deferred();
    const { result } = renderHook(() =>
      useAction((...args) => {
        calls.push(args);
        return pending.promise;
      }),
    );
    assert.equal(result.current.status, 'idle');
    assert.equal(calls.length, 0);

    let running;
    act(() => {
      running = result.current.run('a');
    });
    assert.equal(result.current.status, 'pending');
    await act(async () => {
      pending.resolve();
      await running;
    });
    assert.equal(result.current.status, 'done');
    assert.deepEqual(calls, [['a']]);
  });

  it('a second run while one is pending is ignored (double click)', async () => {
    let count = 0;
    const pending = deferred();
    const { result } = renderHook(() =>
      useAction(() => {
        count++;
        return pending.promise;
      }),
    );
    await act(async () => {
      const first = result.current.run();
      const second = result.current.run();
      pending.resolve();
      await Promise.all([first, second]);
    });
    assert.equal(count, 1);
  });

  it('once: after a success, runs are ignored', async () => {
    let count = 0;
    const { result } = renderHook(() => useAction(async () => count++, { once: true }));
    await act(() => result.current.run());
    await act(() => result.current.run());
    assert.equal(count, 1);
  });

  it('without once, it can run again (resend)', async () => {
    let count = 0;
    const { result } = renderHook(() => useAction(async () => count++));
    await act(() => result.current.run());
    await act(() => result.current.run());
    assert.equal(count, 2);
  });

  it('a final error stops further runs; other errors can be retried', async () => {
    const isFinal = (err) => err.response?.data?.error?.code === 'TOKEN_INVALID';
    const outcomes = [new TypeError('Network Error'), httpError('RATE_LIMITED')];
    let count = 0;
    const { result } = renderHook(() =>
      useAction(
        async () => {
          count++;
          throw outcomes.shift() ?? httpError('TOKEN_INVALID');
        },
        { once: true, isFinal },
      ),
    );

    for (let i = 0; i < 3; i++) await act(() => result.current.run());
    assert.equal(count, 3);
    assert.equal(result.current.status, 'failed');
    assert.equal(result.current.error.response.data.error.code, 'TOKEN_INVALID');

    await act(() => result.current.run());
    assert.equal(count, 3);
  });
});
