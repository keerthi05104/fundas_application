import { USER_ROLES } from '../../constants/clinical.js';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { createSignedReadUrl } from '../../integrations/supabase/storage.service.js';
import { sanitizeScreeningForActor } from '../../utils/actor-projection.js';
import { BadRequestError } from '../../utils/errors.js';
import { getRetinalImageById, linkImageToScreening } from '../images/images.repository.js';
import { getPatientById } from '../patients/patients.repository.js';
import { assertPatientIsWritable } from '../patients/patients.service.js';
import { analyzeRetinalImagePrediction } from '../predictions/predictions.service.js';
import {
  getScreeningBatchWithItems,
  getScreeningSessionById,
  insertBatchImageRows,
  insertScreeningBatch,
  insertScreeningSession,
  listScreeningBatches,
  listScreeningsByPatient,
  listScreeningSessions,
  updateBatchImageRow,
  updateScreeningBatch,
} from './screenings.repository.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function createScreeningSession(supabase, { userId, payload }) {
  const patient = await getPatientById(supabase, payload.patientId);
  assertPatientIsWritable(patient);
  const admin = getSupabaseAdmin();

  let hasImages = false;
  if (payload.leftEyeImageId) {
    const leftImg = await getRetinalImageById(supabase, payload.leftEyeImageId);
    if (leftImg.patient_id !== payload.patientId) {
      throw new BadRequestError('leftEyeImageId does not belong to the specified patient');
    }
    hasImages = true;
  }
  if (payload.rightEyeImageId) {
    const rightImg = await getRetinalImageById(supabase, payload.rightEyeImageId);
    if (rightImg.patient_id !== payload.patientId) {
      throw new BadRequestError('rightEyeImageId does not belong to the specified patient');
    }
    hasImages = true;
  }

  const created = await insertScreeningSession(supabase, {
    patient_id: payload.patientId,
    created_by: userId,
    screening_date: payload.screeningDate || new Date().toISOString(),
    screening_type: payload.screeningType,
    status: hasImages ? 'images_uploaded' : 'created',
    left_eye_image_id: payload.leftEyeImageId || null,
    right_eye_image_id: payload.rightEyeImageId || null,
    clinical_context: payload.clinicalContext || {},
    notes: payload.notes || null,
  });

  if (payload.leftEyeImageId) {
    await linkImageToScreening(admin, payload.leftEyeImageId, created.id);
  }
  if (payload.rightEyeImageId) {
    await linkImageToScreening(admin, payload.rightEyeImageId, created.id);
  }

  return created;
}

export async function getScreeningSessions(supabase, query, user = null) {
  const res = await listScreeningSessions(supabase, query);
  return {
    items: res.items.map((item) => sanitizeScreeningForActor(item, user)),
    total: res.total,
  };
}

export async function getScreeningDetail(supabase, screeningId, user = null) {
  const session = await getScreeningSessionById(supabase, screeningId);
  const [predictionsRes, reviewsRes, reportsRes, linkedImagesRes] = await Promise.all([
    supabase
      .from('predictions')
      .select('*, prediction_probabilities(*), prediction_uncertainties(*), referral_recommendations(*)')
      .eq('screening_session_id', screeningId)
      .order('created_at', { ascending: false }),
    supabase
      .from('doctor_reviews')
      .select('*')
      .eq('screening_session_id', screeningId)
      .order('created_at', { ascending: false }),
    supabase
      .from('screening_reports')
      .select('id, report_number, report_format, status, generated_at')
      .eq('screening_session_id', screeningId)
      .order('generated_at', { ascending: false }),
    supabase
      .from('retinal_images')
      .select('*, image_quality_assessments(*)')
      .eq('screening_session_id', screeningId)
      .is('deleted_at', null)
      .order('created_at', { ascending: true }),
  ]);

  if (predictionsRes.error) throw predictionsRes.error;
  if (reviewsRes.error) throw reviewsRes.error;
  if (reportsRes.error) throw reportsRes.error;
  if (linkedImagesRes.error) throw linkedImagesRes.error;

  // Include left/right images even if linked only via legacy session columns
  const imageMap = new Map((linkedImagesRes.data || []).map((img) => [img.id, img]));
  const extraIds = [session.left_eye_image_id, session.right_eye_image_id].filter(
    (id) => id && !imageMap.has(id)
  );
  if (extraIds.length > 0) {
    const { data: extraImgs } = await supabase
      .from('retinal_images')
      .select('*, image_quality_assessments(*)')
      .in('id', extraIds)
      .is('deleted_at', null);
    for (const img of extraImgs || []) {
      imageMap.set(img.id, img);
    }
  }

  const images = await Promise.all(
    Array.from(imageMap.values()).map(async (img) => {
      const latestQuality = (img.image_quality_assessments || []).sort(
        (a, b) => new Date(b.assessed_at) - new Date(a.assessed_at)
      )[0] || null;
      let signedUrl = null;
      try {
        const signed = await createSignedReadUrl({
          bucket: img.storage_bucket,
          path: img.storage_path,
        });
        signedUrl = signed.signedUrl;
      } catch {
        signedUrl = null;
      }
      return {
        ...img,
        qualityAssessment: latestQuality,
        signedUrl,
      };
    })
  );

  return sanitizeScreeningForActor(
    {
      ...session,
      images,
      predictions: predictionsRes.data || [],
      doctorReviews: reviewsRes.data || [],
      reports: reportsRes.data || [],
    },
    user
  );
}

