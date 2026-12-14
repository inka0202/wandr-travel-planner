import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { parseCoord } from '../utils/parseCoord.js';
import { callProvider } from '../services/quotaService.js';
import { countSearch, searchesToday } from '../services/searchCounter.js';
import { getAttractionsNearby } from '../services/openTripMapService.js';
import { LIMITS } from '../config/plans.js';

export const attractions = asyncHandler(async (req, res) => {
  const lat = parseCoord(req.query.lat, 'lat', -90, 90);
  const lng = parseCoord(req.query.lng, 'lng', -180, 180);
  const radius = Number(req.query.radius ?? LIMITS.attractionRadiiMeters[0]);
  const { start, end, place } = req.query;

  const search = await countSearch({ user: req.user, ip: req.ip, lat, lng, place, start, end });

  let results;
  try {
    results = await callProvider({
      budget: 'opentripmap',
      cacheKey: `otm:${lat.toFixed(2)},${lng.toFixed(2)}:${radius}`,
      ttlMs: LIMITS.attractionsCacheTtlHours * 60 * 60 * 1000,
      fetch: () => getAttractionsNearby({ latitude: lat, longitude: lng, radius }),
    });
  } catch (err) {
    // Refused before any provider call: the user got nothing for it.
    if (err instanceof ApiError && err.code === 'OPENTRIPMAP_BUDGET_EXHAUSTED') {
      await search.refund();
    }
    throw err;
  }

  if (!req.user) return res.json({ attractions: results });
  res.json({ attractions: results, usage: { searchesToday: await searchesToday(req.user) } });
});
