import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { env } from '../config/env.js';
import * as pushService from '../services/pushService.js';

// An uncompressed P-256 public key, base64url without padding.
const VAPID_KEY_RE = /^[A-Za-z0-9_-]{87}$/;

export const getKey = asyncHandler(async (_req, res) => {
  const key = env.VAPID_PUBLIC_KEY;
  if (!key || !VAPID_KEY_RE.test(key)) {
    throw new ApiError(503, 'Push is not configured', 'PUSH_UNAVAILABLE');
  }
  res.json({ key });
});

export const subscribe = asyncHandler(async (req, res) => {
  const { endpoint, keys } = req.body;
  await pushService.subscribe(req.user._id, { endpoint, p256dh: keys.p256dh, auth: keys.auth });
  res.status(201).json({});
});

export const unsubscribe = asyncHandler(async (req, res) => {
  await pushService.unsubscribe(req.user._id, req.body.endpoint);
  res.json({});
});
