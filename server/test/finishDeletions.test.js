import { describe, it, after, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import Trip from '../src/models/Trip.js';
import User from '../src/models/User.js';
import { startTestApp } from './helpers/testApp.js';
import { createStripeStub } from './helpers/stripeStub.js';

const ctx = await startTestApp();
const { finishDeletions } = await import('../scripts/finish-deletions.js');

after(() => ctx.stop());
beforeEach(() => ctx.clearDb());
afterEach(() => mock.restoreAll());

let emailNo = 0;
const newUser = (fields = {}) =>
  User.create({
    email: `finish${++emailNo}@example.com`,
    passwordHash: 'x',
    emailVerifiedAt: new Date(),
    ...fields,
  });

const newTrip = (ownerId) =>
  Trip.create({
    user: ownerId,
    owner: ownerId,
    origin: 'manual',
    title: 'Trip',
    destination: { name: 'Warsaw', latitude: 52.2, longitude: 21 },
    startDate: new Date('2027-05-01'),
    endDate: new Date('2027-05-02'),
    members: [{ user: ownerId, role: 'owner', addedAt: new Date() }],
  });

// A deletion stopped after the lock: deletingAt set, the trip and the user still there.
const stoppedDeletion = async () => {
  const user = await newUser({ deletingAt: new Date(), ownedTrips: { manual: 1, ai: 0 } });
  const trip = await newTrip(user._id);
  return { user, trip };
};

describe('finish-deletions', () => {
  it('a dry run reports the count and changes nothing', async () => {
    const { user, trip } = await stoppedDeletion();
    const active = await newUser();

    assert.deepEqual(await finishDeletions(), { pending: 1, finished: 0, failed: 0 });
    assert.ok(await User.exists({ _id: user._id }));
    assert.ok(await Trip.exists({ _id: trip._id }));
    assert.ok(await User.exists({ _id: active._id }));
  });

  it('--apply finishes the deletion; a second run finds nothing', async () => {
    const { user, trip } = await stoppedDeletion();
    const active = await newUser();
    const activeTrip = await newTrip(active._id);

    assert.deepEqual(await finishDeletions({ apply: true }), {
      pending: 1,
      finished: 1,
      failed: 0,
    });
    assert.equal(await User.exists({ _id: user._id }), null);
    assert.equal(await Trip.exists({ _id: trip._id }), null);
    assert.ok(await User.exists({ _id: active._id }), 'active users are never touched');
    assert.ok(await Trip.exists({ _id: activeTrip._id }));

    assert.deepEqual(await finishDeletions({ apply: true }), {
      pending: 0,
      finished: 0,
      failed: 0,
    });
  });

  it('a deletion that fails again is counted and the others still finish', async () => {
    const first = await stoppedDeletion();
    const second = await stoppedDeletion();
    // The first user's last step fails both tries; the second one's works.
    mock.method(
      User,
      'deleteOne',
      () => {
        throw new Error('simulated database failure');
      },
      { times: 2 },
    );
    const log = mock.method(console, 'error', () => {});

    assert.deepEqual(await finishDeletions({ apply: true }), {
      pending: 2,
      finished: 1,
      failed: 1,
    });
    assert.equal(log.mock.callCount(), 1);
    const line = log.mock.calls[0].arguments.join(' ');
    assert.equal(line, '[account] deletion incomplete step=user');

    const left = await User.find({ deletingAt: { $ne: null } }).lean();
    assert.equal(left.length, 1);
    assert.ok([String(first.user._id), String(second.user._id)].includes(String(left[0]._id)));
  });
});

describe('finish-deletions and Stripe', () => {
  it('cancels the subscription; if Stripe fails the user stays locked and is counted as failed', async () => {
    const stub = createStripeStub();
    const customer = stub.addCustomer({});
    const sub = stub.addSubscription({ customer: customer.id });
    const { user } = await stoppedDeletion();
    await User.updateOne({ _id: user._id }, { $set: { 'stripe.customerId': customer.id } });
    stub.install();
    stub.fail(/^DELETE /);
    mock.method(console, 'error', () => {});

    assert.deepEqual(await finishDeletions({ apply: true }), {
      pending: 1,
      finished: 0,
      failed: 1,
    });
    assert.ok((await User.findById(user._id).lean()).deletingAt instanceof Date);

    stub.heal();
    assert.deepEqual(await finishDeletions({ apply: true }), {
      pending: 1,
      finished: 1,
      failed: 0,
    });
    assert.equal(sub.status, 'canceled');
    assert.equal(await User.exists({ _id: user._id }), null);
  });
});
