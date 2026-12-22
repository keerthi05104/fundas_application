import { getSupabaseAdmin } from '../../config/supabase.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors.js';

export async function listRegisteredModels(supabase) {
  const { data, error } = await supabase
    .from('ai_models')
    .select('*, model_versions(*)')
    .order('is_active', { ascending: false })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function registerModelAndVersion(payload) {
  const admin = getSupabaseAdmin();

  let { data: model, error: modelErr } = await admin
    .from('ai_models')
    .select('*')
    .eq('model_key', payload.modelKey)
    .maybeSingle();
  if (modelErr) throw modelErr;

  if (!model) {
    const { data: createdModel, error: createErr } = await admin
      .from('ai_models')
      .insert({
        model_key: payload.modelKey,
        display_name: payload.displayName || payload.modelKey,
        architecture: payload.architecture || payload.backboneName,
        task_type: payload.taskType || 'multi_task_dr_glaucoma',
        is_foundation_candidate: payload.isFoundationCandidate,
        is_active: false, // Never auto-replace the active baseline model
      })
      .select('*')
      .single();
    if (createErr) throw createErr;
    model = createdModel;
  }

  const { data: version, error: verErr } = await admin
    .from('model_versions')
    .insert({
      model_id: model.id,
      version_tag: payload.versionTag,
      git_ref: payload.gitRef || null,
      commit_sha: payload.commitSha || null,
      backbone_name: payload.backboneName,
      input_size: payload.inputSize,
      dropout_rate: payload.dropoutRate,
      checkpoint_filename: payload.checkpointFilename || null,
      checkpoint_sha256: payload.checkpointSha256 || null,
      checkpoint_epoch: payload.checkpointEpoch ?? null,
      training_config: payload.trainingConfig || {},
      supported_outputs: payload.supportedOutputs || {},
      status: 'registered',
      is_default: false,
    })
    .select('*')
    .single();
  if (verErr) throw verErr;

  return { model, version };
}

export async function listResearchDatasets(supabase) {
  const { data, error } = await supabase
    .from('research_datasets')
    .select('*, class_distribution_reports(*)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function createResearchDataset(payload) {
  const admin = getSupabaseAdmin();
  if (payload.isLockedExternal && payload.splitRole === 'training') {
    throw new BadRequestError(
      'Data leakage prevention: an external validation dataset cannot be assigned splitRole "training".'
    );
  }

  const { data, error } = await admin
    .from('research_datasets')
    .insert({
      dataset_key: payload.datasetKey,
      name: payload.name,
      source_name: payload.sourceName,
      source_url: payload.sourceUrl || null,
      version: payload.version,
      split_role: payload.splitRole,
      is_locked_external: payload.isLockedExternal,
      total_samples: payload.totalSamples ?? null,
      dr_labeled_samples: payload.drLabeledSamples ?? null,
      glaucoma_labeled_samples: payload.glaucomaLabeledSamples ?? null,
      leakage_check_notes: payload.leakageCheckNotes || null,
      metadata: payload.metadata || {},
    })
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function listEvaluations(supabase, { modelVersionId = null, externalOnly = false } = {}) {
  let query = supabase
    .from('dataset_evaluations')
    .select('*, research_datasets(dataset_key, name, source_name, split_role, is_locked_external), model_versions(version_tag, backbone_name), model_evaluation_runs(run_name, evaluation_scope, training_config, imbalance_strategy)')
    .order('evaluated_at', { ascending: false });

  if (modelVersionId) query = query.eq('model_version_id', modelVersionId);
  if (externalOnly) query = query.eq('is_external_validation', true);

  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function recordEvaluationRun(userId, payload) {
  const admin = getSupabaseAdmin();

  const [mvRes, dsRes] = await Promise.all([
    admin.from('model_versions').select('*').eq('id', payload.modelVersionId).maybeSingle(),
    admin.from('research_datasets').select('*').eq('id', payload.datasetId).maybeSingle(),
  ]);

  if (mvRes.error) throw mvRes.error;
  if (dsRes.error) throw dsRes.error;
  if (!mvRes.data) throw new NotFoundError(`Model version not found: ${payload.modelVersionId}`);
  if (!dsRes.data) throw new NotFoundError(`Research dataset not found: ${payload.datasetId}`);

  // Gap 3 leakage guard: prevent evaluating an external_validation run against a training split
  if (payload.evaluationScope === 'external_validation' && dsRes.data.split_role === 'training') {
    throw new ConflictError(
      'Data leakage blocked: external_validation evaluation cannot run against a training split dataset.'
    );
  }

  const { data: evalRun, error: runErr } = await admin
    .from('model_evaluation_runs')
    .insert({
      model_version_id: payload.modelVersionId,
      created_by: userId,
      run_name: payload.runName,
      evaluation_scope: payload.evaluationScope,
      training_config: payload.trainingConfig || {},
      imbalance_strategy: payload.imbalanceStrategy || {},
      metrics_summary: {
        drMacroF1: payload.drMacroF1 ?? null,
        drQwk: payload.drQwk ?? null,
        glaucomaRocAuc: payload.glaucomaRocAuc ?? null,
      },
      confusion_matrix: payload.confusionMatrix ?? null,
      class_metrics: payload.perClassMetrics || [],
      status: 'completed',
      completed_at: new Date().toISOString(),
      notes: payload.notes || null,
    })
    .select('*')
    .single();
  if (runErr) throw runErr;

  const { data: dsEval, error: dsEvalErr } = await admin
    .from('dataset_evaluations')
    .insert({
      evaluation_run_id: evalRun.id,
      dataset_id: payload.datasetId,
      model_version_id: payload.modelVersionId,
      is_external_validation:
        payload.evaluationScope === 'external_validation' || dsRes.data.split_role === 'external_validation',
      sample_count: payload.sampleCount,
      dr_accuracy: payload.drAccuracy ?? null,
      dr_macro_f1: payload.drMacroF1 ?? null,
      dr_weighted_f1: payload.drWeightedF1 ?? null,
      dr_qwk: payload.drQwk ?? null,
      dr_macro_roc_auc: payload.drMacroRocAuc ?? null,
      glaucoma_accuracy: payload.glaucomaAccuracy ?? null,
      glaucoma_sensitivity: payload.glaucomaSensitivity ?? null,
      glaucoma_specificity: payload.glaucomaSpecificity ?? null,
      glaucoma_precision: payload.glaucomaPrecision ?? null,
      glaucoma_f1: payload.glaucomaF1 ?? null,
      glaucoma_roc_auc: payload.glaucomaRocAuc ?? null,
      glaucoma_pr_auc: payload.glaucomaPrAuc ?? null,
      per_class_metrics: payload.perClassMetrics || [],
      confusion_matrix: payload.confusionMatrix ?? null,
      calibration_metrics: payload.calibrationMetrics || {},
    })
    .select('*')
    .single();
  if (dsEvalErr) throw dsEvalErr;

  return { evaluationRun: evalRun, datasetEvaluation: dsEval };
}

export async function listComparisons(supabase) {
  const { data, error } = await supabase
    .from('model_comparison_results')
    .select(
      '*, baseline:baseline_model_version_id(id, version_tag, backbone_name), candidate:candidate_model_version_id(id, version_tag, backbone_name), research_datasets(dataset_key, name, split_role)'
    )
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function createComparison(userId, payload) {
  if (payload.baselineModelVersionId === payload.candidateModelVersionId) {
    throw new BadRequestError('baselineModelVersionId and candidateModelVersionId must differ');
  }
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('model_comparison_results')
    .insert({
      comparison_name: payload.comparisonName,
      baseline_model_version_id: payload.baselineModelVersionId,
      candidate_model_version_id: payload.candidateModelVersionId,
      dataset_id: payload.datasetId || null,
      metric_deltas: payload.metricDeltas,
      statistical_tests: payload.statisticalTests || {},
      notes: payload.notes || null,
      created_by: userId,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function listFairnessEvaluations(supabase, { modelVersionId = null } = {}) {
  let query = supabase
    .from('fairness_evaluations')
    .select('*, model_versions(version_tag, backbone_name)')
    .order('evaluated_at', { ascending: false });
  if (modelVersionId) query = query.eq('model_version_id', modelVersionId);

  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function recordFairnessEvaluation(payload) {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('fairness_evaluations')
    .insert({
      dataset_evaluation_id: payload.datasetEvaluationId || null,
      model_version_id: payload.modelVersionId,
      grouping_attribute: payload.groupingAttribute,
      group_value: payload.groupValue,
      sample_count: payload.sampleCount,
      missing_metadata_count: payload.missingMetadataCount,
      dr_macro_f1: payload.drMacroF1 ?? null,
      dr_sensitivity_referable: payload.drSensitivityReferable ?? null,
      glaucoma_sensitivity: payload.glaucomaSensitivity ?? null,
      glaucoma_specificity: payload.glaucomaSpecificity ?? null,
      false_negative_rate: payload.falseNegativeRate ?? null,
      false_positive_rate: payload.falsePositiveRate ?? null,
      metrics_detail: payload.metricsDetail || {},
    })
    .select('*')
    .single();
  if (error) throw error;
  return data;
}