export async function getScreeningsForPatient(supabase, patientId, user = null) {
  const includeArchived = Boolean(user?.roles?.includes(USER_ROLES.ADMIN));
  await getPatientById(supabase, patientId, { includeArchived });
  const rows = await listScreeningsByPatient(supabase, patientId);
  return rows.map((row) => sanitizeScreeningForActor(row, user));
}

export async function validateCsvPatientMapping(supabase, rows) {
  const { data: patients, error } = await supabase
    .from('patients')
    .select('id, external_patient_code, full_name, consent_status, record_status')
    .is('deleted_at', null);

  if (error) throw error;

  const byId = new Map();
  const byCode = new Map();
  for (const p of patients || []) {
    byId.set(p.id.toLowerCase(), p);
    byCode.set(p.external_patient_code.trim().toLowerCase(), p);
  }

  const resolvedRows = rows.map((row, index) => {
    const key = row.patientIdentifier.trim().toLowerCase();
    const matchedPatient = UUID_REGEX.test(key) ? byId.get(key) : byCode.get(key);
    const isWritable = Boolean(matchedPatient && matchedPatient.record_status === 'active');
    return {
      rowIndex: index + 1,
      patientIdentifier: row.patientIdentifier,
      filename: row.filename,
      eyeSide: row.eyeSide || 'unknown',
      matched: isWritable,
      patient: matchedPatient || null,
      error: !matchedPatient
        ? `No accessible patient found matching "${row.patientIdentifier}"`
        : !isWritable
          ? `Patient "${row.patientIdentifier}" is in read-only mode (${matchedPatient.record_status})`
          : null,
    };
  });

  const unmatchedCount = resolvedRows.filter((r) => !r.matched).length;

  return {
    totalRows: resolvedRows.length,
    matchedCount: resolvedRows.length - unmatchedCount,
    unmatchedCount,
    rows: resolvedRows,
  };
}

async function processBatchItems({ supabase, admin, userId, batchId, batchItems, modelVersionId, includeGradcam }) {
  for (const row of batchItems) {
    await updateBatchImageRow(admin, row.id, { status: 'processing', error_message: null });
    try {
      const prediction = await analyzeRetinalImagePrediction(supabase, {
        userId,
        screeningSessionId: row.screening_session_id,
        imageId: row.image_id,
        modelVersionId: modelVersionId || null,
        includeGradcam,
      });
      await updateBatchImageRow(admin, row.id, {
        status: 'completed',
        prediction_id: prediction.id,
        error_message: null,
        processed_at: new Date().toISOString(),
      });
    } catch (err) {
      await updateBatchImageRow(admin, row.id, {
        status: 'failed',
        error_message: err.message,
        processed_at: new Date().toISOString(),
      });
    }
  }

  const { data: refreshedItems, error } = await admin
    .from('screening_batch_images')
    .select('status')
    .eq('batch_id', batchId);
  if (error) throw error;

  const processedCount = (refreshedItems || []).filter((i) => i.status === 'completed').length;
  const failedCount = (refreshedItems || []).filter((i) => i.status === 'failed').length;

  let finalBatchStatus = 'completed';
  if (failedCount > 0 && processedCount > 0) {
    finalBatchStatus = 'partial_failure';
  } else if (failedCount > 0 && processedCount === 0) {
    finalBatchStatus = 'failed';
  }

  await updateScreeningBatch(admin, batchId, {
    status: finalBatchStatus,
    processed_images: processedCount,
    failed_images: failedCount,
    completed_at: new Date().toISOString(),
  });
}

