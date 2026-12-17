import { Router } from 'express';
import { verifyJWT } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { tripLimiter, reportsLimiter } from '../middleware/rateLimit.js';
import { requireVerified, requireAccountType } from '../middleware/requireAccount.js';
import { range, report } from '../controllers/report.controller.js';
import { reportValidator } from '../validators/report.validators.js';

const router = Router();

// Per IP before the token check, then per Partner account.
router.use(tripLimiter, verifyJWT, reportsLimiter, requireAccountType('partner'), requireVerified);

router.get('/range', range);
router.get('/', reportValidator, validate, report);

export default router;
