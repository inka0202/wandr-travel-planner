import { body } from 'express-validator';
import { CONTROL_CHARS } from './controlChars.js';
import { LIMITS } from '../config/plans.js';

// Never clearable: null and empty fail either way.
export const organisationNameField = ({ optional = false } = {}) => {
  const chain = body('organisationName');
  return (optional ? chain.optional() : chain)
    .isString()
    .withMessage('Organisation name must be text')
    .bail()
    .not()
    .matches(CONTROL_CHARS)
    .withMessage('Organisation name has control characters')
    .trim()
    .isLength({ min: LIMITS.organisationNameMinChars, max: LIMITS.organisationNameMaxChars })
    .withMessage(
      `Organisation name ${LIMITS.organisationNameMinChars}–${LIMITS.organisationNameMaxChars} characters`,
    );
};
