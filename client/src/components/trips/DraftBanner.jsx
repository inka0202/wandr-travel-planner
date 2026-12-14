import { useState } from 'react';
import clsx from 'clsx';
import { Link } from 'react-router-dom';
import { buttonClasses } from '@/components/ui/buttonClasses';
import { Button } from '@/components/ui/Button';
import { MESSAGES } from '@/lib/messages';
import { clearDraft, draftSearch, readDraft } from '@/lib/tripDraft';

export function DraftBanner({ className }) {
  const [draft, setDraft] = useState(readDraft);
  if (!draft) return null;

  const discard = () => {
    clearDraft();
    setDraft(null);
  };

  return (
    <div
      role="status"
      className={clsx(
        'flex flex-col gap-3 rounded-lg border border-navy-200 bg-white p-4 text-navy-800 shadow-soft sm:flex-row sm:items-center sm:justify-between',
        className,
      )}
    >
      <p>{MESSAGES.DRAFT_BANNER(draft.query.name)}</p>
      <div className="flex gap-2">
        <Link
          to={`/search?${draftSearch(draft)}`}
          className={buttonClasses({ variant: 'primary', size: 'sm', className: 'min-h-11' })}
        >
          {MESSAGES.DRAFT_CONTINUE}
        </Link>
        <Button variant="ghost" size="sm" className="min-h-11" onClick={discard}>
          {MESSAGES.DRAFT_DISCARD}
        </Button>
      </div>
    </div>
  );
}
