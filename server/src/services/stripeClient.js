import Stripe from 'stripe';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const API_VERSION = '2026-11-18.endive';

let client;

export const paymentsUnavailable = () =>
  new ApiError(503, 'Payments unavailable', 'PAYMENTS_UNAVAILABLE');

export const stripe = () => {
  if (!env.STRIPE_SECRET_KEY) throw paymentsUnavailable();
  client ??= new Stripe(env.STRIPE_SECRET_KEY, {
    apiVersion: API_VERSION,
    // Looked up per call, so the tests' fetch stubs apply.
    httpClient: Stripe.createFetchHttpClient((...args) => globalThis.fetch(...args)),
    timeout: 8000,
    maxNetworkRetries: 0,
  });
  return client;
};

const isMissing = (err) => err?.statusCode === 404 || err?.code === 'resource_missing';

export const callStripe = async (what, fn, { allowMissing = false } = {}) => {
  const api = stripe();
  try {
    return await fn(api);
  } catch (err) {
    if (allowMissing && isMissing(err)) return null;
    // Type and code only: Stripe's messages can hold IDs.
    console.error(
      `[stripe] ${what} failed type=${err?.type ?? 'unknown'} code=${err?.code ?? '-'} status=${err?.statusCode ?? '-'}`,
    );
    throw paymentsUnavailable();
  }
};
