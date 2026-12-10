import { Router } from 'express';
import { verifyJWT } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { tripLimiter } from '../middleware/rateLimit.js';
import { requireTripAccess } from '../middleware/requireTripAccess.js';
import {
  createTrip,
  listTrips,
  getTrip,
  updateTrip,
  deleteTrip,
} from '../controllers/trip.controller.js';
import {
  createTripValidator,
  tripIdValidator,
  updateTripValidator,
} from '../validators/trip.validators.js';

const router = Router();

// Rate limit first (also counts bad tokens), then require authentication
router.use(tripLimiter);
router.use(verifyJWT);

router.get('/', listTrips);
router.post('/', createTripValidator, validate, createTrip);
router.get('/:id', tripIdValidator, validate, requireTripAccess('view'), getTrip);
router.patch('/:id', updateTripValidator, validate, requireTripAccess('edit'), updateTrip);
router.delete('/:id', tripIdValidator, validate, requireTripAccess('delete'), deleteTrip);

export default router;
