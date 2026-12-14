import { useCallback, useRef, useState } from 'react';

/**
 * A button action that can't run twice at once.
 * @param {(...args: unknown[]) => Promise<unknown>} action
 * @param {object} [options]
 * @param {boolean} [options.once]  after a success, further runs are ignored
 * @param {(err: unknown) => boolean} [options.isFinal]  an error after which runs are ignored
 * @returns {{ status: 'idle' | 'pending' | 'done' | 'failed', error: unknown, run: Function }}
 */
export function useAction(action, { once = false, isFinal = () => false } = {}) {
  const [state, setState] = useState({ status: 'idle', error: null });
  // Refs, not state: a second click in the same tick must already see the first one.
  const busy = useRef(false);
  const finished = useRef(false);

  const run = useCallback(
    async (...args) => {
      if (busy.current || finished.current) return;
      busy.current = true;
      setState({ status: 'pending', error: null });
      try {
        await action(...args);
        finished.current = once;
        setState({ status: 'done', error: null });
      } catch (err) {
        finished.current = isFinal(err);
        setState({ status: 'failed', error: err });
      } finally {
        busy.current = false;
      }
    },
    [action, once, isFinal],
  );

  return { ...state, run };
}
