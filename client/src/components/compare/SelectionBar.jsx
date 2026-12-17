import { useId } from 'react';
import { Button } from '@/components/ui/Button';
import { MESSAGES } from '@/lib/messages';

// Fixed to the bottom, so Compare trips stays in reach on a long list.
export function SelectionBar({ count, range, maxHintId, onCompare, onCancel }) {
  const titleId = useId();
  const full = count >= range.max;
  return (
    <section
      aria-labelledby={titleId}
      className="fixed inset-x-0 bottom-0 z-20 border-t border-navy-100 bg-white shadow-lift"
    >
      <div className="container flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:gap-4">
        <div className="min-w-0 sm:flex-1">
          <h2 id={titleId} className="font-medium text-navy-900">
            {MESSAGES.COMPARE_SELECT(range.min, range.max)}
          </h2>
          <p className="text-sm text-navy-700" aria-live="polite">
            {MESSAGES.COMPARE_SELECTED(count, range.max)}
            {full && (
              <span id={maxHintId} className="block">
                {MESSAGES.COMPARE_MAX(range.max)}
              </span>
            )}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:flex">
          <Button variant="secondary" className="min-h-11" onClick={onCancel}>
            {MESSAGES.CANCEL}
          </Button>
          <Button className="min-h-11" onClick={onCompare} disabled={count < range.min}>
            {MESSAGES.COMPARE_TRIPS}
          </Button>
        </div>
      </div>
    </section>
  );
}
