// No `@/` imports and no JSX: `node --test` and the service worker load this file directly.

// Same origin as the app in dev and preview.
export const NAVIGATION_DENYLIST = [/^\/api(\/|$)/, /^\/socket\.io(\/|$)/];

export const isAppNavigation = (pathname) => !NAVIGATION_DENYLIST.some((re) => re.test(pathname));

// Only for the account logged in on this device.
export const notificationFor = (payload, session) => {
  if (!payload?.userId || !payload.tripId || payload.userId !== session?.userId) return null;
  return {
    title: payload.title,
    options: {
      body: payload.body,
      tag: `trip:${payload.tripId}`,
      data: { url: `/trips/${payload.tripId}` },
    },
  };
};
