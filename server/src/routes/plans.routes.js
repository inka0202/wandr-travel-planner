import { Router } from 'express';
import { publicTripLimiter } from '../middleware/rateLimit.js';
import { plans } from '../controllers/billing.controller.js';

const router = Router();

router.get('/', publicTripLimiter, plans);

export default router;
