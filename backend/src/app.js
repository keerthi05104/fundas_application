import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { getEnv } from './config/env.js';
import { buildOpenApiSpec } from './docs/openapi.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { createApiRateLimiter } from './middleware/rate-limiter.js';
import aiAnalysisRouter from './modules/ai-analysis/ai-analysis.routes.js';
import assistantRouter from './modules/assistant/assistant.routes.js';
import imagesRouter from './modules/images/images.routes.js';
import patientsRouter from './modules/patients/patients.routes.js';
import predictionsRouter from './modules/predictions/predictions.routes.js';
import profilesRouter from './modules/profiles/profiles.routes.js';
import ragRouter from './modules/rag/rag.routes.js';
import reportsRouter from './modules/reports/reports.routes.js';
import researchRouter from './modules/research/research.routes.js';
import reviewsRouter from './modules/reviews/reviews.routes.js';
import screeningsRouter from './modules/screenings/screenings.routes.js';
import systemRouter from './modules/system/system.routes.js';
import { getLogger } from './utils/logger.js';

export function createApp() {
  const env = getEnv();
  const logger = getLogger();
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  const allowedOrigins = env.FRONTEND_URL.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin)) return callback(null, true);
        return callback(new Error(`CORS origin blocked: ${origin}`));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  if (env.NODE_ENV !== 'test') {
    app.use(pinoHttp({ logger }));
  }

  // OpenAPI / Swagger UI
  const openApiSpec = buildOpenApiSpec();
  app.get('/api/docs.json', (_req, res) => res.json(openApiSpec));
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  // API v1 routes with rate limiting
  const v1 = express.Router();
  v1.use(createApiRateLimiter());

  v1.use('/', systemRouter);
  v1.use('/profile', profilesRouter);
  v1.use('/patients', patientsRouter);
  v1.use('/images', imagesRouter);
  v1.use('/screenings', screeningsRouter);
  v1.use('/predictions', predictionsRouter);
  v1.use('/ai-analysis', aiAnalysisRouter);
  v1.use('/assistant', assistantRouter);
  v1.use('/rag', ragRouter);
  v1.use('/reviews', reviewsRouter);
  v1.use('/reports', reportsRouter);
  v1.use('/research', researchRouter);

  app.use('/api/v1', v1);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
