import { body } from 'express-validator';

const BASE64URL = /^[A-Za-z0-9_-]+={0,2}$/;

const endpoint = body('endpoint')
  .isString()
  .isLength({ max: 2048 })
  .isURL({ protocols: ['https'], require_protocol: true, require_tld: true })
  .withMessage('endpoint must be an https URL');

export const subscribeValidator = [
  endpoint,
  // A P-256 public key (65 bytes) and a 16-byte secret, base64url as browsers send them.
  body('keys.p256dh')
    .isString()
    .isLength({ min: 86, max: 88 })
    .matches(BASE64URL)
    .withMessage('keys.p256dh is invalid'),
  body('keys.auth')
    .isString()
    .isLength({ min: 22, max: 24 })
    .matches(BASE64URL)
    .withMessage('keys.auth is invalid'),
];

export const unsubscribeValidator = [endpoint];
