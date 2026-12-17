import { body } from 'express-validator';
import { LIMITS } from '../config/plans.js';

// Each forecast's days are checked by the alert job, which skips a bad one.
export const forecastsValidator = [
  body('forecasts')
    .isArray({ max: LIMITS.alerts.maxLocations })
    .withMessage('forecasts must be a list'),
  body('forecasts.*.key').isString().isLength({ min: 1, max: 100 }).withMessage('Invalid key'),
  body('forecasts.*.daily').isArray().withMessage('Invalid daily'),
];
