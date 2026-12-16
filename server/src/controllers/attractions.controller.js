import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { parseCoord } from '../utils/parseCoord.js';
import { countSearch, searchesToday } from '../services/searchCounter.js';
import { nearby } from '../services/attractionsLookup.js';
import { summaries } from '../services/ratingService.js';
import { LIMITS } from '../config/plans.js';

export const attractions = asyncHandler(async (req, res) => {
  const lat = parseCoord(req.query.lat, 'lat', -90, 90);
  const lng = parseCoord(req.query.lng, 'lng', -180, 180);
  const radius = Number(req.query.radius ?? LIMITS.attractionRadiiMeters[0]);
  const { start, end, place } = req.query;

  const search = await countSearch({ user: req.user, ip: req.ip, lat, lng, place, start, end });

  let results;
  try {
    results = await nearby({ latitude: lat, longitude: lng, radius });
  } catch (err) {
    // Refused before any provider call: the user got nothing for it.
    if (err instanceof ApiError && err.code === 'OPENTRIPMAP_BUDGET_EXHAUSTED') {
      await search.refund();
    }
    throw err;
  }

  // After the cache, so cached lists never hold ratings.
  const ratings = await summaries(
    results.map((a) => a.xid),
    req.user,
  );
  const withRatings = results.map((a) => ({ ...a, rating: ratings.get(a.xid) ?? null }));

  if (!req.user) return res.json({ attractions: withRatings });
  res.json({ attractions: withRatings, usage: { searchesToday: await searchesToday(req.user) } });
});
