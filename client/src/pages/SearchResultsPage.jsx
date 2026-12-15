import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams, useNavigate, useLocation } from 'react-router-dom';
import { Heart, ArrowLeft } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useFetch } from '@/hooks/useFetch';
import { getWeather } from '@/api/weather';
import { getAttractions } from '@/api/attractions';
import { createTrip } from '@/api/trips';
import WeatherCard from '@/components/weather/WeatherCard';
import ForecastStrip from '@/components/weather/ForecastStrip';
import WeatherAttribution from '@/components/weather/WeatherAttribution';
import AttractionList from '@/components/attractions/AttractionList';
import TripMap from '@/components/map/TripMap';
import { Button } from '@/components/ui/Button';
import { buttonClasses } from '@/components/ui/buttonClasses';
import { ResendVerification } from '@/components/auth/ResendVerification';
import { UpgradeButton } from '@/components/billing/UpgradeButton';
import { fmtRange } from '@/lib/dates';
import { MESSAGES, errorMessage } from '@/lib/messages';
import {
  blocksSaving,
  clearDraft,
  draftAction,
  draftMatches,
  queryFromParams,
  readDraft,
  tripPayload,
  writeDraft,
} from '@/lib/tripDraft';

const codeOf = (err) => err?.response?.data?.error?.code;
const LIMIT_CODES = new Set(['DAILY_SEARCH_LIMIT', 'RATE_LIMITED']);
const UPGRADE_SAVE_CODES = new Set(['TRIP_LIMIT_MANUAL', 'TRIP_LIMIT_OVER_FREE']);
const authLinkClass =
  'inline-flex min-h-11 items-center px-1 font-medium text-orange-700 hover:text-orange-800';

// A new search remounts the page, so likes and results never carry over to it.
export default function SearchResultsPage() {
  const { search } = useLocation();
  return <SearchResults key={search} />;
}

