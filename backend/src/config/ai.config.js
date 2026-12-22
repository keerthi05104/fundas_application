import { getEnv } from './env.js';

export function getAiConfig() {
  const env = getEnv();
  return {
    timeoutMs: env.API_TIMEOUT,
    retinalModel: {
      apiUrl: env.RETINAL_MODEL_API_URL.replace(/\/+$/, ''),
      apiKey: env.RETINAL_MODEL_API_KEY,
      githubRepository: env.RETINAL_MODEL_GITHUB_REPOSITORY,
      githubRef: env.RETINAL_MODEL_GITHUB_REF,
      hasGithubToken: Boolean(env.GITHUB_TOKEN),
    },
    llm: {
      provider: env.LLM_PROVIDER,
      baseUrl: env.LLM_BASE_URL.replace(/\/+$/, ''),
      modelName: env.LLM_MODEL_NAME,
      apiKey: env.LLM_API_KEY,
      maxTokens: env.LLM_MAX_TOKENS,
      temperature: env.LLM_TEMPERATURE,
      timeoutMs: env.LLM_TIMEOUT_MS,
      maxConcurrency: env.LLM_MAX_CONCURRENCY,
      contextMaxMessages: env.LLM_CONTEXT_MAX_MESSAGES,
      contextMaxChars: env.LLM_CONTEXT_MAX_CHARS,
    },
    rag: {
      enabled: env.RAG_ENABLED,
      apiUrl: env.RAG_API_URL ? env.RAG_API_URL.replace(/\/+$/, '') : '',
      apiKey: env.RAG_API_KEY,
      topK: env.RAG_TOP_K,
    },
    referralAndUncertainty: {
      drMaxProbThreshold: env.DR_UNCERTAINTY_MAX_PROB_THRESHOLD,
      drEntropyThreshold: env.DR_UNCERTAINTY_ENTROPY_THRESHOLD,
      glaucomaThreshold: env.GLAUCOMA_PROBABILITY_THRESHOLD,
      glaucomaUncertainBandLow: env.GLAUCOMA_UNCERTAIN_BAND_LOW,
      glaucomaUncertainBandHigh: env.GLAUCOMA_UNCERTAIN_BAND_HIGH,
      referableDrMinGrade: env.REFERABLE_DR_MIN_GRADE,
      urgentDrMinGrade: env.URGENT_DR_MIN_GRADE,
    },
  };
}
