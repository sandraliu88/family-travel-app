import {createAppRuntime} from './app.js';
import {createLogger} from './observability/logger.js';

const logger = createLogger('server');
const port = Number(process.env.PORT || 8080);

const runtime = createAppRuntime();

const server = runtime.app.listen(port, '0.0.0.0', () => {
  logger.info('server_started', {
    metadata: {
      port,
      liveGeminiConfigured: runtime.modelRouter.isLiveEnabled(),
    },
  });
});

const shutdown = async () => {
  logger.info('server_shutting_down');
  await runtime.memoryManager.flushAsyncJobs();
  runtime.db.close();
  server.close(() => process.exit(0));
};

process.once('SIGTERM', () => void shutdown());
process.once('SIGINT', () => void shutdown());
