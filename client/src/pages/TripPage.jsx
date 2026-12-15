import { useCallback, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Calendar, MapPin, Pencil, Trash2 } from 'lucide-react';
import { useFetch } from '@/hooks/useFetch';
import { useAuth } from '@/contexts/AuthContext';
import { getTrip } from '@/api/trips';
import { getWeather } from '@/api/weather';
import WeatherCard from '@/components/weather/WeatherCard';
import ForecastStrip from '@/components/weather/ForecastStrip';
import WeatherAttribution from '@/components/weather/WeatherAttribution';
import TripMap from '@/components/map/TripMap';
import DeleteTripDialog from '@/components/trips/DeleteTripDialog';
import TripEditor from '@/components/trips/TripEditor';
import { UpgradeButton } from '@/components/billing/UpgradeButton';
import { Toast } from '@/components/ui/Toast';
import { Button } from '@/components/ui/Button';
import { buttonClasses } from '@/components/ui/buttonClasses';
import { fmtRange } from '@/lib/dates';
import { MESSAGES, codeMessage, errorMessage } from '@/lib/messages';
import { forecastState } from '@/lib/tripView';

export default function TripDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { plan } = useAuth();
  const { data, isLoading, error, refetch } = useFetch(() => getTrip(id), [id]);
  const trip = data?.trip;
  const access = data?.access;

  const forecast = trip ? forecastState(trip) : null;
  const weatherState = useFetch(
    () =>
      getWeather({
        lat: trip.destination.latitude,
        lng: trip.destination.longitude,
        tz: 'auto',
      }),
    [trip?.destination.latitude, trip?.destination.longitude],
    { skip: forecast !== 'forecast' },
  );

  const [deleting, setDeleting] = useState(false);
  const handleDeleted = useCallback(
    () => navigate('/trips', { replace: true, state: { toast: MESSAGES.TRIP_DELETED } }),
    [navigate],
  );

  const [editing, setEditing] = useState(false);
  const [toast, setToast] = useState(null);
  const hideToast = useCallback(() => setToast(null), []);
  // Leaving edit mode reloads the trip: after a save, a conflict, or a lost permission.
  const closeEditor = (message = null) => {
    setEditing(false);
    setToast(message);
    refetch();
  };
  const limits = plan?.fixed;

  // Keep the page while a refetch runs; only the first load shows the skeleton.
  if (isLoading && !data) {
    return (
      <div className="container py-10">
        <div className="h-96 animate-pulse rounded-2xl bg-white" />
      </div>
    );
  }
  if (error) {
    return (
      <div className="container py-10">
        <p className="mb-4 text-red-700">{errorMessage(error)}</p>
        <Link to="/trips" className={buttonClasses({ variant: 'primary' })}>
          Back to trips
        </Link>
      </div>
    );
  }
  if (!trip) return null;

  return (
    <>
      <header className="border-b border-navy-100 bg-cream">
        <div className="container py-4">
          <Link
            to="/trips"
            className="-ml-1 mb-1 inline-flex min-h-11 items-center gap-1 px-1 text-sm text-navy-500 hover:text-navy-700"
          >
            <ArrowLeft size={14} /> All trips
          </Link>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <h1 className="truncate font-serif text-2xl text-navy-900 sm:text-3xl">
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
            {!editing && (
              <div className="flex flex-wrap gap-2 self-start">
                {access?.canEdit && limits && (
                  <Button className="min-h-11" onClick={() => setEditing(true)}>
                    <Pencil size={16} /> {MESSAGES.EDIT}
                  </Button>
                )}
                {access?.canDelete && (
                  <Button variant="ghost" className="min-h-11" onClick={() => setDeleting(true)}>
                    <Trash2 size={16} /> {MESSAGES.DELETE_TRIP}
                  </Button>
                )}
              </div>
            )}
          </div>
          {access && !access.canEdit && access.editDeniedCode && (
            <p
              role="status"
              className="mt-3 rounded-lg border border-navy-200 bg-white p-3 text-sm text-navy-800"
            >
              {codeMessage(access.editDeniedCode)}
            </p>
          )}
          {access?.editDeniedCode === 'TRIP_OVER_FREE_LIMIT' && (
            <UpgradeButton size="sm" className="mt-3" />
          )}
        </div>
      </header>

      {editing ? (
        <TripEditor
          key={trip.version}
          trip={trip}
          limits={limits}
          onSaved={() => closeEditor(MESSAGES.CHANGES_SAVED)}
          onCancel={() => setEditing(false)}
          onReload={() => closeEditor()}
          onDenied={() => closeEditor()}
          onGone={() => navigate('/trips', { replace: true, state: { toast: MESSAGES.M21 } })}
        />
      ) : (
        <div className="container grid grid-cols-1 gap-6 py-8 lg:grid-cols-[1fr_1.2fr]">
          <div className="order-2 space-y-6 lg:order-1">
            <ForecastArea state={forecast} weather={weatherState} />

            {trip.notes && (
              <section className="rounded-2xl bg-white p-6 shadow-card">
                <h2 className="mb-2 font-serif text-lg text-navy-900">Notes</h2>
                <p className="whitespace-pre-wrap text-navy-700">{trip.notes}</p>
              </section>
            )}

            <section>
              <h2 className="mb-3 font-serif text-2xl text-navy-900">
                Attractions ({trip.savedAttractions.length})
              </h2>
              {trip.savedAttractions.length === 0 ? (
                <p className="text-navy-500">{MESSAGES.NO_ATTRACTIONS_YET}</p>
              ) : (
                <ol className="space-y-3">
                  {trip.savedAttractions.map((a, i) => (
                    <li key={a.xid} className="flex gap-3 rounded-xl bg-white p-4 shadow-soft">
                      <span
                        aria-hidden="true"
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-orange-500 text-sm font-semibold text-navy-900"
                      >
                        {i + 1}
                      </span>
                      <div className="min-w-0">
                        <h3 className="font-serif text-lg text-navy-900">{a.name}</h3>
                        {a.kind && <p className="text-sm capitalize text-navy-500">{a.kind}</p>}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>

          <div className="order-1 lg:order-2">
            <div className="h-[40vh] lg:sticky lg:top-20 lg:h-[calc(100vh-6rem)]">
              <TripMap
                center={[trip.destination.latitude, trip.destination.longitude]}
                attractions={trip.savedAttractions}
                numbered
              />
            </div>
          </div>
        </div>
      )}

      <Toast message={toast} onDone={hideToast} />
      {access?.canDelete && (
        <DeleteTripDialog
          trip={trip}
          open={deleting}
          onClose={() => setDeleting(false)}
          onDeleted={handleDeleted}
        />
      )}
    </>
  );
}

function ForecastArea({ state, weather }) {
  if (state !== 'forecast') {
    return (
      <div className="rounded-2xl bg-white p-6 shadow-card">
        <p className="text-navy-500">{state === 'passed' ? MESSAGES.M40a : MESSAGES.M40}</p>
      </div>
    );
  }
  if (weather.error) {
    return (
      <div className="rounded-2xl bg-white p-6 shadow-card">
        <p className="text-red-700">{MESSAGES.M36}</p>
      </div>
    );
  }
  // No data and no error yet: the request starts one render after the trip arrives.
  if (weather.isLoading || !weather.data) {
    return <div className="h-40 animate-pulse rounded-2xl bg-white p-6 shadow-card" />;
  }
  return (
    <>
      <WeatherCard data={weather.data} />
      <ForecastStrip daily={weather.data.daily} />
      <WeatherAttribution />
    </>
  );
}
