import rateLimit from 'express-rate-limit';
import { BURST } from '../config/plans.js';
import { MongoRateLimitStore } from './rateLimitStore.js';

// One instance per route group: instances share nothing, so each group
// gets its own counter (audit §6.7). Limits are per IP unless a keyGenerator says otherwise.

const limited = (message) => ({
  error: { message, code: 'RATE_LIMITED' },
});

const common = (name) => ({
  store: new MongoRateLimitStore(name),
  standardHeaders: true,
  legacyHeaders: false,
});

// Successful logins (status < 400) don't count, so logging in and out
// repeatedly is never blocked.
export const loginLimiter = rateLimit({
  ...BURST.login,
  skipSuccessfulRequests: true,
  message: limited('Too many failed login attempts. Try again in 15 minutes.'),
  ...common('login'),
});

export const registerLimiter = rateLimit({
  ...BURST.register,
  message: limited('Too many accounts created. Try again in an hour.'),
  ...common('register'),
});

// Mounted before verifyJWT, so requests with bad tokens are counted too and
// can't hammer the DB user lookup.
export const tripLimiter = rateLimit({
  ...BURST.trips,
  message: limited('Too many requests. Try again in 15 minutes.'),
  ...common('trips'),
});

export const publicTripLimiter = rateLimit({
  ...BURST.public,
  message: limited('Too many requests. Try again in 15 minutes.'),
  ...common('public'),
});

export const ratingsLimiter = rateLimit({
  ...BURST.ratings,
  message: limited('Too many requests. Try again in 15 minutes.'),
  ...common('ratings'),
});

export const geocodeLimiter = rateLimit({
  ...BURST.geocode,
  message: limited('Too many requests. Try again in 15 minutes.'),
  ...common('geocode'),
});

export const searchLimiter = rateLimit({
  ...BURST.search,
  message: limited('Too many requests. Try again in 15 minutes.'),
  ...common('search'),
});

export const forgotPasswordLimiter = rateLimit({
  ...BURST.forgotPassword,
  message: limited('Too many reset requests. Try again in an hour.'),
  ...common('forgotPassword'),
});

// Shared by the verify and reset links.
export const authTokenLimiter = rateLimit({
  ...BURST.authToken,
  message: limited('Too many attempts. Wait a few minutes and try again.'),
  ...common('authToken'),
});

const resendMessage = limited('Too many verification emails. Try again later.');

export const resendVerificationIpLimiter = rateLimit({
  limit: BURST.resendVerification.perIp,
  windowMs: BURST.resendVerification.windowMs,
  message: resendMessage,
  ...common('resendVerificationIp'),
});

// After verifyJWT; the store hashes this key like an IP.
export const resendVerificationUserLimiter = rateLimit({
  limit: BURST.resendVerification.perUser,
  windowMs: BURST.resendVerification.windowMs,
  keyGenerator: (req) => `u:${req.user._id}`,
  message: resendMessage,
  ...common('resendVerificationUser'),
});

// After verifyJWT: keyed by user.
export const inviteLimiter = rateLimit({
  ...BURST.invites,
  keyGenerator: (req) => `u:${req.user._id}`,
  message: limited('Too many requests. Try again in 15 minutes.'),
  ...common('invites'),
});

// After verifyJWT: keyed by user.
export const billingLimiter = rateLimit({
  ...BURST.billing,
  keyGenerator: (req) => `u:${req.user._id}`,
  message: limited('Too many requests. Try again in 15 minutes.'),
  ...common('billing'),
});

// After verifyJWT: keyed by user.
export const reportsLimiter = rateLimit({
  ...BURST.reports,
  keyGenerator: (req) => `u:${req.user._id}`,
  message: limited('Too many requests. Try again in 15 minutes.'),
  ...common('reports'),
});

// After verifyJWT: keyed by user, with its own code.
export const aiLimiter = rateLimit({
  ...BURST.ai,
  keyGenerator: (req) => `u:${req.user._id}`,
  message: {
    error: { message: 'Too many AI messages. Wait a few minutes.', code: 'AI_RATE_LIMITED' },
  },
  ...common('ai'),
});

// Before the token check, so guessing the token is counted too.
export const jobsLimiter = rateLimit({
  ...BURST.jobs,
  message: limited('Too many requests. Try again later.'),
  ...common('jobs'),
});
