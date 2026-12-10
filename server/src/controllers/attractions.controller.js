import { asyncHandler } from '../utils/asyncHandler.js';
import { parseCoord } from '../utils/parseCoord.js';
import { callProvider } from '../services/quotaService.js';
import { getAttractionsNearby } from '../services/openTripMapService.js';
import { LIMITS } from '../config/plans.js';

export const attractions = asyncHandler(async (req, res) => {
  const lat = parseCoord(req.query.lat, 'lat', -90, 90);
  const lng = parseCoord(req.query.lng, 'lng', -180, 180);
  const radius = Math.min(Math.max(Number(req.query.radius) || 5000, 500), 20000);

  const results = await callProvider({
    budget: 'opentripmap',
    cacheKey: `otm:${lat.toFixed(2)},${lng.toFixed(2)}:${radius}`,
    ttlMs: LIMITS.attractionsCacheTtlHours * 60 * 60 * 1000,
    fetch: () => getAttractionsNearby({ latitude: lat, longitude: lng, radius }),
  });

  res.json({ attractions: results });
});
