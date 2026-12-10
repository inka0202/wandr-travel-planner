import { Router } from 'express';
import { optionalAuth, verifyJWT } from '../middleware/auth.js';
import { publicTripLimiter } from '../middleware/rateLimit.js';
import { getPublicTrip, copyPublicTrip } from '../controllers/publicTrip.controller.js';

const router = Router();

router.use(publicTripLimiter);

router.get('/trips/:token', optionalAuth, getPublicTrip);
router.post('/trips/:token/copy', verifyJWT, copyPublicTrip);

export default router;
