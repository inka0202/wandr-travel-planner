import { param, query } from 'express-validator';

export const messagesValidator = [
  param('id').isMongoId().withMessage('Invalid trip id'),
  query('before').optional().isMongoId().withMessage('Invalid message id'),
  query('after').optional().isMongoId().withMessage('Invalid message id'),
  query('after')
    .custom((after, { req }) => !(after && req.query.before))
    .withMessage('Use before or after, not both'),
];
