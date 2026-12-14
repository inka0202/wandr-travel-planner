import { Router } from 'express';
import { verifyJWT } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { tripLimiter, loginLimiter } from '../middleware/rateLimit.js';
import { changePassword, deleteAccount, updateAccount } from '../controllers/account.controller.js';
import {
  changePasswordValidator,
  deleteAccountValidator,
  updateAccountValidator,
} from '../validators/account.validators.js';

const router = Router();

// Rate limit first (also counts bad tokens), then require authentication
router.use(tripLimiter);
router.use(verifyJWT);

router.patch('/', updateAccountValidator, validate, updateAccount);

// The login limiter is the same instance as on /auth/login, so wrong passwords on these two
// routes and failed logins share one counter. After verifyJWT, so bad tokens don't use up
// attempts.
router.post('/password', loginLimiter, changePasswordValidator, validate, changePassword);
router.delete('/', loginLimiter, deleteAccountValidator, validate, deleteAccount);

export default router;
