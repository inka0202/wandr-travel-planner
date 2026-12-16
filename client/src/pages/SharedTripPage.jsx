import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Calendar, MapPin } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useAction } from '@/hooks/useAction';
import { useFetch } from '@/hooks/useFetch';
import { useOnline } from '@/hooks/useOnline';
import { useTripForecast } from '@/hooks/useTripForecast';
import { copySharedTrip, getSharedTrip } from '@/api/sharing';
import TripMap from '@/components/map/TripMap';
import { RatingsProvider } from '@/components/ratings/RatingsProvider';
import { RatingControls } from '@/components/ratings/RatingControls';
import { useRatingSummaries } from '@/hooks/useRatingSummaries';
import { ForecastArea } from '@/components/trips/ForecastArea';
import { AttractionList } from '@/components/trips/AttractionList';
import { ResendVerification } from '@/components/auth/ResendVerification';
import { UpgradeButton } from '@/components/billing/UpgradeButton';
import { Button } from '@/components/ui/Button';
import { buttonClasses } from '@/components/ui/buttonClasses';
import { Toast } from '@/components/ui/Toast';
import { fmtRange } from '@/lib/dates';
import { MESSAGES, errorMessage } from '@/lib/messages';

const codeOf = (err) => err?.response?.data?.error?.code;
const UPGRADE_CODES = new Set(['TRIP_LIMIT_MANUAL', 'TRIP_LIMIT_OVER_FREE']);

export default function SharedTripPage() {
  const { token } = useParams();
  const { user, isLoading: authLoading } = useAuth();
  const online = useOnline();
  const { data: trip, isLoading, error } = useFetch(() => getSharedTrip(token), [token]);
  const forecast = useTripForecast(trip);
  const ratingSummaries = useRatingSummaries((trip?.savedAttractions ?? []).map((a) => a.xid));

  const [toast, setToast] = useState(null);
  const hideToast = useCallback(() => setToast(null), []);
  const [askLogin, setAskLogin] = useState(false);

  const save = useCallback(async () => {
    const copy = await copySharedTrip(token);
    setToast({
      message: MESSAGES.COPY_SAVED,
      action: { label: MESSAGES.OPEN, to: `/trips/${copy._id}` },
    });
  }, [token]);
  const saving = useAction(save);

  const next = encodeURIComponent(`/shared/${token}`);
  const guest = !authLoading && !user;

  if (isLoading && !trip) {
    return (
      <div className="container py-10">
        <div className="h-96 animate-pulse rounded-2xl bg-white" />
      </div>
    );
  }
  if (error) {
    return (
      <div className="container py-10">
        <p className="text-navy-800">{errorMessage(error, { on: 'sharedTrip' })}</p>
      </div>
    );
  }
  if (!trip) return null;

  const onSave = () => (guest ? setAskLogin(true) : saving.run());
  const failure = saving.status === 'failed' ? codeOf(saving.error) : null;

  return (
    <>
      <header className="border-b border-navy-100 bg-cream">
        <div className="container flex flex-col gap-3 py-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-orange-700">
              {MESSAGES.SHARED_TRIP}
            </p>
            <h1 className="break-words font-serif text-2xl text-navy-900 sm:text-3xl">
              {trip.title || trip.destination.name}
            </h1>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-navy-500">
              <span className="flex items-center gap-1">
                <MapPin size={14} />
                {trip.destination.name}
                {trip.destination.country && `, ${trip.destination.country}`}
              </span>
              <span className="flex items-center gap-1">
                <Calendar size={14} /> {fmtRange(trip.startDate, trip.endDate)}
              </span>
            </p>
          </div>
          <div className="self-start sm:self-auto">
            <Button
              className="min-h-11"
              onClick={onSave}
              disabled={authLoading || saving.status === 'pending'}
            >
              {MESSAGES.SAVE_A_COPY}
            </Button>
          </div>
        </div>
        {(askLogin || saving.status === 'failed') && (
          <div className="container pb-4" role="status">
            {askLogin ? (
              <>
                <p className="mb-2 text-navy-800">{MESSAGES.LOG_IN_TO_COPY}</p>
                <div className="flex gap-2">
                  <Link to={`/login?next=${next}`} className={buttonClasses({ size: 'sm' })}>
                    {MESSAGES.LOG_IN}
                  </Link>
                  <Link
                    to={`/register?next=${next}`}
                    className={buttonClasses({ variant: 'secondary', size: 'sm' })}
                  >
                    {MESSAGES.REGISTER}
                  </Link>
                </div>
              </>
            ) : (
              <>
                <p className="mb-2 text-red-700">
                  {errorMessage(saving.error, { on: 'sharedTrip' })}
                </p>
                {failure === 'COPY_NOT_ALLOWED' && (
                  <Link to="/trips" className={buttonClasses({ size: 'sm' })}>
                    {MESSAGES.GO_TO_MY_TRIPS}
                  </Link>
                )}
                {failure === 'EMAIL_NOT_VERIFIED' && <ResendVerification />}
                {UPGRADE_CODES.has(failure) && <UpgradeButton size="sm" />}
              </>
            )}
          </div>
        )}
      </header>

      <RatingsProvider summaries={ratingSummaries} readOnly>
        <div className="container grid grid-cols-1 gap-6 py-8 lg:grid-cols-[1fr_1.2fr]">
          <div className="order-2 space-y-6 lg:order-1">
            <ForecastArea state={forecast.state} weather={forecast.weather} />
            <AttractionList attractions={trip.savedAttractions} />
          </div>
          <div className="order-1 lg:order-2">
            <div className="h-[40vh] lg:sticky lg:top-20 lg:h-[calc(100vh-6rem)]">
              {online ? (
                <TripMap
                  center={[trip.destination.latitude, trip.destination.longitude]}
                  attractions={trip.savedAttractions}
                  numbered
                  renderPopupExtra={(a) => <RatingControls attraction={a} />}
                />
              ) : (
                <div className="flex h-full items-center justify-center rounded-2xl bg-white shadow-card">
                  <p className="text-navy-500">{MESSAGES.M39}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </RatingsProvider>

      {guest && (
        <footer className="container flex flex-wrap items-center gap-3 pb-10">
          <p className="text-navy-700">{MESSAGES.PLAN_YOUR_OWN}</p>
          <Link to={`/register?next=${next}`} className={buttonClasses({ size: 'sm' })}>
            {MESSAGES.REGISTER}
          </Link>
        </footer>
      )}
      <Toast message={toast?.message} action={toast?.action} onDone={hideToast} />
    </>
  );
}
