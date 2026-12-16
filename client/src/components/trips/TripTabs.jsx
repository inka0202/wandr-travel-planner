import clsx from 'clsx';
import { MESSAGES } from '@/lib/messages';

const TABS = [
  { id: 'plan', label: () => MESSAGES.TAB_PLAN },
  {
    id: 'chat',
    label: (unread) => (unread ? MESSAGES.TAB_CHAT_UNREAD(unread) : MESSAGES.TAB_CHAT),
  },
  { id: 'assistant', label: () => MESSAGES.TAB_ASSISTANT },
];

// `unread` is already a label ("3", "99+") or null.
export function TripTabs({ tab, onChange, unread, barRef, showAssistant }) {
  return (
    <div
      ref={barRef}
      className="sticky top-16 z-20 border-b border-navy-100 bg-cream/95 backdrop-blur"
    >
      <div role="tablist" className="container flex gap-1">
        {TABS.filter(({ id }) => id !== 'assistant' || showAssistant).map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-selected={tab === id}
            aria-controls={`panel-${id}`}
            onClick={() => onChange(id)}
            className={clsx(
              'min-h-11 border-b-2 px-4 text-sm font-medium',
              tab === id
                ? 'border-orange-600 text-navy-900'
                : 'border-transparent text-navy-500 hover:text-navy-800',
            )}
          >
            {label(unread)}
          </button>
        ))}
      </div>
    </div>
  );
}
