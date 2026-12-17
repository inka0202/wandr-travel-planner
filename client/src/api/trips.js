import { api } from './axios';

export const listTrips = async () => {
  const { data } = await api.get('/trips');
  return data.trips;
};

export const getTrip = async (id) => {
  const { data } = await api.get(`/trips/${id}`);
  return {
    trip: data.trip,
    access: data.access,
    chat: data.chat,
    ai: data.ai,
    alerts: data.alerts,
  };
};

export const createTrip = async (payload) => {
  const { data } = await api.post('/trips', payload);
  return data.trip;
};

export const updateTrip = async (id, payload) => {
  const { data } = await api.patch(`/trips/${id}`, payload);
  return data.trip;
};

export const deleteTrip = async (id) => {
  await api.delete(`/trips/${id}`);
};

export const makeAiTrip = async (id) => {
  const { data } = await api.post(`/trips/${id}/ai`);
  return data.trip;
};

export const setTripAlerts = async (id, enabled) => {
  const { data } = await api.patch(`/trips/${id}/alerts`, { enabled });
  return data.alerts;
};

export const compareTrips = async (ids) => {
  const { data } = await api.get('/trips/compare', { params: { ids: ids.join(',') } });
  return data.trips;
};
