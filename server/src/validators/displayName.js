import { body } from 'express-validator';

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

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
