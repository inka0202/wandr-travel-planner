import { LIMITS } from '../config/plans.js';
import { ApiError } from './ApiError.js';

export const checkRatingInput = ({ rating, review }) => {
  if (!Number.isInteger(rating) || rating < LIMITS.ratingMin || rating > LIMITS.ratingMax) {
    throw new ApiError(400, 'Rating must be a whole number of stars', 'RATING_STARS_INVALID');
  }
  if (review !== undefined && review !== null && typeof review !== 'string') {
    throw new ApiError(400, 'Review must be text', 'VALIDATION_ERROR');
  }
  const text = (review ?? '').trim();
  // UTF-16 length, as the browser counts it.
  if (text.length > LIMITS.reviewMaxChars) {
    throw new ApiError(400, 'Review too long', 'REVIEW_TOO_LONG');
  }
  return { rating, review: text || null };
};
