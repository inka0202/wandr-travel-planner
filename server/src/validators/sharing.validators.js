import { body, param } from 'express-validator';
import { tripIdValidator } from './trip.validators.js';

const ROLES = ['editor', 'viewer'];

const roleField = () => body('role').isIn(ROLES).withMessage('role must be editor or viewer');

// Normalized as at registration and login, or the lookup misses the account.
export const inviteValidator = [
  ...tripIdValidator,
  body('email')
    .isString()
    .trim()
    .isEmail()
    .withMessage('Must be a valid email')
    .bail()
    .normalizeEmail()
    .isLength({ max: 254 })
    .withMessage('Email too long'),
  roleField(),
];

export const memberValidator = [
  ...tripIdValidator,
  param('userId').isMongoId().withMessage('Invalid user id'),
];

export const roleValidator = [...memberValidator, roleField()];
