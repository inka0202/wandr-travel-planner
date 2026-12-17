import { useEffect, useId, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useFetch } from '@/hooks/useFetch';
import { getReviews, saveRating } from '@/api/ratings';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { reviewCounter } from '@/lib/ratings';
import { MESSAGES, errorMessage } from '@/lib/messages';
import { useRatings } from './ratingsContext';
import { StarInput } from './StarInput';

export function RatingForm({ attraction, onClose }) {
  const titleId = useId();
  const reviewId = useId();
  const counterId = useId();
  const { plan } = useAuth();
  const fixed = plan?.fixed;
  const ratings = useRatings();
  const mine = ratings.summaryOf(attraction.xid)?.mine ?? null;

  // The summary has only the stars: the review text comes with the own rating.
  const own = useFetch(() => getReviews(attraction.xid), [attraction.xid], { skip: !mine });
  const [stars, setStars] = useState(mine);
  const [review, setReview] = useState('');
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    const loaded = own.data?.own;
    if (loaded && !touched) {
      setStars(loaded.rating);
      setReview(loaded.review ?? '');
    }
  }, [own.data, touched]);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const counter = fixed ? reviewCounter(review, fixed) : null;
  const deleteError = ratings.actionError?.xid === attraction.xid ? ratings.actionError.text : null;

  const save = async (event) => {
    event.preventDefault();
    if (!navigator.onLine) {
      setError(MESSAGES.M71);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const { summary } = await saveRating({ xid: attraction.xid, rating: stars, review });
      ratings.applyChange(attraction.xid, summary, MESSAGES.RATING_SAVED);
      onClose();
    } catch (err) {
      setError(errorMessage(err, { on: 'rating', reviewMaxChars: fixed?.reviewMaxChars }));
      setSaving(false);
    }
  };

  // Saving before the old review loads would replace it with an empty one.
  const ownMissing = Boolean(mine) && (own.isLoading || Boolean(own.error));
  const cannotSave = !fixed || !stars || counter?.over || saving || ownMissing;

  return (
    <Dialog open sheet="center" onEscape={() => !saving && onClose()} labelledBy={titleId}>
      <form onSubmit={save} noValidate>
        <h2 id={titleId} className="mb-4 font-serif text-xl text-navy-900">
          {MESSAGES.RATE_TITLE(attraction.name)}
        </h2>
        {fixed && (
          <StarInput
            value={stars}
            min={fixed.ratingMin}
            max={fixed.ratingMax}
            disabled={saving}
            onChange={(n) => {
              setTouched(true);
              setStars(n);
            }}
          />
        )}
        <label htmlFor={reviewId} className="mb-1 mt-4 block text-sm font-medium text-navy-800">
          {MESSAGES.REVIEW_LABEL}
        </label>
        <textarea
          id={reviewId}
          value={review}
          rows={4}
          disabled={saving}
          placeholder={MESSAGES.REVIEW_PLACEHOLDER}
          aria-describedby={counterId}
          aria-invalid={counter?.over || undefined}
          onChange={(e) => {
            setTouched(true);
            setReview(e.target.value);
          }}
          className="w-full rounded-lg border border-navy-200 p-3 text-navy-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-200"
        />
        <div id={counterId} className="mt-1 min-h-5 text-sm">
          {counter?.over ? (
            <p className="text-red-700">{MESSAGES.M68a(fixed.reviewMaxChars)}</p>
          ) : (
            counter?.shown && (
              <p className="text-right text-navy-500">
                {MESSAGES.REVIEW_COUNTER(counter.length, fixed.reviewMaxChars)}
              </p>
            )
          )}
        </div>
        {mine && own.error && (
          <p role="alert" className="mt-2 text-sm text-red-700">
            {MESSAGES.M70}{' '}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="min-h-11"
              onClick={own.refetch}
            >
              {MESSAGES.TRY_AGAIN}
            </Button>
          </p>
        )}
        {(error || deleteError) && (
          <p role="alert" className="mt-2 text-sm text-red-700">
            {error || deleteError}
          </p>
        )}
        <div className="mt-4 flex flex-col gap-3 sm:flex-row-reverse">
          <Button type="submit" className="min-h-11" disabled={cannotSave} aria-busy={saving}>
            {saving ? MESSAGES.RATING_SAVING : MESSAGES.RATING_SAVE}
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="min-h-11"
            disabled={saving}
            onClick={onClose}
          >
            {MESSAGES.CANCEL}
          </Button>
          {mine && (
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 text-red-700 sm:mr-auto"
              disabled={saving}
              onClick={() => ratings.requestDelete(attraction)}
            >
              {MESSAGES.DELETE_RATING}
            </Button>
          )}
        </div>
      </form>
    </Dialog>
  );
}
