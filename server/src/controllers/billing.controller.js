import { env } from '../config/env.js';
import { PLANS, LIMITS } from '../config/plans.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as billing from '../services/billingService.js';

export const checkout = asyncHandler(async (req, res) => {
  const { interval, next } = req.body;
  res.json(await billing.createCheckout(req.user, { interval, next }));
});

export const sync = asyncHandler(async (req, res) => {
  res.json({ plan: await billing.syncCheckout(req.user, req.body.sessionId) });
});

export const portal = asyncHandler(async (req, res) => {
  res.json(await billing.createPortal(req.user));
});

// req.body is the raw Buffer: the signature covers the exact bytes.
export const webhook = asyncHandler(async (req, res) => {
  await billing.handleWebhook(req.body, req.headers['stripe-signature']);
  res.json({ received: true });
});

export const plans = asyncHandler(async (req, res) => {
  res.json({
    free: PLANS.free,
    plus: PLANS.plus,
    prices: await billing.prices(),
    testMode: env.STRIPE_TEST_MODE,
    // For pages without /me, e.g. Partner sign-up.
    fixed: {
      organisationNameMinChars: LIMITS.organisationNameMinChars,
      organisationNameMaxChars: LIMITS.organisationNameMaxChars,
    },
  });
});
