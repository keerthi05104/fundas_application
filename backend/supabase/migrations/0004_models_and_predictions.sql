-- 0004_models_and_predictions.sql
-- AI model registry, versioning, artifacts, evaluation runs, and prediction storage.

-- ============================================================================
-- 1. AI MODEL MANAGEMENT
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.ai_models (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    model_key TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    architecture TEXT NOT NULL,
    framework TEXT NOT NULL DEFAULT 'pytorch',
    source_repository TEXT,
    task_type TEXT NOT NULL CHECK (
        task_type IN ('multi_task_dr_glaucoma', 'dr_grading', 'glaucoma_binary', 'foundation_candidate')
    ),
    supports_dr BOOLEAN NOT NULL DEFAULT TRUE,
    supports_glaucoma BOOLEAN NOT NULL DEFAULT FALSE,
    dr_num_classes INTEGER NOT NULL DEFAULT 5,
    is_foundation_candidate BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_ai_models_updated_at
    BEFORE UPDATE ON public.ai_models
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.model_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    model_id UUID NOT NULL REFERENCES public.ai_models(id) ON DELETE CASCADE,
    version_tag TEXT NOT NULL,
    git_ref TEXT,
    commit_sha TEXT,
    backbone_name TEXT NOT NULL,
    input_size INTEGER NOT NULL DEFAULT 288 CHECK (input_size > 0),
    dropout_rate NUMERIC(4, 3) DEFAULT 0.300,
    checkpoint_filename TEXT,
    checkpoint_sha256 TEXT,
    checkpoint_epoch INTEGER,
    training_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    supported_outputs JSONB NOT NULL DEFAULT '{}'::jsonb,
    calibration_metadata JSONB NOT NULL DEFAULT '{"calibrated": false}'::jsonb,
    status TEXT NOT NULL DEFAULT 'registered' CHECK (
        status IN ('registered', 'active', 'deprecated', 'archived')
    ),
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    UNIQUE (model_id, version_tag)
);

CREATE INDEX IF NOT EXISTS idx_model_versions_active ON public.model_versions(status, is_default);

CREATE TRIGGER trg_model_versions_updated_at
    BEFORE UPDATE ON public.model_versions
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.model_artifacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    model_version_id UUID NOT NULL REFERENCES public.model_versions(id) ON DELETE CASCADE,
    artifact_type TEXT NOT NULL CHECK (
        artifact_type IN ('checkpoint', 'config', 'label_map', 'calibration_curve', 'training_history', 'evaluation_report')
    ),
    storage_uri TEXT NOT NULL,
    checksum_sha256 TEXT,
    file_size_bytes BIGINT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_model_artifacts_version ON public.model_artifacts(model_version_id);

CREATE TABLE IF NOT EXISTS public.model_evaluation_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    model_version_id UUID NOT NULL REFERENCES public.model_versions(id) ON DELETE CASCADE,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    run_name TEXT NOT NULL,
    evaluation_scope TEXT NOT NULL CHECK (
        evaluation_scope IN ('internal_validation', 'internal_test', 'external_validation', 'imbalance_experiment', 'fine_tuning')
    ),
    training_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    imbalance_strategy JSONB NOT NULL DEFAULT '{}'::jsonb,
    metrics_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    confusion_matrix JSONB,
    class_metrics JSONB NOT NULL DEFAULT '[]'::jsonb,
    status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('pending', 'running', 'completed', 'failed')),
    started_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    completed_at TIMESTAMPTZ,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_model_eval_runs_version ON public.model_evaluation_runs(model_version_id, created_at DESC);

