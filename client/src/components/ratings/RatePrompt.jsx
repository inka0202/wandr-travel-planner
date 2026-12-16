import { useId } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { buttonClasses } from '@/components/ui/buttonClasses';
import { ResendVerification } from '@/components/auth/ResendVerification';
import { MESSAGES } from '@/lib/messages';

export function RatePrompt({ kind, onClose }) {
  const titleId = useId();
  const location = useLocation();
  const next = encodeURIComponent(location.pathname + location.search);
  return (
    <Dialog open onEscape={onClose} labelledBy={titleId}>
      <h2 id={titleId} className="mb-4 font-serif text-xl text-navy-900">
        {kind === 'login' ? MESSAGES.M72 : MESSAGES.M10}
      </h2>
      {kind === 'login' ? (
        <div className="flex flex-col gap-3 sm:flex-row">
          <Link to={`/login?next=${next}`} className={buttonClasses({ className: 'min-h-11' })}>
            {MESSAGES.LOG_IN}
          </Link>
          <Link
            to={`/register?next=${next}`}
            className={buttonClasses({ variant: 'secondary', className: 'min-h-11' })}
          >
            {MESSAGES.REGISTER}
          </Link>
        </div>
      ) : (
        <ResendVerification />
      )}
      <Button variant="ghost" className="mt-4 min-h-11" onClick={onClose}>
        {MESSAGES.CLOSE}
      </Button>
    </Dialog>
  );
}
