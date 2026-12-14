import crypto from 'node:crypto';
import AuthToken from '../models/AuthToken.js';

const hashOf = (token) => crypto.createHash('sha256').update(token).digest('hex');

export const issue = async (userId, purpose, ttlMs) => {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashOf(token);
  await AuthToken.create({
    user: userId,
    purpose,
    tokenHash,
    expiresAt: new Date(Date.now() + ttlMs),
  });
  return { token, tokenHash };
};

// Only after the new email was accepted, so a failed send leaves the older links working.
export const revokeOthers = (userId, purpose, keepHash) =>
  AuthToken.deleteMany({ user: userId, purpose, tokenHash: { $ne: keepHash } });

export const discard = (tokenHash) => AuthToken.deleteOne({ tokenHash });

export const revokeAll = (userId, purpose) => AuthToken.deleteMany({ user: userId, purpose });

// Single use even under parallel requests: only one findOneAndDelete gets the record.
export const consume = (token, purpose) => {
  if (typeof token !== 'string' || !token) return null;
  return AuthToken.findOneAndDelete({
    tokenHash: hashOf(token),
    purpose,
    expiresAt: { $gt: new Date() },
  }).lean();
};

// Account deletion: every verify and reset token of the user.
export const revokeAllForUser = (userId) => AuthToken.deleteMany({ user: userId });
