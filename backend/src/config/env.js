import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

const booleanStringSchema = z
  .union([z.boolean(), z.string()])
  .transform((val) => {
    if (typeof val === 'boolean') return val;
    return val.toLowerCase() === 'true' || val === '1';
  });

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  API_TIMEOUT: z.coerce.number().int().min(1000).max(300000).default(30000),

  FRONTEND_URL: z.string().default('http://localhost:5173'),

  SUPABASE_URL: z.string().url('SUPABASE_URL must be a valid URL'),
  SUPABASE_ANON_KEY: z.string().min(20, 'SUPABASE_ANON_KEY is required'),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20, 'SUPABASE_SERVICE_ROLE_KEY is required'),

  SUPABASE_BUCKET_IMAGES: z.string().min(1).default('retinal-images'),
  SUPABASE_BUCKET_HEATMAPS: z.string().min(1).default('gradcam-heatmaps'),
  SUPABASE_BUCKET_REPORTS: z.string().min(1).default('screening-reports'),
  SIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),

  RETINAL_MODEL_API_URL: z.string().url().default('http://localhost:8000'),
  RETINAL_MODEL_API_KEY: z.string().optional().default(''),
  RETINAL_MODEL_GITHUB_REPOSITORY: z
    .string()
    .default('https://github.com/keerthi05104/Retinal-Disease-Detection-Model'),
  RETINAL_MODEL_GITHUB_REF: z.string().default('main'),
  GITHUB_TOKEN: z.string().optional().default(''),

  LLM_PROVIDER: z.enum(['ollama', 'openai_compatible']).default('ollama'),
  LLM_BASE_URL: z.string().url().default('http://localhost:11434'),
  LLM_MODEL_NAME: z.string().min(1).default('qwen2.5:3b'),
  LLM_API_KEY: z.string().optional().default(''),
  LLM_MAX_TOKENS: z.coerce.number().int().min(64).max(4096).default(900),
  LLM_TEMPERATURE: z.coerce.number().min(0).max(1.5).default(0.2),
  LLM_TIMEOUT_MS: z.coerce.number().int().min(5000).max(300000).default(90000),
  LLM_MAX_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(2),
  LLM_CONTEXT_MAX_MESSAGES: z.coerce.number().int().min(2).max(40).default(12),
  LLM_CONTEXT_MAX_CHARS: z.coerce.number().int().min(1000).max(32000).default(12000),

  RAG_ENABLED: booleanStringSchema.default(false),
  RAG_API_URL: z.string().optional().default(''),
  RAG_API_KEY: z.string().optional().default(''),
  RAG_TOP_K: z.coerce.number().int().min(1).max(20).default(4),

  DR_UNCERTAINTY_MAX_PROB_THRESHOLD: z.coerce.number().min(0).max(1).default(0.55),
  DR_UNCERTAINTY_ENTROPY_THRESHOLD: z.coerce.number().min(0).max(1).default(0.75),
  GLAUCOMA_PROBABILITY_THRESHOLD: z.coerce.number().min(0).max(1).default(0.5),
  GLAUCOMA_UNCERTAIN_BAND_LOW: z.coerce.number().min(0).max(1).default(0.4),
  GLAUCOMA_UNCERTAIN_BAND_HIGH: z.coerce.number().min(0).max(1).default(0.6),
  REFERABLE_DR_MIN_GRADE: z.coerce.number().int().min(1).max(4).default(2),
  URGENT_DR_MIN_GRADE: z.coerce.number().int().min(1).max(4).default(3),

  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(900000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(10).default(200),
  MAX_IMAGE_FILE_SIZE_BYTES: z.coerce.number().int().min(1024).default(15728640),

  // Configurable patient retention & link expiry settings (require jurisdiction-specific legal validation)
  DEFAULT_PATIENT_RETENTION_DAYS: z.coerce.number().int().min(1).max(36500).default(2555),
  MIN_PATIENT_RETENTION_DAYS: z.coerce.number().int().min(1).max(36500).default(30),
  MAX_PATIENT_RETENTION_DAYS: z.coerce.number().int().min(1).max(36500).default(36500),
  PATIENT_LINK_EXPIRY_HOURS: z.coerce.number().int().min(1).max(720).default(72),
});

export function validateEnv(sourceEnv = process.env) {
  const parsed = envSchema.safeParse(sourceEnv);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  const data = parsed.data;
  const looksLikePlaceholder = (val) =>
    /your-project-ref|your-supabase|changeme/i.test(val);
  const isSupabaseJwt = (val) =>
    /^eyJ[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)+$/.test(val);
  const isSupabasePublishableKey = (val) =>
    /^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(val);
  const isSupabaseSecretKey = (val) =>
    /^sb_secret_[A-Za-z0-9_-]{20,}$/.test(val);

  if (looksLikePlaceholder(data.SUPABASE_URL)) {
    throw new Error(
      'Invalid environment configuration: SUPABASE_URL still uses a placeholder value. Set your real Supabase project URL.'
    );
  }
  if (
    looksLikePlaceholder(data.SUPABASE_ANON_KEY) ||
    (!isSupabaseJwt(data.SUPABASE_ANON_KEY) && !isSupabasePublishableKey(data.SUPABASE_ANON_KEY))
  ) {
    throw new Error(
      'Invalid environment configuration: SUPABASE_ANON_KEY must be a valid Supabase anon JWT (eyJ...) or publishable key (sb_publishable_...).'
    );
  }
  if (
    looksLikePlaceholder(data.SUPABASE_SERVICE_ROLE_KEY) ||
    (!isSupabaseJwt(data.SUPABASE_SERVICE_ROLE_KEY) &&
      !isSupabaseSecretKey(data.SUPABASE_SERVICE_ROLE_KEY))
  ) {
    throw new Error(
      'Invalid environment configuration: SUPABASE_SERVICE_ROLE_KEY must be a valid Supabase service_role JWT (eyJ...) or Secret API key (sb_secret_...). Check Supabase Dashboard -> Project Settings -> API Keys.'
    );
  }
  if (data.RAG_ENABLED && !data.RAG_API_URL) {
    throw new Error('Invalid environment configuration: RAG_API_URL is required when RAG_ENABLED=true');
  }
  if (data.RAG_ENABLED && data.RAG_API_URL) {
    z.string().url('RAG_API_URL must be a valid URL when RAG_ENABLED=true').parse(data.RAG_API_URL);
  }
  if (data.GLAUCOMA_UNCERTAIN_BAND_LOW > data.GLAUCOMA_UNCERTAIN_BAND_HIGH) {
    throw new Error('GLAUCOMA_UNCERTAIN_BAND_LOW cannot exceed GLAUCOMA_UNCERTAIN_BAND_HIGH');
  }
  if (
    data.MIN_PATIENT_RETENTION_DAYS > data.DEFAULT_PATIENT_RETENTION_DAYS ||
    data.DEFAULT_PATIENT_RETENTION_DAYS > data.MAX_PATIENT_RETENTION_DAYS
  ) {
    throw new Error(
      'Patient retention bounds invalid: MIN_PATIENT_RETENTION_DAYS <= DEFAULT_PATIENT_RETENTION_DAYS <= MAX_PATIENT_RETENTION_DAYS is required'
    );
  }

  return data;
}

let cachedEnv = null;

export function getEnv() {
  if (!cachedEnv) {
    cachedEnv = validateEnv(process.env);
  }
  return cachedEnv;
}

export function setEnvForTesting(testEnv) {
  cachedEnv = testEnv;
}
