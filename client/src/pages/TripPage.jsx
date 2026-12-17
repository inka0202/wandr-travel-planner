import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import { useParams, useNavigate, useSearchParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  LogOut,
  MapPin,
  Pencil,
  Share2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useFetch } from '@/hooks/useFetch';
import { useTripForecast } from '@/hooks/useTripForecast';
import { useTripSocket } from '@/hooks/useTripSocket';
import { useAuth } from '@/contexts/AuthContext';
import { getTrip, makeAiTrip, updateTrip } from '@/api/trips';
import { loadTrip } from '@/api/offline';
import { useOnline } from '@/hooks/useOnline';
import { Menu } from '@/components/ui/Menu';
import { leaveTrip } from '@/api/sharing';
import TripMap from '@/components/map/TripMap';
import { RatingsProvider } from '@/components/ratings/RatingsProvider';
import { RatingControls } from '@/components/ratings/RatingControls';
import { useRatingSummaries } from '@/hooks/useRatingSummaries';
import DeleteTripDialog from '@/components/trips/DeleteTripDialog';
import TripEditor from '@/components/trips/TripEditor';
import { TripTabs } from '@/components/trips/TripTabs';
import { ChatPanel } from '@/components/chat/ChatPanel';
import { ForecastArea } from '@/components/trips/ForecastArea';
import { ForecastAlertsSwitch } from '@/components/alerts/ForecastAlertsSwitch';
import { AttractionList } from '@/components/trips/AttractionList';
import { MemberList } from '@/components/sharing/MemberList';
import { SharePanel } from '@/components/sharing/SharePanel';
import { UpgradeButton } from '@/components/billing/UpgradeButton';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Toast } from '@/components/ui/Toast';
import { Button } from '@/components/ui/Button';
import { buttonClasses } from '@/components/ui/buttonClasses';
import { fmtRange, formatDateTime } from '@/lib/dates';
import { MESSAGES, codeMessage, errorMessage } from '@/lib/messages';
import { roleLabel } from '@/lib/sharing';
import { unreadLabel } from '@/lib/chat';
import { addMany, editStateFrom, updatePayload } from '@/lib/tripEdit';

const AssistantPanel = lazy(() => import('@/components/assistant/AssistantPanel'));

const codeOf = (err) => err?.response?.data?.error?.code;

// Chat and assistant history are never kept on the device.
function OfflinePanel() {
  return (
    <p role="status" className="rounded-2xl bg-white p-6 text-navy-700 shadow-card">
      {MESSAGES.OFFLINE}
    </p>
  );
}

