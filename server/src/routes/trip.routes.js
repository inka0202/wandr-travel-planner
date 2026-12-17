import { Router } from 'express';
import { verifyJWT } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { tripLimiter, inviteLimiter, aiLimiter } from '../middleware/rateLimit.js';
import { requireTripAccess } from '../middleware/requireTripAccess.js';
import { requireFeature } from '../middleware/requireAccount.js';
import {
  createTrip,
  listTrips,
  getTrip,
  updateTrip,
  deleteTrip,
  makeAiTrip,
  compareTrips,
} from '../controllers/trip.controller.js';
import { setTripAlerts } from '../controllers/alerts.controller.js';
import {
  createTripValidator,
  tripIdValidator,
  updateTripValidator,
  compareValidator,
  alertsValidator,
} from '../validators/trip.validators.js';
import {
  inviteValidator,
  memberValidator,
  roleValidator,
} from '../validators/sharing.validators.js';
import {
  inviteMember,
  changeRole,
  removeMember,
  leaveTrip,
  createLink,
  revokeLink,
} from '../controllers/sharing.controller.js';
import { getMessages } from '../controllers/chat.controller.js';
import { messagesValidator } from '../validators/chat.validators.js';
import { getAiMessages, sendAiMessage } from '../controllers/ai.controller.js';
import { aiHistoryValidator, aiSendValidator } from '../validators/ai.validators.js';
import { fileTrip } from '../controllers/folder.controller.js';
import { fileTripValidator } from '../validators/folder.validators.js';

const router = Router();

// Rate limit first (also counts bad tokens), then require authentication
router.use(tripLimiter);
router.use(verifyJWT);

router.get('/', listTrips);
router.post('/', createTripValidator, validate, createTrip);
// Before /:id, which would match 'compare'.
router.get('/compare', requireFeature('compare'), compareValidator, validate, compareTrips);
router.get('/:id', tripIdValidator, validate, requireTripAccess('view'), getTrip);
router.patch('/:id', updateTripValidator, validate, requireTripAccess('edit'), updateTrip);
router.delete('/:id', tripIdValidator, validate, requireTripAccess('delete'), deleteTrip);
router.patch(
  '/:id/folder',
  fileTripValidator,
  validate,
  requireTripAccess('fileInFolder'),
  fileTrip,
);

router.patch(
  '/:id/alerts',
  alertsValidator,
  validate,
  requireTripAccess('toggleAlerts'),
  setTripAlerts,
);

router.post(
  '/:id/members',
  inviteValidator,
  validate,
  inviteLimiter,
  requireTripAccess('share'),
  inviteMember,
);
router.patch(
  '/:id/members/:userId',
  roleValidator,
  validate,
  requireTripAccess('share'),
  changeRole,
);
router.delete(
  '/:id/members/:userId',
  memberValidator,
  validate,
  requireTripAccess('removeMember'),
  removeMember,
);
router.get(
  '/:id/messages',
  messagesValidator,
  validate,
  requireTripAccess('readChat'),
  getMessages,
);
router.post('/:id/ai', tripIdValidator, validate, requireTripAccess('makeAi'), makeAiTrip);
router.get(
  '/:id/ai/messages',
  aiHistoryValidator,
  validate,
  requireTripAccess('readAI'),
  getAiMessages,
);
router.post(
  '/:id/ai/messages',
  aiLimiter,
  aiSendValidator,
  validate,
  requireTripAccess('sendAI'),
  sendAiMessage,
);
router.post('/:id/leave', tripIdValidator, validate, requireTripAccess('leave'), leaveTrip);
router.post('/:id/link', tripIdValidator, validate, requireTripAccess('share'), createLink);
router.delete('/:id/link', tripIdValidator, validate, requireTripAccess('revokeLink'), revokeLink);

export default router;
