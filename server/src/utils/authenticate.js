import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import User from '../models/User.js';
import { ApiError } from './ApiError.js';
import { JWT_ALGORITHM } from './generateToken.js';

const invalidToken = () => new ApiError(401, 'Invalid or malformed token', 'INVALID_TOKEN');

//Token → user. The one place that decides whether a JWT logs someone in, used
//by verifyJWT, optionalAuth and (later) the Socket.IO handshake.

export const authenticate = async (token) => {
  if (typeof token !== 'string' || !token) {
    throw new ApiError(401, 'Authentication required', 'NO_TOKEN');
  }

  let decoded;
  try {
    decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: [JWT_ALGORITHM] });
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      throw new ApiError(401, 'Session expired, please log in again', 'TOKEN_EXPIRED');
    }
    throw invalidToken();
  }

  if (!mongoose.isValidObjectId(decoded.sub)) throw invalidToken();

  const user = await User.findById(decoded.sub);
  if (!user || user.deletingAt) {
    throw new ApiError(401, 'User no longer exists', 'USER_NOT_FOUND');
  }
  if ((decoded.tv ?? 0) !== user.tokenVersion) throw invalidToken();

  return user;
};
