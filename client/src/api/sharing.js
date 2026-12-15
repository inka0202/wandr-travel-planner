import { api } from './axios';

export const inviteMember = async (tripId, { email, role }) =>
  (await api.post(`/trips/${tripId}/members`, { email, role })).data;

export const changeRole = async (tripId, userId, role) =>
  (await api.patch(`/trips/${tripId}/members/${userId}`, { role })).data.member;

export const removeMember = async (tripId, userId) => {
  await api.delete(`/trips/${tripId}/members/${userId}`);
};

export const leaveTrip = async (tripId) => {
  await api.post(`/trips/${tripId}/leave`);
};

export const createLink = async (tripId) => (await api.post(`/trips/${tripId}/link`)).data.link;

export const revokeLink = async (tripId) => {
  await api.delete(`/trips/${tripId}/link`);
};

const publicPath = (token) => `/public/trips/${encodeURIComponent(token)}`;

export const getSharedTrip = async (token) => (await api.get(publicPath(token))).data.trip;

export const copySharedTrip = async (token) =>
  (await api.post(`${publicPath(token)}/copy`)).data.trip;
