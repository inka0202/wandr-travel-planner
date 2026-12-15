import { mock } from 'node:test';
import Stripe from 'stripe';
import { TEST_STRIPE } from './testApp.js';

// Install after registerUser, which stubs fetch for Brevo.

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'request-id': 'req_test' },
  });

const stripeError = (status, code, type = 'invalid_request_error') =>
  json({ error: { type, code, message: `${code} (test)` } }, status);

const list = (data) => ({ object: 'list', data, has_more: false, url: '/v1/test' });

// Unique across stubs in one test file: customer IDs have a unique index.
let n = 0;
// Letters and digits after the prefix: the sync validator checks Stripe's format.
const id = (prefix) => `${prefix}_${(++n).toString(36)}x${Date.now().toString(36)}`;

export const createStripeStub = () => {
  const now = () => Math.floor(Date.now() / 1000);

  const state = {
    customers: new Map(),
    subscriptions: [],
    sessions: [],
    prices: new Map([
      [TEST_STRIPE.priceMonthly, { unit_amount: 299, currency: 'eur', interval: 'month' }],
      [TEST_STRIPE.priceYearly, { unit_amount: 2499, currency: 'eur', interval: 'year' }],
    ]),
    replays: new Map(),
  };
  const calls = [];
  const failures = [];

  const addCustomer = (metadata = {}) => {
    const customer = { id: id('cus_test'), object: 'customer', metadata };
    state.customers.set(customer.id, customer);
    return customer;
  };

  const addSubscription = ({
    customer,
    status = 'active',
    price = TEST_STRIPE.priceMonthly,
    periodEnd = now() + 30 * 86400,
    created = now(),
    cancelAtPeriodEnd = false,
    endedAt = null,
  }) => {
    const sub = {
      id: id('sub_test'),
      object: 'subscription',
      customer,
      status,
      created,
      cancel_at_period_end: cancelAtPeriodEnd,
      cancel_at: null,
      ended_at: endedAt,
      items: {
        object: 'list',
        data: [{ id: id('si_test'), price: { id: price }, current_period_end: periodEnd }],
      },
    };
    state.subscriptions.push(sub);
    return sub;
  };

  const addSession = ({ customer, status = 'open', mode = 'subscription' }) => {
    const sessionId = id('cs_test');
    const session = {
      id: sessionId,
      object: 'checkout.session',
      customer,
      status,
      mode,
      url: `https://checkout.stripe.test/${sessionId}`,
    };
    state.sessions.push(session);
    return session;
  };

  const route = (method, path, query, params) => {
    let m;
    if (method === 'POST' && path === '/v1/customers') {
      const metadata = {};
      for (const [k, v] of params) {
        const key = /^metadata\[(.+)\]$/.exec(k);
        if (key) metadata[key[1]] = v;
      }
      return json(addCustomer(metadata));
    }
    if (method === 'GET' && path === '/v1/subscriptions') {
      const customer = query.get('customer');
      return json(list(state.subscriptions.filter((s) => s.customer === customer)));
    }
    if (method === 'DELETE' && (m = /^\/v1\/subscriptions\/([^/]+)$/.exec(path))) {
      const sub = state.subscriptions.find((s) => s.id === m[1]);
      if (!sub) return stripeError(404, 'resource_missing');
      Object.assign(sub, { status: 'canceled', ended_at: now() });
      return json(sub);
    }
    if (method === 'GET' && path === '/v1/checkout/sessions') {
      const found = state.sessions.filter(
        (s) =>
          s.customer === query.get('customer') &&
          (!query.get('status') || s.status === query.get('status')),
      );
      return json(list(found.slice(0, Number(query.get('limit') ?? 10))));
    }
    if (method === 'POST' && path === '/v1/checkout/sessions') {
      const session = addSession({ customer: params.get('customer') });
      Object.assign(session, {
        client_reference_id: params.get('client_reference_id'),
        price: params.get('line_items[0][price]'),
        expires_at: Number(params.get('expires_at')),
        success_url: params.get('success_url'),
        cancel_url: params.get('cancel_url'),
      });
      return json(session);
    }
    if (method === 'GET' && (m = /^\/v1\/checkout\/sessions\/([^/]+)$/.exec(path))) {
      const session = state.sessions.find((s) => s.id === m[1]);
      return session ? json(session) : stripeError(404, 'resource_missing');
    }
    if (method === 'POST' && path === '/v1/billing_portal/sessions') {
      return json({
        id: id('bps_test'),
        object: 'billing_portal.session',
        customer: params.get('customer'),
        return_url: params.get('return_url'),
        url: `https://billing.stripe.test/${params.get('customer')}`,
      });
    }
    if (method === 'GET' && (m = /^\/v1\/prices\/([^/]+)$/.exec(path))) {
      const price = state.prices.get(m[1]);
      if (!price) return stripeError(404, 'resource_missing');
      return json({
        id: m[1],
        object: 'price',
        unit_amount: price.unit_amount,
        currency: price.currency,
        recurring: { interval: price.interval },
      });
    }
    return stripeError(404, 'unknown_route_in_test_stub');
  };

  const fetchImpl = async (input, init = {}) => {
    const url = new URL(String(input));
    if (url.hostname !== 'api.stripe.com') {
      throw new TypeError(`Stripe stub: unexpected fetch to ${url.hostname}`);
    }
    const method = (init.method ?? 'GET').toUpperCase();
    const body = typeof init.body === 'string' ? init.body : '';
    const params = new URLSearchParams(method === 'GET' ? url.search : body);
    const idempotencyKey = new Headers(init.headers).get('idempotency-key');
    const call = { method, path: url.pathname, params, idempotencyKey };
    calls.push(call);

    const failure = failures.find(([pattern]) => pattern.test(`${method} ${url.pathname}`));
    if (failure) return failure[1]();

    // Stripe replays the first answer for a repeated idempotency key on a POST.
    if (method === 'POST' && idempotencyKey && state.replays.has(idempotencyKey)) {
      return json(state.replays.get(idempotencyKey));
    }
    const res = route(method, url.pathname, url.searchParams, params);
    if (method === 'POST' && idempotencyKey && res.ok) {
      state.replays.set(idempotencyKey, await res.clone().json());
    }
    return res;
  };

  return {
    state,
    calls,
    addCustomer,
    addSubscription,
    addSession,
    install: () => mock.method(globalThis, 'fetch', fetchImpl),
    // e.g. stub.fail(/^POST \/v1\/checkout/); answers a Stripe 500 by default.
    fail: (pattern, response = () => stripeError(500, 'api_error', 'api_error')) =>
      failures.push([pattern, response]),
    heal: () => failures.splice(0),
    callsTo: (pattern) => calls.filter((c) => pattern.test(`${c.method} ${c.path}`)),
  };
};

export const signedEvent = (event, secret = TEST_STRIPE.webhookSecret) => {
  const payload = JSON.stringify(event);
  return { payload, signature: Stripe.webhooks.generateTestHeaderString({ payload, secret }) };
};