-- ============================================================================
-- 2. PREDICTIONS, PROBABILITIES, EXPLANATIONS, UNCERTAINTIES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.predictions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    screening_session_id UUID NOT NULL REFERENCES public.screening_sessions(id) ON DELETE CASCADE,
    image_id UUID NOT NULL REFERENCES public.retinal_images(id) ON DELETE CASCADE,
    patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
    model_version_id UUID NOT NULL REFERENCES public.model_versions(id) ON DELETE RESTRICT,
    requested_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    eye_side TEXT NOT NULL DEFAULT 'unknown' CHECK (eye_side IN ('left', 'right', 'unknown')),
    status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'completed', 'failed')),
    is_model_generated BOOLEAN NOT NULL DEFAULT TRUE CHECK (is_model_generated = TRUE),
    -- Simultaneous, non-mutually-exclusive disease outputs (subject to model capabilities)
    dr_supported BOOLEAN NOT NULL DEFAULT TRUE,
    dr_grade INTEGER CHECK (dr_grade >= 0 AND dr_grade <= 4),
    dr_label TEXT,
    dr_confidence NUMERIC(6, 5) CHECK (dr_confidence >= 0 AND dr_confidence <= 1),
    glaucoma_supported BOOLEAN NOT NULL DEFAULT TRUE,
    glaucoma_detected BOOLEAN,
    glaucoma_probability NUMERIC(6, 5) CHECK (glaucoma_probability >= 0 AND glaucoma_probability <= 1),
    glaucoma_threshold NUMERIC(5, 4) DEFAULT 0.5000,
    coexisting_risk_flag BOOLEAN NOT NULL DEFAULT FALSE,
    uncertain_prediction BOOLEAN NOT NULL DEFAULT FALSE,
    uncertainty_reason TEXT,
    inference_duration_ms INTEGER,
    raw_output JSONB NOT NULL DEFAULT '{}'::jsonb,
    error_message TEXT,
    predicted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_predictions_screening ON public.predictions(screening_session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_predictions_patient ON public.predictions(patient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_predictions_image ON public.predictions(image_id);

CREATE TRIGGER trg_predictions_updated_at
    BEFORE UPDATE ON public.predictions
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.prediction_probabilities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    prediction_id UUID NOT NULL REFERENCES public.predictions(id) ON DELETE CASCADE,
    disease_task TEXT NOT NULL CHECK (disease_task IN ('diabetic_retinopathy', 'glaucoma')),
    class_index INTEGER NOT NULL CHECK (class_index >= 0),
    class_label TEXT NOT NULL,
    probability NUMERIC(7, 6) NOT NULL CHECK (probability >= 0 AND probability <= 1),
    is_predicted_class BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    UNIQUE (prediction_id, disease_task, class_index)
);

CREATE INDEX IF NOT EXISTS idx_pred_probs_prediction ON public.prediction_probabilities(prediction_id);

CREATE TABLE IF NOT EXISTS public.prediction_explanations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    prediction_id UUID NOT NULL REFERENCES public.predictions(id) ON DELETE CASCADE,
    explanation_method TEXT NOT NULL DEFAULT 'gradcam' CHECK (
        explanation_method IN ('gradcam', 'gradcam_pp', 'integrated_gradients')
    ),
    target_task TEXT NOT NULL CHECK (target_task IN ('diabetic_retinopathy', 'glaucoma')),
    target_class_index INTEGER NOT NULL,
    target_class_label TEXT NOT NULL,
    target_layer TEXT,
    storage_bucket TEXT NOT NULL DEFAULT 'gradcam-heatmaps',
    storage_path TEXT NOT NULL,
    disclaimer TEXT NOT NULL DEFAULT 'Grad-CAM visualizes spatial regions influencing model activation and does not constitute confirmed lesion detection.',
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_pred_explanations_prediction ON public.prediction_explanations(prediction_id);

CREATE TABLE IF NOT EXISTS public.prediction_uncertainties (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    prediction_id UUID NOT NULL REFERENCES public.predictions(id) ON DELETE CASCADE,
    disease_task TEXT NOT NULL CHECK (disease_task IN ('diabetic_retinopathy', 'glaucoma')),
    entropy_score NUMERIC(8, 6),
    normalized_entropy NUMERIC(6, 5),
    margin_top2 NUMERIC(6, 5),
    max_probability NUMERIC(6, 5),
    calibration_temperature NUMERIC(6, 4),
    calibrated_confidence NUMERIC(6, 5),
    is_calibrated BOOLEAN NOT NULL DEFAULT FALSE,
    is_uncertain BOOLEAN NOT NULL DEFAULT FALSE,
    uncertainty_threshold_used NUMERIC(6, 5),
    calibration_notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    UNIQUE (prediction_id, disease_task)
);

CREATE INDEX IF NOT EXISTS idx_pred_uncertainties_prediction ON public.prediction_uncertainties(prediction_id);
