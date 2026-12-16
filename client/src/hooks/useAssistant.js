import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { getAiMessages, sendAiMessage } from '@/api/ai';
import { forecastPayload } from '@/lib/assistant';
import {
  assistantReducer,
  firstStoredId,
  initialAssistant,
  lastStoredId,
} from '@/lib/assistantState';
import { MESSAGES, errorMessage } from '@/lib/messages';

const codeOf = (err) => err?.response?.data?.error?.code;

// The panel's own state shows these; the input needs no extra notice.
const SHOWN_BY_PANEL = new Set([
  'AI_DAILY_LIMIT',
  'AI_BUDGET_EXHAUSTED',
  'AI_FREE_SCOPE',
  'AI_EDITORS_WITH_PLUS_ONLY',
  'TRIP_FROZEN',
  'TRIP_OVER_FREE_LIMIT',
]);

export function useAssistant({ tripId, active, connected, trip, weather, limits, onGone }) {
  const { setAiMessagesToday } = useAuth();
  const [state, dispatch] = useReducer(assistantReducer, initialAssistant);
  const stateRef = useRef(state);
  stateRef.current = state;
  const aliveRef = useRef(true);
  // Set on every mount: StrictMode unmounts and mounts again once.
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);
  const safe = useCallback((action) => aliveRef.current && dispatch(action), []);
  const onGoneRef = useRef(onGone);
  onGoneRef.current = onGone;

  const load = useCallback(async () => {
    safe({ type: 'loading' });
    try {
      const data = await getAiMessages(tripId);
      safe({ type: 'loaded', messages: data.messages, hasOlder: data.hasMore, panel: data.state });
    } catch (err) {
      if (codeOf(err) === 'TRIP_NOT_FOUND') onGoneRef.current?.();
      safe({ type: 'loadFailed' });
    }
  }, [tripId, safe]);

  const startedRef = useRef(false);
  useEffect(() => {
    if (active && !startedRef.current) {
      startedRef.current = true;
      load();
    }
  }, [active, load]);

  // After a reconnect or a plan change: newer messages and a fresh panel state.
  const refresh = useCallback(async () => {
    if (stateRef.current.load !== 'ready') return;
    let after = lastStoredId(stateRef.current);
    try {
      for (;;) {
        const data = await getAiMessages(tripId, after ? { after } : {});
        safe({ type: 'incoming', messages: data.messages, panel: data.state });
        if (!after || !data.hasMore || !data.messages.length) return;
        after = data.messages.at(-1)._id;
      }
    } catch {
      // The next reconnect tries again.
    }
  }, [tripId, safe]);

  useEffect(() => {
    if (connected) refresh();
  }, [connected, refresh]);

  const [loadingOlder, setLoadingOlder] = useState(false);
  const loadOlder = useCallback(async () => {
    const before = firstStoredId(stateRef.current);
    if (!before || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const data = await getAiMessages(tripId, { before });
      safe({ type: 'older', messages: data.messages, hasOlder: data.hasMore });
    } catch {
      // Scrolling up again retries.
    } finally {
      if (aliveRef.current) setLoadingOlder(false);
    }
  }, [tripId, loadingOlder, safe]);

  const receive = useCallback((messages) => safe({ type: 'incoming', messages }), [safe]);

  const [sending, setSending] = useState(false);
  const [slow, setSlow] = useState(false);
  const [notice, setNotice] = useState(null);
  const sendingRef = useRef(false);
  // Text that came back after a lost answer keeps its clientId, so it is never answered twice.
  const retryRef = useRef(null);

  const send = async (text) => {
    if (sendingRef.current) return { restore: text };
    const clientId =
      retryRef.current?.text === text ? retryRef.current.clientId : crypto.randomUUID();
    retryRef.current = null;
    sendingRef.current = true;
    setSending(true);
    setNotice(null);
    safe({ type: 'pending', clientId, text, at: new Date().toISOString() });
    const timer = setTimeout(() => aliveRef.current && setSlow(true), limits.aiStillWorkingMs);
    try {
      const data = await sendAiMessage(
        tripId,
        { text, clientId, forecast: forecastPayload(trip, weather) },
        { timeout: limits.aiClientWaitMs },
      );
      safe({ type: 'incoming', messages: data.messages, panel: data.state });
      setAiMessagesToday(data.state.limit - data.state.remainingToday);
      return null;
    } catch (err) {
      if (!err?.response) {
        await refresh();
        if (stateRef.current.messages.some((m) => m.clientId === clientId)) return null;
        retryRef.current = { text, clientId };
        if (aliveRef.current) setNotice(MESSAGES.M34a);
      } else {
        const code = codeOf(err);
        if (code === 'TRIP_NOT_FOUND') onGoneRef.current?.();
        if (SHOWN_BY_PANEL.has(code)) refresh();
        else if (aliveRef.current) setNotice(errorMessage(err));
      }
      safe({ type: 'failed', clientId });
      return { restore: text };
    } finally {
      clearTimeout(timer);
      sendingRef.current = false;
      if (aliveRef.current) {
        setSending(false);
        setSlow(false);
      }
    }
  };

  return {
    ...state,
    retryLoad: load,
    loadOlder,
    loadingOlder,
    refresh,
    receive,
    send,
    sending,
    slow,
    notice,
  };
}
