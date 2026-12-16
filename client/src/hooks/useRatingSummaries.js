import { useFetch } from '@/hooks/useFetch';
import { getSummaries } from '@/api/ratings';

// Map(xid → summary) once loaded, undefined while loading, null if it failed.
export function useRatingSummaries(xids, { skip = false } = {}) {
  const key = [...new Set(xids)].sort().join(',');
  const { data, error } = useFetch(() => getSummaries(key.split(',')), [key], {
    skip: skip || !key,
  });
  if (!key) return new Map();
  if (error) return null;
  return data ?? undefined;
}
