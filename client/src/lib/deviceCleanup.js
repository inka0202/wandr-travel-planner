import { api } from '@/api/axios';
import { clearDeviceStore } from './offlineDb';

const pushSubscription = async () => {
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    return (await registration?.pushManager?.getSubscription()) ?? null;
  } catch {
    return null;
  }
};

// Without tellServer the server drops the device after its next failed push.
export const clearDevice = async ({ tellServer = false } = {}) => {
  const subscription = await pushSubscription();
  if (subscription) {
    if (tellServer) {
      await api
        .delete('/push/subscriptions', { data: { endpoint: subscription.endpoint } })
        .catch(() => {});
    }
    await subscription.unsubscribe().catch(() => {});
  }
  await clearDeviceStore();
};
