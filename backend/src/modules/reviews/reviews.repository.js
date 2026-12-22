import { NotFoundError } from '../../utils/errors.js';

export async function insertDoctorReview(supabase, row) {
  const { data, error } = await supabase
    .from('doctor_reviews')
    .insert(row)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function getDoctorReviewById(supabase, reviewId) {
  const { data, error } = await supabase
    .from('doctor_reviews')
    .select('*, predictions(id, dr_grade, dr_label, dr_confidence, glaucoma_detected, glaucoma_probability, model_version_id)')
    .eq('id', reviewId)
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new NotFoundError(`Doctor review not found: ${reviewId}`);
  return data;
}

export async function updateDoctorReviewById(supabase, reviewId, updates) {
  const { data, error } = await supabase
    .from('doctor_reviews')
    .update(updates)
    .eq('id', reviewId)
    .select('*')
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new NotFoundError(`Doctor review not found: ${reviewId}`);
  return data;
}
