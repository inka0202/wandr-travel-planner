import { api } from '@/api/axios';

export const updateAccount = async (fields) => (await api.patch('/account', fields)).data.user;

export const changePassword = async (currentPassword, newPassword) =>
  (await api.post('/account/password', { currentPassword, newPassword })).data.token;

export const deleteAccount = (password) => api.delete('/account', { data: { password } });
