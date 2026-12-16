export const createBurst = ({ limit, windowMs, pruneAbove }) => {
  const hits = new Map();

  const prune = (now) => {
    for (const [key, times] of hits) {
      if (!times.some((at) => now - at < windowMs)) hits.delete(key);
    }
  };

  return (key, now = Date.now()) => {
    if (hits.size > pruneAbove) prune(now);
    const recent = (hits.get(key) ?? []).filter((at) => now - at < windowMs);
    const allowed = recent.length < limit;
    if (allowed) recent.push(now);
    hits.set(key, recent);
    return allowed;
  };
};
