import { body, param, query } from 'express-validator';
import { LIMITS } from '../config/plans.js';
import { checkForecast } from '../utils/aiForecast.js';
import { rule } from './rule.js';

export const aiHistoryValidator = [
  param('id').isMongoId().withMessage('Invalid trip id'),
  query('before').optional().isMongoId().withMessage('Invalid message id'),
  query('after').optional().isMongoId().withMessage('Invalid message id'),
  query('after')
    .custom((after, { req }) => !(after && req.query.before))
    .withMessage('Use before or after, not both'),
];

export const aiSendValidator = [
  param('id').isMongoId().withMessage('Invalid trip id'),
  body('text')
    .isString()
    .withMessage('Text is required')
    .bail()
    .trim()
    .isLength({ min: 1, max: LIMITS.aiMessageMaxChars })
    .withMessage(`Text must be 1-${LIMITS.aiMessageMaxChars} characters`),
  body('clientId').isUUID().withMessage('Invalid clientId'),
  body('forecast').custom(rule((value) => checkForecast(value))),
];
