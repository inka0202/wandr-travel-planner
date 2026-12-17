import { asyncHandler } from '../utils/asyncHandler.js';
import * as alertService from '../services/alertService.js';

export const setTripAlerts = asyncHandler(async (req, res) => {
  res.json({ alerts: await alertService.toggle({ ctx: req.tripCtx, enabled: req.body.enabled }) });
});
