import { useId, useState } from 'react';
import clsx from 'clsx';
import AttractionCard from './AttractionCard';
import { useRatings } from '@/components/ratings/ratingsContext';
import { sortByRating } from '@/lib/ratings';
import { MESSAGES, errorMessage } from '@/lib/messages';

export default function AttractionList({
  attractions,
  favoritedIds,
  onToggleFavorite,
  isLoading,
  error,
}) {
  const ratings = useRatings();
  const [sort, setSort] = useState('default');
  const sortLabelId = useId();

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[...Array(5)].map((_, i) => (
          <div key={i} className="animate-pulse rounded-xl bg-white p-4 shadow-soft">
            <div className="mb-2 h-5 w-3/4 rounded bg-navy-100" />
            <div className="h-4 w-1/3 rounded bg-navy-100" />
          </div>
        ))}
      </div>
    );
  }
  if (error) {
    return <p className="text-red-700">{errorMessage(error, { on: 'attractions' })}</p>;
  }
  if (!attractions?.length) {
    return <p className="text-navy-500">No attractions found nearby.</p>;
  }

  // Only the loaded list is reordered: sorting never searches again.
  const shown =
    sort === 'rating' && ratings
      ? sortByRating(attractions, (a) => ratings.summaryOf(a.xid))
      : attractions;

  return (
    <div className="space-y-3">
      {ratings && (
        <div role="group" aria-labelledby={sortLabelId} className="flex items-center gap-1 text-sm">
          <span id={sortLabelId} className="mr-1 text-navy-500">
            {MESSAGES.SORT_BY}
          </span>
          {[
            ['default', MESSAGES.SORT_DEFAULT],
            ['rating', MESSAGES.SORT_RATING],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={sort === key}
              onClick={() => setSort(key)}
              className={clsx(
                'min-h-11 rounded-full px-3 font-medium',
                sort === key ? 'bg-navy-900 text-white' : 'text-navy-700 hover:bg-navy-50',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {shown.map((a) => (
        <AttractionCard
          key={a.xid}
          attraction={a}
          isFavorited={favoritedIds.has(a.xid)}
          onToggleFavorite={onToggleFavorite}
        />
      ))}
    </div>
  );
}
