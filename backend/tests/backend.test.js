import assert from 'node:assert/strict';
import http from 'node:http';
import { before, describe, it } from 'node:test';

import { setEnvForTesting, validateEnv } from '../src/config/env.js';

const BASE_TEST_ENV = {
  PORT: '5000',
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  API_TIMEOUT: '5000',
  FRONTEND_URL: 'http://localhost:5173',
  SUPABASE_URL: 'https://example-project.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test-anon-key-placeholder',
  SUPABASE_SERVICE_ROLE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test-service-role-placeholder',
  RETINAL_MODEL_API_URL: 'http://localhost:8000',
  RETINAL_MODEL_GITHUB_REPOSITORY: 'https://github.com/keerthi05104/Retinal-Disease-Detection-Model',
  RETINAL_MODEL_GITHUB_REF: 'main',
  LLM_PROVIDER: 'ollama',
  LLM_BASE_URL: 'http://localhost:11434',
  LLM_MODEL_NAME: 'Qwen2.5-3B-Instruct',
  RAG_ENABLED: 'false',
  RAG_API_URL: '',
};

before(() => {
  setEnvForTesting(validateEnv(BASE_TEST_ENV));
});

describe('Environment validation', () => {
  it('allows startup when RAG_ENABLED=false and RAG_API_URL is empty', () => {
    const parsed = validateEnv(BASE_TEST_ENV);
    assert.equal(parsed.RAG_ENABLED, false);
    assert.equal(parsed.PORT, 5000);
  });

  it('requires RAG_API_URL when RAG_ENABLED=true', () => {
    assert.throws(
      () => validateEnv({ ...BASE_TEST_ENV, RAG_ENABLED: 'true', RAG_API_URL: '' }),
      /RAG_API_URL is required/
    );
  });

  it('rejects missing SUPABASE_URL', () => {
    const copy = { ...BASE_TEST_ENV };
    delete copy.SUPABASE_URL;
    assert.throws(() => validateEnv(copy), /SUPABASE_URL/);
  });
});

describe('Image binary validation', () => {
  it('accepts valid PNG signature and dimensions >= 64x64', async () => {
    const { inspectAndValidateFundusImage } = await import('../src/utils/image-metadata.js');
    // Minimal valid 64x64 PNG header (IHDR width=64, height=64)
    const pngHeader = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d,
      0x49, 0x48, 0x44, 0x52,
      0x00, 0x00, 0x00, 0x40, // width = 64
      0x00, 0x00, 0x00, 0x40, // height = 64
      0x08, 0x02, 0x00, 0x00, 0x00,
      0x00, 0x00, 0x00, 0x00,
    ]);
    const meta = inspectAndValidateFundusImage(pngHeader, 'image/png');
    assert.equal(meta.mimeType, 'image/png');
    assert.equal(meta.widthPx, 64);
    assert.equal(meta.heightPx, 64);
    assert.equal(meta.sha256Hash.length, 64);
  });

  it('rejects non-image binary payload', async () => {
    const { inspectAndValidateFundusImage } = await import('../src/utils/image-metadata.js');
    assert.throws(
      () => inspectAndValidateFundusImage(Buffer.from('not-an-image'), 'image/png'),
      /Invalid image binary format/
    );
  });
});

describe('Referral support rules & uncertainty evaluation', () => {
  it('flags urgent DR grade >= 3 and coexisting glaucoma risk', async () => {
    const { evaluateReferralRules } = await import('../src/modules/predictions/referral-rules.service.js');
    const result = evaluateReferralRules({
      drSupported: true,
      drGrade: 3,
      drConfidence: 0.85,
      drNormalizedEntropy: 0.3,
      glaucomaSupported: true,
      glaucomaProbability: 0.78,
      glaucomaDetected: true,
      imageQualityGrade: 'gradable',
    });

    assert.equal(result.recommendationLevel, 'urgent_ophthalmology_referral');
    assert.equal(result.urgency, 'urgent');
    assert.ok(result.triggeredRules.includes('URGENT_DR_GRADE'));
    assert.ok(result.triggeredRules.includes('GLAUCOMA_SCREEN_POSITIVE'));
    assert.ok(result.triggeredRules.includes('COEXISTING_DR_AND_GLAUCOMA_RISK'));
  });

  it('flags uncertain prediction when entropy is high or glaucoma is in borderline band', async () => {
    const { evaluateReferralRules } = await import('../src/modules/predictions/referral-rules.service.js');
    const result = evaluateReferralRules({
      drSupported: true,
      drGrade: 1,
      drConfidence: 0.42,
      drNormalizedEntropy: 0.88,
      glaucomaSupported: true,
      glaucomaProbability: 0.48,
      glaucomaDetected: false,
      imageQualityGrade: 'gradable',
    });

    assert.equal(result.isUncertain, true);
    assert.equal(result.recommendationLevel, 'manual_clinician_review_uncertainty');
    assert.ok(result.triggeredRules.includes('DR_HIGH_UNCERTAINTY'));
    assert.ok(result.triggeredRules.includes('GLAUCOMA_BORDERLINE_BAND'));
  });

  it('recommends repeat capture when image quality is ungradable', async () => {
    const { evaluateReferralRules } = await import('../src/modules/predictions/referral-rules.service.js');
    const result = evaluateReferralRules({
      drSupported: true,
      drGrade: 0,
      drConfidence: 0.95,
      drNormalizedEntropy: 0.1,
      glaucomaSupported: true,
      glaucomaProbability: 0.05,
      glaucomaDetected: false,
      imageQualityGrade: 'ungradable',
    });

    assert.equal(result.recommendationLevel, 'repeat_image_quality_review');
    assert.equal(result.isUncertain, true);
  });
});