export async function createAndProcessBatchScreening(supabase, { userId, payload }) {
  const admin = getSupabaseAdmin();

  // Verify access and active writable status to every patient, image, and optional screening session upfront via RLS
  const verifiedItems = [];
  for (const item of payload.items) {
    const patient = await getPatientById(supabase, item.patientId);
    assertPatientIsWritable(patient);
    const img = await getRetinalImageById(supabase, item.imageId);
    if (img.patient_id !== item.patientId) {
      throw new BadRequestError(`Image ${item.imageId} does not belong to patient ${item.patientId}`);
    }
    if (item.screeningSessionId) {
      const existingSession = await getScreeningSessionById(supabase, item.screeningSessionId);
      if (existingSession.patient_id !== item.patientId) {
        throw new BadRequestError(
          `screeningSessionId ${item.screeningSessionId} does not belong to patient ${item.patientId}`
        );
      }
    }
    verifiedItems.push({
      patientId: item.patientId,
      image: img,
      screeningSessionId: item.screeningSessionId || null,
    });
  }

  const batch = await insertScreeningBatch(supabase, {
    created_by: userId,
    batch_name: payload.batchName,
    status: 'processing',
    total_images: verifiedItems.length,
    processed_images: 0,
    failed_images: 0,
    metadata: payload.mappingMetadata || {},
    started_at: new Date().toISOString(),
  });

  // Group images without an explicit screeningSessionId by patientId so left + right eyes
  // for the same patient in a batch share a single unified screening session
  const sessionByPatient = new Map();
  const batchRowsToInsert = [];

  for (const entry of verifiedItems) {
    let targetSessionId = entry.screeningSessionId;

    if (!targetSessionId) {
      if (sessionByPatient.has(entry.patientId)) {
        targetSessionId = sessionByPatient.get(entry.patientId);
      } else {
        const screening = await insertScreeningSession(supabase, {
          patient_id: entry.patientId,
          batch_id: batch.id,
          created_by: userId,
          screening_type: 'batch',
          status: 'images_uploaded',
          left_eye_image_id: entry.image.eye_side === 'left' ? entry.image.id : null,
          right_eye_image_id: entry.image.eye_side === 'right' ? entry.image.id : null,
          notes: `Created via batch ${batch.batch_name}`,
        });
        targetSessionId = screening.id;
        sessionByPatient.set(entry.patientId, targetSessionId);
      }
    }

    // Link image to screening session and update empty eye slot
    await linkImageToScreening(admin, entry.image.id, targetSessionId);
    if (entry.image.eye_side === 'left' || entry.image.eye_side === 'right') {
      const slotCol = entry.image.eye_side === 'left' ? 'left_eye_image_id' : 'right_eye_image_id';
      await admin
        .from('screening_sessions')
        .update({ [slotCol]: entry.image.id })
        .eq('id', targetSessionId)
        .is(slotCol, null);
    }

    batchRowsToInsert.push({
      batch_id: batch.id,
      patient_id: entry.patientId,
      image_id: entry.image.id,
      screening_session_id: targetSessionId,
      status: payload.runPredictions ? 'queued' : 'completed',
      attempt_count: 1,
    });
  }

  const savedBatchItems = await insertBatchImageRows(admin, batchRowsToInsert);

  if (payload.runPredictions) {
    await processBatchItems({
      supabase,
      admin,
      userId,
      batchId: batch.id,
      batchItems: savedBatchItems,
      modelVersionId: payload.modelVersionId,
      includeGradcam: payload.includeGradcam,
    });
  } else {
    await updateScreeningBatch(admin, batch.id, {
      status: 'completed',
      processed_images: savedBatchItems.length,
      failed_images: 0,
      completed_at: new Date().toISOString(),
    });
  }

  return getScreeningBatchWithItems(supabase, batch.id);
}

export async function retryFailedBatchItems(supabase, { userId, batchId, payload }) {
  const admin = getSupabaseAdmin();
  const batch = await getScreeningBatchWithItems(supabase, batchId);

  const failedRows = (batch.items || []).filter((item) => item.status === 'failed');
  if (failedRows.length === 0) {
    return batch;
  }

  const uniquePatientIds = [...new Set(failedRows.map((row) => row.patient_id).filter(Boolean))];
  for (const pid of uniquePatientIds) {
    const patient = await getPatientById(supabase, pid);
    assertPatientIsWritable(patient);
  }

  await updateScreeningBatch(admin, batchId, { status: 'processing' });
  for (const row of failedRows) {
    await updateBatchImageRow(admin, row.id, {
      status: 'queued',
      attempt_count: (row.attempt_count || 1) + 1,
    });
  }

  await processBatchItems({
    supabase,
    admin,
    userId,
    batchId,
    batchItems: failedRows,
    modelVersionId: payload.modelVersionId,
    includeGradcam: payload.includeGradcam,
  });

  return getScreeningBatchWithItems(supabase, batchId);
}

export async function getBatchesList(supabase, query) {
  return listScreeningBatches(supabase, query);
}

export async function getBatchScreeningStatus(supabase, batchId) {
  return getScreeningBatchWithItems(supabase, batchId);
}
