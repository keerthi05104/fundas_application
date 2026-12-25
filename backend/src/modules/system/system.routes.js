import { Router } from 'express';
import { getAiConfig } from '../../config/ai.config.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { SCREENING_ALLOWED_ROLES } from '../../constants/clinical.js';
import { checkLlmStatus } from '../../integrations/llm/qwen-llm.client.js';
import { getRagStatus } from '../../integrations/rag/retina-rag.client.js';
import {
  getRetinalModelHealth,
  getRetinalModelStatus,
} from '../../integrations/retinal-model/retinal-model.client.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { sendSuccess } from '../../utils/api-response.js';

const router = Router();

router.get('/health', (_req, res) => {
  return sendSuccess(res, {
    status: 'ok',
    service: 'retinal-screening-backend',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
  });
});

router.get(
  '/system/model-status',
  authenticate,
  asyncHandler(async (_req, res) => {
    const aiConfig = getAiConfig();
    const [health, status] = await Promise.all([
      getRetinalModelHealth(),
      getRetinalModelStatus(),
    ]);

    return sendSuccess(res, {
      configuredRepository: aiConfig.retinalModel.githubRepository,
      configuredRef: aiConfig.retinalModel.githubRef,
      githubTokenConfigured: aiConfig.retinalModel.hasGithubToken,
      health,
      modelStatus: status,
    });
  })
);

router.get(
  '/system/ai-status',
  authenticate,
  asyncHandler(async (_req, res) => {
    const [retinalModel, llm, rag] = await Promise.all([
      getRetinalModelStatus(),
      checkLlmStatus(),
      getRagStatus(),
    ]);

    return sendSuccess(res, {
      retinalModel,
      llm,
      rag,
      timestamp: new Date().toISOString(),
    });
  })
);

router.get(
  '/system/dashboard-summary',
  authenticate,
  authorize(...SCREENING_ALLOWED_ROLES),
  asyncHandler(async (req, res) => {
    const supabase = req.supabase;

    const [
      patientsCountRes,
      imagesCountRes,
      screeningsAllRes,
      recentScreeningsRes,
      recentBatchesRes,
      latestPredictionsRes,
      retinalModel,
      llm,
      rag,
    ] = await Promise.all([
      supabase
        .from('patients')
        .select('id', { count: 'exact', head: true })
        .is('deleted_at', null),
      supabase
        .from('retinal_images')
        .select('id', { count: 'exact', head: true })
        .is('deleted_at', null),
      supabase
        .from('screening_sessions')
        .select('status, screening_date, created_at'),
      supabase
        .from('screening_sessions')
        .select('*, patients(id, external_patient_code, full_name)')
        .order('screening_date', { ascending: false })
        .limit(10),
      supabase
        .from('screening_batches')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(5),
      supabase
        .from('predictions')
        .select(
          'id, screening_session_id, image_id, patient_id, eye_side, status, dr_grade, dr_label, dr_confidence, glaucoma_detected, glaucoma_probability, uncertain_prediction, predicted_at, patients(id, external_patient_code, full_name), retinal_images(id, original_filename)'
        )
        .order('created_at', { ascending: false })
        .limit(8),
      getRetinalModelStatus(),
      checkLlmStatus(),
      getRagStatus(),
    ]);

    if (patientsCountRes.error) throw patientsCountRes.error;
    if (imagesCountRes.error) throw imagesCountRes.error;
    if (screeningsAllRes.error) throw screeningsAllRes.error;
    if (recentScreeningsRes.error) throw recentScreeningsRes.error;
    if (recentBatchesRes.error) throw recentBatchesRes.error;
    if (latestPredictionsRes.error) throw latestPredictionsRes.error;

    const allScreenings = screeningsAllRes.data || [];
    const statusBreakdown = {};
    const trendMap = new Map();

    let pendingScreenings = 0;
    let awaitingReviewScreenings = 0;
    let completedScreenings = 0;
    let failedScreenings = 0;

    for (const s of allScreenings) {
      statusBreakdown[s.status] = (statusBreakdown[s.status] || 0) + 1;
      if (['created', 'images_uploaded', 'analyzing'].includes(s.status)) {
        pendingScreenings += 1;
      } else if (['predicted', 'under_review'].includes(s.status)) {
        awaitingReviewScreenings += 1;
        completedScreenings += 1;
      } else if (['reviewed', 'completed'].includes(s.status)) {
        completedScreenings += 1;
      } else if (s.status === 'failed') {
        failedScreenings += 1;
      }

      const day = (s.screening_date || s.created_at || '').slice(0, 10);
      if (day) {
        trendMap.set(day, (trendMap.get(day) || 0) + 1);
      }
    }

    const screeningTrend = Array.from(trendMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, screenings]) => ({ date, screenings }));

    return sendSuccess(res, {
      counts: {
        totalPatients: patientsCountRes.count || 0,
        totalScreenings: allScreenings.length,
        totalImages: imagesCountRes.count || 0,
        pendingScreenings,
        awaitingReviewScreenings,
        completedScreenings,
        failedScreenings,
      },
      statusBreakdown,
      screeningTrend,
      recentScreenings: recentScreeningsRes.data || [],
      recentBatches: recentBatchesRes.data || [],
      latestPredictions: latestPredictionsRes.data || [],
      aiStatus: {
        retinalModel,
        llm,
        rag,
      },
      generatedAt: new Date().toISOString(),
    });
  })
);

export default router;
