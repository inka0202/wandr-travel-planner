import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { Check } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useFetch } from '@/hooks/useFetch';
import { useAction } from '@/hooks/useAction';
import { useOnline } from '@/hooks/useOnline';
import { getPlans, startCheckout } from '@/api/billing';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { benefitLines, formatPrice, savePercent } from '@/lib/billing';
import { MESSAGES, errorMessage } from '@/lib/messages';

const REUSED_PAUSE_MS = 1500;
const codeOf = (err) => err?.response?.data?.error?.code;

export default function PlanPicker({ open, next, onClose }) {
  const { refreshUser } = useAuth();
  const navigate = useNavigate();
  const online = useOnline();
  const plans = useFetch(getPlans, [], { skip: !open });
  const [interval, setChosen] = useState('year');
  const [reused, setReused] = useState(false);

  const pay = useCallback(async () => {
    const { url, reused: wasOpen } = await startCheckout({ interval, next });
    if (wasOpen) {
      setReused(true);
      await new Promise((resolve) => setTimeout(resolve, REUSED_PAUSE_MS));
    }
    window.location.assign(url);
  }, [interval, next]);
  const { status, error, run } = useAction(pay);

  // Bought in another tab meanwhile: the billing page shows the plan.
  const alreadyPlus = status === 'failed' && codeOf(error) === 'ALREADY_PLUS';
  useEffect(() => {
    if (!alreadyPlus) return;
    refreshUser();
    onClose();
    navigate('/billing');
  }, [alreadyPlus, refreshUser, onClose, navigate]);

  const prices = plans.data?.prices;
  const leaving = status === 'pending' || status === 'done';
  const unavailable = !plans.isLoading && (plans.error || !prices);
  const message =
    (!online && MESSAGES.OFFLINE) ||
    (reused && MESSAGES.M55) ||
    (status === 'failed' && !alreadyPlus && errorMessage(error, { on: 'buyPlus' })) ||
    (unavailable && MESSAGES.M42) ||
    null;
  const saving = prices ? savePercent(prices.month, prices.year) : null;

  const options = [
    { value: 'month', label: MESSAGES.MONTHLY, price: prices?.month, per: MESSAGES.PER_MONTH },
    { value: 'year', label: MESSAGES.YEARLY, price: prices?.year, per: MESSAGES.PER_YEAR },
  ];

  return (
    <Dialog
      open={open}
      onEscape={leaving ? undefined : onClose}
      labelledBy="plan-picker-title"
      className="max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-auto max-sm:m-0 max-sm:max-w-none max-sm:rounded-b-none"
    >
      <h2 id="plan-picker-title" className="mb-4 font-serif text-2xl text-navy-900">
        {MESSAGES.UPGRADE}
      </h2>

      <fieldset className="mb-4" disabled={leaving}>
        <legend className="sr-only">{MESSAGES.BILLING_PERIOD}</legend>
        <div className="grid grid-cols-2 gap-3">
          {options.map((option) => (
            <label
              key={option.value}
              className={clsx(
                'relative flex min-h-11 cursor-pointer flex-col rounded-xl border-2 p-3',
                'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-orange-600',
                interval === option.value ? 'border-orange-600 bg-orange-50' : 'border-navy-100',
              )}
            >
              <input
                type="radio"
                name="interval"
                value={option.value}
                checked={interval === option.value}
                onChange={() => setChosen(option.value)}
                className="sr-only"
              />
              <span className="font-semibold text-navy-900">{option.label}</span>
              {option.price && (
                <span className="text-sm text-navy-800">
                  {option.per(formatPrice(option.price))}
                </span>
              )}
              {option.price && <span className="text-xs text-navy-600">{MESSAGES.INCL_VAT}</span>}
              {option.value === 'year' && saving > 0 && (
                <span className="mt-1 self-start rounded-full bg-orange-600 px-2 py-0.5 text-xs font-semibold text-white">
                  {MESSAGES.SAVE_PERCENT(saving)}
                </span>
              )}
            </label>
          ))}
        </div>
      </fieldset>

      {plans.data && (
        <ul className="mb-4 space-y-1 text-sm text-navy-800">
          {benefitLines(plans.data.plus).map((line) => (
            <li key={line} className="flex gap-2">
              <Check size={16} className="mt-0.5 shrink-0 text-orange-700" aria-hidden="true" />
              {line}
            </li>
          ))}
        </ul>
      )}

      <p className="mb-2 text-xs text-navy-600">{MESSAGES.PLUS_SMALL_PRINT}</p>
      {plans.data?.testMode && (
        <p className="mb-4 rounded-lg bg-navy-50 p-2 text-xs text-navy-800">
          {MESSAGES.TEST_MODE_NOTICE}
        </p>
      )}

      <p role="status" className="mb-3 text-sm text-red-700">
        {message}
      </p>

      <div className="flex flex-col gap-3 sm:flex-row-reverse">
        <Button
          className="min-h-11"
          onClick={() => run()}
          disabled={!online || leaving || !prices}
          aria-busy={leaving}
        >
          {leaving ? MESSAGES.OPENING_CHECKOUT : MESSAGES.CONTINUE_TO_PAYMENT}
        </Button>
        <Button variant="ghost" className="min-h-11" onClick={onClose} disabled={leaving}>
          {MESSAGES.CANCEL}
        </Button>
      </div>
    </Dialog>
  );
}
