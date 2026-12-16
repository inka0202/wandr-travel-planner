import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Share2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useChat } from '@/hooks/useChat';
import { UpgradeButton } from '@/components/billing/UpgradeButton';
import { Button } from '@/components/ui/Button';
import { buildRows } from '@/lib/chat';
import { MESSAGES } from '@/lib/messages';
import { ChatInput } from './ChatInput';
import { MessageList } from './MessageList';
import { NamePrompt } from './NamePrompt';

function Notice({ children, action }) {
  return (
    <div className="border-t border-navy-100 bg-white px-4 py-3 text-sm text-navy-800">
      <p role="status">{children}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

// Mounted the first time the tab opens and kept hidden afterwards, with its draft and scroll.
export function ChatPanel({
  tripId,
  chat,
  access,
  hasCollaborators,
  live,
  active,
  receiverRef,
  onShare,
  onRead,
  onRemoved,
}) {
  const { user, plan, refreshUser } = useAuth();
  const [forcedReadOnly, setForcedReadOnly] = useState(false);
  const readOnly = live.readOnly || forcedReadOnly;
  useEffect(() => setForcedReadOnly(false), [live.readOnly]);

  const chatState = useChat({
    tripId,
    chat,
    myId: user._id,
    connected: live.connected,
    emit: live.emit,
    on: {
      onRead,
      onRemoved,
      onUnauthorized: refreshUser,
      onReadOnly: () => setForcedReadOnly(true),
    },
  });
  const { receive, markRead, load } = chatState;
  useEffect(() => {
    receiverRef.current = receive;
    return () => {
      receiverRef.current = null;
    };
  }, [receive, receiverRef]);

  const rows = useMemo(
    () =>
      buildRows(
        [
          ...chatState.messages,
          ...chatState.pending.map((p) => ({
            ...p,
            kind: 'user',
            sender: { id: user._id },
            pending: p,
          })),
        ],
        { myId: user._id, firstUnreadId: chatState.firstUnreadId },
      ),
    [chatState.messages, chatState.pending, chatState.firstUnreadId, user._id],
  );

  // Read = the tab open, the page visible and the newest message in view.
  const atBottomRef = useRef(true);
  const checkRead = useCallback(() => {
    if (
      active &&
      load === 'ready' &&
      atBottomRef.current &&
      document.visibilityState === 'visible'
    ) {
      markRead();
    }
  }, [active, load, markRead]);
  useEffect(checkRead, [checkRead, chatState.messages]);
  useEffect(() => {
    document.addEventListener('visibilitychange', checkRead);
    return () => document.removeEventListener('visibilitychange', checkRead);
  }, [checkRead]);
  const onBottomChange = useCallback(
    (atBottom) => {
      atBottomRef.current = atBottom;
      if (atBottom) checkRead();
    },
    [checkRead],
  );

  // Asked once; after Cancel the user can still read.
  const canWrite = hasCollaborators && !readOnly && !live.replaced;
  const [naming, setNaming] = useState(false);
  const askedRef = useRef(false);
  useEffect(() => {
    if (active && canWrite && !user.displayName && !askedRef.current) {
      askedRef.current = true;
      setNaming(true);
    }
  }, [active, canWrite, user.displayName]);

  const [wasConnected, setWasConnected] = useState(false);
  useEffect(() => {
    if (live.connected) setWasConnected(true);
  }, [live.connected]);

  const send = async (text) => {
    const result = await chatState.send(text);
    if (result.needName) setNaming(true);
    return result;
  };

  const footer = () => {
    if (live.replaced) {
      return (
        <Notice
          action={
            <Button size="sm" className="min-h-11" onClick={() => window.location.reload()}>
              {MESSAGES.RELOAD}
            </Button>
          }
        >
          {MESSAGES.M64}
        </Notice>
      );
    }
    if (!hasCollaborators) {
      return access.canShare ? (
        <Notice
          action={
            <Button size="sm" className="min-h-11" onClick={onShare}>
              <Share2 size={16} aria-hidden="true" /> {MESSAGES.SHARE}
            </Button>
          }
        >
          {MESSAGES.CHAT_SHARE_HINT}
        </Notice>
      ) : (
        <Notice action={<UpgradeButton size="sm" />}>{MESSAGES.M12}</Notice>
      );
    }
    if (readOnly) {
      return (
        <Notice action={access.role === 'owner' ? <UpgradeButton size="sm" /> : null}>
          {MESSAGES.M25}
        </Notice>
      );
    }
    if (!user.displayName) {
      return (
        <div className="border-t border-navy-100 bg-white px-4 py-3">
          <Button size="sm" className="min-h-11" onClick={() => setNaming(true)}>
            {MESSAGES.CHAT_ADD_NAME}
          </Button>
        </div>
      );
    }
    return (
      <ChatInput
        maxChars={plan.fixed.chatMessageMaxChars}
        counterFrom={plan.fixed.chatCounterFromChars}
        placeholder={MESSAGES.CHAT_PLACEHOLDER}
        tooLongText={MESSAGES.CHAT_TOO_LONG}
        counterId="chat-counter"
        connected={live.connected}
        notice={chatState.notice}
        onSend={send}
      />
    );
  };

  return (
    // The screen below the navbar (4rem) and the tab bar (2.75rem + border).
    <section className="flex h-[calc(100dvh-8.75rem-2px)] min-h-[22rem] flex-col overflow-hidden rounded-2xl border border-navy-100 bg-cream">
      {!live.connected && wasConnected && !live.replaced && (
        <p role="status" className="bg-navy-800 px-4 py-1.5 text-center text-sm text-white">
          {MESSAGES.CHAT_RECONNECTING}
        </p>
      )}
      {load === 'loading' && <div className="flex-1 animate-pulse bg-white/60" />}
      {load === 'error' && (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <p className="text-red-700">{MESSAGES.M63}</p>
          <Button variant="secondary" className="min-h-11" onClick={chatState.retryLoad}>
            {MESSAGES.TRY_AGAIN}
          </Button>
        </div>
      )}
      {load === 'ready' &&
        (rows.length ? (
          <MessageList
            rows={rows}
            hasOlder={chatState.hasOlder}
            hasNewer={chatState.hasNewer}
            onOlder={chatState.loadOlder}
            onNewer={chatState.loadNewer}
            onJumpLatest={chatState.jumpToLatest}
            onBottomChange={onBottomChange}
            onRetry={chatState.retry}
          />
        ) : (
          <p className="flex flex-1 items-center justify-center p-6 text-center text-navy-500">
            {hasCollaborators ? MESSAGES.CHAT_EMPTY : ''}
          </p>
        ))}
      {footer()}
      <NamePrompt open={naming} onClose={() => setNaming(false)} />
    </section>
  );
}
