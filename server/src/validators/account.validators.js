import { body } from 'express-validator';
import { passwordField } from './password.js';
import { displayNameField } from './displayName.js';
import { organisationNameField } from './organisationName.js';

export const changePasswordValidator = [
  body('currentPassword')
    .isString()
    .withMessage('Current password must be text')
    .bail()
    .notEmpty()
    .withMessage('Current password is required'),
  passwordField('newPassword'),
];

const FIELDS = ['displayName', 'organisationName', 'termsAccepted'];

// At least one of them; other fields are ignored by the controller's pick.
// `displayName: null` counts as present: it clears the name.
export const updateAccountValidator = [
  body()
    .custom(
      (value) =>
        value !== null &&
        typeof value === 'object' &&
        FIELDS.some((field) => Object.hasOwn(value, field)),
    )
    .withMessage('Nothing to update')
    .bail(),
  displayNameField(),
  organisationNameField({ optional: true })
    .bail()
    .custom((value, { req }) => req.user.accountType === 'partner')
    .withMessage('Only Partners have an organisation name'),
  // Only the boolean true: the terms can't be withdrawn here.
  body('termsAccepted')
    .optional()
    .custom((value) => value === true)
    .withMessage('termsAccepted must be true'),
];

// Only checked against the stored hash, so no length rule: any wrong value is WRONG_PASSWORD.
export const deleteAccountValidator = [
  body('password')
    .isString()
    .withMessage('Password must be text')
    .bail()
    .notEmpty()
    .withMessage('Password is required'),
];
