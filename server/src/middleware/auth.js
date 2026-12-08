import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { authenticate } from '../utils/authenticate.js';

const bearerToken = (req) => {
  const header = req.headers.authorization;
  return header?.startsWith('Bearer ') ? header.slice(7) : undefined;
};

export const verifyJWT = asyncHandler(async (req, res, next) => {
  req.user = await authenticate(bearerToken(req));
  next();
});

export const optionalAuth = async (req, res, next) => {
  const token = bearerToken(req);
  if (token) {
    try {
      req.user = await authenticate(token);
    } catch (err) {
      if (!(err instanceof ApiError && err.statusCode === 401)) return next(err);
    }
  }
  next();
};
