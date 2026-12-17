import { Router } from 'express';
import { verifyJWT } from '../middleware/auth.js';
import { publicTripLimiter, tripLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { getKey, subscribe, unsubscribe } from '../controllers/push.controller.js';
import { subscribeValidator, unsubscribeValidator } from '../validators/push.validators.js';

const router = Router();

router.get('/key', publicTripLimiter, getKey);
router.post('/subscriptions', tripLimiter, verifyJWT, subscribeValidator, validate, subscribe);
router.delete(
  '/subscriptions',
  tripLimiter,
  verifyJWT,
  unsubscribeValidator,
  validate,
  unsubscribe,
);

export default router;
