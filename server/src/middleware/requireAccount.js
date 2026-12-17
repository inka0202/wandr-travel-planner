import { ApiError } from '../utils/ApiError.js';
import { planKeyOf } from '../utils/plan.js';
import { PLANS } from '../config/plans.js';

// All but refusePartnerSearch run after verifyJWT.

export const requireVerified = (req, res, next) => {
  if (planKeyOf(req.user) === 'unverified') {
    return next(new ApiError(403, 'Email not verified', 'EMAIL_NOT_VERIFIED'));
  }
  next();
};

const DENIED = {
  user: { code: 'PARTNER_NO_RATINGS', message: 'Partner accounts cannot rate' },
  partner: { code: 'PARTNER_ONLY', message: 'Partner accounts only' },
};

export const requireAccountType = (type) => (req, res, next) => {
  if ((req.user.accountType ?? 'user') !== type) {
    const { code, message } = DENIED[type];
    return next(new ApiError(403, message, code));
  }
  next();
};

// After optionalAuth. By account type, so an unverified Partner is refused too.
export const refusePartnerSearch = (req, res, next) => {
  if (req.user?.accountType === 'partner') {
    return next(new ApiError(403, 'Partner accounts cannot search', 'PARTNER_NO_SEARCH'));
  }
  next();
};

// Plus features not tied to a trip; trip actions go through can().
export const requireFeature = (feature) => (req, res, next) => {
  if (!PLANS[planKeyOf(req.user)][feature]) {
    return next(new ApiError(403, 'Plus required', 'PLUS_REQUIRED'));
  }
  next();
};
