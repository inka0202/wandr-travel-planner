import { asyncHandler } from '../utils/asyncHandler.js';
import * as alertService from '../services/alertService.js';

export const alertLocations = asyncHandler(async (_req, res) => {
  res.json({ locations: await alertService.locations() });
});

export const alertForecasts = asyncHandler(async (req, res) => {
  const forecasts = req.body.forecasts.map(({ key, daily }) => ({ key, daily }));
  res.json(await alertService.run(forecasts));
});
