import { asyncHandler } from '../utils/asyncHandler.js';
import * as tripService from '../services/tripService.js';
import { accessSummary, can } from '../access/can.js';
import { loadTripAccess } from '../access/tripAccess.js';
import { tripDetails, comparisonViews } from '../services/tripView.js';
import { totals as ratingTotals } from '../services/ratingService.js';
import { ApiError } from '../utils/ApiError.js';
import { chatSummary } from '../services/chatService.js';
import { tripSummary as aiSummary } from '../services/aiService.js';
import { ids as folderIdsOf } from '../services/folderService.js';
import { PLANS } from '../config/plans.js';
import { planKeyOf } from '../utils/plan.js';
import { alertSummary } from '../services/alertView.js';

const pickAttractions = (savedAttractions = []) =>
  savedAttractions.map(({ xid, name, latitude, longitude, kind, address }) => ({
    xid,
    name,
    latitude,
    longitude,
    kind,
    address,
  }));

/**
 * Copy only the fields createTripValidator checks. Never spread req.body into a
 * model: it would let clients set _id, user, timestamps or unvalidated subfields.
 * (Not matchedData(): validating the parent `savedAttractions` array makes it
 * return the raw array with every unvalidated subfield.)
 */
export const pickCreateTripFields = (body) => {
  const { destination = {}, startDate, endDate, notes, savedAttractions = [] } = body;
  return {
    destination: {
      name: destination.name,
      country: destination.country,
      latitude: destination.latitude,
      longitude: destination.longitude,
      placeId: destination.placeId,
      timezone: destination.timezone,
    },
    startDate,
    endDate,
    notes,
    savedAttractions: pickAttractions(savedAttractions),
  };
};

export const pickUpdateTripFields = (body) => ({
  title: body.title,
  startDate: body.startDate,
  endDate: body.endDate,
  notes: body.notes ?? '',
  savedAttractions: pickAttractions(body.savedAttractions),
});

export const createTrip = asyncHandler(async (req, res) => {
  const trip = await tripService.create({
    user: req.user,
    fields: pickCreateTripFields(req.body),
    origin: req.body.origin ?? 'manual',
  });
  res.status(201).json({ trip: await tripDetails(trip, 'owner') });
});

export const listTrips = asyncHandler(async (req, res) => {
  const folderIds = PLANS[planKeyOf(req.user)].folders ? await folderIdsOf(req.user._id) : null;
  const trips = await tripService.listForUser(req.user, { folderIds });
  res.json({ trips });
});

// Someone else's trip answers like a missing one.
export const compareTrips = asyncHandler(async (req, res) => {
  const entries = await Promise.all(
    req.query.ids.map(async (id) => {
      const ctx = await loadTripAccess({ tripId: id, user: req.user });
      const result = await can(ctx, 'compare');
      if (result.ok) return { id, trip: ctx.trip, role: ctx.role };
      if (result.status === 404) return { id };
      throw new ApiError(result.status, 'Trip action denied: compare', result.code);
    }),
  );
  const xids = entries.flatMap((e) => (e.trip?.savedAttractions ?? []).map((a) => a.xid));
  const trips = await comparisonViews(entries, await ratingTotals(xids));
  res.json({ trips });
});

export const getTrip = asyncHandler(async (req, res) => {
  const { trip, role, actor } = req.tripCtx;
  const [details, access, chat, ai, alerts] = await Promise.all([
    tripDetails(trip, role),
    accessSummary(req.tripCtx),
    chatSummary(trip, actor._id),
    aiSummary(req.tripCtx),
    alertSummary(req.tripCtx),
    tripService.markSeen(trip._id, actor._id),
  ]);
  res.json({ trip: details, access, chat, ai, alerts });
});

export const updateTrip = asyncHandler(async (req, res) => {
  const trip = await tripService.update({
    ctx: req.tripCtx,
    version: Number(req.body.version),
    fields: pickUpdateTripFields(req.body),
  });
  res.json({ trip: await tripDetails(trip, req.tripCtx.role) });
});

export const makeAiTrip = asyncHandler(async (req, res) => {
  const trip = await tripService.makeAi({ ctx: req.tripCtx });
  res.json({ trip: await tripDetails(trip, req.tripCtx.role) });
});

export const deleteTrip = asyncHandler(async (req, res) => {
  await tripService.remove({ ctx: req.tripCtx });
  res.status(204).end();
});
