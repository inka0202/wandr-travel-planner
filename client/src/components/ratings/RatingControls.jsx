import { Star } from 'lucide-react';
import clsx from 'clsx';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/Button';
import { ratingAlt, ratingLabel, ratingLine, starsLabel } from '@/lib/ratings';
import { MESSAGES } from '@/lib/messages';
import { useRatings } from './ratingsContext';

export function RatingControls({ attraction, className }) {
  const ratings = useRatings();
  const summary = ratings?.summaryOf(attraction.xid);
  if (!summary) return null;

  if (ratings.readOnly) {
    return (
      <p className={clsx('text-sm text-navy-700', className)}>
        <span aria-hidden="true">{ratingLine(summary)}</span>
        <span className="sr-only">{ratingAlt(summary)}</span>
      </p>
    );
  }

  return (
    <div className={clsx('flex flex-wrap items-center gap-x-2', className)}>
      <button
        type="button"
        onClick={() => ratings.openReviews(attraction)}
        aria-label={ratingLabel(summary)}
        className="inline-flex min-h-11 items-center text-sm text-navy-700 underline-offset-2 hover:text-orange-700 hover:underline"
      >
        {ratingLine(summary)}
      </button>
      {ratings.canRate && <RateButton attraction={attraction} mine={summary.mine} />}
    </div>
  );
}

export function RateButton({ attraction, mine }) {
  const ratings = useRatings();
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="min-h-11"
      aria-label={
        mine
          ? `${MESSAGES.YOUR_RATING_BUTTON(mine)}: ${attraction.name}`
          : `${MESSAGES.RATE}: ${attraction.name}`
      }
      onClick={() => ratings.rate(attraction)}
    >
      <Star size={14} aria-hidden="true" className="mr-1" fill={mine ? 'currentColor' : 'none'} />
      {mine ? MESSAGES.YOUR_RATING_BUTTON(mine) : MESSAGES.RATE}
    </Button>
  );
}

// Empty stars only when the scale is known (from /me); guests see the filled ones.
export function Stars({ value }) {
  const max = useAuth().plan?.fixed?.ratingMax ?? value;
  return (
    <span className="text-orange-600" role="img" aria-label={starsLabel(value)}>
      {'★'.repeat(value)}
      <span className="text-navy-200">{'★'.repeat(Math.max(0, max - value))}</span>
    </span>
  );
}
