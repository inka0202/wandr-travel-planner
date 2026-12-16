import { callProvider } from './quotaService.js';
import { getAttractionsNearby } from './openTripMapService.js';
import { LIMITS } from '../config/plans.js';

// Shared with the search route, so a saved trip's destination is usually a cache hit.
export const nearby = ({ latitude, longitude, radius = LIMITS.attractionRadiiMeters[0] }) =>
  callProvider({
    budget: 'opentripmap',
    cacheKey: `otm:${latitude.toFixed(2)},${longitude.toFixed(2)}:${radius}`,
    ttlMs: LIMITS.attractionsCacheTtlHours * 60 * 60 * 1000,
    fetch: () => getAttractionsNearby({ latitude, longitude, radius }),
  });
