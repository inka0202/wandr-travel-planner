import { Router } from 'express';
import {
  register,
  registerPartner,
  login,
  me,
  logout,
  verifyEmail,
  resendVerification,
  forgotPassword,
  resetPassword,
} from '../controllers/auth.controller.js';
import {
  registerValidator,
  registerPartnerValidator,
  loginValidator,
  forgotPasswordEmail,
} from '../validators/auth.validators.js';
import { passwordField } from '../validators/password.js';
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
// Same limiter instance: both sign-ups share one counter.
router.post(
  '/register-partner',
  registerLimiter,
  registerPartnerValidator,
  validate,
  registerPartner,
);
router.post('/login', loginLimiter, loginValidator, validate, login);
router.post('/verify-email', authTokenLimiter, verifyEmail);
router.post('/forgot-password', forgotPasswordLimiter, forgotPasswordEmail, forgotPassword);
// Validated before the token is used, so a too-short password doesn't burn the link.
router.post(
  '/reset-password',
  authTokenLimiter,
  passwordField('password'),
  validate,
  resetPassword,
);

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
