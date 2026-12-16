import { body, param } from 'express-validator';

// Name rules: utils/folderName.js (own error codes).

export const folderIdValidator = [param('id').isMongoId().withMessage('Invalid folder id')];

export const fileTripValidator = [
  param('id').isMongoId().withMessage('Invalid trip id'),
  body('folderId')
    .custom((v) => v === null || (typeof v === 'string' && /^[a-f0-9]{24}$/i.test(v)))
    .withMessage('folderId must be a folder id or null'),
];
