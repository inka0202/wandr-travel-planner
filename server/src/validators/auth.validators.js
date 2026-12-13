import { body } from 'express-validator';
import { displayNameField } from './displayName.js';
import { passwordField } from './password.js';

export const registerValidator = [
  body('email')
    .isEmail()
    .withMessage('Must be a valid email')
    .normalizeEmail()
    .isLength({ max: 254 })
    .withMessage('Email too long'),
  passwordField('password'),
  displayNameField(),
  // TODO(contract): required again once the client sends it (spec §3); until then a missing
  // value registers with needsTerms, like MVP users.
  body('termsAccepted')
    .optional()
    .custom((value) => value === true)
    .withMessage('termsAccepted must be true'),
];

// Never answered with 400 (no `validate`): a malformed address gets the normal answer.
// A valid one is normalized exactly as at login, so the lookup finds the account.
export const forgotPasswordEmail = [body('email').isEmail().bail().normalizeEmail()];

export const loginValidator = [
  body('email').isEmail().withMessage('Must be a valid email').normalizeEmail(),
  body('password').notEmpty().withMessage('Password is required'),
];
