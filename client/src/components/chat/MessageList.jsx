import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown } from 'lucide-react';
import { senderLabel } from '@/lib/chat';
import { MESSAGES } from '@/lib/messages';
import { MessageBubble, SystemMessage } from './MessageBubble';

const NEAR_EDGE_PX = 80;

const lastKey = (rows) => rows.findLast((r) => r.type === 'message')?.key ?? null;

// Scrolls by itself only at the bottom; otherwise new messages are counted on the jump button.
export function MessageList({
  rows,
  hasOlder,
  hasNewer,
  onOlder,
  onNewer,
  onJumpLatest,
  onBottomChange,
  onRetry,
}) {
  const boxRef = useRef(null);
  const atBottomRef = useRef(true);
  const placedRef = useRef(false);
  const olderFromRef = useRef(null);
  const prevLastRef = useRef(null);
  const [seenKey, setSeenKey] = useState(null);
  const [announced, setAnnounced] = useState('');

  const messageRows = rows.filter((r) => r.type === 'message');
  const seenAt = messageRows.findIndex((r) => r.key === seenKey);
  const unseen = seenKey === null ? 0 : messageRows.slice(seenAt + 1).filter((r) => !r.own).length;

  const setBottom = (atBottom) => {
    atBottomRef.current = atBottom;
    if (atBottom) setSeenKey(lastKey(rows));
    onBottomChange(atBottom);
  };

  // First load at the divider or the bottom, then keep the view where the user left it.
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box || !rows.length) return;
    if (!placedRef.current) {
      placedRef.current = true;
      const divider = box.querySelector('[data-divider]');
      if (divider) box.scrollTop = divider.offsetTop - box.offsetTop - 8;
      else box.scrollTop = box.scrollHeight;
      setBottom(box.scrollHeight - box.scrollTop - box.clientHeight < NEAR_EDGE_PX);
      prevLastRef.current = lastKey(rows);
      return;
    }
    if (olderFromRef.current !== null) {
      box.scrollTop += box.scrollHeight - olderFromRef.current;
      olderFromRef.current = null;
    }
    const last = lastKey(rows);
    if (last !== prevLastRef.current) {
      const newest = rows.findLast((r) => r.type === 'message');
      if (newest.own || atBottomRef.current) {
        box.scrollTop = box.scrollHeight;
        setBottom(true);
      }
      if (!newest.own && newest.message.kind === 'user') {
        setAnnounced(`${senderLabel(newest.message.sender)}: ${newest.message.text}`);
      }
      prevLastRef.current = last;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);

  const onScroll = () => {
    const box = boxRef.current;
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < NEAR_EDGE_PX;
    if (atBottom !== atBottomRef.current || atBottom) setBottom(atBottom);
    if (box.scrollTop < NEAR_EDGE_PX && hasOlder && olderFromRef.current === null) {
      olderFromRef.current = box.scrollHeight;
      Promise.resolve(onOlder()).finally(() => {
        // Nothing came: no position to keep.
        if (boxRef.current?.scrollHeight === olderFromRef.current) olderFromRef.current = null;
      });
    }
    if (atBottom && hasNewer) onNewer();
  };

  const jump = async () => {
    if (hasNewer) await onJumpLatest();
    const box = boxRef.current;
    box.scrollTop = box.scrollHeight;
    setBottom(true);
  };

  return (
    <div className="relative min-h-0 flex-1">
      <ul
        ref={boxRef}
        onScroll={onScroll}
        className="h-full overflow-y-auto overscroll-contain py-3"
        aria-label={MESSAGES.TAB_CHAT}
      >
        {!hasOlder && rows.length > 0 && (
          <li className="py-3 text-center text-xs text-navy-500">{MESSAGES.CHAT_START}</li>
        )}
        {rows.map((row) => {
          if (row.type === 'day') {
            return (
              <li key={row.key} className="py-2 text-center text-xs font-medium text-navy-500">
                {row.label}
              </li>
            );
          }
          if (row.type === 'divider') {
            return (
              <li
                key={row.key}
                data-divider
                className="my-2 flex items-center gap-2 px-4 text-xs font-medium text-orange-700"
              >
                <span className="h-px flex-1 bg-orange-300" />
                {MESSAGES.CHAT_NEW_DIVIDER}
                <span className="h-px flex-1 bg-orange-300" />
              </li>
            );
          }
          if (row.message.kind === 'system')
            return <SystemMessage key={row.key} message={row.message} />;
          return (
            <MessageBubble
              key={row.key}
              message={row.message}
              own={row.own}
              showName={row.showName}
              pending={row.message.pending}
              onRetry={() => onRetry(row.message.clientId)}
            />
          );
        })}
      </ul>
      {unseen > 0 && (
        <button
          type="button"
          onClick={jump}
          className="absolute bottom-3 left-1/2 inline-flex min-h-11 -translate-x-1/2 items-center gap-1 rounded-full bg-navy-800 px-4 text-sm font-medium text-white shadow-lift"
        >
          <ArrowDown size={16} aria-hidden="true" /> {MESSAGES.CHAT_NEW_JUMP(unseen)}
        </button>
      )}
      <p className="sr-only" aria-live="polite">
        {announced}
      </p>
    </div>
  );
}
