import { NotFoundError } from '../../utils/errors.js';

export async function insertScreeningReport(supabaseAdmin, row) {
  const { data, error } = await supabaseAdmin
    .from('screening_reports')
    .insert(row)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function getScreeningReportById(supabase, reportId) {
  const { data, error } = await supabase
    .from('screening_reports')
    .select('*')
    .eq('id', reportId)
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new NotFoundError(`Screening report not found: ${reportId}`);
  return data;
}

export async function listReportsByPatient(supabase, patientId) {
  const { data, error } = await supabase
    .from('screening_reports')
    .select('id, screening_session_id, patient_id, report_scope, report_number, report_format, status, generated_at')
    .eq('patient_id', patientId)
    .eq('report_scope', 'screening')
    .order('generated_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function listBatchReports(supabase) {
  const { data, error } = await supabase
    .from('screening_reports')
    .select('id, batch_id, report_scope, report_number, report_format, status, generated_at, report_payload')
    .eq('report_scope', 'batch')
    .order('generated_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return data || [];
}
