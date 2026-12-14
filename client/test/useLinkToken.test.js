import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { renderHook, cleanup } from '@testing-library/react';
import { useLinkToken } from '../src/hooks/useLinkToken.js';

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

const openAt = (url) => window.history.pushState({ key: 'router' }, '', url);

describe('useLinkToken', () => {
  it('reads the token, then removes it from the address bar and keeps the history state', () => {
    openAt('/verify-email?x=1#token=abc-DEF_123');
    const { result } = renderHook(() => useLinkToken());

    assert.equal(result.current, 'abc-DEF_123');
    assert.equal(window.location.hash, '');
    assert.equal(window.location.pathname + window.location.search, '/verify-email?x=1');
    assert.deepEqual(window.history.state, { key: 'router' });
  });

  it('keeps the token after re-renders, once the hash is gone', () => {
    openAt('/verify-email#token=abc');
    const { result, rerender } = renderHook(() => useLinkToken());
    rerender();
    assert.equal(result.current, 'abc');
  });

  it('no token: null, and an address without a hash is left alone', () => {
    for (const url of ['/verify-email', '/verify-email#', '/verify-email#other=1']) {
      openAt(url);
      const { result, unmount } = renderHook(() => useLinkToken());
      assert.equal(result.current, null, url);
      unmount();
    }
  });
});
