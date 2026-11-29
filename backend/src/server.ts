import { createApp } from './app.js';
import { env } from './config/env.js';
import { startPollingScheduler, stopPollingScheduler } from './jobs/githubPolling.job.js';
import { logger } from './utils/logger.js';

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info(`GitPulse backend listening on port ${env.PORT}`);
  startPollingScheduler();
});

function shutdown() {
  logger.info('Shutting down GitPulse backend...');
  stopPollingScheduler();
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
