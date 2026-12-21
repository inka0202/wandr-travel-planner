import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import morgan from 'morgan';
import { logPath } from './utils/logPath.js';

import { env } from './config/env.js';
import routes from './routes/index.js';
import { webhook as stripeWebhook } from './controllers/billing.controller.js';
import { notFound } from './middleware/notFound.js';
import { createErrorHandler } from './middleware/errorHandler.js';

const app = express();
app.set('trust proxy', 1); // Render sits behind a reverse proxy
app.use(helmet());
app.use(
  cors({
    origin: env.CLIENT_ORIGINS, // exact-match list, NEVER '*' (rejected at startup)
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    // Report downloads carry their file name.
    exposedHeaders: ['Content-Disposition'],
  }),
);
// Before express.json(): the signature check needs the raw body.
app.post(
  '/api/billing/webhook',
  express.raw({ type: 'application/json', limit: '512kb' }),
  stripeWebhook,
);
// Up to 500 forecasts from the alert job; the parser below skips a parsed body.
app.use('/api/jobs', express.json({ limit: '512kb' }));
app.use(express.json({ limit: '100kb' }));
// Production: no IP, user agent, referrer or query string.
morgan.token('path', (req) => logPath(req.originalUrl));
app.use(morgan(env.NODE_ENV === 'production' ? ':method :path :status :response-time ms' : 'dev'));

app.get('/health', (req, res) => {
  res.json({ status: 'ok', uptime: process.uptime(), timestamp: new Date().toISOString() });
});

app.use('/api', routes);
app.use(notFound);
app.use(createErrorHandler({ isDevelopment: env.IS_DEVELOPMENT })); // MUST be last

export default app;
