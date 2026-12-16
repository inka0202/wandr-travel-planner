import { ApiError } from '../utils/ApiError.js';
import { planKeyOf } from '../utils/plan.js';

// Both run after verifyJWT.

export const requireVerified = (req, res, next) => {
  if (planKeyOf(req.user) === 'unverified') {
    return next(new ApiError(403, 'Email not verified', 'EMAIL_NOT_VERIFIED'));
  }
  next();
};

const DENIED = {
  user: { code: 'PARTNER_NO_RATINGS', message: 'Partner accounts cannot rate' },
};

export const requireAccountType = (type) => (req, res, next) => {
  if ((req.user.accountType ?? 'user') !== type) {
    const { code, message } = DENIED[type];
    return next(new ApiError(403, message, code));
  }
  next();
};
