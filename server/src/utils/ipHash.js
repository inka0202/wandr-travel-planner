import crypto from 'node:crypto';
import { env } from '../config/env.js';

export const keyedHash = (value) =>
  crypto.createHmac('sha256', env.SEARCH_IP_HASH_KEY).update(String(value)).digest('base64url');

export const hashIp = keyedHash;
