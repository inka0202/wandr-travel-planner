import { Link } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useFetch } from '@/hooks/useFetch';
import { getPlans } from '@/api/billing';
import { PlanComparison } from '@/components/billing/PlanComparison';
import { UpgradeButton } from '@/components/billing/UpgradeButton';
import { buttonClasses } from '@/components/ui/buttonClasses';
import { Button } from '@/components/ui/Button';
import { formatPrice, savePercent } from '@/lib/billing';
import { MESSAGES, errorMessage } from '@/lib/messages';

const NEXT = encodeURIComponent('/plus');

function NextStep() {
  const { user, plan, isLoading } = useAuth();
  if (isLoading) return null;
  if (!user) {
    return (
      <div className="flex flex-wrap gap-3">
        <Link to={`/register?next=${NEXT}`} className={buttonClasses({ className: 'min-h-11' })}>
          {MESSAGES.REGISTER}
        </Link>
        <Link
          to={`/login?next=${NEXT}`}
          className={buttonClasses({ variant: 'secondary', className: 'min-h-11' })}
        >
          {MESSAGES.LOG_IN}
        </Link>
      </div>
    );
  }
  if (user.accountType === 'partner')
    return <p className="text-navy-800">{MESSAGES.PARTNER_NO_PLUS}</p>;
  if (plan?.key === 'plus') {
    return (
      <div>
        <p className="mb-3 text-navy-800">{MESSAGES.ON_PLUS}</p>
        <Link
          to="/billing"
          className={buttonClasses({ variant: 'secondary', className: 'min-h-11' })}
        >
          {MESSAGES.MANAGE_BILLING}
        </Link>
      </div>
    );
  }
  return <UpgradeButton />;
}

export default function PlusPage() {
  const { data, isLoading, error, refetch } = useFetch(getPlans, []);
  const prices = data?.prices;
  const saving = prices && savePercent(prices.month, prices.year);

  return (
    <div className="container max-w-2xl space-y-6 py-12">
      <header>
        <h1 className="font-serif text-4xl text-navy-900">{MESSAGES.PLUS_TITLE}</h1>
        <p className="mt-2 text-lg text-navy-700">{MESSAGES.PLUS_SUBTITLE}</p>
      </header>

      <section className="rounded-2xl bg-white p-6 shadow-card sm:p-8">
        {isLoading && <div className="h-64 animate-pulse rounded-lg bg-navy-50" />}
        {error && (
          <div className="text-center">
            <p className="mb-4 text-red-700">{errorMessage(error)}</p>
            <Button variant="secondary" onClick={refetch}>
              {MESSAGES.TRY_AGAIN}
            </Button>
          </div>
        )}
        {data && (
          <>
            <PlanComparison free={data.free} plus={data.plus} />
            {prices && (
              <p className="mt-6 text-navy-900">
                {MESSAGES.PLUS_PRICES(formatPrice(prices.month), formatPrice(prices.year), saving)}{' '}
                <span className="text-sm text-navy-600">{MESSAGES.INCL_VAT}</span>
              </p>
            )}
            <div className="mt-6">
              <NextStep />
            </div>
            <p className="mt-4 text-xs text-navy-600">{MESSAGES.PLUS_SMALL_PRINT}</p>
          </>
        )}
      </section>
    </div>
  );
}
