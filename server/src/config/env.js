import 'dotenv/config';
import { checkJwtSecret, checkSecret } from './jwtSecret.js';
import { parseOrigins } from './origins.js';

const required = ['MONGODB_URI', 'JWT_SECRET', 'CLIENT_ORIGIN', 'SEARCH_IP_HASH_KEY'];
const missing = required.filter((k) => !process.env[k]);
if (missing.length) {
  console.error(`❌ Missing required env vars: ${missing.join(', ')}`);
  process.exit(1);
}

const secretError =
  checkJwtSecret(process.env.JWT_SECRET) ??
  checkSecret('SEARCH_IP_HASH_KEY', process.env.SEARCH_IP_HASH_KEY);
if (secretError) {
  console.error(`❌ ${secretError}`);
  process.exit(1);
}

if (/^(sk|rk)_live_/.test(process.env.STRIPE_SECRET_KEY ?? '')) {
  console.error('❌ STRIPE_SECRET_KEY is a live key; only test keys are allowed');
  process.exit(1);
}

const { origins: clientOrigins, error: originsError } = parseOrigins(process.env.CLIENT_ORIGIN);
if (originsError) {
  console.error(`❌ ${originsError}`);
  process.exit(1);
}

export const env = {
  NODE_ENV: process.env.NODE_ENV ?? 'development',
  // True only when NODE_ENV is explicitly "development". Use this (not
  // NODE_ENV !== 'production') for anything that exposes internals.
  IS_DEVELOPMENT: process.env.NODE_ENV === 'development',
  PORT: Number(process.env.PORT ?? 5000),
  MONGODB_URI: process.env.MONGODB_URI,
  JWT_SECRET: process.env.JWT_SECRET,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN ?? '7d',
  SEARCH_IP_HASH_KEY: process.env.SEARCH_IP_HASH_KEY,
  CLIENT_ORIGINS: clientOrigins, // exact-match list for cors, parsed from CLIENT_ORIGIN
  OPENTRIPMAP_API_KEY: process.env.OPENTRIPMAP_API_KEY, // undefined until Day 2, validated lazily in openTripMapService.js
  BREVO_API_KEY: process.env.BREVO_API_KEY,
  // Lazy: without them the assistant answers AI_UNAVAILABLE.
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  GEMINI_MODEL: process.env.GEMINI_MODEL,
  EMAIL_FROM: process.env.EMAIL_FROM,
  EMAIL_FROM_NAME: process.env.EMAIL_FROM_NAME || 'Wandr',
  // Lazy: without them billing answers 503 PAYMENTS_UNAVAILABLE.
  STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
  STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
  STRIPE_PRICE_PLUS_MONTHLY: process.env.STRIPE_PRICE_PLUS_MONTHLY,
  STRIPE_PRICE_PLUS_YEARLY: process.env.STRIPE_PRICE_PLUS_YEARLY,
  STRIPE_TEST_MODE: (process.env.STRIPE_SECRET_KEY ?? '').startsWith('sk_test_'),
  // Lazy: without it GET /push/key answers PUSH_UNAVAILABLE.
  VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY,
  // Lazy: without it (or the public key) alerts go by email.
  VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
  // Lazy: unset or shorter than 32 characters, the job routes answer 404.
  JOBS_TOKEN: process.env.JOBS_TOKEN,
};
