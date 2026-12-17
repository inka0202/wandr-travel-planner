import Trip from '../models/Trip.js';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { PLANS } from '../config/plans.js';
import { planKeyOf } from '../utils/plan.js';
import { checkStartDate } from '../utils/tripDates.js';
import { loadTripAccess } from '../access/tripAccess.js';
import { can } from '../access/can.js';
import { tripSummaries } from './tripView.js';
import * as chatService from './chatService.js';
import * as aiService from './aiService.js';
import * as realtime from '../socket/realtime.js';
import { objectIdAt } from '../utils/objectIdAt.js';

const bucketOf = (origin) => (origin === 'ai' ? 'ai' : 'manual');
const counter = (bucket) => `ownedTrips.${bucket}`;

// $not also matches a missing counter, which reads as 0.
const reserveFilter = (plan, bucket) => {
  if (plan === 'plus') {
    const total = {
      $add: [{ $ifNull: ['$ownedTrips.manual', 0] }, { $ifNull: ['$ownedTrips.ai', 0] }],
    };
    return { $expr: { $lt: [total, PLANS.plus.trips.total] } };
  }
  const limits = PLANS.free.trips;
  const other = bucket === 'ai' ? 'manual' : 'ai';
  return {
    [counter(bucket)]: { $not: { $gte: limits[bucket] } },
    [counter(other)]: { $not: { $gt: limits[other] } },
  };
};

const limitError = async (userId, plan, bucket) => {
  // The reservation also fails for an account being deleted: no trip may be saved after
  // deleteAccount has swept the owned trips.
  const user = await User.findById(userId).select('ownedTrips deletingAt').lean();
  if (!user || user.deletingAt) {
    return new ApiError(401, 'User no longer exists', 'USER_NOT_FOUND');
  }
  if (plan === 'plus') return new ApiError(403, 'Plus trip limit reached', 'TRIP_LIMIT_PLUS');
  const { manual = 0, ai = 0 } = user.ownedTrips ?? {};
  const limits = PLANS.free.trips;
  if (manual > limits.manual || ai > limits.ai) {
    return new ApiError(403, 'Over the Free trip limit', 'TRIP_LIMIT_OVER_FREE');
  }
  if (bucket === 'ai') return new ApiError(403, 'AI trip limit reached', 'TRIP_LIMIT_AI');
  return new ApiError(403, 'Manual trip limit reached', 'TRIP_LIMIT_MANUAL', {
    aiSlotFree: ai < limits.ai,
  });
};

const release = (userId, bucket) =>
  User.updateOne(
    { _id: userId, [counter(bucket)]: { $gt: 0 } },
    { $inc: { [counter(bucket)]: -1 } },
  );

export const create = async ({ user, fields, origin = 'manual', copiedFrom = null }) => {
  const plan = planKeyOf(user);
  if (plan === 'partner') throw new ApiError(403, 'Partners have no trips', 'PARTNER_NO_TRIPS');
  if (!PLANS[plan].trips.total) {
    throw new ApiError(403, 'Email not verified', 'EMAIL_NOT_VERIFIED');
  }

  const bucket = bucketOf(origin);
  const reserved = await User.updateOne(
    { _id: user._id, deletingAt: null, ...reserveFilter(plan, bucket) },
    { $inc: { [counter(bucket)]: 1 } },
  );
  if (!reserved.modifiedCount) throw await limitError(user._id, plan, bucket);

  try {
    const now = new Date();
    return await Trip.create({
      ...fields,
      title: fields.title ?? fields.destination.name,
      user: user._id,
      owner: user._id,
      origin,
      copiedFrom,
      members: [
        { user: user._id, role: 'owner', addedAt: now, seenAt: now, lastReadId: objectIdAt(now) },
      ],
    });
  } catch (err) {
    await release(user._id, bucket);
    throw err;
  }
};

// folderIds: the caller's folders when their plan has folders, else null (no folderId sent).
export const listForUser = async (user, { folderIds = null } = {}) => {
  const trips = await Trip.find({ 'members.user': user._id }).sort({ createdAt: -1 }).lean();
  const [summaries, unread] = await Promise.all([
    tripSummaries(trips, user._id, { folderIds }),
    chatService.unreadCounts(trips, user._id),
  ]);
  return summaries.map((t) => ({ ...t, unread: unread.get(String(t._id)) ?? 0 }));
};

// Never moves back, so a late chat:read from another tab can't raise the counter again.
export const markRead = ({ tripId, userId, messageId }) =>
  Trip.updateOne(
    {
      _id: tripId,
      members: {
        $elemMatch: {
          user: userId,
          $or: [{ lastReadId: null }, { lastReadId: { $lt: messageId } }],
        },
      },
    },
    { $set: { 'members.$.lastReadId': messageId } },
  );

// Only the caller's own entry; not a content edit, so `version` stays.
export const setFolder = ({ ctx, folderId }) =>
  Trip.updateOne(
    { _id: ctx.trip._id, 'members.user': ctx.actor._id },
    { $set: { 'members.$.folder': folderId } },
  );

export const clearFolder = (userId, folderId) =>
  Trip.updateMany(
    { members: { $elemMatch: { user: userId, folder: folderId } } },
    { $set: { 'members.$[m].folder': null } },
    { arrayFilters: [{ 'm.user': userId, 'm.folder': folderId }] },
  );

export const sharedOwnedIds = async (ownerId) =>
  (
    await Trip.find({ owner: ownerId, 'members.1': { $exists: true } })
      .select('_id')
      .lean()
  ).map((t) => t._id);

