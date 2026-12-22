import { NotFoundError } from '../../utils/errors.js';

export async function resolveModelVersion(supabaseAdmin, modelVersionId = null) {
  let query = supabaseAdmin
    .from('model_versions')
    .select('*, ai_models(*)')
    .limit(1);

  if (modelVersionId) {
    query = query.eq('id', modelVersionId);
  } else {
    query = query.eq('is_default', true).eq('status', 'active');
  }

  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  if (!data) {
    throw new NotFoundError(
      modelVersionId
        ? `Model version not found: ${modelVersionId}`
        : 'No active default model version registered in database'
    );
  }
  return data;
}

export async function createInferenceJob(supabaseAdmin, row) {
  const { data, error } = await supabaseAdmin
    .from('inference_jobs')
    .insert(row)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function updateInferenceJob(supabaseAdmin, jobId, updates) {
  const { error } = await supabaseAdmin
    .from('inference_jobs')
    .update(updates)
    .eq('id', jobId);
  if (error) throw error;
}

export async function createPredictionRecord(supabaseAdmin, row) {
  const { data, error } = await supabaseAdmin
    .from('predictions')
    .insert(row)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function updatePredictionRecord(supabaseAdmin, predictionId, updates) {
  const { data, error } = await supabaseAdmin
    .from('predictions')
    .update(updates)
    .eq('id', predictionId)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function insertPredictionProbabilities(supabaseAdmin, rows) {
  if (!rows.length) return [];
  const { data, error } = await supabaseAdmin
    .from('prediction_probabilities')
    .insert(rows)
    .select('*');
  if (error) throw error;
  return data || [];
}

export async function insertPredictionUncertainties(supabaseAdmin, rows) {
  if (!rows.length) return [];
  const { data, error } = await supabaseAdmin
    .from('prediction_uncertainties')
    .insert(rows)
    .select('*');
  if (error) throw error;
  return data || [];
}

export async function insertPredictionExplanations(supabaseAdmin, rows) {
  if (!rows.length) return [];
  const { data, error } = await supabaseAdmin
    .from('prediction_explanations')
    .insert(rows)
    .select('*');
  if (error) throw error;
  return data || [];
}

export async function insertReferralRecommendation(supabaseAdmin, row) {
  const { data, error } = await supabaseAdmin
    .from('referral_recommendations')
    .insert(row)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function findCompletedPredictionForSessionImage(supabase, screeningSessionId, imageId) {
  const { data, error } = await supabase
    .from('predictions')
    .select('id')
    .eq('screening_session_id', screeningSessionId)
    .eq('image_id', imageId)
    .eq('status', 'completed')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return data;
}

export async function getPredictionWithDetails(supabase, predictionId) {
  const { data: prediction, error } = await supabase
    .from('predictions')
    .select('*, model_versions(version_tag, backbone_name, input_size, git_ref, ai_models(model_key, display_name, architecture))')
    .eq('id', predictionId)
    .maybeSingle();

  if (error) throw error;
  if (!prediction) throw new NotFoundError(`Prediction not found: ${predictionId}`);

  const [probsRes, uncertRes, explRes, refRes] = await Promise.all([
    supabase
      .from('prediction_probabilities')
      .select('*')
      .eq('prediction_id', predictionId)
      .order('disease_task')
      .order('class_index'),
    supabase
      .from('prediction_uncertainties')
      .select('*')
      .eq('prediction_id', predictionId),
    supabase
      .from('prediction_explanations')
      .select('*')
      .eq('prediction_id', predictionId),
    supabase
      .from('referral_recommendations')
      .select('*')
      .eq('prediction_id', predictionId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  if (probsRes.error) throw probsRes.error;
  if (uncertRes.error) throw uncertRes.error;
  if (explRes.error) throw explRes.error;
  if (refRes.error) throw refRes.error;

  return {
    ...prediction,
    probabilities: probsRes.data || [],
    uncertainties: uncertRes.data || [],
    explanations: explRes.data || [],
    referralRecommendation: refRes.data || null,
  };
}

export async function listPredictionsByScreening(supabase, screeningSessionId) {
  const { data, error } = await supabase
    .from('predictions')
    .select(
      '*, model_versions(version_tag, backbone_name), prediction_probabilities(*), prediction_uncertainties(*), prediction_explanations(*), referral_recommendations(*)'
    )
    .eq('screening_session_id', screeningSessionId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data || [];
}
