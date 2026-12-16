import { api } from './axios';

export const getReviews = async (xid, before) => {
  const { data } = await api.get('/ratings', { params: { xid, ...(before && { before }) } });
  return data;
};

export const getSummaries = async (xids) => {
  const { data } = await api.get('/ratings/summary', { params: { xids: xids.join(',') } });
  return new Map(Object.entries(data.summaries));
};

export const saveRating = async ({ xid, rating, review }) => {
  const { data } = await api.post('/ratings', { xid, rating, review });
  return data;
};

export const deleteRating = async (xid) => {
  const { data } = await api.delete(`/ratings/${encodeURIComponent(xid)}`);
  return data;
};
