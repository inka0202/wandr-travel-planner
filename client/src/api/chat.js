import { api } from './axios';

export const getMessages = async (tripId, { before, after } = {}) => {
  const { data } = await api.get(`/trips/${tripId}/messages`, { params: { before, after } });
  return data;
};
