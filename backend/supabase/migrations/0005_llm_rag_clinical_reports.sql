-- 0005_llm_rag_clinical_reports.sql
-- LLM & optional RAG orchestration, clinical doctor reviews, referral support, and screening reports.

-- ============================================================================
-- 1. LLM & OPTIONAL RAG MANAGEMENT
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.ai_provider_configurations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider_key TEXT NOT NULL UNIQUE,
    provider_type TEXT NOT NULL CHECK (provider_type IN ('llm', 'rag', 'retinal_model')),
    provider_name TEXT NOT NULL,
    model_name TEXT,
    endpoint_env_var TEXT,
    is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    config_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_ai_provider_configs_updated_at
    BEFORE UPDATE ON public.ai_provider_configurations
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.ai_analysis_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    screening_session_id UUID NOT NULL REFERENCES public.screening_sessions(id) ON DELETE CASCADE,
    prediction_id UUID NOT NULL REFERENCES public.predictions(id) ON DELETE CASCADE,
    patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
    created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    audience TEXT NOT NULL DEFAULT 'clinician' CHECK (audience IN ('clinician', 'patient', 'research')),
    llm_provider TEXT NOT NULL,
    llm_model_name TEXT NOT NULL,
    rag_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    rag_status TEXT NOT NULL DEFAULT 'disabled' CHECK (rag_status IN ('disabled', 'used', 'unavailable', 'error')),
    is_ai_generated BOOLEAN NOT NULL DEFAULT TRUE CHECK (is_ai_generated = TRUE),
    structured_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    summary_text TEXT NOT NULL,
    safety_disclaimer TEXT NOT NULL DEFAULT 'AI-generated screening explanation for decision support only. Not a clinical diagnosis.',
    status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('pending', 'completed', 'fallback', 'failed')),
    latency_ms INTEGER,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_ai_analysis_prediction ON public.ai_analysis_sessions(prediction_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_analysis_screening ON public.ai_analysis_sessions(screening_session_id);

CREATE TRIGGER trg_ai_analysis_sessions_updated_at
    BEFORE UPDATE ON public.ai_analysis_sessions
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.ai_analysis_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    analysis_session_id UUID NOT NULL REFERENCES public.ai_analysis_sessions(id) ON DELETE CASCADE,
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    role TEXT NOT NULL CHECK (role IN ('system', 'user', 'assistant')),
    content TEXT NOT NULL,
    is_ai_generated BOOLEAN NOT NULL DEFAULT FALSE,
    rag_used BOOLEAN NOT NULL DEFAULT FALSE,
    token_usage JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_ai_analysis_messages_session ON public.ai_analysis_messages(analysis_session_id, created_at ASC);

CREATE TABLE IF NOT EXISTS public.ai_analysis_evidence (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    analysis_session_id UUID NOT NULL REFERENCES public.ai_analysis_sessions(id) ON DELETE CASCADE,
    message_id UUID REFERENCES public.ai_analysis_messages(id) ON DELETE CASCADE,
    source_system TEXT NOT NULL DEFAULT 'RetinaRAG',
    document_id TEXT,
    source_title TEXT NOT NULL,
    source_url TEXT,
    citation_text TEXT,
    excerpt TEXT NOT NULL,
    relevance_score NUMERIC(6, 5),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_ai_analysis_evidence_session ON public.ai_analysis_evidence(analysis_session_id);

-- ============================================================================
-- 2. CLINICAL REVIEW & REFERRAL SUPPORT
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.referral_recommendations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    screening_session_id UUID NOT NULL REFERENCES public.screening_sessions(id) ON DELETE CASCADE,
    prediction_id UUID NOT NULL REFERENCES public.predictions(id) ON DELETE CASCADE,
    patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
    recommendation_level TEXT NOT NULL CHECK (
        recommendation_level IN (
            'routine_rescreen',
            'non_urgent_ophthalmology_review',
            'urgent_ophthalmology_referral',
            'repeat_image_quality_review',
            'manual_clinician_review_uncertainty'
        )
    ),
    urgency TEXT NOT NULL CHECK (urgency IN ('routine', 'priority', 'urgent', 'indeterminate')),
    triggered_rules JSONB NOT NULL DEFAULT '[]'::jsonb,
    reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
    rule_config_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_screening_support_only BOOLEAN NOT NULL DEFAULT TRUE CHECK (is_screening_support_only = TRUE),
    disclaimer TEXT NOT NULL DEFAULT 'Automated screening-support rule output only; final referral decision rests with a qualified clinician.',
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_referral_recs_screening ON public.referral_recommendations(screening_session_id);
CREATE INDEX IF NOT EXISTS idx_referral_recs_prediction ON public.referral_recommendations(prediction_id);

CREATE TABLE IF NOT EXISTS public.doctor_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    screening_session_id UUID NOT NULL REFERENCES public.screening_sessions(id) ON DELETE CASCADE,
    prediction_id UUID REFERENCES public.predictions(id) ON DELETE SET NULL,
    patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
    reviewed_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    review_status TEXT NOT NULL DEFAULT 'pending' CHECK (
        review_status IN ('pending', 'in_progress', 'completed', 'needs_retest', 'escalated')
    ),
    clinician_dr_grade INTEGER CHECK (clinician_dr_grade >= 0 AND clinician_dr_grade <= 4),
    clinician_glaucoma_assessment TEXT CHECK (
        clinician_glaucoma_assessment IN ('negative', 'suspect', 'positive', 'indeterminate', 'not_assessed')
    ),
    agrees_with_ai_dr BOOLEAN,
    agrees_with_ai_glaucoma BOOLEAN,
    override_reason TEXT,
    clinical_findings TEXT,
    clinical_notes TEXT,
    follow_up_plan TEXT,
    referral_confirmed BOOLEAN,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_doctor_reviews_screening ON public.doctor_reviews(screening_session_id);
CREATE INDEX IF NOT EXISTS idx_doctor_reviews_patient ON public.doctor_reviews(patient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_doctor_reviews_reviewer ON public.doctor_reviews(reviewed_by);

CREATE TRIGGER trg_doctor_reviews_updated_at
    BEFORE UPDATE ON public.doctor_reviews
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 3. SCREENING REPORTS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.screening_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    screening_session_id UUID NOT NULL REFERENCES public.screening_sessions(id) ON DELETE CASCADE,
    patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
    generated_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    report_number TEXT NOT NULL UNIQUE,
    report_format TEXT NOT NULL DEFAULT 'json_and_pdf' CHECK (report_format IN ('json', 'pdf', 'json_and_pdf')),
    report_payload JSONB NOT NULL,
    pdf_storage_bucket TEXT DEFAULT 'screening-reports',
    pdf_storage_path TEXT,
    pdf_size_bytes BIGINT,
    status TEXT NOT NULL DEFAULT 'generated' CHECK (status IN ('generating', 'generated', 'failed')),
    generated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_screening_reports_patient ON public.screening_reports(patient_id, generated_at DESC);
CREATE INDEX IF NOT EXISTS idx_screening_reports_screening ON public.screening_reports(screening_session_id);
