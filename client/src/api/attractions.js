import { api } from './axios';
import { attractionsParams } from '@/lib/attractionsQuery';

export const getAttractions = async (search) => {
  const { data } = await api.get('/attractions', { params: attractionsParams(search) });
  return { attractions: data.attractions, usage: data.usage ?? null };
};
