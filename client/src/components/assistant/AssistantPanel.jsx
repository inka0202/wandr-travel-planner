import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { Sparkles } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useAssistant } from '@/hooks/useAssistant';
import { useOnline } from '@/hooks/useOnline';
import { ChatInput } from '@/components/chat/ChatInput';
import { UpgradeButton } from '@/components/billing/UpgradeButton';
import { Button } from '@/components/ui/Button';
import { buildAssistantRows, footerState, starterPrompts } from '@/lib/assistant';
import { MESSAGES } from '@/lib/messages';
import { AiText } from './AiText';
import { SuggestionCards } from './SuggestionCards';

const NEAR_EDGE_PX = 80;

// Mounted the first time the tab opens and kept hidden afterwards, with its draft.
export default function AssistantPanel({
  trip,
  access,
  shared,
  weather,
  live,
  active,
  receiverRef,
  addedXids,
  onAdd,
  onGone,
}) {
  const { user, plan } = useAuth();
  const limits = plan.fixed;
  const online = useOnline();
  const assistant = useAssistant({
    tripId: trip._id,
    active,
    connected: live.connected,
    trip,
    weather,
    limits,
    onGone,
  });
  const { receive, refresh } = assistant;

  useEffect(() => {
    receiverRef.current = receive;
    return () => {
      receiverRef.current = null;
    };
  }, [receive, receiverRef]);

  // A plan or role change shows up here without a reload.
  useEffect(() => {
    refresh();
  }, [refresh, plan?.key, access?.role, access?.canEdit]);

  const rows = useMemo(() => {
    const pending = assistant.pending && {
      clientId: assistant.pending.clientId,
      role: 'user',
      text: assistant.pending.text,
      createdAt: assistant.pending.at,
      author: { id: user._id, name: user.displayName, status: 'member' },
    };
    return buildAssistantRows(pending ? [...assistant.messages, pending] : assistant.messages, {
      shared,
    });
  }, [assistant.messages, assistant.pending, shared, user._id, user.displayName]);

  const boxRef = useRef(null);
  const atBottomRef = useRef(true);
  const olderFromRef = useRef(null);
  const [announced, setAnnounced] = useState('');
  const lastAnswerRef = useRef(null);
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    if (olderFromRef.current !== null) {
      box.scrollTop += box.scrollHeight - olderFromRef.current;
      olderFromRef.current = null;
      return;
    }
    if (atBottomRef.current || assistant.pending) box.scrollTop = box.scrollHeight;
    const answer = assistant.messages.findLast((m) => m.role === 'assistant');
    if (answer && lastAnswerRef.current !== null && answer._id !== lastAnswerRef.current) {
      setAnnounced(`${MESSAGES.AI_LABEL}: ${answer.text}`);
    }
    lastAnswerRef.current = answer?._id ?? '';
  }, [rows, assistant.pending, assistant.messages]);

  const onScroll = () => {
    const box = boxRef.current;
    atBottomRef.current = box.scrollHeight - box.scrollTop - box.clientHeight < NEAR_EDGE_PX;
    if (box.scrollTop < NEAR_EDGE_PX && assistant.hasOlder && !assistant.loadingOlder) {
      olderFromRef.current = box.scrollHeight;
      assistant.loadOlder();
    }
  };

  const fillRef = useRef(null);
  const footer = footerState({ state: assistant.panel, role: access.role, online });
  const empty = assistant.load === 'ready' && rows.length === 0;
  const panel = assistant.panel;

  return (
    // The screen below the navbar (4rem) and the tab bar (2.75rem + border).
    <section className="flex h-[calc(100dvh-8.75rem-2px)] min-h-[22rem] flex-col overflow-hidden rounded-2xl border border-navy-100 bg-cream">
      <p className="border-b border-navy-100 bg-white px-4 py-2 text-xs text-navy-600">
        {MESSAGES.AI_PANEL_NOTICE}
      </p>

      {(assistant.load === 'idle' || assistant.load === 'loading') && (
        <div className="flex-1 animate-pulse bg-white/60" />
      )}
      {assistant.load === 'error' && (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <p className="text-red-700">{MESSAGES.M66}</p>
          <Button variant="secondary" className="min-h-11" onClick={assistant.retryLoad}>
            {MESSAGES.TRY_AGAIN}
          </Button>
        </div>
      )}
      {empty && (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
          {footer.open && (
            <>
              <Sparkles size={28} className="text-orange-600" aria-hidden="true" />
              <p className="max-w-md text-navy-800">{MESSAGES.AI_WELCOME(trip.destination.name)}</p>
              <div className="flex flex-wrap justify-center gap-2">
                {starterPrompts(trip).map((prompt) => (
                  <Button
                    key={prompt}
                    size="sm"
                    variant="secondary"
                    className="min-h-11"
                    onClick={() => fillRef.current?.(prompt)}
                  >
                    {prompt}
                  </Button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
      {assistant.load === 'ready' && !empty && (
        <ul
          ref={boxRef}
          onScroll={onScroll}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-3"
          aria-label={MESSAGES.TAB_ASSISTANT}
        >
          {rows.map((row) => {
            if (row.type === 'day') {
              return (
                <li key={row.key} className="py-2 text-center text-xs font-medium text-navy-500">
                  {row.label}
                </li>
              );
            }
            const { message, question } = row;
            return (
              <li
                key={row.key}
                className={clsx('mt-3 flex flex-col px-4', question ? 'items-end' : 'items-start')}
              >
                {row.label && (
                  <span className="mb-1 text-xs font-medium text-navy-600">{row.label}</span>
                )}
                <div
                  className={clsx(
                    'max-w-[85%] rounded-2xl px-3 py-2 text-sm text-navy-900 [overflow-wrap:anywhere]',
                    question ? 'whitespace-pre-wrap bg-orange-100' : 'bg-white shadow-soft',
                  )}
                >
                  {question ? message.text : <AiText text={message.text} />}
                </div>
                {!question && message.suggestions?.length > 0 && (
                  <SuggestionCards
                    suggestions={message.suggestions}
                    addedXids={addedXids}
                    canAdd={Boolean(access.canEdit)}
                    onAdd={onAdd}
                  />
                )}
                {message._id && (
                  <time className="mt-0.5 text-xs text-navy-500" dateTime={message.createdAt}>
                    {row.time}
                  </time>
                )}
              </li>
            );
          })}
          {assistant.sending && (
            <li className="mt-3 px-4 text-sm text-navy-600" role="status">
              {assistant.slow ? MESSAGES.AI_STILL_WORKING : MESSAGES.AI_THINKING}
            </li>
          )}
        </ul>
      )}
      <p className="sr-only" aria-live="polite">
        {announced}
      </p>

      {assistant.load === 'ready' &&
        (footer.open ? (
          <div className="bg-white">
            <ChatInput
              maxChars={limits.aiMessageMaxChars}
              counterFrom={limits.aiCounterFromChars}
              placeholder={MESSAGES.AI_PLACEHOLDER}
              tooLongText={MESSAGES.AI_MESSAGE_TOO_LONG}
              counterId="ai-counter"
              connected={!assistant.sending}
              notice={assistant.notice}
              onSend={assistant.send}
              fillRef={fillRef}
            />
            <p className="px-4 pb-2 text-xs text-navy-500">
              {MESSAGES.AI_ALLOWANCE(panel.remainingToday, panel.limit)}
            </p>
          </div>
        ) : (
          footer.text && (
            <div className="border-t border-navy-100 bg-white px-4 py-3 text-sm text-navy-800">
              <p role="status">{footer.text}</p>
              {footer.upgrade && <UpgradeButton size="sm" className="mt-2" />}
            </div>
          )
        ))}
    </section>
  );
}
