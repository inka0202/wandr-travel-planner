import { body } from 'express-validator';
import { passwordField } from './password.js';

export const changePasswordValidator = [
  body('currentPassword')
    .isString()
    .withMessage('Current password must be text')
    .bail()
    .notEmpty()
    .withMessage('Current password is required'),
  passwordField('newPassword'),
];
