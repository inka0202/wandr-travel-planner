import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useFetch } from '@/hooks/useFetch';
import { compareTrips } from '@/api/trips';
import { getWeather } from '@/api/weather';
import { UpgradeButton } from '@/components/billing/UpgradeButton';
import { CompareTable } from '@/components/compare/CompareTable';
import { Button } from '@/components/ui/Button';
import { buttonClasses } from '@/components/ui/buttonClasses';
import WeatherAttribution from '@/components/weather/WeatherAttribution';
import { loadErrorText, parseIds, weatherCell } from '@/lib/compare';
import { forecastState } from '@/lib/tripView';
import { MESSAGES } from '@/lib/messages';

// One request per trip that has forecast days; a failure stays in its own column.
const fetchForecasts = async (trips) =>
  new Map(
    await Promise.all(
      trips.map(async (t) => {
        if (forecastState(t) !== 'forecast') return [t._id, null];
        const { latitude: lat, longitude: lng, timezone: tz } = t.destination;
        try {
          return [t._id, { data: await getWeather({ lat, lng, tz }) }];
        } catch (error) {
          return [t._id, { error }];
        }
      }),
    ),
  );

const linkClasses = (variant) => buttonClasses({ variant, className: 'min-h-11' });

function Notice({ text, children }) {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <p className="mb-6 font-serif text-xl text-navy-900">{text}</p>
      <div className="flex flex-col items-center gap-3">{children}</div>
    </div>
  );
}

function Skeleton() {
  return <div className="h-96 animate-pulse rounded-2xl bg-white shadow-card" />;
}

function PlusOnly({ planKey }) {
  return (
    <Notice text={MESSAGES.M77}>
      <UpgradeButton />
      {planKey !== 'partner' && (
        <Link to="/trips" className={linkClasses('secondary')}>
          {MESSAGES.GO_TO_MY_TRIPS}
        </Link>
      )}
    </Notice>
  );
}

const chooseTrips = (ids = []) => `/trips?select=1${ids.length ? `&trips=${ids.join(',')}` : ''}`;

export default function ComparePage() {
  const { plan } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const range = plan?.limits.compare ?? null;
  const ids = parseIds(params.get('trips'), range);

  const comparison = useFetch(() => compareTrips(ids), [ids?.join(',')], { skip: !ids });
  // Columns follow the address, so Remove shows at once.
  const columns = (comparison.data ?? []).filter((t) => ids?.includes(t._id));
  const live = columns.filter((t) => !t.gone);
  const forecasts = useFetch(() => fetchForecasts(live), [live.map((t) => t._id).join(',')], {
    skip: !live.length,
  });

  // Plain commas in the address (setSearchParams would write %2C).
  const remove = (id) =>
    navigate(`?trips=${ids.filter((x) => x !== id).join(',')}`, { replace: true });

  let body;
  if (!plan) body = <Skeleton />;
  else if (!range) body = <PlusOnly planKey={plan.key} />;
  else if (!ids) {
    body = (
      <Notice text={MESSAGES.M78(range.min, range.max)}>
        <Link to={chooseTrips()} className={linkClasses('primary')}>
          {MESSAGES.CHOOSE_TRIPS}
        </Link>
      </Notice>
    );
  } else if (comparison.isLoading && !comparison.data) body = <Skeleton />;
  else if (comparison.error) {
    const text = loadErrorText(comparison.error, range);
    body =
      text === MESSAGES.M77 ? (
        <PlusOnly planKey={plan.key} />
      ) : (
        <Notice text={text}>
          <Button variant="secondary" className="min-h-11" onClick={comparison.refetch}>
            {MESSAGES.TRY_AGAIN}
          </Button>
        </Notice>
      );
  } else if (live.length < range.min) {
    body = (
      <Notice text={MESSAGES.M79(range.min, range.max)}>
        <Link to={chooseTrips()} className={linkClasses('primary')}>
          {MESSAGES.CHOOSE_TRIPS}
        </Link>
      </Notice>
    );
  } else {
    const weather = columns.map((t) =>
      t.gone ? null : weatherCell(t, forecasts.isLoading ? undefined : forecasts.data?.get(t._id)),
    );
    body = (
      <>
        <CompareTable
          columns={columns}
          weather={weather}
          comfort={plan.fixed.compareComfortC}
          onRemove={ids.length > range.min ? remove : null}
        />
        <div className="mt-3">
          <WeatherAttribution />
        </div>
      </>
    );
  }

  const showHeader = range && ids && comparison.data && !comparison.error;
  return (
    <div className="container py-10">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl text-navy-900 sm:text-4xl">
            {MESSAGES.COMPARE_TRIPS}
          </h1>
          {showHeader && <p className="mt-2 text-navy-700">{MESSAGES.COMPARE_LEGEND}</p>}
        </div>
        {showHeader && (
          <Link to={chooseTrips(live.map((t) => t._id))} className={linkClasses('secondary')}>
            {MESSAGES.CHANGE_TRIPS}
          </Link>
        )}
      </div>
      {body}
    </div>
  );
}
