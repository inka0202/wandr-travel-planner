// No `@/` imports and no JSX: `node --test` loads this file directly.

// granted: allowed but not subscribed yet; install: iOS Safari must be installed first.
export const pushState = ({ supported, permission, subscribed, installMode }) => {
  if (installMode === 'ios') return 'install';
  if (!supported) return 'none';
  if (permission === 'denied') return 'blocked';
  if (permission === 'granted') return subscribed ? 'works' : 'granted';
  return 'ask';
};

export const switchState = (alerts) => {
  if (!alerts) return 'hidden';
  if (alerts.window === 'ended') return 'ended';
  if (!alerts.canToggle) return 'locked';
  return alerts.enabled ? 'on' : 'off';
};

// MESSAGES keys, in order.
export const alertHints = (alerts, push) => {
  const state = switchState(alerts);
  if (state === 'locked') return alerts.enabled ? ['M87'] : [];
  if (state === 'off') return ['ALERTS_HINT_OFF'];
  if (state !== 'on') return [];
  const device = { works: 'M88', install: 'M85' }[push] ?? 'M84';
  return alerts.window === 'before' ? [device, 'M89'] : [device];
};

export const needsExplainer = (push) => push === 'ask';

// pushManager.subscribe wants the VAPID key as bytes; the server sends base64url.
export const keyBytes = (base64url) => {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
};
