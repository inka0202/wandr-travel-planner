import { Router } from 'express';
import { attractions } from '../controllers/attractions.controller.js';
import { searchLimiter } from '../middleware/rateLimit.js';
import { optionalAuth } from '../middleware/auth.js';
import { refusePartnerSearch } from '../middleware/requireAccount.js';
import { validate } from '../middleware/validate.js';
import { attractionsValidator } from '../validators/attractions.validators.js';

const router = Router();
router.use(searchLimiter);
router.get('/', optionalAuth, refusePartnerSearch, attractionsValidator, validate, attractions);
export default router;
