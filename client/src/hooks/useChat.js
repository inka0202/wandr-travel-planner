import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { getMessages } from '@/api/chat';
import { chatReducer, initialChat, lastStoredId } from '@/lib/chatState';
import { MESSAGES } from '@/lib/messages';

const AUTH_CODES = new Set(['NO_TOKEN', 'INVALID_TOKEN', 'TOKEN_EXPIRED', 'USER_NOT_FOUND']);

// `chat` is GET /trips/:id's { lastReadId, unread } at the moment the chat opened.
export function useChat({ tripId, chat, myId, connected, emit, on }) {
  const [state, dispatch] = useReducer(chatReducer, initialChat);
  const [load, setLoad] = useState('loading');
  const [firstUnreadId, setFirstUnreadId] = useState(null);
  const [notice, setNotice] = useState(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const onRef = useRef(on);
  onRef.current = on;
  const runRef = useRef(0);
  const busyRef = useRef(false);
  const readRef = useRef(chat?.lastReadId ?? null);
  const [initialChatInfo] = useState(chat);

  // Only the latest run may set state.
  const loadFirst = useCallback(async () => {
    const run = ++runRef.current;
    setLoad('loading');
    try {
      const { lastReadId, unread } = initialChatInfo ?? {};
      let older;
      let newer = { messages: [], hasMore: false };
      if (unread > 0 && lastReadId) {
        newer = await getMessages(tripId, { after: lastReadId });
        const first = newer.messages[0];
        older = first
          ? await getMessages(tripId, { before: first._id })
          : await getMessages(tripId);
      } else {
        older = await getMessages(tripId);
      }
      if (run !== runRef.current) return;
      dispatch({
        type: 'loaded',
        messages: [...older.messages, ...newer.messages],
        hasOlder: older.hasMore,
        hasNewer: newer.hasMore,
      });
      const firstFromOthers = newer.messages.find(
        (m) => !(m.kind === 'user' && m.sender?.id === myId),
      );
      setFirstUnreadId(firstFromOthers?._id ?? null);
      setLoad('ready');
    } catch {
      if (run === runRef.current) setLoad('error');
    }
  }, [tripId, myId, initialChatInfo]);

  useEffect(() => {
    loadFirst();
    return () => {
      runRef.current += 1;
    };
  }, [loadFirst]);

  const page = useCallback(
    async (direction) => {
      const current = stateRef.current;
      const more = direction === 'older' ? current.hasOlder : current.hasNewer;
      if (busyRef.current || load !== 'ready' || !more) return;
      busyRef.current = true;
      const run = runRef.current;
      try {
        const anchor =
          direction === 'older'
            ? { before: current.messages[0]?._id }
            : { after: lastStoredId(current) };
        const { messages, hasMore } = await getMessages(tripId, anchor);
        if (run === runRef.current) dispatch({ type: direction, messages, hasMore });
      } catch {
        // Scrolling there again tries again.
      } finally {
        busyRef.current = false;
      }
    },
    [tripId, load],
  );

  // After a reconnect: everything sent meanwhile, page after page, until there is no more.
  const catchUp = useCallback(async () => {
    if (busyRef.current || stateRef.current.hasNewer) return;
    busyRef.current = true;
    const run = runRef.current;
    try {
      let after = lastStoredId(stateRef.current);
      if (!after) {
        const { messages, hasMore } = await getMessages(tripId);
        if (run === runRef.current) {
          dispatch({ type: 'loaded', messages, hasOlder: hasMore, hasNewer: false });
        }
        return;
      }
      for (;;) {
        const { messages, hasMore } = await getMessages(tripId, { after });
        if (run !== runRef.current) return;
        dispatch({ type: 'newer', messages, hasMore: false });
        if (!hasMore || !messages.length) return;
        after = messages.at(-1)._id;
      }
    } catch {
      // The next reconnect tries again.
    } finally {
      busyRef.current = false;
    }
  }, [tripId]);

  const wasConnected = useRef(connected);
  useEffect(() => {
    if (connected && !wasConnected.current && load === 'ready') catchUp();
    wasConnected.current = connected;
  }, [connected, load, catchUp]);

  const jumpToLatest = useCallback(async () => {
    if (!stateRef.current.hasNewer) return;
    const run = ++runRef.current;
    try {
      const { messages, hasMore } = await getMessages(tripId);
      if (run === runRef.current) {
        dispatch({ type: 'loaded', messages, hasOlder: hasMore, hasNewer: false });
      }
    } catch {
      // Stays where it is.
    }
  }, [tripId]);

  const receive = useCallback((message) => dispatch({ type: 'incoming', message }), []);

  const deliver = useCallback(
    async (clientId, text, { retrying = false } = {}) => {
      const ack = await emit('chat:send', { tripId, text, clientId });
      if (ack.message) {
        setNotice(null);
        dispatch({ type: 'acked', clientId, message: ack.message });
        return {};
      }
      const code = ack.error?.code;
      const keepOrDrop = () =>
        dispatch(retrying ? { type: 'failed', clientId } : { type: 'dropped', clientId });
      if (code === 'NAME_REQUIRED') {
        keepOrDrop();
        return { restore: retrying ? null : text, needName: true };
      }
      if (code === 'CHAT_RATE_LIMITED') {
        keepOrDrop();
        setNotice(MESSAGES.M62);
        return { restore: retrying ? null : text };
      }
      if (code === 'CHAT_READ_ONLY') {
        keepOrDrop();
        onRef.current.onReadOnly?.();
        window.dispatchEvent(new CustomEvent('plan:changed'));
        return { restore: retrying ? null : text };
      }
      if (code === 'TRIP_NOT_FOUND') {
        onRef.current.onRemoved?.();
        return {};
      }
      dispatch({ type: 'failed', clientId });
      if (AUTH_CODES.has(code)) onRef.current.onUnauthorized?.();
      return {};
    },
    [emit, tripId],
  );

  const send = useCallback(
    (text) => {
      const clientId = crypto.randomUUID();
      dispatch({
        type: 'pending',
        clientId,
        text: text.trim(),
        createdAt: new Date().toISOString(),
      });
      return deliver(clientId, text.trim());
    },
    [deliver],
  );

  const retry = useCallback(
    (clientId) => {
      const item = stateRef.current.pending.find((p) => p.clientId === clientId);
      if (!item) return;
      dispatch({ type: 'retry', clientId });
      deliver(clientId, item.text, { retrying: true });
    },
    [deliver],
  );

  // Only forward, and only for stored messages.
  const markRead = useCallback(async () => {
    const latest = lastStoredId(stateRef.current);
    if (!latest || (readRef.current && latest <= readRef.current)) return;
    const previous = readRef.current;
    readRef.current = latest;
    const ack = await emit('chat:read', { tripId, messageId: latest });
    if (ack.ok) onRef.current.onRead?.();
    else readRef.current = previous;
  }, [emit, tripId]);

  return {
    ...state,
    load,
    retryLoad: loadFirst,
    firstUnreadId,
    notice,
    loadOlder: () => page('older'),
    loadNewer: () => page('newer'),
    jumpToLatest,
    receive,
    send,
    retry,
    markRead,
  };
}
