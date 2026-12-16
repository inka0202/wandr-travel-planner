import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { Send } from 'lucide-react';
import { inputState } from '@/lib/chat';
import { MESSAGES } from '@/lib/messages';

const touchScreen = () => window.matchMedia?.('(pointer: coarse)').matches ?? false;

// The draft lives here, so it survives a lost connection and switching tabs.
export function ChatInput({
  maxChars,
  counterFrom,
  placeholder,
  tooLongText,
  counterId,
  connected,
  notice,
  onSend,
  fillRef,
}) {
  const [text, setText] = useState('');
  const boxRef = useRef(null);
  const state = inputState(text, { maxChars, counterFrom });
  const canSend = state.canSend && connected;

  useEffect(() => {
    if (!fillRef) return undefined;
    fillRef.current = (value) => {
      setText(value);
      boxRef.current?.focus();
    };
    return () => {
      fillRef.current = null;
    };
  }, [fillRef]);

  const submit = async () => {
    if (!canSend) return;
    const sent = text;
    setText('');
    const result = await onSend(sent);
    if (result?.restore) setText((current) => current || result.restore);
  };

  // Touch screens: Enter is a new line; Send sends.
  const onKeyDown = (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    if (touchScreen()) return;
    event.preventDefault();
    submit();
  };

  return (
    <form
      className="border-t border-navy-100 bg-white px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {notice && (
        <p role="alert" className="mb-2 text-sm text-red-700">
          {notice}
        </p>
      )}
      <div className="flex items-end gap-2">
        <textarea
          ref={boxRef}
          rows={1}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          aria-label={placeholder}
          aria-invalid={state.tooLong}
          aria-describedby={state.showCounter ? counterId : undefined}
          className={clsx(
            'max-h-40 min-h-11 flex-1 resize-none rounded-xl border-navy-200 text-sm shadow-soft [field-sizing:content]',
            'focus:border-orange-600 focus:ring-orange-600',
            state.tooLong && 'border-red-400 focus:border-red-500 focus:ring-red-500',
          )}
        />
        <button
          type="submit"
          disabled={!canSend}
          className="inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-xl bg-orange-600 px-3 text-sm font-medium text-white hover:bg-orange-700 disabled:cursor-not-allowed disabled:bg-navy-100 disabled:text-navy-400"
        >
          <Send size={16} aria-hidden="true" />
          <span className="max-sm:sr-only">{MESSAGES.CHAT_SEND}</span>
        </button>
      </div>
      {state.showCounter && (
        <p
          id={counterId}
          className={clsx('mt-1 text-xs', state.tooLong ? 'text-red-700' : 'text-navy-500')}
        >
          {MESSAGES.CHAT_COUNTER(state.count, maxChars)}
          {state.tooLong && ` · ${tooLongText}`}
        </p>
      )}
    </form>
  );
}
