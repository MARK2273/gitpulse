import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { requestLogger } from './middleware/requestLogger.js';
import { store } from './repositories/store.js';
import { authRouter } from './routes/auth.routes.js';
import { githubRouter } from './routes/github.routes.js';
import { repositoryRouter } from './routes/repository.routes.js';
import { activityRouter } from './routes/activity.routes.js';
import { notificationRouter } from './routes/notification.routes.js';
import { monitoringRouter } from './routes/monitoring.routes.js';
import { settingsRouter } from './routes/settings.routes.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  const allowedOrigins = new Set(
    [
      env.FRONTEND_URL,
      process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
      process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
        : '',
    ].filter(Boolean),
  );

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.has(origin) || origin.endsWith('.vercel.app')) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(requestLogger);

  // Sync shared state from Supabase before handling requests, and flush writes before responding
  app.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const origJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      store
        .flush()
        .then(() => origJson(body))
        .catch(() => origJson(body));
      return res;
    }) as typeof res.json;

    if (req.path === '/api/health') {
      next();
      return;
    }

    store
      .syncFromRemote()
      .then(() => next())
      .catch(next);
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'gitpulse-backend', timestamp: new Date().toISOString() });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/github', githubRouter);
  app.use('/api/repositories', repositoryRouter);
  app.use('/api', activityRouter);
  app.use('/api/notifications', notificationRouter);
  app.use('/api', monitoringRouter);
  app.use('/api/settings', settingsRouter);

  app.use(errorHandler);

  return app;
}
