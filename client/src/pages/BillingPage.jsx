import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useFetch } from '@/hooks/useFetch';
import { useOnline } from '@/hooks/useOnline';
import { usePortal } from '@/hooks/usePortal';
import { getPlans } from '@/api/billing';
import { PlanComparison } from '@/components/billing/PlanComparison';
import { UpgradeButton } from '@/components/billing/UpgradeButton';
import { ResendVerification } from '@/components/auth/ResendVerification';
import { Button } from '@/components/ui/Button';
import { billingState, formatPrice } from '@/lib/billing';
import { formatFullDate } from '@/lib/dates';
import { MESSAGES } from '@/lib/messages';

// Portal changes arrive by webhook, a few seconds after the user comes back.
const PORTAL_REFRESH_MS = [0, 2000, 5000, 10_000];

function useRefreshAfterPortal() {
  const { refreshUser } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const fromPortal = params.get('from') === 'portal';
  const [updating, setUpdating] = useState(fromPortal);

  useEffect(() => {
    if (!fromPortal) return undefined;
    const timers = PORTAL_REFRESH_MS.map((ms, i) =>
      setTimeout(async () => {
        await refreshUser();
        if (i === PORTAL_REFRESH_MS.length - 1) {
          setUpdating(false);
          navigate('/billing', { replace: true });
        }
      }, ms),
    );
    return () => timers.forEach(clearTimeout);
  }, [fromPortal, refreshUser, navigate]);

  return updating;
}

function PortalButton({ label, hint }) {
  const online = useOnline();
  const portal = usePortal();
  return (
    <div>
      <Button
        variant="secondary"
        className="min-h-11"
        onClick={portal.open}
        disabled={!online || portal.leaving}
        aria-busy={portal.leaving}
      >
        {label}
      </Button>
      {hint && <p className="mt-1 text-sm text-navy-600">{hint}</p>}
      <p role="status" className="mt-1 text-sm text-red-700">
        {online ? portal.error : MESSAGES.OFFLINE}
      </p>
    </div>
  );
}

function PlusDetails({ state, billing, prices }) {
  const date = billing.currentPeriodEndDay ? formatFullDate(billing.currentPeriodEndDay) : '';
  const yearly = billing.interval === 'year';
  const price = prices?.[billing.interval];

  if (state === 'pastDue') {
    return (
      <div className="space-y-4">
        <p className="text-navy-900">{MESSAGES.M29}</p>
        <PortalButton label={MESSAGES.UPDATE_CARD} />
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <div>
        {billing.interval && (
          <p className="text-lg font-semibold text-navy-900">
            {MESSAGES.PLUS_INTERVAL(yearly ? MESSAGES.YEARLY : MESSAGES.MONTHLY)}
          </p>
        )}
        {price && (
          <p className="text-navy-800">
            {(yearly ? MESSAGES.PER_YEAR : MESSAGES.PER_MONTH)(formatPrice(price))}{' '}
            <span className="text-sm text-navy-600">{MESSAGES.INCL_VAT}</span>
          </p>
        )}
      </div>
      {state === 'cancelled' ? (
        <div>
          <p className="font-medium text-navy-900">{MESSAGES.M28(date)}</p>
          <p className="text-navy-800">{MESSAGES.M54(date)}</p>
        </div>
      ) : (
        date && <p className="text-navy-800">{MESSAGES.RENEWS_ON(date)}</p>
      )}
      <PortalButton
        label={MESSAGES.MANAGE_BILLING}
        hint={state === 'renewing' ? MESSAGES.MANAGE_BILLING_HINT : null}
      />
    </div>
  );
}

export default function BillingPage() {
  const { user, plan, billing } = useAuth();
  const updating = useRefreshAfterPortal();
  const state = billingState(user, plan?.key, billing);
  const plans = useFetch(getPlans, [], { skip: state === 'unverified' || state === 'partner' });

  return (
    <div className="container max-w-2xl space-y-6 py-12">
      <h1 className="font-serif text-4xl text-navy-900">{MESSAGES.BILLING_TITLE}</h1>
      <section className="rounded-2xl bg-white p-6 shadow-card sm:p-8">
        {updating && (
          <p role="status" className="mb-4 text-navy-700">
            {MESSAGES.UPDATING}
          </p>
        )}
        {state === 'unverified' && (
          <div>
            <p className="text-navy-900">{MESSAGES.M11_PLUS}</p>
            <ResendVerification className="mt-3" />
          </div>
        )}
        {state === 'partner' && <p className="text-navy-900">{MESSAGES.PARTNER_NO_PLUS}</p>}
        {state === 'free' && (
          <div className="space-y-6">
            <p className="text-lg text-navy-900">{MESSAGES.FREE_PLAN}</p>
            {plans.data && <PlanComparison free={plans.data.free} plus={plans.data.plus} />}
            <UpgradeButton />
          </div>
        )}
        {['renewing', 'cancelled', 'pastDue'].includes(state) && (
          <PlusDetails state={state} billing={billing} prices={plans.data?.prices} />
        )}
      </section>
    </div>
  );
}
