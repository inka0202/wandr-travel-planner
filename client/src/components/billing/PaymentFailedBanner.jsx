import { useState } from 'react';
import { X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useOnline } from '@/hooks/useOnline';
import { Button } from '@/components/ui/Button';
import { usePortal } from '@/hooks/usePortal';
import { MESSAGES } from '@/lib/messages';

const DISMISSED_KEY = 'wandr.paymentFailedDismissed';

// Session only: back on the next visit while the payment still fails.
export default function PaymentFailedBanner() {
  const { billing } = useAuth();
  const online = useOnline();
  const portal = usePortal();
  const [dismissed, setDismissed] = useState(() => sessionStorage.getItem(DISMISSED_KEY) === '1');

  if (!billing?.paymentFailed || dismissed) return null;

  const dismiss = () => {
    sessionStorage.setItem(DISMISSED_KEY, '1');
    setDismissed(true);
  };

  return (
    <div className="border-b border-red-200 bg-red-50">
      <div className="container flex items-start gap-3 py-3">
        <div className="flex-1 text-sm text-navy-900">
          <p role="status">{MESSAGES.M29}</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-2 min-h-11"
            onClick={portal.open}
            disabled={!online || portal.leaving}
            aria-busy={portal.leaving}
          >
            {MESSAGES.UPDATE_CARD}
          </Button>
          <p role="status" className="mt-1 text-red-700">
            {online ? portal.error : MESSAGES.OFFLINE}
          </p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss"
          className="flex size-11 shrink-0 items-center justify-center rounded-lg text-navy-600 hover:bg-red-100 focus:outline-none focus:ring-2 focus:ring-red-700"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