export default function TripDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, plan, refreshUser } = useAuth();
  const offlineMax = plan?.fixed.offlineTrips;
  const { data, isLoading, error, refetch } = useFetch(
    () => loadTrip(id, { userId: user?._id, max: offlineMax }),
    [id, user?._id, offlineMax],
  );
  const trip = data?.trip;
  const access = data?.access;
  // A copy from this device: read-only except Edit.
  const savedCopy = Boolean(data?.offline);
  const online = useOnline();
  const wasOnline = useRef(online);
  useEffect(() => {
    if (online && !wasOnline.current) refetch();
    wasOnline.current = online;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);
  const forecast = useTripForecast(trip);

  const [deleting, setDeleting] = useState(false);
  const handleDeleted = useCallback(
    () => navigate('/trips', { replace: true, state: { toast: MESSAGES.TRIP_DELETED } }),
    [navigate],
  );

  // In the URL, so returning from Checkout opens the panel or the chat again.
  const [searchParams, setSearchParams] = useSearchParams();
  const setParam = (key, value) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  const sharing = access?.role === 'owner' && searchParams.get('share') === '1';
  const setSharing = (on) => setParam('share', on ? '1' : null);
  // An answer arriving live shows the tab even before the trip is read again.
  const [aiSeen, setAiSeen] = useState(false);
  const showAssistant = Boolean(data?.ai?.canSend || data?.ai?.hasConversation || aiSeen);
  const requested = searchParams.get('tab');
  const tab =
    requested === 'chat'
      ? 'chat'
      : requested === 'assistant' && (showAssistant || !data)
        ? 'assistant'
        : 'plan';
  const setTab = (next) => setParam('tab', next === 'plan' ? null : next);
  const [chatOpened, setChatOpened] = useState(tab === 'chat');
  const [assistantOpened, setAssistantOpened] = useState(tab === 'assistant');
  useEffect(() => {
    if (tab === 'chat') setChatOpened(true);
    if (tab === 'assistant') setAssistantOpened(true);
  }, [tab]);

  // The chat and the assistant fill the screen under the tab bar, so it goes up to the navbar.
  const headerRef = useRef(null);
  const tabsRef = useRef(null);
  const loaded = Boolean(data?.trip);
  useLayoutEffect(() => {
    if (tab === 'plan' || !headerRef.current || !tabsRef.current) return;
    const stickAt = parseFloat(getComputedStyle(tabsRef.current).top) || 0;
    const top = headerRef.current.getBoundingClientRect().bottom + window.scrollY - stickAt;
    window.scrollTo({ top: Math.max(0, top) });
  }, [tab, loaded, chatOpened, assistantOpened]);

  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState(null);

  const [turningOn, setTurningOn] = useState(false);
  const [turnOnBusy, setTurnOnBusy] = useState(false);
  const [turnOnError, setTurnOnError] = useState(null);
  const turnOn = async () => {
    setTurnOnBusy(true);
    setTurnOnError(null);
    try {
      await makeAiTrip(id);
      setTurningOn(false);
      // The owned-trip counts in /me changed.
      refreshUser();
      await refetch();
      setTab('assistant');
    } catch (err) {
      setTurningOn(false);
      setTurnOnError(errorMessage(err));
      refetch();
    } finally {
      setTurnOnBusy(false);
    }
  };
  // Our own leave or delete also arrives as a live event; don't answer it with M21/M22.
  const ownActionRef = useRef(false);
  const leave = async () => {
    setLeaving(false);
    ownActionRef.current = true;
    try {
      await leaveTrip(id);
    } catch (err) {
      if (codeOf(err) !== 'TRIP_NOT_FOUND') {
        ownActionRef.current = false;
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
    setRemoteVersion(null);
    setToast(message);
    refetch();
  };
  const limits = plan?.fixed;

  // Leaving goes around the editor's unsaved-changes guard.
  const goAway = (message) => {
    if (ownActionRef.current) return;
    flushSync(() => setEditing(false));
    navigate('/trips', { replace: true, state: { toast: message } });
  };
  const [remoteVersion, setRemoteVersion] = useState(null);
  const [unread, setUnread] = useState(0);
  const chatUnread = data?.chat?.unread;
  useEffect(() => {
    if (chatUnread !== undefined) setUnread(chatUnread);
  }, [chatUnread]);
  const receiverRef = useRef(null);
  const aiReceiverRef = useRef(null);
  const live = useTripSocket(trip && !savedCopy ? id : null, {
    onAiMessage: (messages) => {
      aiReceiverRef.current?.(messages);
      setAiSeen(true);
    },
    onMessage: (message) => {
      receiverRef.current?.(message);
      const mine = message.kind === 'user' && message.sender?.id === user._id;
      const seenNow = tab === 'chat' && document.visibilityState === 'visible';
      if (!mine && !seenNow) setUnread((n) => n + 1);
    },
    onTripUpdated: (version) => {
      if (version <= trip.version) return;
      if (editing) setRemoteVersion(version);
      else refetch();
    },
    // The owner's plan changed: editing rights and M26 follow the trip's `access`.
    onState: () => refetch(),
    onTripDeleted: () => !deleting && goAway(MESSAGES.M21),
    onRemoved: () => goAway(MESSAGES.M22),
    onJoinError: (err) => err.code === 'TRIP_NOT_FOUND' && goAway(MESSAGES.M22),
    onUnauthorized: refreshUser,
  });

  useEffect(() => {
    if (editing && access && !access.canEdit) closeEditor();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, access]);

  const editorApi = useRef(null);
  const [draftXids, setDraftXids] = useState(null);
  const savedXids = useMemo(
    () => new Set((trip?.savedAttractions ?? []).map((a) => a.xid)),
    [trip?.savedAttractions],
  );
  const addedXids = editing && draftXids ? draftXids : savedXids;
  const tripRatings = useRatingSummaries([...savedXids], { skip: editing || savedCopy });

  const addSuggestions = async (places) => {
    const max = limits.attractionsPerTrip;
    if (editing && editorApi.current) {
      const result = editorApi.current.addAttractions(places);
      return result.overLimit ? { error: MESSAGES.M46(max) } : null;
    }
    const attempt = async (current) => {
      const result = addMany(editStateFrom(current), places, max);
      if (result.overLimit) return { error: MESSAGES.M46(max) };
      if (result.added) {
        await updateTrip(current._id, updatePayload(result.state, current.version));
      }
      return { added: result.added };
    };
    try {
      let result;
      try {
        result = await attempt(trip);
      } catch (err) {
        if (codeOf(err) !== 'TRIP_VERSION_CONFLICT') throw err;
        result = await attempt((await getTrip(id)).trip);
      }
      if (result.error) return result;
      refetch();
      if (result.added === 1) setToast(MESSAGES.AI_ADDED_TOAST);
      if (result.added > 1) setToast(MESSAGES.AI_ADDED_MANY_TOAST(result.added));
      return null;
    } catch (err) {
      if (codeOf(err) === 'TRIP_NOT_FOUND') {
        goAway(MESSAGES.M21);
        return null;
      }
      refetch();
      return { error: errorMessage(err, { on: 'editTrip' }) };
    }
  };

  // Keep the page while a refetch runs; only the first load shows the skeleton.
  if (isLoading && !data) {
    return (
      <div className="container py-10">
        <div className="h-96 animate-pulse rounded-2xl bg-white" />
      </div>
    );
  }
  if (error?.notSavedOffline) {
    return (
      <div className="container py-10">
        <p className="mb-4 text-navy-800">{MESSAGES.M82}</p>
        <Link to="/trips" className={buttonClasses({ variant: 'primary' })}>
          {MESSAGES.GO_TO_MY_TRIPS}
        </Link>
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
  const offline = !online || savedCopy;
  // Below sm these sit in the "⋯" menu.
  const moreActions = [
    isOwner && { label: MESSAGES.SHARE, onSelect: () => setSharing(true), disabled: offline },
    access?.canDelete && {
      label: MESSAGES.DELETE_TRIP,
      onSelect: () => setDeleting(true),
      disabled: offline,
      danger: true,
    },
    access?.canLeave && {
      label: MESSAGES.LEAVE_TRIP,
      onSelect: () => setLeaving(true),
      disabled: offline,
      danger: true,
    },
  ].filter(Boolean);

  return (
    <>
      <header ref={headerRef} className="border-b border-navy-100 bg-cream">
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
              {savedCopy && (
                <p className="mt-1 text-sm text-navy-700">
                  {MESSAGES.SAVED_ON_DEVICE(formatDateTime(data.savedAt))}
                </p>
              )}
            </div>
            {!editing && (
              <div className="flex flex-wrap items-center gap-2 self-start">
                {access?.canEdit && limits && (
                  <Button
                    className="min-h-11"
                    onClick={() => {
                      setEditing(true);
                      setTab('plan');
                    }}
                  >
                    <Pencil size={16} /> {MESSAGES.EDIT}
                  </Button>
                )}
                {isOwner && data.ai?.canTurnOn && (
                  <Button
                    variant="secondary"
                    className="min-h-11"
                    disabled={offline}
                    onClick={() => setTurningOn(true)}
                  >
                    <Sparkles size={16} /> {MESSAGES.AI_TRIP_POPUP_PLAN}
                  </Button>
                )}
                {isOwner && (
                  <Button
                    variant="secondary"
                    className="hidden min-h-11 sm:inline-flex"
                    disabled={offline}
                    onClick={() => setSharing(true)}
                  >
                    <Share2 size={16} /> {MESSAGES.SHARE}
                  </Button>
                )}
                {access?.canDelete && (
                  <Button
                    variant="ghost"
                    className="hidden min-h-11 sm:inline-flex"
                    disabled={offline}
                    onClick={() => setDeleting(true)}
                  >
                    <Trash2 size={16} /> {MESSAGES.DELETE_TRIP}
                  </Button>
                )}
                {access?.canLeave && (
                  <Button
                    variant="ghost"
                    className="hidden min-h-11 sm:inline-flex"
                    disabled={offline}
                    onClick={() => setLeaving(true)}
                  >
                    <LogOut size={16} /> {MESSAGES.LEAVE_TRIP}
                  </Button>
                )}
                {moreActions.length > 0 && (
                  <Menu
                    label={MESSAGES.TRIP_ACTIONS}
                    items={moreActions}
                    align="start"
                    className="sm:hidden"
                  />
                )}
              </div>
            )}
          </div>
          {offline && !editing && (isOwner || access?.canLeave) && (
            <p role="status" className="mt-2 text-sm text-navy-700">
              {MESSAGES.OFFLINE}
            </p>
          )}
          {leaveError && (
            <p role="alert" className="mt-3 text-sm text-red-700">
              {leaveError}
            </p>
          )}
          {turnOnError && (
            <p role="alert" className="mt-3 text-sm text-red-700">
              {turnOnError}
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

      <TripTabs
        barRef={tabsRef}
        tab={tab}
        onChange={setTab}
        unread={unread > 0 && limits ? unreadLabel(unread, limits.chatUnreadMax) : null}
        showAssistant={showAssistant}
      />

      <div id="panel-plan" role="tabpanel" aria-labelledby="tab-plan" hidden={tab !== 'plan'}>
        {editing ? (
          <TripEditor
            key={trip.version}
            trip={trip}
            remoteVersion={remoteVersion}
            limits={limits}
            onSaved={() => closeEditor(MESSAGES.CHANGES_SAVED)}
            onCancel={() => setEditing(false)}
            onReload={() => closeEditor()}
            onDenied={() => closeEditor()}
            onGone={() => navigate('/trips', { replace: true, state: { toast: MESSAGES.M21 } })}
            apiRef={editorApi}
            onDraftXids={setDraftXids}
          />
        ) : (
          <RatingsProvider summaries={tripRatings} onToast={setToast}>
            <div className="container grid grid-cols-1 gap-6 py-8 lg:grid-cols-[1fr_1.2fr]">
              <div className="order-2 space-y-6 lg:order-1">
                <ForecastArea state={forecast.state} weather={forecast.weather} />
                {isOwner && (
                  <ForecastAlertsSwitch
                    tripId={id}
                    alerts={data.alerts}
                    offline={offline}
                    onToast={setToast}
                    onReload={refetch}
                    onGone={() => goAway(MESSAGES.M21)}
                  />
                )}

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
                    renderPopupExtra={(a) => <RatingControls attraction={a} />}
                  />
                </div>
              </div>
            </div>
          </RatingsProvider>
        )}
      </div>

      {chatOpened && limits && (
        <div id="panel-chat" role="tabpanel" aria-labelledby="tab-chat" hidden={tab !== 'chat'}>
          <div className="container py-4">
            {savedCopy ? (
              <OfflinePanel />
            ) : (
              <ChatPanel
                tripId={id}
                chat={data.chat}
                access={access}
                hasCollaborators={shared}
                live={live}
                active={tab === 'chat'}
                receiverRef={receiverRef}
                onShare={() => setSharing(true)}
                onRead={() => setUnread(0)}
                onRemoved={() => goAway(MESSAGES.M22)}
              />
            )}
          </div>
        </div>
      )}

      {assistantOpened && limits && (
        <div
          id="panel-assistant"
          role="tabpanel"
          aria-labelledby="tab-assistant"
          hidden={tab !== 'assistant'}
        >
          <div className="container py-4">
            {savedCopy ? (
              <OfflinePanel />
            ) : (
              <Suspense
                fallback={
                  <div className="h-[calc(100dvh-8.75rem-2px)] animate-pulse rounded-2xl bg-white" />
                }
              >
                <AssistantPanel
                  trip={trip}
                  access={access}
                  shared={shared}
                  weather={forecast.weather.data}
                  live={live}
                  active={tab === 'assistant'}
                  receiverRef={aiReceiverRef}
                  addedXids={addedXids}
                  onAdd={addSuggestions}
                  onGone={() => goAway(MESSAGES.M21)}
                />
              </Suspense>
            )}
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
      {isOwner && data.ai?.canTurnOn && (
        <ConfirmDialog
          open={turningOn}
          title={MESSAGES.AI_TRIP_POPUP_PLAN}
          text={plan?.key === 'plus' ? MESSAGES.AI_TURN_ON_PLUS : MESSAGES.AI_TURN_ON_FREE}
          confirmLabel={MESSAGES.AI_TURN_ON}
          cancelLabel={MESSAGES.CANCEL}
          confirmVariant="primary"
          busy={turnOnBusy}
          onConfirm={turnOn}
          onCancel={() => setTurningOn(false)}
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
