import { body } from 'express-validator';
import { displayNameField } from './displayName.js';

export const registerValidator = [
  body('email')
    .isEmail()
    .withMessage('Must be a valid email')
    .normalizeEmail()
    .isLength({ max: 254 })
    .withMessage('Email too long'),
  body('password').isLength({ min: 8, max: 128 }).withMessage('Password must be 8-128 characters'),
  displayNameField(),
  // TODO(contract): required again once the client sends it (spec §3); until then a missing
  // value registers with needsTerms, like MVP users.
  body('termsAccepted')
    .optional()
    .custom((value) => value === true)
    .withMessage('termsAccepted must be true'),
];

export const loginValidator = [
  body('email').isEmail().withMessage('Must be a valid email').normalizeEmail(),
  body('password').notEmpty().withMessage('Password is required'),
];
