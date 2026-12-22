import { createApp } from './app.js';
import { getEnv, validateEnv } from './config/env.js';
import { getLogger } from './utils/logger.js';

const logger = getLogger();

try {
  validateEnv(process.env);
} catch (err) {
  logger.fatal({ err: err.message }, 'Startup failed due to invalid environment configuration');
  process.exit(1);
}

const env = getEnv();
const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info(
    {
      port: env.PORT,
      nodeEnv: env.NODE_ENV,
      frontendUrl: env.FRONTEND_URL,
      ragEnabled: env.RAG_ENABLED,
      llmProvider: env.LLM_PROVIDER,
      llmModel: env.LLM_MODEL_NAME,
    },
    'Retinal Disease Detection & Screening Backend listening'
  );
});

function shutdown(signal) {
  logger.info({ signal }, 'Graceful shutdown initiated');
  server.close(() => {
    logger.info('HTTP server closed');
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
