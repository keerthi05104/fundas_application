import { NotFoundError } from '../../utils/errors.js';
import { getPaginationRange } from '../../utils/pagination.js';

export async function insertScreeningSession(supabase, row) {
  const { data, error } = await supabase
    .from('screening_sessions')
    .insert(row)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function listScreeningSessions(supabase, { page, limit, patientId, status }) {
  const { from, to } = getPaginationRange(page, limit);
  let query = supabase
    .from('screening_sessions')
    .select('*, patients(id, external_patient_code, full_name)', { count: 'exact' })
    .order('screening_date', { ascending: false })
    .range(from, to);

  if (patientId) query = query.eq('patient_id', patientId);
  if (status) query = query.eq('status', status);

  const { data, error, count } = await query;
  if (error) throw error;
  return { items: data || [], total: count || 0 };
}

export async function getScreeningSessionById(supabase, screeningId) {
  const { data, error } = await supabase
    .from('screening_sessions')
    .select('*, patients(id, external_patient_code, full_name, consent_status)')
    .eq('id', screeningId)
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new NotFoundError(`Screening session not found: ${screeningId}`);
  return data;
}

export async function listScreeningsByPatient(supabase, patientId) {
  const { data, error } = await supabase
    .from('screening_sessions')
    .select('*')
    .eq('patient_id', patientId)
    .order('screening_date', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function updateScreeningSessionStatus(supabaseAdmin, screeningId, status) {
  const { error } = await supabaseAdmin
    .from('screening_sessions')
    .update({ status })
    .eq('id', screeningId);
  if (error) throw error;
}

export async function insertScreeningBatch(supabase, row) {
  const { data, error } = await supabase
    .from('screening_batches')
    .insert(row)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function listScreeningBatches(supabase, { page = 1, limit = 20 }) {
  const { from, to } = getPaginationRange(page, limit);
  const { data, error, count } = await supabase
    .from('screening_batches')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to);

  if (error) throw error;
  return { items: data || [], total: count || 0 };
}

export async function insertBatchImageRows(supabaseAdmin, rows) {
  const { data, error } = await supabaseAdmin
    .from('screening_batch_images')
    .insert(rows)
    .select('*');
  if (error) throw error;
  return data || [];
}

export async function updateBatchImageRow(supabaseAdmin, rowId, updates) {
  const { error } = await supabaseAdmin
    .from('screening_batch_images')
    .update(updates)
    .eq('id', rowId);
  if (error) throw error;
}

export async function updateScreeningBatch(supabaseAdmin, batchId, updates) {
  const { data, error } = await supabaseAdmin
    .from('screening_batches')
    .update(updates)
    .eq('id', batchId)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function getScreeningBatchWithItems(supabase, batchId) {
  const { data: batch, error } = await supabase
    .from('screening_batches')
    .select('*')
    .eq('id', batchId)
    .maybeSingle();

  if (error) throw error;
  if (!batch) throw new NotFoundError(`Screening batch not found: ${batchId}`);

  const { data: items, error: itemsErr } = await supabase
    .from('screening_batch_images')
    .select(
      '*, patients(id, external_patient_code, full_name), retinal_images(id, original_filename, eye_side, width_px, height_px, processing_status), screening_sessions(id, screening_date, status), predictions(id, status, dr_grade, dr_label, dr_confidence, glaucoma_detected, glaucoma_probability, uncertain_prediction, error_message, predicted_at)'
    )
    .eq('batch_id', batchId)
    .order('created_at', { ascending: true });
  if (itemsErr) throw itemsErr;

  return {
    ...batch,
    items: items || [],
  };
}
