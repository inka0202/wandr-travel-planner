import { useEffect, useId, useState } from 'react';
import { useFetch } from '@/hooks/useFetch';
import { getReviews } from '@/api/ratings';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { ratingAlt, ratingLine, reviewDate } from '@/lib/ratings';
import { MESSAGES } from '@/lib/messages';
import { useRatings } from './ratingsContext';
import { RateButton, Stars } from './RatingControls';

export function ReviewsPanel({ attraction, onClose }) {
  const titleId = useId();
  const ratings = useRatings();
  const first = useFetch(() => getReviews(attraction.xid), [attraction.xid, ratings.revision]);

  // Pages after the first; a reload of the first page starts over.
  const [more, setMore] = useState({ reviews: [], hasMore: null });
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState(false);
  useEffect(() => {
    setMore({ reviews: [], hasMore: null });
    setMoreError(false);
  }, [first.data]);

  const summary = ratings.summaryOf(attraction.xid) ?? first.data?.summary;
  const own = first.data?.own;
  const reviews = [...(first.data?.reviews ?? []), ...more.reviews];
  const hasMore = more.hasMore ?? first.data?.hasMore;

  const loadMore = async () => {
    setLoadingMore(true);
    setMoreError(false);
    try {
      const page = await getReviews(attraction.xid, reviews.at(-1).id);
      setMore((prev) => ({ reviews: [...prev.reviews, ...page.reviews], hasMore: page.hasMore }));
    } catch {
      setMoreError(true);
    } finally {
      setLoadingMore(false);
    }
  };

  const deleteError = ratings.actionError?.xid === attraction.xid ? ratings.actionError.text : null;

  return (
    <Dialog open sheet="side" onEscape={onClose} labelledBy={titleId}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={titleId} className="break-words font-serif text-xl text-navy-900">
            {attraction.name}
          </h2>
          {summary && (
            <p className="text-sm text-navy-700">
              <span aria-hidden="true">{ratingLine(summary)}</span>
              <span className="sr-only">{ratingAlt(summary)}</span>
            </p>
          )}
        </div>
        <Button variant="ghost" size="sm" className="min-h-11 shrink-0" onClick={onClose}>
          {MESSAGES.CLOSE}
        </Button>
      </div>

      {first.isLoading && !first.data && (
        <div className="space-y-3" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-xl bg-navy-50" />
          ))}
        </div>
      )}

      {first.error && (
        <div role="alert" className="text-sm text-red-700">
          <p>{MESSAGES.M70}</p>
          <Button variant="secondary" size="sm" className="mt-2 min-h-11" onClick={first.refetch}>
            {MESSAGES.TRY_AGAIN}
          </Button>
        </div>
      )}

      {first.data && (
        <>
          {own ? (
            <section className="mb-4 rounded-xl bg-orange-50 p-4">
              <h3 className="mb-1 text-sm font-semibold text-navy-900">{MESSAGES.YOUR_RATING}</h3>
              <Stars value={own.rating} />
              {own.review && <ReviewText text={own.review} />}
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  className="min-h-11"
                  onClick={() => ratings.rate(attraction)}
                >
                  {MESSAGES.EDIT}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-h-11 text-red-700"
                  onClick={() => ratings.requestDelete(attraction)}
                >
                  {MESSAGES.DELETE_RATING}
                </Button>
              </div>
              {deleteError && (
                <p role="alert" className="mt-2 text-sm text-red-700">
                  {deleteError}
                </p>
              )}
            </section>
          ) : (
            ratings.canRate && (
              <div className="mb-4">
                <RateButton attraction={attraction} mine={null} />
              </div>
            )
          )}

          {reviews.length === 0 && !own?.review ? (
            <p className="text-navy-500">{MESSAGES.REVIEWS_EMPTY}</p>
          ) : (
            <ul className="space-y-4">
              {reviews.map((r) => (
                <li key={r.id} className="border-b border-navy-100 pb-3">
                  <p className="flex flex-wrap items-center gap-x-2 text-sm text-navy-700">
                    <span className="font-medium text-navy-900">
                      {r.name || MESSAGES.OWNER_NO_NAME}
                    </span>
                    <Stars value={r.rating} />
                    <time dateTime={r.createdAt}>{reviewDate(r.createdAt)}</time>
                    {r.edited && <span className="text-navy-500">{MESSAGES.EDITED}</span>}
                  </p>
                  <ReviewText text={r.review} />
                </li>
              ))}
            </ul>
          )}

          {hasMore && (
            <Button
              variant="secondary"
              size="sm"
              className="mt-4 min-h-11"
              disabled={loadingMore}
              aria-busy={loadingMore}
              onClick={loadMore}
            >
              {MESSAGES.SHOW_MORE}
            </Button>
          )}
          {moreError && (
            <p role="alert" className="mt-2 text-sm text-red-700">
              {MESSAGES.M70}
            </p>
          )}
        </>
      )}
    </Dialog>
  );
}

// Plain text on purpose: reviews never render links.
function ReviewText({ text }) {
  return <p className="mt-1 whitespace-pre-line break-words text-navy-800">{text}</p>;
}
