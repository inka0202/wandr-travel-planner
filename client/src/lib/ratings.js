// No `@/` imports and no JSX: `node --test` loads this file directly.
import { MESSAGES as M } from './messages.js';

export const NO_SUMMARY = Object.freeze({ average: null, count: 0, mine: null });

const avgText = (average) => average.toFixed(1);

export const ratingLine = (summary) => {
  if (!summary?.count) return M.NO_RATINGS;
  const avg = avgText(summary.average);
  return summary.count === 1 ? M.RATING_LINE_ONE(avg) : M.RATING_LINE(avg, summary.count);
};

export const ratingLabel = (summary) => {
  if (!summary?.count) return M.NO_RATINGS_LABEL;
  const avg = avgText(summary.average);
  return summary.count === 1 ? M.RATING_LABEL_ONE(avg) : M.RATING_LABEL(avg, summary.count);
};

// Read-only places (public link page) have no "Show reviews".
export const ratingAlt = (summary) => {
  if (!summary?.count) return M.NO_RATINGS;
  const avg = avgText(summary.average);
  return summary.count === 1 ? M.RATING_ALT_ONE(avg) : M.RATING_ALT(avg, summary.count);
};

// AI cards show nothing for an unrated place.
export const cardRating = (summary) => (summary?.count ? ratingLine(summary) : null);

export const starsLabel = (n) => (n === 1 ? M.ONE_STAR : M.STARS(n));

// Stable: equal places, and every unrated one, keep the default order. Pinned stay on top.
export const sortByRating = (list, ratingOf, { pinned = () => false } = {}) =>
  list
    .map((item, index) => ({ item, index, r: ratingOf(item) }))
    .sort((a, b) => {
      const pin = pinned(b.item) - pinned(a.item);
      if (pin) return pin;
      const rated = Boolean(b.r?.count) - Boolean(a.r?.count);
      if (rated) return rated;
      if (a.r?.count && b.r?.count) {
        const byAverage = b.r.average - a.r.average || b.r.count - a.r.count;
        if (byAverage) return byAverage;
      }
      return a.index - b.index;
    })
    .map(({ item }) => item);

/** @param {{ reviewMaxChars: number, reviewCounterFromChars: number }} fixed  `/me` plan.fixed */
export const reviewCounter = (text, fixed) => {
  const length = text.trim().length;
  return {
    length,
    shown: length >= fixed.reviewCounterFromChars,
    over: length > fixed.reviewMaxChars,
  };
};

// What Rate does; the server enforces the same rules.
export const rateAction = (user) => {
  if (!user) return 'login';
  if (user.accountType === 'partner') return 'none';
  if (!user.emailVerified) return 'verify';
  return 'rate';
};

export const reviewDate = (value) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(
    new Date(value),
  );
