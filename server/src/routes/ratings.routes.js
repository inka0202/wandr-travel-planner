import { Router } from 'express';
import { optionalAuth, verifyJWT } from '../middleware/auth.js';
import { requireAccountType, requireVerified } from '../middleware/requireAccount.js';
import { ratingsLimiter, tripLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import {
  deleteRating,
  getReviews,
  getSummaries,
  saveRating,
} from '../controllers/rating.controller.js';
import {
  deleteRatingValidator,
  reviewsValidator,
  saveRatingValidator,
  summaryValidator,
} from '../validators/rating.validators.js';

const router = Router();

router.get('/', ratingsLimiter, optionalAuth, reviewsValidator, validate, getReviews);
router.get('/summary', ratingsLimiter, optionalAuth, summaryValidator, validate, getSummaries);

const canRate = [tripLimiter, verifyJWT, requireVerified, requireAccountType('user')];
router.post('/', ...canRate, saveRatingValidator, validate, saveRating);
router.delete('/:xid', ...canRate, deleteRatingValidator, validate, deleteRating);

export default router;
