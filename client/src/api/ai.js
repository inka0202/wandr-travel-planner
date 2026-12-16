import { api } from './axios';

export const getAiMessages = async (tripId, { before, after } = {}) => {
  const { data } = await api.get(`/trips/${tripId}/ai/messages`, { params: { before, after } });
  return data;
};

export const sendAiMessage = async (tripId, { text, clientId, forecast }, { timeout }) => {
  const { data } = await api.post(
    `/trips/${tripId}/ai/messages`,
    { text, clientId, forecast },
    { timeout },
  );
  return data;
};
