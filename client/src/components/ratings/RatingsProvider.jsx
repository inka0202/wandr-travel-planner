import { useCallback, useMemo, useState } from 'react';
import { RatingsContext } from './ratingsContext';
import { useAuth } from '@/contexts/AuthContext';
import { deleteRating } from '@/api/ratings';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { NO_SUMMARY, rateAction } from '@/lib/ratings';
import { MESSAGES, errorMessage } from '@/lib/messages';
import { ReviewsPanel } from './ReviewsPanel';
import { RatingForm } from './RatingForm';
import { RatePrompt } from './RatePrompt';

/**
 * @param {Map|null|undefined} summaries  xid → summary; null or undefined shows no rating lines
 * @param {boolean} [readOnly]  public link page: lines as text, no panel, no Rate
 * @param {(text: string) => void} [onToast]
 */
export function RatingsProvider({ summaries, readOnly = false, onToast, children }) {
  const { user } = useAuth();
  const [updated, setUpdated] = useState(() => new Map());
  const [reviewsFor, setReviewsFor] = useState(null);
  const [formFor, setFormFor] = useState(null);
  const [promptFor, setPromptFor] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [actionError, setActionError] = useState(null);
  // Bumped after a save or delete, so an open Reviews panel reloads.
  const [revision, setRevision] = useState(0);

  const summaryOf = useCallback(
    (xid) => updated.get(xid) ?? (summaries ? (summaries.get(xid) ?? NO_SUMMARY) : null),
    [updated, summaries],
  );

  const applyChange = useCallback(
    (xid, summary, toast) => {
      setUpdated((prev) => new Map(prev).set(xid, summary));
      setRevision((n) => n + 1);
      onToast?.(toast);
    },
    [onToast],
  );

  const action = rateAction(user);

  const rate = useCallback(
    (attraction) => {
      setActionError(null);
      if (action === 'rate') setFormFor(attraction);
      else if (action !== 'none') setPromptFor({ attraction, kind: action });
    },
    [action],
  );

  const confirmDelete = async () => {
    if (!navigator.onLine) {
      setActionError({ xid: deleting.xid, text: MESSAGES.M71 });
      setDeleting(null);
      return;
    }
    setDeleteBusy(true);
    try {
      const { summary } = await deleteRating(deleting.xid);
      applyChange(deleting.xid, summary, MESSAGES.RATING_DELETED);
      setFormFor(null);
    } catch (err) {
      setActionError({ xid: deleting.xid, text: errorMessage(err, { on: 'rating' }) });
    } finally {
      setDeleteBusy(false);
      setDeleting(null);
    }
  };

  const value = useMemo(
    () => ({
      readOnly,
      canRate: !readOnly && action !== 'none',
      summaryOf,
      openReviews: (attraction) => setReviewsFor(attraction),
      rate,
      requestDelete: (attraction) => {
        setActionError(null);
        setDeleting(attraction);
      },
      applyChange,
      actionError,
      revision,
    }),
    [readOnly, action, summaryOf, rate, applyChange, actionError, revision],
  );

  return (
    <RatingsContext.Provider value={value}>
      {children}
      {!readOnly && (
        <>
          {reviewsFor && (
            <ReviewsPanel attraction={reviewsFor} onClose={() => setReviewsFor(null)} />
          )}
          {formFor && <RatingForm attraction={formFor} onClose={() => setFormFor(null)} />}
          {promptFor && (
            <RatePrompt
              kind={promptFor.kind}
              attraction={promptFor.attraction}
              onClose={() => setPromptFor(null)}
            />
          )}
          <ConfirmDialog
            open={Boolean(deleting)}
            title={MESSAGES.DELETE_RATING_TITLE}
            text={MESSAGES.M69}
            confirmLabel={MESSAGES.DELETE_RATING_CONFIRM}
            cancelLabel={MESSAGES.CANCEL}
            busy={deleteBusy}
            onConfirm={confirmDelete}
            onCancel={() => setDeleting(null)}
          />
        </>
      )}
    </RatingsContext.Provider>
  );
}
