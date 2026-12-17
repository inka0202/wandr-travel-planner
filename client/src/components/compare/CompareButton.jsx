import { useId, useState } from 'react';
import { Columns3 } from 'lucide-react';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { UpgradeButton } from '@/components/billing/UpgradeButton';
import { useAuth } from '@/contexts/AuthContext';
import { MESSAGES } from '@/lib/messages';

export function CompareButton({ tripCount, onStart, disabled = false }) {
  const { plan } = useAuth();
  const [upsell, setUpsell] = useState(false);
  const hintId = useId();
  const textId = useId();
  const range = plan?.limits.compare;

  if (range) {
    const tooFew = tripCount < range.min;
    return (
      <div className="flex flex-col items-start gap-1">
        <Button
          variant="secondary"
          className="min-h-11"
          onClick={onStart}
          disabled={tooFew || disabled}
          aria-describedby={tooFew ? hintId : undefined}
        >
          <Columns3 size={16} aria-hidden="true" /> {MESSAGES.COMPARE}
        </Button>
        {tooFew && (
          // As wide as the button, so it never widens the toolbar.
          <p id={hintId} className="w-0 min-w-full text-xs text-navy-700">
            {MESSAGES.COMPARE_NEED(range.min)}
          </p>
        )}
      </div>
    );
  }
  if (plan?.key !== 'free') return null;

  return (
    <>
      <Button variant="secondary" className="min-h-11" onClick={() => setUpsell(true)}>
        <Columns3 size={16} aria-hidden="true" /> {MESSAGES.COMPARE}
        <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-semibold text-orange-800">
          {MESSAGES.PLUS_LABEL}
        </span>
      </Button>
      <Dialog open={upsell} onEscape={() => setUpsell(false)} labelledBy={textId}>
        <p id={textId} className="font-serif text-xl text-navy-900">
          {MESSAGES.M77}
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row-reverse">
          <UpgradeButton />
          <Button variant="secondary" className="min-h-11" onClick={() => setUpsell(false)}>
            {MESSAGES.CANCEL}
          </Button>
        </div>
      </Dialog>
    </>
  );
}
