import { useEffect, useId, useState } from 'react';
import clsx from 'clsx';
import { Bell } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { UpgradeButton } from '@/components/billing/UpgradeButton';
import { InstallSteps } from '@/components/install/InstallButton';
import { usePushDevice } from '@/hooks/usePushDevice';
import { setTripAlerts } from '@/api/trips';
import { alertHints, needsExplainer, switchState } from '@/lib/alerts';
import { MESSAGES, errorMessage } from '@/lib/messages';

const codeOf = (err) => err?.response?.data?.error?.code;

export function ForecastAlertsSwitch({ tripId, alerts, offline, onToast, onReload, onGone }) {
  const [current, setCurrent] = useState(alerts);
  useEffect(() => setCurrent(alerts), [alerts]);
  const { state: push, connect } = usePushDevice();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [explainer, setExplainer] = useState(false);
  const [upsell, setUpsell] = useState(false);
  const [steps, setSteps] = useState(false);
  const labelId = useId();
  const hintId = useId();
  const explainerId = useId();
  const upsellId = useId();

  const state = switchState(current);
  if (state === 'hidden') return null;
  if (state === 'ended') {
    return (
      <p className="rounded-2xl bg-white px-6 py-4 text-sm text-navy-700 shadow-card">
        {MESSAGES.M90}
      </p>
    );
  }

  const send = async (enabled) => {
    const previous = current;
    setBusy(true);
    setError(null);
    setCurrent({ ...current, enabled });
    try {
      setCurrent(await setTripAlerts(tripId, enabled));
      onToast(enabled ? MESSAGES.ALERTS_ON : MESSAGES.ALERTS_OFF);
    } catch (err) {
      setCurrent(previous);
      const code = codeOf(err);
      if (code === 'TRIP_NOT_FOUND') return onGone();
      if (code === 'PLUS_REQUIRED') setUpsell(true);
      if (code === 'PLUS_REQUIRED' || code === 'TRIP_ENDED') onReload();
      else setError(errorMessage(err, { on: 'alerts' }));
    } finally {
      setBusy(false);
    }
  };

  const turnOn = async () => {
    if (needsExplainer(push)) {
      setExplainer(true);
      return;
    }
    if (push === 'granted' || push === 'works') await connect();
    await send(true);
  };

  const answerExplainer = async (allow) => {
    setExplainer(false);
    if (allow) await connect();
    await send(true);
  };

  const toggle = () => {
    if (state === 'locked') setUpsell(true);
    else if (state === 'on') send(false);
    else turnOn();
  };

  const on = state === 'on';
  const hints = alertHints(current, push);

  return (
    <section className="rounded-2xl bg-white px-6 py-4 shadow-card" aria-labelledby={labelId}>
      <div className="flex items-center justify-between gap-4">
        <h2 id={labelId} className="flex items-center gap-2 font-serif text-lg text-navy-900">
          <Bell size={18} aria-hidden="true" />
          {MESSAGES.FORECAST_ALERTS}
          {state === 'locked' && (
            <span className="rounded-full bg-orange-100 px-2 py-0.5 font-sans text-xs font-semibold text-orange-800">
              {MESSAGES.PLUS_LABEL}
            </span>
          )}
        </h2>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={MESSAGES.FORECAST_ALERTS_NAME}
          aria-describedby={hints.length ? hintId : undefined}
          disabled={offline || busy}
          onClick={toggle}
          className="group inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span
            className={clsx(
              'relative block h-7 w-12 rounded-full transition-colors',
              on ? 'bg-orange-600' : 'bg-navy-400',
            )}
          >
            <span
              className={clsx(
                'absolute left-1 top-1 block h-5 w-5 rounded-full bg-white shadow transition-transform',
                on ? 'translate-x-5' : 'translate-x-0',
              )}
            />
          </span>
        </button>
      </div>
      {hints.length > 0 && (
        <div id={hintId} className="mt-2 space-y-1 text-sm text-navy-700">
          {hints.map((key) => (
            <p key={key}>{MESSAGES[key]}</p>
          ))}
        </div>
      )}
      {hints.includes('M85') && (
        <Button variant="ghost" size="sm" className="mt-1 min-h-11" onClick={() => setSteps(true)}>
          {MESSAGES.HOW_TO_INSTALL}
        </Button>
      )}
      {offline && (
        <p role="status" className="mt-2 text-sm text-navy-700">
          {MESSAGES.OFFLINE}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}

      <Dialog open={explainer} onEscape={() => answerExplainer(false)} labelledBy={explainerId}>
        <h2 id={explainerId} className="font-serif text-xl text-navy-900">
          {MESSAGES.PUSH_EXPLAINER_TITLE}
        </h2>
        <p className="mt-2 text-navy-700">{MESSAGES.PUSH_EXPLAINER_TEXT}</p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row-reverse">
          <Button className="min-h-11" onClick={() => answerExplainer(true)}>
            {MESSAGES.ALLOW_NOTIFICATIONS}
          </Button>
          <Button variant="secondary" className="min-h-11" onClick={() => answerExplainer(false)}>
            {MESSAGES.NOT_NOW}
          </Button>
        </div>
      </Dialog>

      <Dialog open={upsell} onEscape={() => setUpsell(false)} labelledBy={upsellId}>
        <p id={upsellId} className="font-serif text-xl text-navy-900">
          {MESSAGES.M86}
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row-reverse">
          <UpgradeButton />
          <Button variant="secondary" className="min-h-11" onClick={() => setUpsell(false)}>
            {MESSAGES.CANCEL}
          </Button>
        </div>
      </Dialog>

      <InstallSteps open={steps} onClose={() => setSteps(false)} />
    </section>
  );
}
