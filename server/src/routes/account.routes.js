import { Router } from 'express';
import { verifyJWT } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { tripLimiter, loginLimiter } from '../middleware/rateLimit.js';
import { changePassword, updateAccount } from '../controllers/account.controller.js';
import {
  changePasswordValidator,
  updateAccountValidator,
} from '../validators/account.validators.js';

const router = Router();

// Rate limit first (also counts bad tokens), then require authentication
router.use(tripLimiter);
router.use(verifyJWT);

router.patch('/', updateAccountValidator, validate, updateAccount);

// The login limiter is the same instance as on /auth/login, so wrong passwords here and
// failed logins share one counter. After verifyJWT, so bad tokens don't use up attempts.
router.post('/password', loginLimiter, changePasswordValidator, validate, changePassword);

export default router;
