import { api } from './axios';

export const listFolders = async () => {
  const { data } = await api.get('/folders');
  return data.folders;
};

export const createFolder = async (name) => {
  const { data } = await api.post('/folders', { name });
  return data.folder;
};

export const renameFolder = async (id, name) => {
  const { data } = await api.patch(`/folders/${id}`, { name });
  return data.folder;
};

export const deleteFolder = async (id) => {
  await api.delete(`/folders/${id}`);
};

export const moveTrip = async (tripId, folderId) => {
  await api.patch(`/trips/${tripId}/folder`, { folderId });
};
