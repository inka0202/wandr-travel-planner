import { body } from 'express-validator';

// The one password rule: register, reset and change password.
export const passwordField = (name) =>
  body(name)
    .isString()
    .withMessage('Password must be text')
    .bail()
    .isLength({ min: 8, max: 128 })
    .withMessage('Password must be 8-128 characters');
