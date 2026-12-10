import rateLimit from 'express-rate-limit';
import { BURST } from '../config/plans.js';
import { MongoRateLimitStore } from './rateLimitStore.js';

// One instance per route group: instances share nothing, so each group
// gets its own counter (audit §6.7). All limits are per IP.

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
