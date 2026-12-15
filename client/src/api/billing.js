import { api } from './axios';

export const getPlans = async () => (await api.get('/plans')).data;

export const startCheckout = async ({ interval, next }) =>
  (await api.post('/billing/checkout', { interval, next })).data;

export const syncCheckout = async (sessionId) =>
  (await api.post('/billing/sync', { sessionId })).data.plan;

export const openPortal = async () => (await api.post('/billing/portal')).data.url;
