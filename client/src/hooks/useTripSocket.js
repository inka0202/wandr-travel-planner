import { useCallback, useEffect, useRef, useState } from 'react';
import { acquireSocket, releaseSocket } from '@/lib/socket';

const ACK_TIMEOUT_MS = 10_000;
const RETRY_MS = 5_000;

// Handlers are read at call time, so they may change every render.
export function useTripSocket(tripId, handlers) {
  const [status, setStatus] = useState({ connected: false, readOnly: false, replaced: false });
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;
  const socketRef = useRef(null);

  useEffect(() => {
    if (!tripId) return undefined;
    const socket = acquireSocket();
    socketRef.current = socket;
    let alive = true;
    let retry = null;
    const call = (name, ...args) => alive && handlersRef.current[name]?.(...args);

    const join = async () => {
      try {
        const ack = await socket.timeout(ACK_TIMEOUT_MS).emitWithAck('chat:join', { tripId });
        if (!alive) return;
        if (ack.error) return call('onJoinError', ack.error);
        setStatus((s) => ({ ...s, connected: true, readOnly: ack.readOnly }));
        call('onJoined');
      } catch {
        // No answer: the next reconnect joins again.
      }
    };

    // A refused handshake isn't retried by socket.io itself.
    const onConnectError = (err) => {
      setStatus((s) => ({ ...s, connected: false }));
      if (err.message === 'UNAUTHORIZED') call('onUnauthorized');
      if (!socket.active) retry = setTimeout(() => alive && socket.connect(), RETRY_MS);
    };
    const onDisconnect = () => alive && setStatus((s) => ({ ...s, connected: false }));
    const forTrip = (fn) => (data) => data?.tripId === tripId && fn(data);

    const listeners = {
      connect: join,
      connect_error: onConnectError,
      disconnect: onDisconnect,
      'session:replaced': () => alive && setStatus((s) => ({ ...s, replaced: true })),
      'chat:message': forTrip(({ message }) => call('onMessage', message)),
      'ai:message': forTrip(({ messages }) => call('onAiMessage', messages)),
      'chat:state': forTrip(({ readOnly }) => {
        if (!alive) return;
        setStatus((s) => ({ ...s, readOnly }));
        call('onState', readOnly);
      }),
      'trip:updated': forTrip(({ version }) => call('onTripUpdated', version)),
      'trip:deleted': forTrip(() => call('onTripDeleted')),
      'chat:removed': forTrip(() => call('onRemoved')),
    };
    for (const [event, fn] of Object.entries(listeners)) socket.on(event, fn);
    if (socket.connected) join();

    // Back in an app the phone had paused: reconnect now, not at the next retry.
    const onVisible = () => {
      if (document.visibilityState === 'visible' && !socket.connected) socket.connect();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
      clearTimeout(retry);
      for (const [event, fn] of Object.entries(listeners)) socket.off(event, fn);
      if (socket.connected) socket.emit('chat:leave', { tripId });
      socketRef.current = null;
      releaseSocket();
    };
  }, [tripId]);

  // Resolves with the ack; a missing answer becomes { error: { code: 'TIMEOUT' } }.
  const emit = useCallback(async (event, payload) => {
    const socket = socketRef.current;
    if (!socket?.connected) return { error: { code: 'DISCONNECTED' } };
    try {
      return await socket.timeout(ACK_TIMEOUT_MS).emitWithAck(event, payload);
    } catch {
      return { error: { code: 'TIMEOUT' } };
    }
  }, []);

  return { ...status, emit };
}
