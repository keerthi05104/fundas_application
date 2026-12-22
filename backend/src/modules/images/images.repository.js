import { NotFoundError } from '../../utils/errors.js';
import { getPaginationRange } from '../../utils/pagination.js';

export async function insertRetinalImage(supabase, row) {
  const { data, error } = await supabase
    .from('retinal_images')
    .insert(row)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function listRetinalImages(supabase, { page = 1, limit = 20, patientId, screeningSessionId }) {
  const { from, to } = getPaginationRange(page, limit);
  let query = supabase
    .from('retinal_images')
    .select(
      '*, image_quality_assessments(id, quality_grade, quality_score, notes, assessed_at), predictions(id, screening_session_id, status, dr_grade, dr_label, dr_confidence, glaucoma_detected, glaucoma_probability, uncertain_prediction, predicted_at)',
      { count: 'exact' }
    )
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .range(from, to);

  if (patientId) query = query.eq('patient_id', patientId);
  if (screeningSessionId) query = query.eq('screening_session_id', screeningSessionId);

  const { data, error, count } = await query;
  if (error) throw error;
  return { items: data || [], total: count || 0 };
}

export async function getRetinalImageById(supabase, imageId) {
  const { data, error } = await supabase
    .from('retinal_images')
    .select('*')
    .eq('id', imageId)
    .is('deleted_at', null)
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new NotFoundError(`Retinal image not found: ${imageId}`);
  return data;
}

export async function linkImageToScreening(supabaseAdmin, imageId, screeningSessionId) {
  const { data, error } = await supabaseAdmin
    .from('retinal_images')
    .update({ screening_session_id: screeningSessionId })
    .eq('id', imageId)
    .is('deleted_at', null)
    .select('*')
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function insertQualityAssessment(supabaseAdminOrUser, row) {
  const { data, error } = await supabaseAdminOrUser
    .from('image_quality_assessments')
    .insert(row)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function getLatestQualityAssessment(supabase, imageId) {
  const { data, error } = await supabase
    .from('image_quality_assessments')
    .select('*')
    .eq('image_id', imageId)
    .order('assessed_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function updateImageStatus(supabaseAdmin, imageId, processingStatus) {
  const { data, error } = await supabaseAdmin
    .from('retinal_images')
    .update({ processing_status: processingStatus })
    .eq('id', imageId)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function softDeleteRetinalImage(supabase, imageId) {
  const { data, error } = await supabase
    .from('retinal_images')
    .update({
      processing_status: 'deleted',
      deleted_at: new Date().toISOString(),
    })
    .eq('id', imageId)
    .is('deleted_at', null)
    .select('id, storage_bucket, storage_path, deleted_at')
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new NotFoundError(`Retinal image not found: ${imageId}`);
  return data;
}
