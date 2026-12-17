import { query } from 'express-validator';
import { CONTROL_CHARS } from './controlChars.js';
import { checkReportPeriod } from '../utils/report.js';
import { yesterday } from '../services/reportService.js';
import { rule } from './rule.js';

const LABEL_MAX = 100;

export const FORMATS = ['json', 'csv', 'pdf'];

// Labels from the Partner's geocoding pick; only echoed into their own export.
const label = (field, { optional = false } = {}) => {
  const chain = query(field);
  return (optional ? chain.optional() : chain)
    .isString()
    .bail()
    .not()
    .matches(CONTROL_CHARS)
    .withMessage(`${field} has control characters`)
    .trim()
    .isLength({ min: 1, max: LABEL_MAX })
    .withMessage(`${field} 1–${LABEL_MAX} characters`);
};

const isoDay = (field) =>
  query(field)
    .isISO8601({ strict: true, strictSeparator: true })
    .withMessage(`${field} must be a valid date (YYYY-MM-DD)`)
    .bail()
    .matches(/^\d{4}-\d{2}-\d{2}$/)
    .withMessage(`${field} must be a valid date (YYYY-MM-DD)`);

export const reportValidator = [
  query('place')
    .matches(/^\d{1,12}$/)
    .withMessage('Invalid place'),
  label('name'),
  label('region', { optional: true }),
  label('country', { optional: true }),
  isoDay('from'),
  isoDay('to')
    .bail()
    .custom(rule((to, { req }) => checkReportPeriod(req.query.from, to, yesterday()))),
  query('format').optional().isIn(FORMATS).withMessage('Invalid format'),
];
