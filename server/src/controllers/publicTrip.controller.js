import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { loadTripByShareToken } from '../access/tripAccess.js';
import { assertCan } from '../access/can.js';
import * as tripService from '../services/tripService.js';
import { tripDetails } from '../services/tripView.js';

// What link visitors see and exactly what "Save a copy" copies: no notes or members.
const publicView = (trip) => ({
  title: trip.title,
  startDate: trip.startDate,
  endDate: trip.endDate,
  destination: {
    name: trip.destination.name,
    country: trip.destination.country,
    latitude: trip.destination.latitude,
    longitude: trip.destination.longitude,
    timezone: trip.destination.timezone,
  },
  savedAttractions: trip.savedAttractions.map(
    ({ xid, name, latitude, longitude, kind, address }) => ({
      xid,
      name,
      latitude,
      longitude,
      kind,
      address,
    }),
  ),
});

export const getPublicTrip = asyncHandler(async (req, res) => {
  const ctx = await loadTripByShareToken({ token: req.params.token, user: req.user ?? null });
  if (!ctx.trip) throw new ApiError(404, 'Trip not found', 'TRIP_NOT_FOUND');
  res.json({ trip: publicView(ctx.trip) });
});

export const copyPublicTrip = asyncHandler(async (req, res) => {
  const ctx = await loadTripByShareToken({ token: req.params.token, user: req.user });
  await assertCan(ctx, 'copy');
  const trip = await tripService.create({
    user: req.user,
    fields: publicView(ctx.trip),
    origin: 'copy',
    copiedFrom: ctx.trip._id,
  });
  res.status(201).json({ trip: await tripDetails(trip, 'owner') });
});
