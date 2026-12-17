import { useCallback, useEffect, useState } from 'react';
import { getPushKey, saveSubscription } from '@/api/push';
import { useInstall } from '@/hooks/useInstall';
import { keyBytes, pushState } from '@/lib/alerts';

const registration = async () => {
  try {
    return (await navigator.serviceWorker?.getRegistration()) ?? null;
  } catch {
    return null;
  }
};

const readDevice = async () => {
  const reg = await registration();
  const supported = Boolean(reg?.pushManager) && typeof Notification !== 'undefined';
  if (!supported) return { supported, permission: 'default', subscribed: false };
  const subscription = await reg.pushManager.getSubscription().catch(() => null);
  return { supported, permission: Notification.permission, subscribed: Boolean(subscription) };
};

// `connect` never throws: alerts work without push.
export function usePushDevice() {
  const { mode } = useInstall();
  const [device, setDevice] = useState(null);

  const refresh = useCallback(async () => setDevice(await readDevice()), []);
  useEffect(() => {
    refresh();
    // Permission may change in the browser's settings while the page is open.
    const onVisible = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  const connect = useCallback(async () => {
    try {
      const reg = await registration();
      if (!reg?.pushManager || typeof Notification === 'undefined') return;
      const permission =
        Notification.permission === 'default'
          ? await Notification.requestPermission()
          : Notification.permission;
      if (permission !== 'granted') return;
      const subscription =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes(await getPushKey()),
        }));
      // Sent every time: the server deletes devices once no trip has alerts on.
      await saveSubscription(subscription);
    } catch {
      // No push on this device; alerts go by email.
    } finally {
      await refresh();
    }
  }, [refresh]);

  const state = device ? pushState({ ...device, installMode: mode }) : null;
  return { state, connect };
}
