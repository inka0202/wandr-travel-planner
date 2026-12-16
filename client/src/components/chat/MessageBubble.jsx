import clsx from 'clsx';
import { CloudSun } from 'lucide-react';
import { senderLabel, timeLabel } from '@/lib/chat';
import { splitLinks } from '@/lib/linkify';
import { MESSAGES } from '@/lib/messages';

function MessageText({ text }) {
  return splitLinks(text).map((part, i) =>
    part.type === 'link' ? (
      <a
        key={i}
        href={part.href}
        target="_blank"
        rel="noopener noreferrer nofollow"
        className="underline underline-offset-2"
      >
        {part.value}
      </a>
    ) : (
      <span key={i}>{part.value}</span>
    ),
  );
}

export function SystemMessage({ message }) {
  return (
    <li className="my-3 flex justify-center px-4">
      <p className="flex max-w-[85%] items-start gap-2 rounded-xl bg-navy-50 px-3 py-2 text-sm text-navy-700">
        <CloudSun size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">
          {message.text}{' '}
          <time className="text-xs text-navy-500" dateTime={message.createdAt}>
            {timeLabel(message.createdAt)}
          </time>
        </span>
      </p>
    </li>
  );
}

export function MessageBubble({ message, own, showName, pending, onRetry }) {
  return (
    <li
      className={clsx('flex flex-col px-4', own ? 'items-end' : 'items-start', showName && 'mt-3')}
    >
      {showName && (
        <span className="mb-1 text-xs font-medium text-navy-600">
          {senderLabel(message.sender)}
        </span>
      )}
      <div
        className={clsx(
          'mt-0.5 max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm [overflow-wrap:anywhere]',
          own ? 'bg-orange-100 text-navy-900' : 'bg-white text-navy-900 shadow-soft',
          pending?.status === 'failed' && 'opacity-70',
        )}
      >
        <MessageText text={message.text} />
      </div>
      <span className="mt-0.5 text-xs text-navy-500">
        {pending?.status === 'sending' && MESSAGES.CHAT_SENDING}
        {pending?.status === 'failed' && (
          <span className="text-red-700">
            {MESSAGES.CHAT_NOT_SENT} ·{' '}
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex min-h-11 items-center font-medium underline"
            >
              {MESSAGES.CHAT_RETRY}
            </button>
          </span>
        )}
        {!pending && <time dateTime={message.createdAt}>{timeLabel(message.createdAt)}</time>}
      </span>
    </li>
  );
}
