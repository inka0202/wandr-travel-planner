import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { callProvider } from '../services/quotaService.js';
import { geocodeCity } from '../services/openMeteoService.js';
import { LIMITS } from '../config/plans.js';

const HOUR = 60 * 60 * 1000;

export const geocode = asyncHandler(async (req, res) => {
  const q = (req.query.q || '').toString().trim().replace(/\s+/g, ' ');
  if (!q) throw new ApiError(400, 'Query "q" is required', 'MISSING_QUERY');
  if (q.length > 100) throw new ApiError(400, 'Query too long', 'QUERY_TOO_LONG');

  const results = await callProvider({
    budget: 'geocode',
    cacheKey: `geo:${q.toLowerCase()}`,
    ttlMs: LIMITS.geocodeCacheTtlHours * HOUR,
    notFound: { code: 'GEOCODE_NO_RESULTS', ttlMs: LIMITS.geocodeNotFoundTtlHours * HOUR },
    fetch: () => geocodeCity(q),
  });

  res.json({ results });
});
