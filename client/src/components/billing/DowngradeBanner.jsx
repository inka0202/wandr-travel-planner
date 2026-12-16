import { useState } from 'react';
import { X } from 'lucide-react';
import clsx from 'clsx';
import { useAuth } from '@/contexts/AuthContext';
import { UpgradeButton } from './UpgradeButton';
import { downgradeKey } from '@/lib/billing';
import { MESSAGES } from '@/lib/messages';

const DISMISSED_KEY = 'wandr.downgradeDismissed';

export function DowngradeBanner({ className }) {
  const { plan, billing, trips } = useAuth();
  const key = downgradeKey(plan?.key, billing);
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISSED_KEY));

  if (!key || dismissed === key) return null;

  const dismiss = () => {
    localStorage.setItem(DISMISSED_KEY, key);
    setDismissed(key);
  };

  return (
    <div
      className={clsx(
        'flex items-start gap-3 rounded-2xl border border-orange-200 bg-orange-50 p-4',
        className,
      )}
    >
      <div className="flex-1 text-sm text-navy-900">
        <p>{MESSAGES.M27a}</p>
        {trips?.hasFolders && <p className="mt-2">{MESSAGES.M30}</p>}
        <UpgradeButton size="sm" className="mt-3" />
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss"
        className="flex size-11 shrink-0 items-center justify-center rounded-lg text-navy-600 hover:bg-orange-100 focus:outline-none focus:ring-2 focus:ring-orange-600"
      >
        <X size={18} aria-hidden="true" />
      </button>
    </div>
  );
}
