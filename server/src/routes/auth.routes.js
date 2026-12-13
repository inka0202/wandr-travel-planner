import { Router } from 'express';
import {
  register,
  login,
  me,
  logout,
  verifyEmail,
  resendVerification,
  forgotPassword,
} from '../controllers/auth.controller.js';
import {
  registerValidator,
  loginValidator,
  forgotPasswordEmail,
} from '../validators/auth.validators.js';
import { validate } from '../middleware/validate.js';
import { verifyJWT } from '../middleware/auth.js';
import {
  loginLimiter,
  registerLimiter,
  authTokenLimiter,
  forgotPasswordLimiter,
  resendVerificationIpLimiter,
  resendVerificationUserLimiter,
} from '../middleware/rateLimit.js';

const router = Router();

// Public, rate-limited
router.post('/register', registerLimiter, registerValidator, validate, register);
router.post('/login', loginLimiter, loginValidator, validate, login);
router.post('/verify-email', authTokenLimiter, verifyEmail);
router.post('/forgot-password', forgotPasswordLimiter, forgotPasswordEmail, forgotPassword);

// Protected
router.get('/me', verifyJWT, me);
router.post('/logout', verifyJWT, logout);
router.post(
  '/resend-verification',
  resendVerificationIpLimiter,
  verifyJWT,
  resendVerificationUserLimiter,
  resendVerification,
);

export default router;
