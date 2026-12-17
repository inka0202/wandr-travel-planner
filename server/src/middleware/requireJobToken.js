import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { notFound } from './notFound.js';

const MIN_LENGTH = 32;
const digest = (value) => crypto.createHash('sha256').update(value).digest();

// Without a configured token, or with a wrong one, the routes look like they don't exist.
export const requireJobToken = (req, res, next) => {
  const expected = env.JOBS_TOKEN;
  const [scheme, token] = (req.get('authorization') ?? '').split(' ');
  if (!expected || expected.length < MIN_LENGTH || scheme !== 'Bearer' || !token) {
    return notFound(req, res, next);
  }
  if (!crypto.timingSafeEqual(digest(token), digest(expected))) return notFound(req, res, next);
  next();
};
