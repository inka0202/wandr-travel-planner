import { describe, it, after, afterEach, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import Usage from '../src/models/Usage.js';
import { BUDGETS } from '../src/config/plans.js';
import { dayKey } from '../src/utils/days.js';
import {
  startTestApp,
  assertNoRealFetch,
  TEST_BREVO_KEY,
  TEST_EMAIL_FROM,
} from './helpers/testApp.js';

const ctx = await startTestApp();
const emailService = await import('../src/services/emailService.js');
const { templates } = await import('../src/emails/index.js');
const { env } = await import('../src/config/env.js');

const TO = 'traveller@example.com';
const budgetId = () => `budget:email:${dayKey(BUDGETS.email.zone)}`;
const used = async () => (await Usage.findById(budgetId()).lean())?.count ?? 0;
const setUsed = (count) =>
  Usage.updateOne(
    { _id: budgetId() },
    { $set: { count, expiresAt: new Date(Date.now() + 86_400_000) } },
    { upsert: true },
  );

templates.testEmail = ({ name }) => ({
  subject: `Hello ${name}`,
  text: `Hi ${name}`,
  html: `<p>Hi ${name}</p>`,
});

const brevoAccepts = () =>
  mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(JSON.stringify({ messageId: '<1@brevo>' }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      }),
  );

const send = (priority = 1) =>
  emailService.send({ priority, template: 'testEmail', to: TO, data: { name: 'Ana' } });

after(() => ctx.stop());
beforeEach(async () => {
  await ctx.clearDb();
  mock.method(console, 'warn', () => {});
});
afterEach(() => {
  mock.restoreAll();
  assertNoRealFetch();
});

describe('emailService.send', () => {
  it('sends through Brevo and counts the email', async () => {
    const fetchMock = brevoAccepts();
    assert.deepEqual(await send(), { sent: true });
    assert.equal(await used(), 1);

    const [url, init] = fetchMock.mock.calls[0].arguments;
    assert.equal(String(url), 'https://api.brevo.com/v3/smtp/email');
    assert.equal(init.method, 'POST');
    assert.equal(init.headers['api-key'], TEST_BREVO_KEY);
    assert.deepEqual(JSON.parse(init.body), {
      sender: { email: TEST_EMAIL_FROM, name: 'Wandr' },
      to: [{ email: TO }],
      subject: 'Hello Ana',
      textContent: 'Hi Ana',
      htmlContent: '<p>Hi Ana</p>',
    });
  });

  it('stops lower priorities early, so priority 1 always has room', async () => {
    const { stopAfter } = BUDGETS.email;
    brevoAccepts();
    await setUsed(stopAfter[3]);
    assert.deepEqual(await send(3), { sent: false, reason: 'BUDGET' });
    assert.deepEqual(await send(2), { sent: true });

    await setUsed(stopAfter[2]);
    assert.deepEqual(await send(2), { sent: false, reason: 'BUDGET' });
    assert.deepEqual(await send(1), { sent: true });

    await setUsed(stopAfter[1]);
    assert.deepEqual(await send(1), { sent: false, reason: 'BUDGET' });
  });

  it('hasRoom follows the same limits', async () => {
    const { stopAfter } = BUDGETS.email;
    await setUsed(stopAfter[3]);
    assert.deepEqual(
      [await emailService.hasRoom(1), await emailService.hasRoom(2), await emailService.hasRoom(3)],
      [true, true, false],
    );
    await setUsed(stopAfter[1]);
    assert.equal(await emailService.hasRoom(1), false);
  });

  it('a Brevo error gives the email back and logs no address or key', async () => {
    mock.method(
      globalThis,
      'fetch',
      async () =>
        new Response(JSON.stringify({ message: `bad sender for ${TO}` }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        }),
    );
    assert.deepEqual(await send(), { sent: false, reason: 'PROVIDER' });
    assert.equal(await used(), 0);

    const lines = console.warn.mock.calls.map((c) => c.arguments.join(' '));
    assert.ok(lines.some((l) => l.startsWith('[email]') && l.includes('"reason":"PROVIDER"')));
    for (const line of lines) {
      for (const secret of [TO, TEST_BREVO_KEY, 'Hi Ana']) {
        assert.ok(!line.includes(secret), `log contains ${secret}`);
      }
    }
  });

  it('a timeout or network error is a PROVIDER failure too, and refunded', async () => {
    mock.method(globalThis, 'fetch', async () => {
      throw new TypeError('fetch failed');
    });
    assert.deepEqual(await send(), { sent: false, reason: 'PROVIDER' });
    assert.equal(await used(), 0);
  });

  it('without a key it reports NOT_CONFIGURED, spends nothing and sends nothing', async () => {
    const key = env.BREVO_API_KEY;
    env.BREVO_API_KEY = undefined;
    try {
      const fetchMock = brevoAccepts();
      assert.deepEqual(await send(), { sent: false, reason: 'NOT_CONFIGURED' });
      assert.equal(fetchMock.mock.callCount(), 0);
      assert.equal(await used(), 0);
    } finally {
      env.BREVO_API_KEY = key;
    }
  });

  it('rejects an unknown template or priority (programming errors)', async () => {
    await assert.rejects(
      emailService.send({ priority: 1, template: 'nope', to: TO }),
      /Unknown email template/,
    );
    await assert.rejects(
      emailService.send({ priority: 9, template: 'testEmail', to: TO }),
      /Unknown email priority/,
    );
  });
});
