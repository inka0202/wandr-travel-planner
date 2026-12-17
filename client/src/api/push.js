import { api } from './axios';

export const getPushKey = async () => {
  const { data } = await api.get('/push/key');
  return data.key;
};

export const saveSubscription = async (subscription) => {
  const { endpoint, keys } = subscription.toJSON();
  await api.post('/push/subscriptions', { endpoint, keys });
};
