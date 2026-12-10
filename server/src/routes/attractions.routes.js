import { Router } from 'express';
import { attractions } from '../controllers/attractions.controller.js';
import { searchLimiter } from '../middleware/rateLimit.js';

const router = Router();
router.use(searchLimiter);
router.get('/', attractions);
export default router;
