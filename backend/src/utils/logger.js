import pino from 'pino';

let loggerInstance = null;

export function getLogger() {
  if (!loggerInstance) {
    const level = process.env.LOG_LEVEL || 'info';
    loggerInstance = pino({
      level,
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers["x-api-key"]',
          '*.GITHUB_TOKEN',
          '*.SUPABASE_SERVICE_ROLE_KEY',
          '*.LLM_API_KEY',
          '*.password',
          '*.token',
        ],
        censor: '[REDACTED]',
      },
      base: {
        service: 'retinal-screening-backend',
      },
      timestamp: pino.stdTimeFunctions.isoTime,
    });
  }
  return loggerInstance;
}
