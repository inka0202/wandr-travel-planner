import { useCallback, useState } from 'react';
import { useParams, useNavigate, useSearchParams, Link } from 'react-router-dom';
import { ArrowLeft, Calendar, LogOut, MapPin, Pencil, Share2, Trash2 } from 'lucide-react';
import { useFetch } from '@/hooks/useFetch';
import { useTripForecast } from '@/hooks/useTripForecast';
import { useAuth } from '@/contexts/AuthContext';
import { getTrip } from '@/api/trips';
import { leaveTrip } from '@/api/sharing';
import TripMap from '@/components/map/TripMap';
import DeleteTripDialog from '@/components/trips/DeleteTripDialog';
import TripEditor from '@/components/trips/TripEditor';
import { ForecastArea } from '@/components/trips/ForecastArea';
import { AttractionList } from '@/components/trips/AttractionList';
import { MemberList } from '@/components/sharing/MemberList';
import { SharePanel } from '@/components/sharing/SharePanel';
import { UpgradeButton } from '@/components/billing/UpgradeButton';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Toast } from '@/components/ui/Toast';
import { Button } from '@/components/ui/Button';
import { buttonClasses } from '@/components/ui/buttonClasses';
import { fmtRange } from '@/lib/dates';
import { MESSAGES, codeMessage, errorMessage } from '@/lib/messages';
import { roleLabel } from '@/lib/sharing';

const codeOf = (err) => err?.response?.data?.error?.code;

export default function TripDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, plan } = useAuth();
  const { data, isLoading, error, refetch } = useFetch(() => getTrip(id), [id]);
  const trip = data?.trip;
  const access = data?.access;
  const forecast = useTripForecast(trip);

  const [deleting, setDeleting] = useState(false);
  const handleDeleted = useCallback(
    () => navigate('/trips', { replace: true, state: { toast: MESSAGES.TRIP_DELETED } }),
    [navigate],
  );

  // In the URL, so returning from Checkout opens the panel again.
  const [searchParams, setSearchParams] = useSearchParams();
  const sharing = access?.role === 'owner' && searchParams.get('share') === '1';
  const setSharing = (on) =>
    setSearchParams(on ? { share: '1' } : {}, { replace: true, preventScrollReset: true });

  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState(null);
  const leave = async () => {
    setLeaving(false);
    try {
      await leaveTrip(id);
    } catch (err) {
      if (codeOf(err) !== 'TRIP_NOT_FOUND') {
        setLeaveError(errorMessage(err));
        return;
      }
    }
    navigate('/trips', { replace: true, state: { toast: MESSAGES.LEFT_TRIP } });
  };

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
    const noAccess = codeOf(error) === 'TRIP_NOT_FOUND';
    return (
      <div className="container py-10">
        <p className="mb-2 text-red-700">{errorMessage(error)}</p>
        {noAccess && user && (
          <p className="mb-4 text-navy-700">{MESSAGES.LOGGED_IN_AS(user.email)}</p>
        )}
        <Link to="/trips" className={buttonClasses({ variant: 'primary', className: 'mt-2' })}>
          {noAccess ? MESSAGES.GO_TO_MY_TRIPS : 'Back to trips'}
        </Link>
      </div>
    );
  }
  if (!trip) return null;

  const isOwner = access?.role === 'owner';
  const shared = trip.members.length > 1;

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
              <h1 className="break-words font-serif text-2xl text-navy-900 sm:text-3xl">
                {trip.title || trip.destination.name}
              </h1>
              {!isOwner && access && (
                <p className="text-sm font-medium text-navy-700">
                  {MESSAGES.SHARED_BY(trip.ownerName || MESSAGES.OWNER_NO_NAME)} ·{' '}
                  {roleLabel(access.role)}
                </p>
              )}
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
                {isOwner && (
                  <Button variant="secondary" className="min-h-11" onClick={() => setSharing(true)}>
                    <Share2 size={16} /> {MESSAGES.SHARE}
                  </Button>
                )}
                {access?.canDelete && (
                  <Button variant="ghost" className="min-h-11" onClick={() => setDeleting(true)}>
                    <Trash2 size={16} /> {MESSAGES.DELETE_TRIP}
                  </Button>
                )}
                {access?.canLeave && (
                  <Button variant="ghost" className="min-h-11" onClick={() => setLeaving(true)}>
                    <LogOut size={16} /> {MESSAGES.LEAVE_TRIP}
                  </Button>
                )}
              </div>
            )}
          </div>
          {leaveError && (
            <p role="alert" className="mt-3 text-sm text-red-700">
              {leaveError}
            </p>
          )}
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
            <ForecastArea state={forecast.state} weather={forecast.weather} />

            {trip.notes && (
              <section className="rounded-2xl bg-white p-6 shadow-card">
                <h2 className="mb-2 font-serif text-lg text-navy-900">Notes</h2>
                <p className="whitespace-pre-wrap text-navy-700">{trip.notes}</p>
              </section>
            )}

            {shared && (
              <section className="rounded-2xl bg-white px-6 py-4 shadow-card">
                <h2 className="font-serif text-lg text-navy-900">{MESSAGES.PEOPLE}</h2>
                <MemberList
                  members={trip.members.map((m) => ({ ...m, email: undefined }))}
                  currentUserId={user?._id}
                />
              </section>
            )}

            <AttractionList attractions={trip.savedAttractions} />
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
      {isOwner && (
        <SharePanel
          trip={trip}
          access={access}
          open={sharing}
          onClose={() => setSharing(false)}
          onChanged={refetch}
        />
      )}
      {access?.canLeave && (
        <ConfirmDialog
          open={leaving}
          title={MESSAGES.LEAVE_TRIP}
          text={MESSAGES.M19}
          confirmLabel={MESSAGES.LEAVE}
          cancelLabel={MESSAGES.CANCEL}
          onConfirm={leave}
          onCancel={() => setLeaving(false)}
        />
      )}
    </>
  );
}