export const markSeen = (tripId, userId) =>
  Trip.updateOne(
    { _id: tripId, members: { $elemMatch: { user: userId, seenAt: null } } },
    { $set: { 'members.$.seenAt': new Date() } },
  );

export const countSharedOwned = (userId) =>
  Trip.countDocuments({ owner: userId, 'members.1': { $exists: true } });

const dateOnly = (d) => new Date(d).toISOString().slice(0, 10);

export const update = async ({ ctx, version, fields }) => {
  // Past trips stay editable: the start-date rule only applies to a new start.
  if (fields.startDate !== dateOnly(ctx.trip.startDate)) {
    const message = checkStartDate(fields.startDate);
    if (message) throw new ApiError(400, message, 'VALIDATION_ERROR');
  }

  const updated = await Trip.findOneAndUpdate(
    { _id: ctx.trip._id, 'members.user': ctx.actor._id, version },
    { $set: fields, $inc: { version: 1 } },
    { new: true, runValidators: true },
  );
  if (updated) {
    realtime.tripUpdated(updated._id, updated.version);
    return updated;
  }

  const fresh = await loadTripAccess({ tripId: ctx.trip._id, user: ctx.actor });
  const allowed = await can(fresh, 'edit');
  if (!allowed.ok) throw new ApiError(allowed.status, 'Trip edit denied', allowed.code);
  throw new ApiError(409, 'Trip was changed by someone else', 'TRIP_VERSION_CONFLICT');
};

// On: a new `since` and no references, so the next run only stores a baseline.
export const setAlerts = async ({ ctx, enabled }) => {
  const set = enabled
    ? { 'alerts.enabled': true, 'alerts.since': new Date(), 'alerts.planRef': null }
    : { 'alerts.enabled': false };
  const updated = await Trip.findOneAndUpdate(
    { _id: ctx.trip._id, owner: ctx.actor._id },
    { $set: { ...set, 'alerts.days': [] } },
    { new: true },
  );
  if (!updated) throw new ApiError(404, 'Trip not found', 'TRIP_NOT_FOUND');
  return updated;
};

const ALERT_FIELDS = 'owner title destination startDate endDate members.user alerts';

// Loose UTC dates; the forecast decides which days are checked.
export const alertCandidates = ({ from, to }) =>
  Trip.find({ 'alerts.enabled': true, endDate: { $gte: from }, startDate: { $lte: to } })
    .select(ALERT_FIELDS)
    .lean();

// Skipped when alerts were turned off or on again since the trip was loaded.
export const saveAlertState = (trip, { days, planRef, checkedAt }) =>
  Trip.updateOne(
    { _id: trip._id, 'alerts.enabled': true, 'alerts.since': trip.alerts.since ?? null },
    { $set: { 'alerts.days': days, 'alerts.planRef': planRef, 'alerts.lastCheckedAt': checkedAt } },
  );

const liveAlerts = (from) => ({ 'alerts.enabled': true, endDate: { $gte: from } });

export const hasLiveAlerts = async (ownerId, from) =>
  Boolean(await Trip.exists({ owner: ownerId, ...liveAlerts(from) }));

export const ownersWithLiveAlerts = (from) => Trip.distinct('owner', liveAlerts(from));

// The one path that deletes a trip, so later cascades (folders) are added here once and
// apply to both "Delete trip" and account deletion. Null if it was already gone.
// Messages go first, so a failure in between never leaves messages without their trip.
const deleteOwned = async (tripId, ownerId) => {
  if (!(await Trip.exists({ _id: tripId, owner: ownerId }))) return null;
  await chatService.deleteForTrip(tripId);
  await aiService.deleteForTrip(tripId);
  const deleted = await Trip.findOneAndDelete({ _id: tripId, owner: ownerId });
  if (!deleted) return null;
  await release(deleted.owner, bucketOf(deleted.origin));
  realtime.tripDeleted(deleted._id);
  return deleted;
};

// One way: a regular trip becomes an AI trip and moves to the owner's AI count.
export const makeAi = async ({ ctx }) => {
  const { trip, actor } = ctx;
  const plan = planKeyOf(actor);
  const reserved = await User.updateOne(
    { _id: actor._id, deletingAt: null, ...(plan === 'plus' ? {} : reserveFilter(plan, 'ai')) },
    { $inc: { [counter('ai')]: 1 } },
  );
  if (!reserved.modifiedCount) throw await limitError(actor._id, plan, 'ai');

  const updated = await Trip.findOneAndUpdate(
    { _id: trip._id, owner: actor._id, origin: { $ne: 'ai' } },
    { $set: { origin: 'ai' }, $inc: { version: 1 } },
    { new: true },
  );
  if (!updated) {
    await release(actor._id, 'ai');
    if (!(await Trip.exists({ _id: trip._id, owner: actor._id }))) {
      throw new ApiError(404, 'Trip not found', 'TRIP_NOT_FOUND');
    }
    throw new ApiError(403, 'Already an AI trip', 'ALREADY_AI_TRIP');
  }
  await release(actor._id, 'manual');
  realtime.tripUpdated(updated._id, updated.version);
  return updated;
};

export const remove = async ({ ctx }) => {
  const deleted = await deleteOwned(ctx.trip._id, ctx.actor._id);
  if (!deleted) throw new ApiError(404, 'Trip not found', 'TRIP_NOT_FOUND');
};

// Account deletion: every trip the user owns, one by one. The list is read again on each
// call, so a retry finishes what is left and a trip already gone is skipped.
export const removeAllOwned = async (userId) => {
  const owned = await Trip.find({ owner: userId }).select('_id').lean();
  for (const { _id } of owned) await deleteOwned(_id, userId);
};
