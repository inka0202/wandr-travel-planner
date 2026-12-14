import { query } from 'express-validator';
import { LIMITS } from '../config/plans.js';
import { checkEndDate, checkStartDate } from '../utils/tripDates.js';
import { rule } from './rule.js';

const isoDate = (field) =>
  query(field)
    .optional()
    .isISO8601({ strict: true, strictSeparator: true })
    .withMessage(`${field} must be a valid date (YYYY-MM-DD)`)
    .bail();

// Coordinates are checked in the controller (parseCoord, code INVALID_COORD).
export const attractionsValidator = [
  query('end')
    .custom((end, { req }) => (end === undefined) === (req.query.start === undefined))
    .withMessage('start and end go together'),
  isoDate('start').custom(rule((start) => checkStartDate(start, new Date(), { allowPast: true }))),
  isoDate('end').custom(rule((end, { req }) => checkEndDate(req.query.start, end))),
  query('place')
    .optional()
    .matches(/^\d{1,12}$/)
    .withMessage('Invalid place'),
  query('radius')
    .optional()
    .isIn(LIMITS.attractionRadiiMeters.map(String))
    .withMessage('Invalid radius'),
];
