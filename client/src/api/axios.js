import axios from 'axios';
import { TOKEN_KEY } from '@/lib/constants';
import { isPlanChange } from '@/lib/billing';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem(TOKEN_KEY);
      window.dispatchEvent(new CustomEvent('auth:expired'));
    }
    if (isPlanChange(err)) window.dispatchEvent(new CustomEvent('plan:changed'));
    return Promise.reject(err);
  },
);
