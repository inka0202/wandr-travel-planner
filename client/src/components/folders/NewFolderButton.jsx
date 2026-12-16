import { useId, useState } from 'react';
import { FolderPlus } from 'lucide-react';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { UpgradeButton } from '@/components/billing/UpgradeButton';
import { useAuth } from '@/contexts/AuthContext';
import { MESSAGES } from '@/lib/messages';

export function NewFolderButton({ onCreate, disabled }) {
  const { plan } = useAuth();
  const [upsell, setUpsell] = useState(false);
  const textId = useId();

  if (plan?.limits.folders) {
    return (
      <Button variant="secondary" className="min-h-11" onClick={onCreate} disabled={disabled}>
        <FolderPlus size={16} aria-hidden="true" /> {MESSAGES.NEW_FOLDER}
      </Button>
    );
  }
  if (plan?.key !== 'free') return null;

  return (
    <>
      <Button variant="secondary" className="min-h-11" onClick={() => setUpsell(true)}>
        <FolderPlus size={16} aria-hidden="true" /> {MESSAGES.NEW_FOLDER}
        <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-semibold text-orange-800">
          {MESSAGES.PLUS_LABEL}
        </span>
      </Button>
      <Dialog open={upsell} onEscape={() => setUpsell(false)} labelledBy={textId}>
        <p id={textId} className="font-serif text-xl text-navy-900">
          {MESSAGES.M74}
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
