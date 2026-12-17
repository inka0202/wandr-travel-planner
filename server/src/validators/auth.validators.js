import { body } from 'express-validator';
import { displayNameField } from './displayName.js';
import { passwordField } from './password.js';
import { organisationNameField } from './organisationName.js';

const accountFields = () => [
  body('email')
    .isEmail()
    .withMessage('Must be a valid email')
    .normalizeEmail()
    .isLength({ max: 254 })
    .withMessage('Email too long'),
  passwordField('password'),
  body('termsAccepted')
    .custom((value) => value === true)
    .withMessage('termsAccepted must be true'),
];

export const registerValidator = [...accountFields(), displayNameField()];

export const registerPartnerValidator = [...accountFields(), organisationNameField()];

// Never answered with 400 (no `validate`): a malformed address gets the normal answer.
// A valid one is normalized exactly as at login, so the lookup finds the account.
export const forgotPasswordEmail = [body('email').isEmail().bail().normalizeEmail()];

export const loginValidator = [
  body('email').isEmail().withMessage('Must be a valid email').normalizeEmail(),
  body('password').notEmpty().withMessage('Password is required'),
];
