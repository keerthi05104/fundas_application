export function buildOpenApiSpec() {
  return {
    openapi: '3.0.3',
    info: {
      title: 'Retinal Disease Detection & Screening Platform API',
      version: '1.0.0',
      description:
        'Production-oriented REST API for end-to-end retinal disease screening, multi-task AI inference (DR 0-4 + Glaucoma), Grad-CAM explainability, Qwen2.5-3B-Instruct analysis orchestration, optional RetinaRAG integration, clinician review, PDF reporting, and research evaluation.',
    },
    servers: [
      {
        url: '/api/v1',
        description: 'Version 1 REST API',
      },
    ],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Supabase Auth access token (JWT)',
        },
      },
      schemas: {
        ErrorResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: false },
            error: {
              type: 'object',
              properties: {
                code: { type: 'string' },
                message: { type: 'string' },
                details: { nullable: true },
              },
            },
          },
        },
      },
    },
    security: [{ BearerAuth: [] }],
    paths: {
      '/health': {
        get: {
          tags: ['System'],
          summary: 'Backend health check',
          security: [],
          responses: { '200': { description: 'Backend service is healthy' } },
        },
      },
      '/system/model-status': {
        get: {
          tags: ['System'],
          summary: 'Retinal PyTorch inference service readiness and model metadata',
          responses: { '200': { description: 'Model service status' } },
        },
      },
      '/system/ai-status': {
        get: {
          tags: ['System'],
          summary: 'Combined status of retinal model, Qwen2.5-3B LLM, and RetinaRAG',
          responses: { '200': { description: 'AI integrations status' } },
        },
      },
      '/profile': {
        get: {
          tags: ['Profile'],
          summary: 'Get authenticated user profile and roles',
          responses: { '200': { description: 'Profile record' } },
        },
        patch: {
          tags: ['Profile'],
          summary: 'Update authenticated user profile',
          responses: { '200': { description: 'Updated profile' } },
        },
      },
      '/patients': {
        post: {
          tags: ['Patients'],
          summary: 'Register a new patient',
          responses: { '201': { description: 'Patient created' } },
        },
        get: {
          tags: ['Patients'],
          summary: 'List accessible patients (paginated)',
          responses: { '200': { description: 'Paginated patients' } },
        },
      },
      '/patients/{patientId}': {
        get: {
          tags: ['Patients'],
          summary: 'Get patient profile and latest medical metadata',
          parameters: [{ name: 'patientId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'Patient detail' } },
        },
        patch: {
          tags: ['Patients'],
          summary: 'Update patient profile',
          parameters: [{ name: 'patientId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'Patient updated' } },
        },
        delete: {
          tags: ['Patients'],
          summary: 'Safe soft-delete under retention policy',
          parameters: [{ name: 'patientId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'Patient soft-deleted' } },
        },
      },
      '/patients/{patientId}/medical-info': {
        put: {
          tags: ['Patients'],
          summary: 'Record structured patient medical metadata (multimodal context)',
          parameters: [{ name: 'patientId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'Medical metadata recorded' } },
        },
      },
      '/patients/{patientId}/timeline': {
        get: {
          tags: ['Patients'],
          summary: 'Longitudinal screening comparison timeline (left/right eye & historical predictions)',
          parameters: [{ name: 'patientId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'Longitudinal comparison timeline' } },
        },
      },
      '/patients/{patientId}/screenings': {
        get: {
          tags: ['Screenings'],
          summary: 'List screenings for a patient',
          parameters: [{ name: 'patientId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'Patient screenings' } },
        },
      },
      '/patients/{patientId}/reports': {
        get: {
          tags: ['Reports'],
          summary: 'List screening reports for a patient',
          parameters: [{ name: 'patientId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'Patient reports' } },
        },
      },
      '/images/upload': {
        post: {
          tags: ['Images'],
          summary: 'Upload retinal fundus image (JPEG/PNG) to private Supabase Storage',
          requestBody: {
            required: true,
            content: {
              'multipart/form-data': {
                schema: {
                  type: 'object',
                  required: ['image', 'patientId'],
                  properties: {
                    image: { type: 'string', format: 'binary' },
                    patientId: { type: 'string', format: 'uuid' },
                    eyeSide: { type: 'string', enum: ['left', 'right', 'unknown'] },
                    cameraModel: { type: 'string' },
                    fieldOfView: { type: 'string' },
                    dilationStatus: { type: 'string', enum: ['dilated', 'undilated', 'unknown'] },
                  },
                },
              },
            },
          },
          responses: { '201': { description: 'Image uploaded & validated' } },
        },
      },
      '/images/{imageId}': {
        get: {
          tags: ['Images'],
          summary: 'Get image metadata, quality assessment, and short-lived signed URL',
          parameters: [{ name: 'imageId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'Image metadata with signed URL' } },
        },
        delete: {
          tags: ['Images'],
          summary: 'Delete image safely from database and private storage',
          parameters: [{ name: 'imageId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'Image deleted' } },
        },
      },
      '/screenings': {
        post: { tags: ['Screenings'], summary: 'Create a screening session', responses: { '201': { description: 'Created' } } },
        get: { tags: ['Screenings'], summary: 'List screening sessions', responses: { '200': { description: 'Paginated list' } } },
      },
      '/screenings/{screeningId}': {
        get: {
          tags: ['Screenings'],
          summary: 'Get full screening session detail',
          parameters: [{ name: 'screeningId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'Screening detail' } },
        },
      },
      '/screenings/{screeningId}/predictions': {
        get: {
          tags: ['Predictions'],
          summary: 'List predictions for a screening session',
          parameters: [{ name: 'screeningId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'Predictions list' } },
        },
      },
      '/system/dashboard-summary': {
        get: {
          tags: ['System'],
          summary: 'Real-time database counts, recent batches, latest predictions, and AI readiness summary',
          responses: { '200': { description: 'Dashboard summary' } },
        },
      },
      '/images': {
        get: {
          tags: ['Images'],
          summary: 'List uploaded retinal images filtered by patientId or screeningSessionId',
          responses: { '200': { description: 'Paginated retinal images with signed URLs' } },
        },
      },
      '/patients/{patientId}/images': {
        get: {
          tags: ['Patients'],
          summary: 'List uploaded retinal images and predictions for a patient',
          parameters: [{ name: 'patientId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'Patient images' } },
        },
      },
      '/screenings/batches': {
        get: { tags: ['Screenings'], summary: 'List recent batch screening runs', responses: { '200': { description: 'Paginated batches' } } },
        post: { tags: ['Screenings'], summary: 'Submit and track a batch screening run', responses: { '201': { description: 'Batch processed' } } },
      },
      '/screenings/batches/validate-mapping': {
        post: { tags: ['Screenings'], summary: 'Validate CSV patient-to-filename mapping against Supabase patients', responses: { '200': { description: 'Mapping validation summary' } } },
      },
      '/screenings/batches/{batchId}/retry': {
        post: {
          tags: ['Screenings'],
          summary: 'Retry failed items inside an existing batch screening run',
          parameters: [{ name: 'batchId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'Updated batch status' } },
        },
      },
      '/screenings/batches/{batchId}': {
        get: {
          tags: ['Screenings'],
          summary: 'Get batch screening status and per-image results',
          parameters: [{ name: 'batchId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'Batch status' } },
        },
      },
      '/predictions/analyze': {
        post: {
          tags: ['Predictions'],
          summary: 'Run RetinalMultiTaskModel inference (DR 0-4 + Glaucoma + Grad-CAM + Uncertainty + Referral support)',
          responses: {
            '201': { description: 'Prediction completed' },
            '503': { description: 'Python inference service unavailable or checkpoint not loaded' },
          },
        },
      },
      '/predictions/{predictionId}': {
        get: {
          tags: ['Predictions'],
          summary: 'Get prediction with probabilities, uncertainty metrics, Grad-CAM signed URLs, and referral rules',
          parameters: [{ name: 'predictionId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'Prediction detail' } },
        },
      },
      '/ai-analysis': {
        post: {
          tags: ['AI Analysis'],
          summary: 'Orchestrate Qwen2.5-3B-Instruct explanation (with optional RetinaRAG evidence)',
          responses: { '201': { description: 'Analysis session created' } },
        },
      },
      '/ai-analysis/{analysisId}': {
        get: {
          tags: ['AI Analysis'],
          summary: 'Get AI analysis session, messages, and evidence citations',
          parameters: [{ name: 'analysisId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'Analysis session' } },
        },
      },
      '/ai-analysis/{analysisId}/messages': {
        post: {
          tags: ['AI Analysis'],
          summary: 'Ask a follow-up question grounded in the prediction and optional RetinaRAG evidence',
          parameters: [{ name: 'analysisId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '201': { description: 'Message recorded' } },
        },
      },
      '/rag/status': {
        get: {
          tags: ['RAG'],
          summary: 'Check RetinaRAG integration status (disabled by default)',
          responses: { '200': { description: 'RAG status' } },
        },
      },
      '/rag/query': {
        post: {
          tags: ['RAG'],
          summary: 'Query external RetinaRAG service (returns 503 when disabled)',
          responses: {
            '200': { description: 'Retrieved documents' },
            '503': { description: 'RetinaRAG disabled or unavailable' },
          },
        },
      },
      '/reviews': {
        post: { tags: ['Reviews'], summary: 'Submit clinician/doctor review separate from AI outputs', responses: { '201': { description: 'Review created' } } },
      },
      '/reviews/{reviewId}': {
        get: {
          tags: ['Reviews'],
          summary: 'Get doctor review with AI-vs-clinical comparison',
          parameters: [{ name: 'reviewId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'Review detail' } },
        },
        patch: {
          tags: ['Reviews'],
          summary: 'Update doctor review',
          parameters: [{ name: 'reviewId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'Review updated' } },
        },
      },
      '/reports/batches': {
        get: { tags: ['Reports'], summary: 'List saved consolidated batch screening reports', responses: { '200': { description: 'Batch reports' } } },
      },
      '/reports/batches/{batchId}/generate': {
        post: {
          tags: ['Reports'],
          summary: 'Generate and store consolidated batch screening report (JSON + PDF)',
          parameters: [{ name: 'batchId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '201': { description: 'Batch report generated' } },
        },
      },
      '/reports/batches/{batchId}/csv': {
        get: {
          tags: ['Reports'],
          summary: 'Export consolidated batch screening results as CSV',
          parameters: [{ name: 'batchId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'CSV download' } },
        },
      },
      '/reports/batches/{batchId}/pdf': {
        get: {
          tags: ['Reports'],
          summary: 'Export consolidated batch screening results as PDF',
          parameters: [{ name: 'batchId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'PDF binary stream' } },
        },
      },
      '/reports/generate': {
        post: { tags: ['Reports'], summary: 'Generate structured JSON + PDF screening report', responses: { '201': { description: 'Report generated' } } },
      },
      '/reports/{reportId}': {
        get: {
          tags: ['Reports'],
          summary: 'Get structured screening report and signed PDF URL',
          parameters: [{ name: 'reportId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'Report detail' } },
        },
      },
      '/reports/{reportId}/pdf': {
        get: {
          tags: ['Reports'],
          summary: 'Stream generated screening report PDF',
          parameters: [{ name: 'reportId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'PDF binary stream' } },
        },
      },
      '/assistant/status': {
        get: {
          tags: ['Assistant'],
          summary: 'Check conversational AI (Ollama / Qwen2.5-3B) availability and model readiness',
          responses: { '200': { description: 'LLM status' } },
        },
      },
      '/assistant/conversations': {
        get: {
          tags: ['Assistant'],
          summary: 'List authenticated user conversations (paginated)',
          responses: { '200': { description: 'Paginated conversations' } },
        },
        post: {
          tags: ['Assistant'],
          summary: 'Create a general or screening-aware assistant conversation',
          responses: { '201': { description: 'Conversation created' } },
        },
      },
      '/assistant/conversations/{conversationId}': {
        get: {
          tags: ['Assistant'],
          summary: 'Get conversation messages and authoritative screening context (if linked)',
          parameters: [{ name: 'conversationId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'Conversation detail' } },
        },
        delete: {
          tags: ['Assistant'],
          summary: 'Delete authenticated user conversation and cascaded messages',
          parameters: [{ name: 'conversationId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: { '200': { description: 'Conversation deleted' } },
        },
      },
      '/assistant/conversations/{conversationId}/messages': {
        post: {
          tags: ['Assistant'],
          summary: 'Send a message and receive Qwen2.5-3B response (JSON or SSE streaming via ?stream=true)',
          parameters: [{ name: 'conversationId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: {
            '201': { description: 'Assistant response (non-streaming)' },
            '200': { description: 'SSE event stream (user_message, delta, done, error)' },
          },
        },
      },
      '/research/models': {
        get: { tags: ['Research'], summary: 'List registered baseline and candidate AI models (e.g. EfficientNet-B0, RETFound)', responses: { '200': { description: 'Models list' } } },
        post: { tags: ['Research'], summary: 'Register a model version or foundation candidate', responses: { '201': { description: 'Model version registered' } } },
      },
      '/research/evaluations': {
        get: { tags: ['Research'], summary: 'List internal and external dataset evaluation runs', responses: { '200': { description: 'Evaluations' } } },
        post: { tags: ['Research'], summary: 'Record evaluation run metrics (with train/external leakage prevention)', responses: { '201': { description: 'Evaluation recorded' } } },
      },
      '/research/comparisons': {
        get: { tags: ['Research'], summary: 'List model version comparisons', responses: { '200': { description: 'Comparisons' } } },
        post: { tags: ['Research'], summary: 'Record baseline vs candidate comparison', responses: { '201': { description: 'Comparison recorded' } } },
      },
      '/research/fairness': {
        get: { tags: ['Research'], summary: 'List demographic/dataset group fairness evaluation summaries', responses: { '200': { description: 'Fairness summaries' } } },
        post: { tags: ['Research'], summary: 'Record group-wise fairness evaluation summary', responses: { '201': { description: 'Fairness summary recorded' } } },
      },
    },
  };
}
