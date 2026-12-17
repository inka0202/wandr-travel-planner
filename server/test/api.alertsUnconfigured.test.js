import { describe, it, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import Trip from '../src/models/Trip.js';
import User from '../src/models/User.js';
import { startTestApp, assertNoRealFetch, ipFactory } from './helpers/testApp.js';
import { registerUser, brevoAccepted } from './helpers/users.js';

// No https origin for the VAPID subject, and a jobs token that is too short.
const ctx = await startTestApp({ env: { JOBS_TOKEN: 'too-short' } });
const { pushProvider } = await import('../src/services/pushProvider.js');
const alertService = await import('../src/services/alertService.js');
const nextIp = ipFactory(32);

after(() => ctx.stop());
afterEach(async () => {
  mock.restoreAll();
  assertNoRealFetch();
  await ctx.clearDb();
});

const DAY = 24 * 60 * 60 * 1000;
const isoDay = (offset) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);

describe('alerts without push or a jobs token', () => {
  it('job routes answer 404 even with the configured token', async () => {
    const res = await ctx
      .api(nextIp())
      .get('/api/jobs/alerts/locations')
      .set('Authorization', 'Bearer too-short');
    assert.equal(res.status, 404);
  });

  it('push is off, so a user with devices gets the digest email', async () => {
    const res = await registerUser(ctx.api(nextIp()), { email: 'nopush@example.com' });
    const id = res.body.user._id;
    await User.updateOne(
      { _id: id },
      {
        $set: {
          'stripe.status': 'active',
          pushSubscriptions: [
            {
              endpoint: 'https://push.example.com/send/1',
              p256dh: Buffer.alloc(65, 1).toString('base64url'),
              auth: Buffer.alloc(16, 1).toString('base64url'),
              createdAt: new Date(),
            },
          ],
        },
      },
    );
    await Trip.create({
      user: id,
      owner: id,
      origin: 'manual',
      title: 'Gdansk',
      destination: { name: 'Gdansk', latitude: 54.35, longitude: 18.65 },
      startDate: new Date(`${isoDay(1)}T00:00:00Z`),
      endDate: new Date(`${isoDay(2)}T00:00:00Z`),
      members: [{ user: id, role: 'owner', addedAt: new Date() }],
      alerts: { enabled: true, since: new Date() },
    });
    const push = mock.method(pushProvider, 'send', async () => ({ statusCode: 201 }));
    const forecast = (prob) => [
      {
        key: '54.35,18.65,auto',
        daily: [0, 1, 2].map((i) => ({
          date: isoDay(i),
          tempMax: 8,
          precipitationProb: prob,
          weatherCode: 3,
        })),
      },
    ];
    await alertService.run(forecast(10));
    const brevo = mock.method(globalThis, 'fetch', async () => brevoAccepted());
    const result = await alertService.run(forecast(90));
    assert.deepEqual([result.pushes, result.emails], [0, 1]);
    assert.equal(push.mock.callCount(), 0);
    assert.equal(brevo.mock.callCount(), 1);
  });
});
