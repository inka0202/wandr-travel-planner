import { asyncHandler } from '../utils/asyncHandler.js';
import { loadTripAccess } from '../access/tripAccess.js';
import { assertCan } from '../access/can.js';

export const requireTripAccess = (action) =>
  asyncHandler(async (req, res, next) => {
    const ctx = await loadTripAccess({ tripId: req.params.id, user: req.user });
    await assertCan(ctx, action);
    req.tripCtx = ctx;
    next();
  });
