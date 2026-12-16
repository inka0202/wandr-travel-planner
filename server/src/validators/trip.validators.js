import { body, param } from 'express-validator';
import { checkStartDate, checkEndDate } from '../utils/tripDates.js';
import { rule } from './rule.js';
import { isValidTimeZone } from '../utils/timezone.js';
import { LIMITS } from '../config/plans.js';

const MAX_ATTRACTIONS = LIMITS.attractionsPerTrip;

const uniqueXids = (list) =>
  new Set(list.map((a) => (typeof a?.xid === 'string' ? a.xid.trim() : a?.xid))).size ===
  list.length;

const startDateFormat = () =>
  body('startDate')
    .isISO8601({ strict: true, strictSeparator: true })
    .withMessage('startDate must be a valid date (YYYY-MM-DD)');

// Shared by create and edit: end date, notes and the saved attractions.
const tripContent = [
  body('endDate')
    .isISO8601({ strict: true, strictSeparator: true })
    .withMessage('endDate must be a valid date (YYYY-MM-DD)')
    .bail()
    .custom(rule((value, { req }) => checkEndDate(req.body.startDate, value))),

  body('notes')
    .optional()
    .isString()
    .trim()
    .isLength({ max: LIMITS.tripNotesMaxChars })
    .withMessage('Notes too long'),

  body('savedAttractions.*').isObject().withMessage('Each saved attraction must be an object'),
  body('savedAttractions.*.xid')
    .isString()
    .trim()
    .notEmpty()
    .withMessage('Attraction xid is required')
    .isLength({ max: 64 })
    .withMessage('Attraction xid too long'),
  body('savedAttractions.*.name')
    .isString()
    .trim()
    .notEmpty()
    .withMessage('Attraction name is required')
    .isLength({ max: 200 })
    .withMessage('Attraction name too long'),
  body('savedAttractions.*.latitude')
    .isFloat({ min: -90, max: 90 })
    .withMessage('Invalid attraction latitude'),
  body('savedAttractions.*.longitude')
    .isFloat({ min: -180, max: 180 })
    .withMessage('Invalid attraction longitude'),
  body('savedAttractions.*.kind')
    .optional()
    .isString()
    .trim()
    .isLength({ max: 60 })
    .withMessage('Attraction kind too long'),
  body('savedAttractions.*.address')
    .optional()
    .isString()
    .trim()
    .isLength({ max: 300 })
    .withMessage('Attraction address too long'),
];

export const createTripValidator = [
  body('destination.name')
    .isString()
    .trim()
    .notEmpty()
    .withMessage('Destination name is required')
    .isLength({ max: 100 })
    .withMessage('Destination name too long'),
  body('destination.country')
    .optional()
    .isString()
    .trim()
    .isLength({ max: 80 })
    .withMessage('Country too long'),
  body('destination.latitude').isFloat({ min: -90, max: 90 }).withMessage('Invalid latitude'),
  body('destination.placeId')
    .optional()
    .matches(/^\d{1,12}$/)
    .withMessage('Invalid placeId'),
  body('destination.timezone').optional().custom(isValidTimeZone).withMessage('Invalid timezone'),
  body('destination.longitude').isFloat({ min: -180, max: 180 }).withMessage('Invalid longitude'),

  startDateFormat()
    .bail()
    .custom(rule((value) => checkStartDate(value))),
  body('savedAttractions')
    .optional()
    .isArray({ max: MAX_ATTRACTIONS })
    .withMessage(`Maximum ${MAX_ATTRACTIONS} attractions per trip`)
    .bail()
    .custom(uniqueXids)
    .withMessage('Each attraction can be in a trip only once'),
  // Copies are made only by the link route.
  body('origin').optional().isIn(['manual', 'ai']).withMessage('Invalid origin'),
  ...tripContent,
];

export const tripIdValidator = [param('id').isMongoId().withMessage('Invalid trip id')];

// The whole editable state. The start-date rule is checked by tripService,
// only when the start date changes.
export const updateTripValidator = [
  ...tripIdValidator,
  body('version').isInt({ min: 0 }).withMessage('version is required'),
  body('title')
    .isString()
    .trim()
    .notEmpty()
    .withMessage('Title is required')
    .isLength({ max: LIMITS.tripTitleMaxChars })
    .withMessage('Title too long'),
  startDateFormat(),
  body('savedAttractions')
    .isArray({ max: MAX_ATTRACTIONS })
    .withMessage(`Maximum ${MAX_ATTRACTIONS} attractions per trip`)
    .bail()
    .custom(uniqueXids)
    .withMessage('Each attraction can be in a trip only once'),
  ...tripContent,
];
