import { useCallback, useEffect, useRef, useState } from 'react';

const notFound = (err) => err?.response?.data?.error?.code === 'CHECKOUT_SESSION_NOT_FOUND';

/**
 * @param {string} sessionId
 * @param {(sessionId: string) => Promise<string>} sync  resolves to the plan key
 * @param {object} [options]
 * @param {number} [options.intervalMs]
 * @param {number} [options.timeoutMs]
 * @returns {{ state: 'syncing' | 'plus' | 'timeout' | 'notFound', retry: () => void }}
 */
export function useCheckoutSync(sessionId, sync, { intervalMs = 5000, timeoutMs = 30000 } = {}) {
  const [state, setState] = useState('syncing');
  const live = useRef(null);

  const attempt = useCallback(async () => {
    try {
      return (await sync(sessionId)) === 'plus' ? 'plus' : 'waiting';
    } catch (err) {
      // Stripe or the network may be down for a moment: keep asking until the timeout.
      return notFound(err) ? 'notFound' : 'waiting';
    }
  }, [sessionId, sync]);

  useEffect(() => {
    // One flag per run: StrictMode and unmounting stop the old loop.
    const run = { cancelled: false, timer: null };
    live.current = run;
    const started = Date.now();

    const poll = async () => {
      const result = await attempt();
      if (run.cancelled) return;
      if (result !== 'waiting') return setState(result);
      if (Date.now() - started + intervalMs > timeoutMs) return setState('timeout');
      run.timer = setTimeout(poll, intervalMs);
    };
    setState('syncing');
    poll();

    return () => {
      run.cancelled = true;
      clearTimeout(run.timer);
    };
  }, [attempt, intervalMs, timeoutMs]);

  const retry = useCallback(async () => {
    const run = live.current;
    setState('syncing');
    const result = await attempt();
    if (run.cancelled) return;
    setState(result === 'waiting' ? 'timeout' : result);
  }, [attempt]);

  return { state, retry };
}
