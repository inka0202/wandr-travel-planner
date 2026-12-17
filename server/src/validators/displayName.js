import { body } from 'express-validator';
import { CONTROL_CHARS } from './controlChars.js';

// Checked before trimming, so a trailing line break is rejected too. Empty saves no name.
export const displayNameField = () =>
  body('displayName')
    .optional({ values: 'null' })
    .isString()
    .withMessage('Display name must be text')
    .bail()
    .not()
    .matches(CONTROL_CHARS)
    .withMessage('Display name has control characters')
    .trim()
    .isLength({ max: 60 })
    .withMessage('Display name max 60 characters')
    .customSanitizer((value) => value || null);
