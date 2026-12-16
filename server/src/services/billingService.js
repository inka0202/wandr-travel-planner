import crypto from 'node:crypto';
import User from '../models/User.js';
import StripeEvent from '../models/StripeEvent.js';
import { env } from '../config/env.js';
import { LIMITS, PLANS } from '../config/plans.js';
import { ApiError } from '../utils/ApiError.js';
import { planKeyOf } from '../utils/plan.js';
import { safePath } from '../utils/safePath.js';
import {
  intervalOf as intervalOfPrice,
  isCancellable,
  pickSubscription,
  subscriptionFields,
} from '../utils/subscription.js';
import * as cacheStore from './cacheStore.js';
import { callStripe, paymentsUnavailable, stripe } from './stripeClient.js';
import { sharedOwnedIds } from './tripService.js';
import { chatState } from '../socket/realtime.js';

const MINUTE = 60 * 1000;
const PRICES_KEY = 'stripe:prices';

const priceIds = () => ({
  month: env.STRIPE_PRICE_PLUS_MONTHLY,
  year: env.STRIPE_PRICE_PLUS_YEARLY,
});

const clientOrigin = () => env.CLIENT_ORIGINS[0];

export const intervalOf = (priceId) => intervalOfPrice(priceId, priceIds());

const withPrefix = (fields) =>
  Object.fromEntries(Object.entries(fields).map(([key, value]) => [`stripe.${key}`, value]));

export const syncCustomer = async (customerId) => {
  const { data } = await callStripe('list subscriptions', (s) =>
    s.subscriptions.list({ customer: customerId, status: 'all', limit: 100 }),
  );
  const fields = { ...subscriptionFields(pickSubscription(data)), syncedAt: new Date() };
  const before = await User.findOneAndUpdate(
    { 'stripe.customerId': customerId },
    { $set: withPrefix(fields) },
    { new: false },
  ).lean();
  if (!before) return null;
  const key = planKeyOf({ ...before, stripe: { ...before.stripe, ...fields } });
  if ((planKeyOf(before) === 'plus') !== (key === 'plus')) {
    await announceChatState(before._id, key !== 'plus');
  }
  return key;
};

// The plan is already saved; a failure here only delays open chats until their next event.
const announceChatState = async (ownerId, readOnly) => {
  try {
    for (const tripId of await sharedOwnedIds(ownerId)) chatState(tripId, readOnly);
  } catch {
    console.error('[socket] event=chatState');
  }
};

// No email: Checkout asks for it.
export const ensureCustomer = async (user) => {
  if (user.stripe?.customerId) return user.stripe.customerId;

  const customer = await callStripe('create customer', (s) =>
    s.customers.create(
      { metadata: { userId: String(user._id) } },
      { idempotencyKey: `customer-${user._id}` },
    ),
  );
  await User.updateOne(
    { _id: user._id, 'stripe.customerId': null },
    { $set: { 'stripe.customerId': customer.id } },
  );
  const saved = await User.findById(user._id).select('stripe.customerId').lean();
  return saved?.stripe?.customerId ?? customer.id;
};

const REFUSALS = {
  unverified: () => new ApiError(403, 'Email not verified', 'EMAIL_NOT_VERIFIED'),
  partner: () => new ApiError(403, 'Partners cannot buy Plus', 'PARTNER_CANNOT_BUY_PLUS'),
  plus: () => new ApiError(409, 'Already on Plus', 'ALREADY_PLUS'),
};

const assertCanBuyPlus = (user) => {
  const key = planKeyOf(user);
  if (PLANS[key].canBuyPlus) return;
  throw (REFUSALS[key] ?? REFUSALS.unverified)();
};

const checkoutWindow = (now) => {
  const length = LIMITS.plusCheckoutMinutes * MINUTE;
  const index = Math.floor(now / length);
  // Fixed per window so a repeat matches the idempotency key; Stripe refuses under 30 minutes.
  return { index, expiresAt: Math.floor(((index + 2) * length + 2 * MINUTE) / 1000) };
};

