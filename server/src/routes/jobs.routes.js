import { Router } from 'express';
import { jobsLimiter } from '../middleware/rateLimit.js';
import { requireJobToken } from '../middleware/requireJobToken.js';
import { validate } from '../middleware/validate.js';
import { alertForecasts, alertLocations } from '../controllers/jobs.controller.js';
import { forecastsValidator } from '../validators/jobs.validators.js';

const router = Router();

router.use(jobsLimiter, requireJobToken);
router.get('/alerts/locations', alertLocations);
router.post('/alerts/forecasts', forecastsValidator, validate, alertForecasts);

export default router;
