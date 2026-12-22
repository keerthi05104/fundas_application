-- 0006_research_and_monitoring.sql
-- Research evaluation (Gaps 3, 4, 6, 8) and system monitoring / audit logging.

-- ============================================================================
-- 1. RESEARCH EVALUATION INFRASTRUCTURE
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.research_datasets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    dataset_key TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    source_name TEXT NOT NULL,
    source_url TEXT,
    version TEXT NOT NULL DEFAULT '1.0',
    split_role TEXT NOT NULL CHECK (
        split_role IN ('training', 'validation', 'internal_test', 'external_validation')
    ),
    is_locked_external BOOLEAN NOT NULL DEFAULT FALSE,
    total_samples INTEGER CHECK (total_samples >= 0),
    dr_labeled_samples INTEGER CHECK (dr_labeled_samples >= 0),
    glaucoma_labeled_samples INTEGER CHECK (glaucoma_labeled_samples >= 0),
    leakage_check_notes TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    -- Prevent an external validation dataset from ever being marked as training
    CONSTRAINT chk_external_lock CHECK (NOT (is_locked_external AND split_role = 'training'))
);

CREATE TRIGGER trg_research_datasets_updated_at
    BEFORE UPDATE ON public.research_datasets
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.dataset_evaluations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    evaluation_run_id UUID NOT NULL REFERENCES public.model_evaluation_runs(id) ON DELETE CASCADE,
    dataset_id UUID NOT NULL REFERENCES public.research_datasets(id) ON DELETE RESTRICT,
    model_version_id UUID NOT NULL REFERENCES public.model_versions(id) ON DELETE CASCADE,
    is_external_validation BOOLEAN NOT NULL DEFAULT FALSE,
    sample_count INTEGER NOT NULL CHECK (sample_count >= 0),
    dr_accuracy NUMERIC(6, 5),
    dr_macro_f1 NUMERIC(6, 5),
    dr_weighted_f1 NUMERIC(6, 5),
    dr_qwk NUMERIC(6, 5),
    dr_macro_roc_auc NUMERIC(6, 5),
    glaucoma_accuracy NUMERIC(6, 5),
    glaucoma_sensitivity NUMERIC(6, 5),
    glaucoma_specificity NUMERIC(6, 5),
    glaucoma_precision NUMERIC(6, 5),
    glaucoma_f1 NUMERIC(6, 5),
    glaucoma_roc_auc NUMERIC(6, 5),
    glaucoma_pr_auc NUMERIC(6, 5),
    per_class_metrics JSONB NOT NULL DEFAULT '[]'::jsonb,
    confusion_matrix JSONB,
    calibration_metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
    evaluated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_dataset_evals_model_version ON public.dataset_evaluations(model_version_id, evaluated_at DESC);
CREATE INDEX IF NOT EXISTS idx_dataset_evals_dataset ON public.dataset_evaluations(dataset_id);

CREATE TABLE IF NOT EXISTS public.fairness_evaluations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    dataset_evaluation_id UUID REFERENCES public.dataset_evaluations(id) ON DELETE CASCADE,
    model_version_id UUID NOT NULL REFERENCES public.model_versions(id) ON DELETE CASCADE,
    grouping_attribute TEXT NOT NULL, -- e.g., 'dataset_source', 'age_band', 'sex', 'camera_type'
    group_value TEXT NOT NULL,        -- e.g., 'missing_metadata', 'ODIR', 'APTOS', 'female'
    sample_count INTEGER NOT NULL CHECK (sample_count >= 0),
    missing_metadata_count INTEGER NOT NULL DEFAULT 0,
    dr_macro_f1 NUMERIC(6, 5),
    dr_sensitivity_referable NUMERIC(6, 5),
    glaucoma_sensitivity NUMERIC(6, 5),
    glaucoma_specificity NUMERIC(6, 5),
    false_negative_rate NUMERIC(6, 5),
    false_positive_rate NUMERIC(6, 5),
    metrics_detail JSONB NOT NULL DEFAULT '{}'::jsonb,
    fairness_caveat TEXT NOT NULL DEFAULT 'Group-wise empirical summary only; does not imply clinical fairness parity without prospective validation.',
    evaluated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);051

CREATE INDEX IF NOT EXISTS idx_fairness_evals_version ON public.fairness_evaluations(model_version_id, grouping_attribute);

CREATE TABLE IF NOT EXISTS public.model_comparison_results (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    comparison_name TEXT NOT NULL,
    baseline_model_version_id UUID NOT NULL REFERENCES public.model_versions(id) ON DELETE CASCADE,
    candidate_model_version_id UUID NOT NULL REFERENCES public.model_versions(id) ON DELETE CASCADE,
    dataset_id UUID REFERENCES public.research_datasets(id) ON DELETE SET NULL,
    metric_deltas JSONB NOT NULL DEFAULT '{}'::jsonb,
    statistical_tests JSONB NOT NULL DEFAULT '{}'::jsonb,
    notes TEXT,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    CONSTRAINT chk_different_versions CHECK (baseline_model_version_id <> candidate_model_version_id)
);

CREATE INDEX IF NOT EXISTS idx_model_comparisons_created ON public.model_comparison_results(created_at DESC);

CREATE TABLE IF NOT EXISTS public.class_distribution_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    dataset_id UUID NOT NULL REFERENCES public.research_datasets(id) ON DELETE CASCADE,
    disease_task TEXT NOT NULL CHECK (disease_task IN ('diabetic_retinopathy', 'glaucoma')),
    class_counts JSONB NOT NULL,
    class_percentages JSONB NOT NULL,
    imbalance_ratio NUMERIC(10, 4),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_class_dist_dataset ON public.class_distribution_reports(dataset_id);

-- ============================================================================
-- 2. MONITORING, JOBS & AUDIT LOGGING
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.inference_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    prediction_id UUID REFERENCES public.predictions(id) ON DELETE SET NULL,
    screening_session_id UUID REFERENCES public.screening_sessions(id) ON DELETE SET NULL,
    image_id UUID REFERENCES public.retinal_images(id) ON DELETE SET NULL,
    requested_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    job_type TEXT NOT NULL CHECK (job_type IN ('single_prediction', 'batch_prediction', 'gradcam', 'quality_check')),
    status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'succeeded', 'retrying', 'failed')),
    attempt_count INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 3,
    external_request_id TEXT,
    error_code TEXT,
    error_message TEXT,
    started_at TIMESTAMPTZ,
    finished_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_inference_jobs_status ON public.inference_jobs(status, created_at DESC);

CREATE TRIGGER trg_inference_jobs_updated_at
    BEFORE UPDATE ON public.inference_jobs
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    actor_role TEXT,
    action TEXT NOT NULL,
    resource_type TEXT NOT NULL,
    resource_id TEXT,
    request_method TEXT,
    request_path TEXT,
    status_code INTEGER,
    ip_address INET,
    user_agent TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON public.audit_logs(actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_resource ON public.audit_logs(resource_type, resource_id);

CREATE TABLE IF NOT EXISTS public.system_error_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    correlation_id TEXT,
    service_name TEXT NOT NULL DEFAULT 'express-backend',
    severity TEXT NOT NULL DEFAULT 'error' CHECK (severity IN ('warn', 'error', 'critical')),
    error_code TEXT,
    message TEXT NOT NULL,
    stack_trace TEXT,
    context JSONB NOT NULL DEFAULT '{}'::jsonb,
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_system_error_logs_created ON public.system_error_logs(created_at DESC);
