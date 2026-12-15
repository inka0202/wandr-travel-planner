import { body } from 'express-validator';

export const checkoutValidator = [
  body('interval').isIn(['month', 'year']).withMessage('interval must be month or year'),
  // safePath checks the value; only its length here.
  body('next')
    .optional()
    .isString()
    .withMessage('next must be text')
    .bail()
    .isLength({ max: 2000 })
    .withMessage('next is too long'),
];

export const syncValidator = [
  body('sessionId')
    .isString()
    .withMessage('sessionId must be text')
    .bail()
    .matches(/^cs_(test|live)_[A-Za-z0-9]{1,250}$/)
    .withMessage('sessionId is not a Checkout session'),
];
