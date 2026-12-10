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
  EMAIL_FROM: process.env.EMAIL_FROM,
  EMAIL_FROM_NAME: process.env.EMAIL_FROM_NAME || 'Wandr',
};
