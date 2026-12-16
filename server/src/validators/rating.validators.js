import { body, param, query } from 'express-validator';
import { LIMITS } from '../config/plans.js';

const XID = /^[A-Za-z0-9_-]{1,64}$/;

// Stars and review length: utils/ratingInput.js (own error codes).

export const reviewsValidator = [
  query('xid').isString().matches(XID).withMessage('Invalid xid'),
  query('before').optional().isMongoId().withMessage('Invalid review id'),
];

// Odd xids are skipped, not refused: a trip may hold any xid string.
export const summaryValidator = [
  query('xids')
    .isString()
    .withMessage('xids is required')
    .bail()
    .customSanitizer((v) => [...new Set(v.split(','))])
    .custom((xids) => xids.length <= LIMITS.attractionsPerTrip)
    .withMessage(`Up to ${LIMITS.attractionsPerTrip} xids`)
    .customSanitizer((xids) => xids.filter((x) => XID.test(x))),
];

export const saveRatingValidator = [body('xid').isString().matches(XID).withMessage('Invalid xid')];

export const deleteRatingValidator = [param('xid').matches(XID).withMessage('Invalid xid')];
