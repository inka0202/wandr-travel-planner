import { asyncHandler } from '../utils/asyncHandler.js';
import { checkRatingInput } from '../utils/ratingInput.js';
import * as ratingService from '../services/ratingService.js';

export const getReviews = asyncHandler(async (req, res) => {
  const { xid, before } = req.query;
  res.json(await ratingService.reviews({ xid, user: req.user, before }));
});

export const getSummaries = asyncHandler(async (req, res) => {
  const found = await ratingService.summaries(req.query.xids, req.user);
  res.json({ summaries: Object.fromEntries(found) });
});

export const saveRating = asyncHandler(async (req, res) => {
  const { rating, review } = checkRatingInput(req.body);
  res.json(await ratingService.save({ user: req.user, xid: req.body.xid, rating, review }));
});

export const deleteRating = asyncHandler(async (req, res) => {
  res.json(await ratingService.remove({ user: req.user, xid: req.params.xid }));
});
