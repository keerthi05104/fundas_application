import { NotFoundError } from '../../utils/errors.js';

export async function insertAnalysisSession(supabaseAdmin, row) {
  const { data, error } = await supabaseAdmin
    .from('ai_analysis_sessions')
    .insert(row)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function insertAnalysisMessages(supabaseAdmin, rows) {
  if (!rows.length) return [];
  const { data, error } = await supabaseAdmin
    .from('ai_analysis_messages')
    .insert(rows)
    .select('*');
  if (error) throw error;
  return data || [];
}

export async function insertAnalysisEvidence(supabaseAdmin, rows) {
  if (!rows.length) return [];
  const { data, error } = await supabaseAdmin
    .from('ai_analysis_evidence')
    .insert(rows)
    .select('*');
  if (error) throw error;
  return data || [];
}

export async function getAnalysisSessionWithDetails(supabase, analysisId) {
  const { data: session, error } = await supabase
    .from('ai_analysis_sessions')
    .select('*')
    .eq('id', analysisId)
    .maybeSingle();

  if (error) throw error;
  if (!session) throw new NotFoundError(`AI analysis session not found: ${analysisId}`);

  const [msgsRes, evRes] = await Promise.all([
    supabase
      .from('ai_analysis_messages')
      .select('*')
      .eq('analysis_session_id', analysisId)
      .order('created_at', { ascending: true }),
    supabase
      .from('ai_analysis_evidence')
      .select('*')
      .eq('analysis_session_id', analysisId)
      .order('created_at', { ascending: true }),
  ]);

  if (msgsRes.error) throw msgsRes.error;
  if (evRes.error) throw evRes.error;

  return {
    ...session,
    messages: msgsRes.data || [],
    evidence: evRes.data || [],
  };
}
