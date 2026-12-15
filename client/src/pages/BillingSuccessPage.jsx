import { useEffect } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useCheckoutSync } from '@/hooks/useCheckoutSync';
import { syncCheckout } from '@/api/billing';
import { Button } from '@/components/ui/Button';
import { buttonClasses } from '@/components/ui/buttonClasses';
import { safeNext } from '@/lib/safeRedirect';
import { MESSAGES } from '@/lib/messages';

function Sync({ sessionId, next }) {
  const { refreshUser } = useAuth();
  const navigate = useNavigate();
  const { state, retry } = useCheckoutSync(sessionId, syncCheckout);

  // The new limits apply without logging out.
  useEffect(() => {
    if (state === 'plus') refreshUser();
  }, [state, refreshUser]);

  if (state === 'notFound') return <Navigate to="/billing" replace />;

  const message = { syncing: MESSAGES.M31, plus: MESSAGES.M51, timeout: MESSAGES.M52 }[state];

  return (
    <div className="text-center">
      {state === 'syncing' && (
        <div
          className="mx-auto mb-4 size-10 animate-spin rounded-full border-4 border-navy-100 border-t-orange-600"
          aria-hidden="true"
        />
      )}
      <p role="status" className="mb-6 text-lg text-navy-900">
        {message}
      </p>
      {state === 'plus' && (
        <Button className="min-h-11" onClick={() => navigate(next, { replace: true })}>
          {MESSAGES.CONTINUE}
        </Button>
      )}
      {state === 'timeout' && (
        <div className="flex flex-col justify-center gap-3 sm:flex-row">
          <Button className="min-h-11" onClick={retry}>
            {MESSAGES.CHECK_AGAIN}
          </Button>
          <Link
            to="/trips"
            className={buttonClasses({ variant: 'secondary', className: 'min-h-11' })}
          >
            {MESSAGES.GO_TO_TRIPS}
          </Link>
        </div>
      )}
    </div>
  );
}

export default function BillingSuccessPage() {
  const [params] = useSearchParams();
  const sessionId = params.get('session_id');
  if (!sessionId) return <Navigate to="/billing" replace />;
  const next = safeNext(params.get('next'), window.location.origin);

  return (
    <div className="container max-w-xl py-16">
      <section className="rounded-2xl bg-white p-8 shadow-card">
        <Sync sessionId={sessionId} next={next} />
      </section>
    </div>
  );
}

export function BillingCancelled() {
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'), window.location.origin);
  return <Navigate to={next} replace state={{ checkoutCancelled: true }} />;
}