function SearchResults() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, plan, isLoading: authLoading, refreshUser } = useAuth();
  const query = useMemo(() => queryFromParams(params), [params]);

  const name = params.get('name');
  const country = params.get('country');
  const lat = Number(params.get('lat'));
  const lng = Number(params.get('lng'));
  const tz = params.get('tz') || 'auto';
  const startDate = params.get('start');
  const endDate = params.get('end');

  const hasValidParams = name && !Number.isNaN(lat) && !Number.isNaN(lng) && startDate && endDate;

  const weatherState = useFetch(() => getWeather({ lat, lng, tz }), [lat, lng, tz], {
    skip: !hasValidParams,
  });
  const [draft] = useState(readDraft);
  const ownDraft = Boolean(draft && draftMatches(draft, query));
  // 'checking' holds the attractions request until we know whether the draft saves itself.
  const [phase, setPhase] = useState(ownDraft ? 'checking' : 'ready');
  const [datesPassed, setDatesPassed] = useState(false);
  const [keepDraft, setKeepDraft] = useState(false);
  const [showLoginPrompt, setShowLoginPrompt] = useState(false);

  const attractionsState = useFetch(
    () => getAttractions({ lat, lng, start: startDate, end: endDate, place: query.place }),
    [lat, lng, startDate, endDate, query.place],
    { skip: !hasValidParams || phase !== 'ready' },
  );
  const attractions = attractionsState.data?.attractions;
  const searchLimit = LIMIT_CODES.has(codeOf(attractionsState.error));
  // Weather and map wait for the attractions, so a search over the limit never flashes.
  const waiting = phase !== 'ready' || attractionsState.isLoading;

  const [liked, setLiked] = useState(
    () => new Map(ownDraft ? draft.attractions.map((a) => [a.xid, a]) : []),
  );
  const likedIds = useMemo(() => new Set(liked.keys()), [liked]);
  const toggleFavorite = (attraction) => {
    setLiked((prev) => {
      const next = new Map(prev);
      next.has(attraction.xid) ? next.delete(attraction.xid) : next.set(attraction.xid, attraction);
      return next;
    });
  };

  const [saveError, setSaveError] = useState(null);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [canUpgrade, setCanUpgrade] = useState(false);
  // The plan the save was refused on: Save trip stays grey until it changes (upgrade, verified).
  const [blockedOn, setBlockedOn] = useState(null);
  const saveBlocked = blockedOn !== null && blockedOn.plan === plan?.key;
  const [isSaving, setIsSaving] = useState(false);

  const save = async (attractions) => {
    setSaveError(null);
    setNeedsVerification(false);
    setCanUpgrade(false);
    setBlockedOn(null);
    setIsSaving(true);
    try {
      const trip = await createTrip(tripPayload(query, attractions));
      clearDraft();
      // The server let an unverified-looking user save: confirmed elsewhere, so drop the banner.
      if (!user.emailVerified) refreshUser();
      navigate(`/trips/${trip._id}`);
      return true;
    } catch (err) {
      const code = codeOf(err);
      setSaveError(errorMessage(err));
      setNeedsVerification(code === 'EMAIL_NOT_VERIFIED');
      setCanUpgrade(UPGRADE_SAVE_CODES.has(code));
      if (blocksSaving(code)) setBlockedOn({ plan: plan?.key });
      if (code === 'EMAIL_NOT_VERIFIED') {
        writeDraft({ query, attractions });
        setKeepDraft(true);
      }
      if (code === 'PARTNER_NO_TRIPS') {
        clearDraft();
        setKeepDraft(false);
      }
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  // Once per page: StrictMode's second effect run must not save the draft again.
  const draftHandled = useRef(false);
  useEffect(() => {
    if (authLoading || draftHandled.current) return;
    draftHandled.current = true;
    const action = draftAction({ draft, query, user });
    if (action === 'none') return;
    if (action === 'clear' || action === 'passed') {
      clearDraft();
      setDatesPassed(action === 'passed');
      setPhase('ready');
      return;
    }
    if (action === 'restore' || action === 'verify') {
      setKeepDraft(true);
      if (action === 'verify') {
        setSaveError(MESSAGES.M9);
        setNeedsVerification(true);
      }
      setPhase('ready');
      return;
    }
    clearDraft();
    setPhase('saving');
    // Not 'ready' on success: navigate() is a transition, so the page would fetch before leaving.
    save(draft.attractions).then((saved) => {
      if (!saved) setPhase('ready');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading]);

  // Guests and unverified users keep their likes on the device until the trip is saved.
  useEffect(() => {
    if (keepDraft && !user?.emailVerified) writeDraft({ query, attractions: [...liked.values()] });
  }, [keepDraft, liked, user, query]);

  const handleSaveTrip = () => {
    const attractions = [...liked.values()];
    if (!user) {
      writeDraft({ query, attractions });
      setKeepDraft(true);
      setShowLoginPrompt(true);
      return;
    }
    save(attractions);
  };

  const next = encodeURIComponent(location.pathname + location.search);

  if (!hasValidParams) {
    return (
      <div className="container py-16">
        <p className="mb-4 text-navy-700">Search parameters incomplete.</p>
        <Button variant="primary" onClick={() => navigate('/')}>
          Go home
        </Button>
      </div>
    );
  }

  return (
    <>
      {/* Sticky header */}
      <div className="sticky top-16 z-20 border-b border-navy-100 bg-cream/95 backdrop-blur">
        <div className="container flex flex-wrap items-center justify-between gap-3 py-3">
          <div>
            <button
              onClick={() => navigate('/')}
              className="mb-1 flex items-center gap-1 text-sm text-navy-500 hover:text-navy-700"
            >
              <ArrowLeft size={14} /> New search
            </button>
            <h1 className="font-serif text-2xl text-navy-900">
              {name}
              {country && <span className="text-navy-500">, {country}</span>}
            </h1>
            <p className="text-sm text-navy-500">{fmtRange(startDate, endDate)}</p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <Button
              variant="primary"
              onClick={handleSaveTrip}
              disabled={isSaving || waiting || searchLimit || datesPassed || saveBlocked}
            >
              <Heart
                size={16}
                className="mr-1 inline"
                fill={liked.size ? 'currentColor' : 'none'}
              />
              {isSaving ? 'Saving…' : `Save trip${liked.size ? ` with ${liked.size}` : ''}`}
            </Button>
            {showLoginPrompt && !user && (
              <p className="text-right text-sm text-navy-700">
                {MESSAGES.LOGIN_TO_SAVE}{' '}
                <Link to={`/login?next=${next}`} className={authLinkClass}>
                  Log in
                </Link>
                {' · '}
                <Link to={`/register?next=${next}`} className={authLinkClass}>
                  Register
                </Link>
              </p>
            )}
            {datesPassed && <p className="text-xs text-red-700">{MESSAGES.DRAFT_DATES_PASSED}</p>}
            {saveError && <p className="text-xs text-red-700">{saveError}</p>}
            {needsVerification && <ResendVerification className="text-right" />}
            {canUpgrade && <UpgradeButton size="sm" />}
          </div>
        </div>
      </div>

      {phase === 'saving' ? (
        <p role="status" className="container py-16 text-center text-navy-700">
          {MESSAGES.DRAFT_SAVING}
        </p>
      ) : searchLimit ? (
        <SearchLimitNotice error={attractionsState.error} next={next} />
      ) : (
        <div className="container grid grid-cols-1 gap-6 py-8 lg:grid-cols-[1fr_1.2fr]">
          {/* LEFT column — weather + attractions */}
          <div className="order-2 space-y-6 lg:order-1">
            {!waiting && weatherState.error && <p className="text-red-700">{MESSAGES.M36}</p>}
            {(waiting || weatherState.isLoading) && (
              <div className="h-40 animate-pulse rounded-2xl bg-white p-6 shadow-card" />
            )}
            {!waiting && weatherState.data && (
              <>
                <WeatherCard data={weatherState.data} />
                <ForecastStrip daily={weatherState.data.daily} />
                <WeatherAttribution />
              </>
            )}

            <div>
              <h2 className="mb-3 font-serif text-2xl text-navy-900">Nearby attractions</h2>
              <AttractionList
                attractions={attractions}
                favoritedIds={likedIds}
                onToggleFavorite={toggleFavorite}
                isLoading={waiting}
                error={attractionsState.error}
              />
            </div>
          </div>

          {/* RIGHT column — sticky map */}
          <div className="order-1 lg:order-2">
            <div className="h-[40vh] lg:sticky lg:top-44 lg:h-[calc(100vh-12rem)]">
              {waiting ? (
                <div className="h-full animate-pulse rounded-2xl bg-white shadow-card" />
              ) : (
                <TripMap center={[lat, lng]} attractions={attractions} favoritedIds={likedIds} />
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function SearchLimitNotice({ error, next }) {
  const daily = codeOf(error) === 'DAILY_SEARCH_LIMIT';
  const plan = error.response?.data?.error?.details?.plan;
  return (
    <div className="container py-16">
      <div
        role="alert"
        className="mx-auto max-w-xl rounded-2xl bg-white p-6 text-center shadow-card"
      >
        <p className="mb-4 text-navy-800">{errorMessage(error, { on: 'search' })}</p>
        {daily && plan === 'guest' && (
          <Link to={`/register?next=${next}`} className={buttonClasses({ className: 'min-h-11' })}>
            Register
          </Link>
        )}
        {daily && plan === 'unverified' && <ResendVerification />}
        {daily && plan === 'free' && <UpgradeButton />}
      </div>
    </div>
  );
}
