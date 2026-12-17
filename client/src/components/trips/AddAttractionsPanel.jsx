import { useEffect, useState } from 'react';
import { Plus, Check } from 'lucide-react';
import { useFetch } from '@/hooks/useFetch';
import { useOnline } from '@/hooks/useOnline';
import { useAuth } from '@/contexts/AuthContext';
import { getAttractions } from '@/api/attractions';
import { Button } from '@/components/ui/Button';
import { MESSAGES, errorMessage } from '@/lib/messages';
import { UpgradeButton } from '@/components/billing/UpgradeButton';

const LIMIT_CODES = new Set(['DAILY_SEARCH_LIMIT', 'RATE_LIMITED']);
const codeOf = (err) => err?.response?.data?.error?.code;

export default function AddAttractionsPanel({
  destination,
  start,
  end,
  datesValid,
  draft,
  max,
  onAdd,
}) {
  const { plan, usage, setSearchesToday } = useAuth();
  // Dates are taken when the panel opens: every date change would otherwise be a new search.
  const [search, setSearch] = useState(null);
  const online = useOnline();

  const results = useFetch(
    () =>
      getAttractions({
        lat: destination.latitude,
        lng: destination.longitude,
        start: search.start,
        end: search.end,
        place: destination.placeId,
      }),
    [search?.start, search?.end, destination.latitude, destination.longitude, destination.placeId],
    { skip: !search },
  );

  const searchesToday = results.data?.usage?.searchesToday;
  useEffect(() => {
    if (searchesToday != null) setSearchesToday(searchesToday);
  }, [searchesToday, setSearchesToday]);

  if (!search) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="secondary"
          className="min-h-11"
          disabled={!datesValid || !online}
          onClick={() => setSearch({ start, end })}
        >
          <Plus size={16} /> {MESSAGES.ADD_ATTRACTIONS}
        </Button>
        {!online && <p className="text-sm text-navy-700">{MESSAGES.OFFLINE}</p>}
      </div>
    );
  }

  const inDraft = new Set(draft.map((a) => a.xid));
  const full = draft.length >= max;
  const error = results.error;

  return (
    <section
      className="rounded-2xl bg-white p-4 shadow-card"
      aria-labelledby="add-attractions-title"
    >
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h3 id="add-attractions-title" className="font-serif text-lg text-navy-900">
            {MESSAGES.ADD_ATTRACTIONS_NEAR(destination.name)}
          </h3>
          {usage && plan && (
            <p className="text-xs text-navy-500">
              {MESSAGES.SEARCH_HINT(usage.searchesToday, plan.limits.searchesPerDay)}
            </p>
          )}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="min-h-11"
          onClick={() => setSearch(null)}
        >
          {MESSAGES.CANCEL}
        </Button>
      </div>

      {full && <p className="mb-3 text-sm text-red-700">{MESSAGES.M46(max)}</p>}

      {results.isLoading && (
        <div className="space-y-2">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-12 animate-pulse rounded-lg bg-navy-50" />
          ))}
        </div>
      )}
      {!results.isLoading && error && (
        <p role="alert" className="text-sm text-red-700">
          {errorMessage(error, { on: LIMIT_CODES.has(codeOf(error)) ? 'search' : 'attractions' })}
        </p>
      )}
      {!results.isLoading && codeOf(error) === 'DAILY_SEARCH_LIMIT' && (
        <UpgradeButton size="sm" className="mt-2" />
      )}
      {!results.isLoading && !error && results.data?.attractions.length === 0 && (
        <p className="text-sm text-navy-500">No attractions found nearby.</p>
      )}
      {!results.isLoading && !error && results.data?.attractions.length > 0 && (
        <ul className="max-h-80 space-y-1 overflow-y-auto">
          {results.data.attractions.map((a) => {
            const added = inDraft.has(a.xid);
            return (
              <li key={a.xid} className="flex items-center justify-between gap-3 py-1">
                <div className="min-w-0">
                  <p className="truncate text-navy-900">{a.name}</p>
                  {a.kind && <p className="text-xs capitalize text-navy-500">{a.kind}</p>}
                </div>
                <Button
                  type="button"
                  variant={added ? 'ghost' : 'secondary'}
                  size="sm"
                  className="min-h-11 shrink-0"
                  disabled={added || full}
                  onClick={() => onAdd(a)}
                >
                  {added ? <Check size={16} /> : <Plus size={16} />}
                  {added ? MESSAGES.ADDED : MESSAGES.ADD}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
