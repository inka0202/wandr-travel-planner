import { useState } from 'react';
import { Check, MapPin, Plus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useRatingSummaries } from '@/hooks/useRatingSummaries';
import { notAdded } from '@/lib/assistant';
import { cardRating } from '@/lib/ratings';
import { MESSAGES } from '@/lib/messages';

export function SuggestionCards({ suggestions, addedXids, canAdd, onAdd }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const remaining = notAdded(suggestions, addedXids);
  // Current averages, not stored with the answer; nothing shown if they can't load.
  const ratings = useRatingSummaries(suggestions.map((s) => s.xid));

  const add = async (places) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await onAdd(places);
    setBusy(false);
    if (result?.error) setError(result.error);
  };

  return (
    <div className="mt-2 w-full max-w-md">
      {canAdd && remaining.length >= 2 && (
        <Button
          size="sm"
          variant="secondary"
          className="mb-2 min-h-11"
          disabled={busy}
          onClick={() => add(remaining)}
        >
          <Plus size={16} aria-hidden="true" /> {MESSAGES.AI_ADD_ALL(remaining.length)}
        </Button>
      )}
      <ul className="space-y-2">
        {suggestions.map((place) => {
          const added = addedXids.has(place.xid);
          const rating = cardRating(ratings?.get(place.xid));
          return (
            <li
              key={place.xid}
              className="flex items-center gap-3 rounded-xl bg-white p-3 shadow-soft"
            >
              <MapPin size={18} className="shrink-0 text-orange-600" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-navy-900">{place.name}</p>
                {place.kind && <p className="truncate text-xs text-navy-500">{place.kind}</p>}
                {rating && <p className="text-xs text-navy-700">{rating}</p>}
              </div>
              {canAdd &&
                (added ? (
                  <span className="inline-flex min-h-11 items-center gap-1 px-2 text-sm text-navy-500">
                    <Check size={16} aria-hidden="true" /> {MESSAGES.AI_ADDED}
                  </span>
                ) : (
                  <Button
                    size="sm"
                    className="min-h-11 shrink-0"
                    disabled={busy}
                    aria-label={`${MESSAGES.AI_ADD}: ${place.name}`}
                    onClick={() => add([place])}
                  >
                    {MESSAGES.AI_ADD}
                  </Button>
                ))}
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