export const createCheckout = async (user, { interval, next }) => {
  assertCanBuyPlus(user);
  const price = priceIds()[interval];
  if (!price) throw paymentsUnavailable();

  const origin = clientOrigin();
  const back = encodeURIComponent(safePath(next, origin));
  const customer = await ensureCustomer(user);

  const open = await callStripe('list open sessions', (s) =>
    s.checkout.sessions.list({ customer, status: 'open', limit: 1 }),
  );
  if (open.data[0]?.url) return { url: open.data[0].url, reused: true };

  const { index, expiresAt } = checkoutWindow(Date.now());
  const params = {
    mode: 'subscription',
    customer,
    client_reference_id: String(user._id),
    line_items: [{ price, quantity: 1 }],
    expires_at: expiresAt,
    success_url: `${origin}/billing/success?session_id={CHECKOUT_SESSION_ID}&next=${back}`,
    cancel_url: `${origin}/billing/cancelled?next=${back}`,
  };
  const key = crypto
    .createHash('sha256')
    .update(JSON.stringify([String(user._id), interval, back, index]))
    .digest('hex');
  const session = await callStripe('create session', (s) =>
    s.checkout.sessions.create(params, { idempotencyKey: `checkout-${key}` }),
  );
  return { url: session.url, reused: false };
};

const sessionNotFound = () =>
  new ApiError(404, 'Checkout session not found', 'CHECKOUT_SESSION_NOT_FOUND');

export const syncCheckout = async (user, sessionId) => {
  const customer = user.stripe?.customerId;
  if (!customer) throw sessionNotFound();
  const session = await callStripe(
    'retrieve session',
    (s) => s.checkout.sessions.retrieve(sessionId),
    { allowMissing: true },
  );
  if (!session || session.customer !== customer) throw sessionNotFound();
  return (await syncCustomer(customer)) ?? planKeyOf(user);
};

export const createPortal = async (user) => {
  const customer = user.stripe?.customerId;
  if (!customer) throw new ApiError(409, 'No billing account', 'NO_BILLING_ACCOUNT');
  const session = await callStripe('create portal session', (s) =>
    s.billingPortal.sessions.create({
      customer,
      return_url: `${clientOrigin()}/billing?from=portal`,
    }),
  );
  return { url: session.url };
};

const toPrice = (price) => ({ amount: price.unit_amount, currency: price.currency });

export const prices = async () => {
  const cached = await cacheStore.get(PRICES_KEY);
  if (cached.hit) return cached.value;

  const ids = priceIds();
  if (!env.STRIPE_SECRET_KEY || !ids.month || !ids.year) return null;
  try {
    const [month, year] = await callStripe('retrieve prices', (s) =>
      Promise.all([s.prices.retrieve(ids.month), s.prices.retrieve(ids.year)]),
    );
    const value = { month: toPrice(month), year: toPrice(year) };
    await cacheStore.set(PRICES_KEY, value, LIMITS.stripePricesCacheTtlMinutes * MINUTE);
    return value;
  } catch {
    return null;
  }
};

export const cancelAll = async (customerId) => {
  const { data } = await callStripe('list subscriptions', (s) =>
    s.subscriptions.list({ customer: customerId, status: 'all', limit: 100 }),
  );
  for (const sub of data.filter(isCancellable)) {
    await callStripe('cancel subscription', (s) => s.subscriptions.cancel(sub.id));
  }
};

const SYNC_EVENTS = new Set([
  'checkout.session.completed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'invoice.paid',
  'invoice.payment_failed',
]);

const customerOf = (event) => {
  const object = event.data?.object ?? {};
  if (event.type === 'checkout.session.completed' && object.mode !== 'subscription') return null;
  return typeof object.customer === 'string' ? object.customer : null;
};

export const handleWebhook = async (rawBody, signature) => {
  if (!env.STRIPE_WEBHOOK_SECRET) throw paymentsUnavailable();
  let event;
  try {
    event = stripe().webhooks.constructEvent(rawBody, signature ?? '', env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(400, 'Invalid signature', 'INVALID_SIGNATURE');
  }

  if (await StripeEvent.exists({ _id: event.id })) return;

  const customer = SYNC_EVENTS.has(event.type) ? customerOf(event) : null;
  if (customer) await syncCustomer(customer);

  // Recorded only after handling, so a failure is retried by Stripe.
  const now = new Date();
  await StripeEvent.updateOne(
    { _id: event.id },
    {
      $setOnInsert: {
        type: event.type,
        processedAt: now,
        expiresAt: new Date(+now + LIMITS.stripeEventDays * 24 * 60 * MINUTE),
      },
    },
    { upsert: true },
  );
};
