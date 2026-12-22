import crypto from 'node:crypto';
import { getStorageConfig } from '../../config/storage.config.js';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { SAFETY_DISCLAIMERS, USER_ROLES } from '../../constants/clinical.js';
import { sanitizeReportForActor } from '../../utils/actor-projection.js';
import {
  createSignedReadUrl,
  downloadPrivateFile,
  uploadPrivateFile,
} from '../../integrations/supabase/storage.service.js';
import {
  generateBatchReportPdf,
  generateScreeningReportPdf,
} from '../../utils/pdf-generator.js';
import { getPatientById } from '../patients/patients.repository.js';
import { assertPatientIsWritable } from '../patients/patients.service.js';
import {
  getScreeningBatchWithItems,
  getScreeningSessionById,
} from '../screenings/screenings.repository.js';
import {
  getScreeningReportById,
  insertScreeningReport,
  listBatchReports,
  listReportsByPatient,
} from './reports.repository.js';

function csvEscape(val) {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function buildBatchReportPayload(supabase, batchId) {
  const batch = await getScreeningBatchWithItems(supabase, batchId);

  const items = (batch.items || []).map((item) => {
    const pred = item.predictions || null;
    const img = item.retinal_images || null;
    const pat = item.patients || null;
    const scr = item.screening_sessions || null;

    return {
      batchId: batch.id,
      patientId: item.patient_id || pat?.id || null,
      patientCode: pat?.external_patient_code || null,
      patientName: pat?.full_name || null,
      screeningId: item.screening_session_id || scr?.id || null,
      imageId: item.image_id || img?.id || null,
      originalFilename: img?.original_filename || null,
      eyeSide: img?.eye_side || 'unknown',
      predictionId: item.prediction_id || pred?.id || null,
      drGrade: pred?.dr_grade ?? null,
      drLabel: pred?.dr_label ?? null,
      drConfidence: pred?.dr_confidence ?? null,
      glaucomaDetected: pred?.glaucoma_detected ?? null,
      glaucomaProbability: pred?.glaucoma_probability ?? null,
      processingStatus: item.status,
      errorMessage: item.error_message || pred?.error_message || null,
      screeningDate: scr?.screening_date || item.processed_at || batch.created_at,
    };
  });

  const completed = items.filter((i) => i.processingStatus === 'completed').length;
  const failedOrIncomplete = items.length - completed;
  const reportNumber = `BATCH-RPT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto
    .randomBytes(3)
    .toString('hex')
    .toUpperCase()}`;

  return {
    reportNumber,
    generatedAt: new Date().toISOString(),
    reportScope: 'batch',
    batchId: batch.id,
    batchName: batch.batch_name,
    batchStatus: batch.status,
    disclaimers: {
      modelPrediction: SAFETY_DISCLAIMERS.MODEL_PREDICTION,
      glaucomaScreening: SAFETY_DISCLAIMERS.GLAUCOMA_SCREENING,
    },
    summary: {
      totalImages: batch.total_images,
      completed,
      failedOrIncomplete,
    },
    items,
  };
}

export async function generateConsolidatedBatchReport(supabase, { userId, batchId, format = 'json_and_pdf' }) {
  const admin = getSupabaseAdmin();
  const storageConfig = getStorageConfig();
  const payload = await buildBatchReportPayload(supabase, batchId);

  let pdfBucket = null;
  let pdfPath = null;
  let pdfSizeBytes = null;
  let signedPdfUrl = null;

  if (format === 'pdf' || format === 'json_and_pdf') {
    const pdfBuffer = await generateBatchReportPdf(payload);
    pdfBucket = storageConfig.buckets.reports;
    pdfPath = `${userId}/batches/${batchId}/${payload.reportNumber}.pdf`;
    pdfSizeBytes = pdfBuffer.length;
    await uploadPrivateFile({
      bucket: pdfBucket,
      path: pdfPath,
      buffer: pdfBuffer,
      contentType: 'application/pdf',
    });
    const signed = await createSignedReadUrl({ bucket: pdfBucket, path: pdfPath });
    signedPdfUrl = signed.signedUrl;
  }

  const saved = await insertScreeningReport(admin, {
    report_scope: 'batch',
    batch_id: batchId,
    screening_session_id: null,
    patient_id: null,
    generated_by: userId,
    report_number: payload.reportNumber,
    report_format: format,
    report_payload: payload,
    pdf_storage_bucket: pdfBucket,
    pdf_storage_path: pdfPath,
    pdf_size_bytes: pdfSizeBytes,
    status: 'generated',
    generated_at: payload.generatedAt,
  });

  return {
    ...saved,
    signedPdfUrl,
  };
}

export async function exportBatchCsv(supabase, batchId) {
  const payload = await buildBatchReportPayload(supabase, batchId);
  const headers = [
    'batch_id',
    'patient_id',
    'patient_code',
    'patient_name',
    'screening_id',
    'image_id',
    'original_filename',
    'eye_side',
    'dr_grade',
    'dr_label',
    'dr_confidence',
    'glaucoma_detected',
    'glaucoma_probability',
    'processing_status',
    'error_message',
    'screening_date',
  ];

  const lines = [headers.join(',')];
  for (const row of payload.items) {
    lines.push(
      [
        row.batchId,
        row.patientId,
        row.patientCode,
        row.patientName,
        row.screeningId,
        row.imageId,
        row.originalFilename,
        row.eyeSide,
        row.drGrade,
        row.drLabel,
        row.drConfidence,
        row.glaucomaDetected,
        row.glaucomaProbability,
        row.processingStatus,
        row.errorMessage,
        row.screeningDate,
      ]
        .map(csvEscape)
        .join(',')
    );
  }

  return {
    csv: lines.join('\r\n'),
    filename: `batch-report-${batchId.slice(0, 8)}.csv`,
  };
}

export async function exportBatchPdfBuffer(supabase, batchId) {
  const payload = await buildBatchReportPayload(supabase, batchId);
  const buffer = await generateBatchReportPdf(payload);
  return {
    buffer,
    filename: `batch-report-${batchId.slice(0, 8)}.pdf`,
  };
}

export async function getConsolidatedBatchReports(supabase) {
  return listBatchReports(supabase);
}

export async function generateScreeningReport(supabase, { userId, screeningSessionId, format }) {
  const admin = getSupabaseAdmin();
  const storageConfig = getStorageConfig();

  const screening = await getScreeningSessionById(supabase, screeningSessionId);
  const patient = await getPatientById(supabase, screening.patient_id);
  assertPatientIsWritable(patient);

  const imageIds = [screening.left_eye_image_id, screening.right_eye_image_id].filter(Boolean);

  const [imagesBySessionRes, legacyImagesRes, predictionsRes, analysisRes, reviewsRes] = await Promise.all([
    supabase
      .from('retinal_images')
      .select('*, image_quality_assessments(*)')
      .eq('screening_session_id', screening.id)
      .is('deleted_at', null),
    imageIds.length > 0
      ? supabase
          .from('retinal_images')
          .select('*, image_quality_assessments(*)')
          .in('id', imageIds)
          .is('deleted_at', null)
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from('predictions')
      .select(
        '*, model_versions(version_tag, backbone_name, input_size), prediction_probabilities(*), prediction_uncertainties(*), referral_recommendations(*)'
      )
      .eq('screening_session_id', screening.id)
      .order('created_at', { ascending: false }),
    supabase
      .from('ai_analysis_sessions')
      .select('*, ai_analysis_evidence(*)')
      .eq('screening_session_id', screening.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('doctor_reviews')
      .select('*')
      .eq('screening_session_id', screening.id)
      .order('created_at', { ascending: false }),
  ]);

  if (imagesBySessionRes.error) throw imagesBySessionRes.error;
  if (legacyImagesRes.error) throw legacyImagesRes.error;
  if (predictionsRes.error) throw predictionsRes.error;
  if (analysisRes.error) throw analysisRes.error;
  if (reviewsRes.error) throw reviewsRes.error;

  const mergedImagesMap = new Map();
  for (const img of [...(imagesBySessionRes.data || []), ...(legacyImagesRes.data || [])]) {
    mergedImagesMap.set(img.id, img);
  }

  const reportNumber = `RPT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto
    .randomBytes(3)
    .toString('hex')
    .toUpperCase()}`;
  const generatedAt = new Date().toISOString();

  const predictions = (predictionsRes.data || []).map((p) => ({
    id: p.id,
    eyeSide: p.eye_side,
    status: p.status,
    isModelGenerated: true,
    modelVersionTag: p.model_versions?.version_tag || null,
    backboneName: p.model_versions?.backbone_name || null,
    drSupported: p.dr_supported,
    drGrade: p.dr_grade,
    drLabel: p.dr_label,
    drConfidence: p.dr_confidence,
    glaucomaSupported: p.glaucoma_supported,
    glaucomaDetected: p.glaucoma_detected,
    glaucomaProbability: p.glaucoma_probability,
    glaucomaThreshold: p.glaucoma_threshold,
    uncertainPrediction: p.uncertain_prediction,
    uncertaintyReason: p.uncertainty_reason,
    probabilities: (p.prediction_probabilities || []).map((prob) => ({
      diseaseTask: prob.disease_task,
      classIndex: prob.class_index,
      classLabel: prob.class_label,
      probability: prob.probability,
    })),
    uncertainties: p.prediction_uncertainties || [],
  }));

  const referralRecommendations = (predictionsRes.data || [])
    .flatMap((p) => p.referral_recommendations || [])
    .map((r) => ({
      id: r.id,
      recommendationLevel: r.recommendation_level,
      urgency: r.urgency,
      reasons: r.reasons,
      disclaimer: r.disclaimer,
    }));

  const latestAnalysis = analysisRes.data
    ? {
        id: analysisRes.data.id,
        llmProvider: analysisRes.data.llm_provider,
        llmModelName: analysisRes.data.llm_model_name,
        ragEnabled: analysisRes.data.rag_enabled,
        ragStatus: analysisRes.data.rag_status,
        summaryText: analysisRes.data.summary_text,
        safetyDisclaimer: analysisRes.data.safety_disclaimer,
        evidence: (analysisRes.data.ai_analysis_evidence || []).map((ev) => ({
          sourceTitle: ev.source_title,
          sourceUrl: ev.source_url,
          citationText: ev.citation_text,
          excerpt: ev.excerpt,
        })),
      }
    : null;

  const images = Array.from(mergedImagesMap.values()).map((img) => {
    const latestQuality = (img.image_quality_assessments || []).sort(
      (a, b) => new Date(b.assessed_at) - new Date(a.assessed_at)
    )[0];
    return {
      id: img.id,
      eyeSide: img.eye_side,
      originalFilename: img.original_filename,
      widthPx: img.width_px,
      heightPx: img.height_px,
      qualityGrade: latestQuality?.quality_grade || 'pending',
    };
  });

  const doctorReviews = (reviewsRes.data || []).map((rev) => ({
    id: rev.id,
    reviewStatus: rev.review_status,
    clinicianDrGrade: rev.clinician_dr_grade,
    clinicianGlaucomaAssessment: rev.clinician_glaucoma_assessment,
    clinicalFindings: rev.clinical_findings,
    clinicalNotes: rev.clinical_notes,
    reviewedAt: rev.reviewed_at,
  }));

  const reportPayload = {
    reportNumber,
    generatedAt,
    reportScope: 'screening',
    disclaimers: {
      modelPrediction: SAFETY_DISCLAIMERS.MODEL_PREDICTION,
      llmExplanation: SAFETY_DISCLAIMERS.LLM_EXPLANATION,
      glaucomaScreening: SAFETY_DISCLAIMERS.GLAUCOMA_SCREENING,
      referralSupport: SAFETY_DISCLAIMERS.REFERRAL_SUPPORT,
    },
    patient: {
      id: patient.id,
      externalPatientCode: patient.external_patient_code,
      fullName: patient.full_name,
      sexAtBirth: patient.sex_at_birth,
    },
    screening: {
      id: screening.id,
      screeningDate: screening.screening_date,
      screeningType: screening.screening_type,
      status: screening.status,
    },
    images,
    predictions,
    referralRecommendations,
    aiAnalysis: latestAnalysis,
    doctorReviews,
  };

  let pdfBucket = null;
  let pdfPath = null;
  let pdfSizeBytes = null;
  let signedPdfUrl = null;

  if (format === 'pdf' || format === 'json_and_pdf') {
    const pdfBuffer = await generateScreeningReportPdf(reportPayload);
    pdfBucket = storageConfig.buckets.reports;
    pdfPath = `${userId}/${patient.id}/${reportNumber}.pdf`;
    pdfSizeBytes = pdfBuffer.length;
    await uploadPrivateFile({
      bucket: pdfBucket,
      path: pdfPath,
      buffer: pdfBuffer,
      contentType: 'application/pdf',
    });
    const signed = await createSignedReadUrl({ bucket: pdfBucket, path: pdfPath });
    signedPdfUrl = signed.signedUrl;
  }

  const saved = await insertScreeningReport(admin, {
    report_scope: 'screening',
    batch_id: null,
    screening_session_id: screening.id,
    patient_id: patient.id,
    generated_by: userId,
    report_number: reportNumber,
    report_format: format,
    report_payload: reportPayload,
    pdf_storage_bucket: pdfBucket,
    pdf_storage_path: pdfPath,
    pdf_size_bytes: pdfSizeBytes,
    status: 'generated',
    generated_at: generatedAt,
  });

  return {
    ...saved,
    signedPdfUrl,
  };
}

export async function getReportDetail(supabase, reportId, user = null) {
  const report = await getScreeningReportById(supabase, reportId);
  let signedPdfUrl = null;
  if (report.pdf_storage_bucket && report.pdf_storage_path) {
    const signed = await createSignedReadUrl({
      bucket: report.pdf_storage_bucket,
      path: report.pdf_storage_path,
    });
    signedPdfUrl = signed.signedUrl;
  }
  return sanitizeReportForActor(
    {
      ...report,
      signedPdfUrl,
    },
    user
  );
}

export async function getReportPdfBuffer(supabase, reportId) {
  const report = await getScreeningReportById(supabase, reportId);
  if (report.pdf_storage_bucket && report.pdf_storage_path) {
    const buffer = await downloadPrivateFile({
      bucket: report.pdf_storage_bucket,
      path: report.pdf_storage_path,
    });
    return { buffer, filename: `${report.report_number}.pdf` };
  }
  const buffer =
    report.report_scope === 'batch'
      ? await generateBatchReportPdf(report.report_payload)
      : await generateScreeningReportPdf(report.report_payload);
  return { buffer, filename: `${report.report_number}.pdf` };
}

export async function getReportsForPatient(supabase, patientId, user = null) {
  const includeArchived = Boolean(user?.roles?.includes(USER_ROLES.ADMIN));
  await getPatientById(supabase, patientId, { includeArchived });
  return listReportsByPatient(supabase, patientId);
}