describe('Qwen2.5-3B prompt safety & RetinaRAG disabled behavior', () => {
  it('never fabricates RAG documents when RAG_ENABLED=false', async () => {
    const { getRagStatus, queryRetinaRag, retrieveEvidenceIfEnabled } = await import(
      '../src/integrations/rag/retina-rag.client.js'
    );

    const status = await getRagStatus();
    assert.equal(status.enabled, false);
    assert.equal(status.available, false);

    await assert.rejects(
      () => queryRetinaRag({ query: 'diabetic retinopathy guidelines' }),
      (err) => err.code === 'RAG_DISABLED' && err.statusCode === 503
    );

    const orchestrated = await retrieveEvidenceIfEnabled({ query: 'glaucoma' });
    assert.equal(orchestrated.ragStatus, 'disabled');
    assert.deepEqual(orchestrated.evidence, []);
  });

  it('enforces medical safety constraints in Qwen system prompt', async () => {
    const { buildSystemPrompt, validateLlmResponseText } = await import(
      '../src/integrations/llm/qwen-llm.client.js'
    );
    const prompt = buildSystemPrompt({ audience: 'clinician', ragAvailable: false });
    assert.match(prompt, /NEVER alter, override, or contradict/);
    assert.match(prompt, /glaucoma is ruled out/i);
    assert.throws(
      () => validateLlmResponseText('   '),
      (err) => err.code === 'LLM_INVALID_RESPONSE'
    );
  });
});

describe('PDF screening report generation', () => {
  it('generates a valid PDF binary buffer', async () => {
    const { generateScreeningReportPdf, generateBatchReportPdf } = await import(
      '../src/utils/pdf-generator.js'
    );
    const pdfBuf = await generateScreeningReportPdf({
      reportNumber: 'RPT-TEST-001',
      generatedAt: '2026-12-17T00:00:00.000Z',
      patient: { externalPatientCode: 'PAT-001', fullName: 'Test Patient' },
      screening: { id: 'scr-1', screeningDate: '2026-12-17', screeningType: 'routine' },
      images: [],
      predictions: [],
      referralRecommendations: [],
      aiAnalysis: null,
      doctorReviews: [],
    });
    assert.ok(Buffer.isBuffer(pdfBuf));
    assert.equal(pdfBuf.subarray(0, 5).toString('ascii'), '%PDF-');

    const batchPdfBuf = await generateBatchReportPdf({
      reportNumber: 'BATCH-RPT-TEST-001',
      generatedAt: '2026-12-18T00:00:00.000Z',
      batchId: 'batch-1',
      batchName: 'Batch Test',
      batchStatus: 'partial_failure',
      summary: { totalImages: 2, completed: 1, failedOrIncomplete: 1 },
      items: [
        {
          patientCode: 'PAT-001',
          eyeSide: 'left',
          originalFilename: 'left.png',
          drGrade: 2,
          drLabel: 'Moderate (2)',
          glaucomaDetected: false,
          glaucomaProbability: 0.12,
          processingStatus: 'completed',
          screeningDate: '2026-12-18T00:00:00.000Z',
        },
        {
          patientCode: 'PAT-002',
          eyeSide: 'right',
          originalFilename: 'right.png',
          drGrade: null,
          glaucomaDetected: null,
          processingStatus: 'failed',
          errorMessage: 'Inference timeout',
          screeningDate: '2026-12-18T00:00:00.000Z',
        },
      ],
    });
    assert.ok(Buffer.isBuffer(batchPdfBuf));
    assert.equal(batchPdfBuf.subarray(0, 5).toString('ascii'), '%PDF-');
  });
});

describe('Express application HTTP routing & security guards', () => {
  it('serves /api/v1/health, /api/docs.json, and enforces 401 on protected routes', async () => {
    const { createApp } = await import('../src/app.js');
    const app = createApp();
    const server = http.createServer(app);

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const healthRes = await fetch(`${baseUrl}/api/v1/health`);
      assert.equal(healthRes.status, 200);
      const healthJson = await healthRes.json();
      assert.equal(healthJson.success, true);
      assert.equal(healthJson.data.status, 'ok');

      const docsRes = await fetch(`${baseUrl}/api/docs.json`);
      assert.equal(docsRes.status, 200);
      const docsJson = await docsRes.json();
      assert.equal(docsJson.openapi, '3.0.3');
      assert.ok(docsJson.paths['/predictions/analyze']);

      const protectedRes = await fetch(`${baseUrl}/api/v1/patients`);
      assert.equal(protectedRes.status, 401);

      const notFoundRes = await fetch(`${baseUrl}/api/v1/nonexistent`);
      assert.equal(notFoundRes.status, 404);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
