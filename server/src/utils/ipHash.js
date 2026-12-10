import crypto from 'node:crypto';
import { env } from '../config/env.js';

export const hashIp = (ip) =>
  crypto.createHmac('sha256', env.SEARCH_IP_HASH_KEY).update(String(ip)).digest('base64url');
