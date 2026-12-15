import { Router } from 'express';
import { verifyJWT } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { billingLimiter, tripLimiter } from '../middleware/rateLimit.js';
import { checkout, portal, sync } from '../controllers/billing.controller.js';
import { checkoutValidator, syncValidator } from '../validators/billing.validators.js';

// POST /billing/webhook is in app.js, before express.json().
const router = Router();

// Per IP before login (counts bad tokens), per user after.
router.use(tripLimiter);
router.use(verifyJWT);
router.use(billingLimiter);

router.post('/checkout', checkoutValidator, validate, checkout);
router.post('/sync', syncValidator, validate, sync);
router.post('/portal', portal);

export default router;
