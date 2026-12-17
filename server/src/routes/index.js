import { Router } from 'express';
import authRoutes from './auth.routes.js';
import geocodeRoutes from './geocode.routes.js';
import attractionsRoutes from './attractions.routes.js';
import tripRoutes from './trip.routes.js';
import publicRoutes from './public.routes.js';
import accountRoutes from './account.routes.js';
import billingRoutes from './billing.routes.js';
import plansRoutes from './plans.routes.js';
import ratingsRoutes from './ratings.routes.js';
import foldersRoutes from './folders.routes.js';
import pushRoutes from './push.routes.js';
import jobsRoutes from './jobs.routes.js';
import reportsRoutes from './reports.routes.js';

// The health check is GET /health in app.js (Render health check + UptimeRobot), not under /api.
const router = Router();

router.use('/auth', authRoutes);
router.use('/geocode', geocodeRoutes);
router.use('/attractions', attractionsRoutes);
router.use('/trips', tripRoutes);
router.use('/public', publicRoutes);
router.use('/account', accountRoutes);
router.use('/billing', billingRoutes);
router.use('/plans', plansRoutes);
router.use('/ratings', ratingsRoutes);
router.use('/folders', foldersRoutes);
router.use('/push', pushRoutes);
router.use('/jobs', jobsRoutes);
router.use('/reports', reportsRoutes);

export default router;
