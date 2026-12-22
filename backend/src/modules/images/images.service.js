import crypto from 'node:crypto';
import { getStorageConfig } from '../../config/storage.config.js';
import { getSupabaseAdmin } from '../../config/supabase.js';
import {
  createSignedReadUrl,
  deletePrivateFile,
  uploadPrivateFile,
} from '../../integrations/supabase/storage.service.js';
import { sanitizeImageForActor } from '../../utils/actor-projection.js';
import { BadRequestError } from '../../utils/errors.js';
import { getLogger } from '../../utils/logger.js';
import { inspectAndValidateFundusImage } from '../../utils/image-metadata.js';
import { getPatientById } from '../patients/patients.repository.js';
import { assertPatientIsWritable } from '../patients/patients.service.js';
import { getScreeningSessionById } from '../screenings/screenings.repository.js';
import {
  getLatestQualityAssessment,
  getRetinalImageById,
  insertQualityAssessment,
  insertRetinalImage,
  listRetinalImages,
  softDeleteRetinalImage,
} from './images.repository.js';

export async function uploadRetinalImage(supabase, { userId, file, metadata }) {
  if (!file || !file.buffer) {
    
    throw new BadRequestError('Missing image file in multipart field "image"');
  }

  // Enforce patient ownership/access via RLS and active write status before touching Storage
  const patient = await getPatientById(supabase, metadata.patientId);
  assertPatientIsWritable(patient);

  if (metadata.screeningSessionId) {
    const screening = await getScreeningSessionById(supabase, metadata.screeningSessionId);
    if (screening.patient_id !== metadata.patientId) {
      throw new BadRequestError('screeningSessionId does not belong to the specified patientId');
    }
  }

  const inspected = inspectAndValidateFundusImage(file.buffer, file.mimetype);
  const admin = getSupabaseAdmin();

  const storageConfig = getStorageConfig();
  const bucket = storageConfig.buckets.images;
  const imageUuid = crypto.randomUUID();
  const storagePath = `${userId}/${metadata.patientId}/${imageUuid}.${inspected.extension}`;

  await uploadPrivateFile({
    bucket,
    path: storagePath,
    buffer: file.buffer,
    contentType: inspected.mimeType,
  });

  let imageRecord;
  try {
    imageRecord = await insertRetinalImage(supabase, {
      id: imageUuid,
      patient_id: metadata.patientId,
      screening_session_id: metadata.screeningSessionId || null,
      uploaded_by: userId,
      eye_side: metadata.eyeSide || 'unknown',
      storage_bucket: bucket,
      storage_path: storagePath,
      original_filename: file.originalname || `fundus.${inspected.extension}`,
      mime_type: inspected.mimeType,
      file_size_bytes: inspected.fileSizeBytes,
      sha256_hash: inspected.sha256Hash,
      width_px: inspected.widthPx,
      height_px: inspected.heightPx,
      camera_model: metadata.cameraModel || null,
      field_of_view: metadata.fieldOfView || null,
      dilation_status: metadata.dilationStatus || 'unknown',
      capture_timestamp: metadata.captureTimestamp || null,
      exif_metadata: {
        originalMimeType: file.mimetype,
        detectedMimeType: inspected.mimeType,
      },
      processing_status: 'validated',
    });
  } catch (err) {
    // Roll back orphan storage object if DB insert fails
    await deletePrivateFile({ bucket, path: storagePath }).catch(() => {});
    throw err;
  }

  // Link eye slot on screening_sessions if a session was specified and slot is empty
  if (metadata.screeningSessionId && (metadata.eyeSide === 'left' || metadata.eyeSide === 'right')) {
    const slotCol = metadata.eyeSide === 'left' ? 'left_eye_image_id' : 'right_eye_image_id';
    const { error: slotErr } = await admin
      .from('screening_sessions')
      .update({ [slotCol]: imageRecord.id })
      .eq('id', metadata.screeningSessionId)
      .is(slotCol, null);
    if (slotErr) {
      getLogger().warn(
        {
          err: slotErr.message,
          imageId: imageRecord.id,
          screeningSessionId: metadata.screeningSessionId,
        },
        'Failed to auto-link uploaded image to screening_sessions eye slot'
      );
    }
  }

  let initialQuality;
  let signed;
  try {
    initialQuality = await insertQualityAssessment(admin, {
      image_id: imageRecord.id,
      assessed_by_user_id: userId,
      assessment_source: 'automated',
      quality_grade: inspected.widthPx >= 224 && inspected.heightPx >= 224 ? 'gradable' : 'borderline',
      notes: `Validated ${inspected.mimeType} (${inspected.widthPx}x${inspected.heightPx})`,
    });

    signed = await createSignedReadUrl({ bucket, path: storagePath });
  } catch (err) {
    // Compensating cleanup so partial DB/Storage records do not remain orphaned on post-insert failure
    await admin.from('retinal_images').delete().eq('id', imageRecord.id).catch(() => {});
    await deletePrivateFile({ bucket, path: storagePath }).catch(() => {});
    throw err;
  }

  return {
    ...imageRecord,
    qualityAssessment: initialQuality,
    signedUrl: signed.signedUrl,
    signedUrlExpiresInSeconds: signed.expiresInSeconds,
  };
}

export async function getRetinalImagesList(supabase, query, user = null) {
  const { items, total } = await listRetinalImages(supabase, query);
  const enriched = await Promise.all(
    items.map(async (img) => {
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
      } catch (err) {
        getLogger().warn(
          { err: err?.message, imageId: img.id, bucket: img.storage_bucket },
          'Failed to create signed read URL for retinal image'
        );
        signedUrl = null;
      }
      return sanitizeImageForActor(
        {
          ...img,
          qualityAssessment: latestQuality,
          signedUrl,
        },
        user
      );
    })
  );
  return { items: enriched, total };
}

export async function getRetinalImageWithSignedUrl(supabase, imageId, user = null) {
  const image = await getRetinalImageById(supabase, imageId);
  const [qualityAssessment, signed] = await Promise.all([
    getLatestQualityAssessment(supabase, imageId),
    createSignedReadUrl({
      bucket: image.storage_bucket,
      path: image.storage_path,
    }),
  ]);

  return sanitizeImageForActor(
    {
      ...image,
      qualityAssessment,
      signedUrl: signed.signedUrl,
      signedUrlExpiresInSeconds: signed.expiresInSeconds,
    },
    user
  );
}

export async function recordImageQualityAssessment(supabase, { userId, imageId, payload }) {
  const image = await getRetinalImageById(supabase, imageId);
  const patient = await getPatientById(supabase, image.patient_id);
  assertPatientIsWritable(patient);
  const admin = getSupabaseAdmin();
  return insertQualityAssessment(admin, {
    image_id: imageId,
    assessed_by_user_id: userId,
    assessment_source: payload.assessmentSource,
    quality_grade: payload.qualityGrade,
    quality_score: payload.qualityScore ?? null,
    blur_score: payload.blurScore ?? null,
    illumination_score: payload.illuminationScore ?? null,
    foreground_ratio: payload.foregroundRatio ?? null,
    artifact_flags: payload.artifactFlags || [],
    notes: payload.notes || null,
  });
}

export async function deleteRetinalImage(supabase, imageId) {
  const image = await getRetinalImageById(supabase, imageId);
  const patient = await getPatientById(supabase, image.patient_id);
  assertPatientIsWritable(patient);
  const deleted = await softDeleteRetinalImage(supabase, imageId);
  await deletePrivateFile({
    bucket: deleted.storage_bucket,
    path: deleted.storage_path,
  }).catch(() => {});
  return deleted;
}
