import { Router } from 'express';
import { geocode } from '../controllers/geocode.controller.js';
import { geocodeLimiter } from '../middleware/rateLimit.js';

const router = Router();
router.use(geocodeLimiter);
router.get('/', geocode);
export default router;
