-- 0007_rls_and_storage_policies.sql
-- Row Level Security (RLS) policies for all tables and private Supabase Storage buckets.

-- ============================================================================
-- 1. SECURITY DEFINER AUTHORIZATION HELPERS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.has_role(check_uid UUID, check_role TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.user_roles ur
        WHERE ur.user_id = check_uid
          AND ur.role = check_role
          AND ur.is_active = TRUE
          AND ur.revoked_at IS NULL
    );
$$;

CREATE OR REPLACE FUNCTION public.is_admin(check_uid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT public.has_role(check_uid, 'admin');
$$;

CREATE OR REPLACE FUNCTION public.is_clinical_staff(check_uid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.user_roles ur
        WHERE ur.user_id = check_uid
          AND ur.role IN ('clinician', 'doctor', 'admin')
          AND ur.is_active = TRUE
          AND ur.revoked_at IS NULL
    );
$$;

CREATE OR REPLACE FUNCTION public.can_access_patient(check_uid UUID, target_patient_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.patients p
        WHERE p.id = target_patient_id
          AND p.deleted_at IS NULL
          AND (
              p.owner_user_id = check_uid
              OR p.patient_user_id = check_uid
              OR public.is_admin(check_uid)
          )
    );
$$;

-- ============================================================================
-- 2. ENABLE RLS ON ALL TABLES
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patient_medical_information ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.retinal_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.image_quality_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.screening_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.screening_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.screening_batch_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_models ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.model_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.model_artifacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.model_evaluation_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.predictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prediction_probabilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prediction_explanations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prediction_uncertainties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_provider_configurations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_analysis_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_analysis_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_analysis_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_recommendations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doctor_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.screening_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.research_datasets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dataset_evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fairness_evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.model_comparison_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_distribution_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inference_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_error_logs ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 3. POLICIES: USERS & PROFILES
-- ============================================================================

CREATE POLICY profiles_select_own_or_admin ON public.profiles
    FOR SELECT USING (id = auth.uid() OR public.is_admin(auth.uid()));

CREATE POLICY profiles_update_own ON public.profiles
    FOR UPDATE USING (id = auth.uid()) WITH CHECK (id = auth.uid());
    -- Restrict profile updates to approved user-editable columns.
REVOKE UPDATE ON TABLE public.profiles FROM anon, authenticated;

GRANT UPDATE (
    full_name,
    phone,
    organization,
    license_number,
    specialization,
    avatar_url
)
ON TABLE public.profiles TO authenticated;

CREATE POLICY user_roles_select_own_or_admin ON public.user_roles
    FOR SELECT USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

CREATE POLICY user_roles_manage_admin ON public.user_roles
    FOR ALL USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));

CREATE POLICY user_consents_select_own ON public.user_consents
    FOR SELECT USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

CREATE POLICY user_consents_insert_own ON public.user_consents
    FOR INSERT WITH CHECK (user_id = auth.uid());

CREATE POLICY user_consents_update_own ON public.user_consents
    FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- ============================================================================
-- 4. POLICIES: PATIENTS & MEDICAL INFO
-- ============================================================================

CREATE POLICY patients_select_authorized ON public.patients
    FOR SELECT USING (public.can_access_patient(auth.uid(), id));

CREATE POLICY patients_insert_clinical ON public.patients
    FOR INSERT WITH CHECK (owner_user_id = auth.uid() AND public.is_clinical_staff(auth.uid()));

CREATE POLICY patients_update_owner_or_admin ON public.patients
    FOR UPDATE USING (owner_user_id = auth.uid() OR public.is_admin(auth.uid()))
    WITH CHECK (owner_user_id = auth.uid() OR public.is_admin(auth.uid()));

CREATE POLICY patient_med_info_select ON public.patient_medical_information
    FOR SELECT USING (public.can_access_patient(auth.uid(), patient_id));

CREATE POLICY patient_med_info_insert ON public.patient_medical_information
    FOR INSERT WITH CHECK (
        recorded_by = auth.uid()
        AND public.can_access_patient(auth.uid(), patient_id)
        AND public.is_clinical_staff(auth.uid())
    );

CREATE POLICY patient_med_info_update ON public.patient_medical_information
    FOR UPDATE USING (
        (recorded_by = auth.uid() OR public.is_admin(auth.uid()))
        AND public.can_access_patient(auth.uid(), patient_id)
    );

-- ============================================================================
-- 5. POLICIES: RETINAL IMAGES & SCREENINGS
-- ============================================================================

CREATE POLICY retinal_images_select ON public.retinal_images
    FOR SELECT USING (deleted_at IS NULL AND public.can_access_patient(auth.uid(), patient_id));

CREATE POLICY retinal_images_insert ON public.retinal_images
    FOR INSERT WITH CHECK (
        uploaded_by = auth.uid()
        AND public.can_access_patient(auth.uid(), patient_id)
        AND public.is_clinical_staff(auth.uid())
    );

CREATE POLICY retinal_images_update ON public.retinal_images
    FOR UPDATE USING (
        (uploaded_by = auth.uid() OR public.is_admin(auth.uid()))
        AND public.can_access_patient(auth.uid(), patient_id)
    );

CREATE POLICY image_quality_select ON public.image_quality_assessments
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.retinal_images ri
            WHERE ri.id = image_id AND ri.deleted_at IS NULL
              AND public.can_access_patient(auth.uid(), ri.patient_id)
        )
    );

CREATE POLICY screening_sessions_select ON public.screening_sessions
    FOR SELECT USING (public.can_access_patient(auth.uid(), patient_id));

CREATE POLICY screening_sessions_insert ON public.screening_sessions
    FOR INSERT WITH CHECK (
        created_by = auth.uid()
        AND public.can_access_patient(auth.uid(), patient_id)
        AND public.is_clinical_staff(auth.uid())
    );

CREATE POLICY screening_sessions_update ON public.screening_sessions
    FOR UPDATE USING (
        (created_by = auth.uid() OR public.is_admin(auth.uid()))
        AND public.can_access_patient(auth.uid(), patient_id)
    );

CREATE POLICY screening_batches_select ON public.screening_batches
    FOR SELECT USING (created_by = auth.uid() OR public.is_admin(auth.uid()));

CREATE POLICY screening_batches_insert ON public.screening_batches
    FOR INSERT WITH CHECK (created_by = auth.uid() AND public.is_clinical_staff(auth.uid()));

CREATE POLICY screening_batch_images_select ON public.screening_batch_images
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.screening_batches sb
            WHERE sb.id = batch_id AND (sb.created_by = auth.uid() OR public.is_admin(auth.uid()))
        )
    );

-- ============================================================================
-- 6. POLICIES: PREDICTIONS, AI ANALYSIS, REVIEWS, REPORTS
-- ============================================================================

CREATE POLICY predictions_select ON public.predictions
    FOR SELECT USING (public.can_access_patient(auth.uid(), patient_id));

CREATE POLICY prediction_probabilities_select ON public.prediction_probabilities
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.predictions pr
            WHERE pr.id = prediction_id AND public.can_access_patient(auth.uid(), pr.patient_id)
        )
    );

CREATE POLICY prediction_explanations_select ON public.prediction_explanations
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.predictions pr
            WHERE pr.id = prediction_id AND public.can_access_patient(auth.uid(), pr.patient_id)
        )
    );

CREATE POLICY prediction_uncertainties_select ON public.prediction_uncertainties
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.predictions pr
            WHERE pr.id = prediction_id AND public.can_access_patient(auth.uid(), pr.patient_id)
        )
    );

CREATE POLICY ai_analysis_sessions_select ON public.ai_analysis_sessions
    FOR SELECT USING (public.can_access_patient(auth.uid(), patient_id));

CREATE POLICY ai_analysis_messages_select ON public.ai_analysis_messages
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.ai_analysis_sessions s
            WHERE s.id = analysis_session_id AND public.can_access_patient(auth.uid(), s.patient_id)
        )
    );

CREATE POLICY ai_analysis_evidence_select ON public.ai_analysis_evidence
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.ai_analysis_sessions s
            WHERE s.id = analysis_session_id AND public.can_access_patient(auth.uid(), s.patient_id)
        )
    );

CREATE POLICY referral_recommendations_select ON public.referral_recommendations
    FOR SELECT USING (public.can_access_patient(auth.uid(), patient_id));

CREATE POLICY doctor_reviews_select ON public.doctor_reviews
    FOR SELECT USING (public.can_access_patient(auth.uid(), patient_id));

CREATE POLICY doctor_reviews_insert ON public.doctor_reviews
    FOR INSERT WITH CHECK (
        reviewed_by = auth.uid()
        AND (public.has_role(auth.uid(), 'doctor') OR public.has_role(auth.uid(), 'admin'))
        AND public.can_access_patient(auth.uid(), patient_id)
    );

CREATE POLICY doctor_reviews_update ON public.doctor_reviews
    FOR UPDATE USING (
        (reviewed_by = auth.uid() OR public.is_admin(auth.uid()))
        AND public.can_access_patient(auth.uid(), patient_id)
    );

CREATE POLICY screening_reports_select ON public.screening_reports
    FOR SELECT USING (public.can_access_patient(auth.uid(), patient_id));

-- ============================================================================
-- 7. POLICIES: AI MODELS, RESEARCH & MONITORING
-- ============================================================================

CREATE POLICY ai_models_select_authenticated ON public.ai_models
    FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY model_versions_select_authenticated ON public.model_versions
    FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY model_artifacts_select_staff_or_researcher ON public.model_artifacts
    FOR SELECT USING (public.is_clinical_staff(auth.uid()) OR public.has_role(auth.uid(), 'researcher'));

CREATE POLICY model_eval_runs_select ON public.model_evaluation_runs
    FOR SELECT USING (public.is_clinical_staff(auth.uid()) OR public.has_role(auth.uid(), 'researcher'));

CREATE POLICY ai_provider_configs_select ON public.ai_provider_configurations
    FOR SELECT USING (public.is_clinical_staff(auth.uid()) OR public.has_role(auth.uid(), 'researcher'));

CREATE POLICY research_datasets_select ON public.research_datasets
    FOR SELECT USING (public.is_clinical_staff(auth.uid()) OR public.has_role(auth.uid(), 'researcher'));

CREATE POLICY dataset_evaluations_select ON public.dataset_evaluations
    FOR SELECT USING (public.is_clinical_staff(auth.uid()) OR public.has_role(auth.uid(), 'researcher'));

CREATE POLICY fairness_evaluations_select ON public.fairness_evaluations
    FOR SELECT USING (public.is_clinical_staff(auth.uid()) OR public.has_role(auth.uid(), 'researcher'));

CREATE POLICY model_comparisons_select ON public.model_comparison_results
    FOR SELECT USING (public.is_clinical_staff(auth.uid()) OR public.has_role(auth.uid(), 'researcher'));

CREATE POLICY class_distributions_select ON public.class_distribution_reports
    FOR SELECT USING (public.is_clinical_staff(auth.uid()) OR public.has_role(auth.uid(), 'researcher'));

CREATE POLICY inference_jobs_select ON public.inference_jobs
    FOR SELECT USING (requested_by = auth.uid() OR public.is_admin(auth.uid()));

CREATE POLICY audit_logs_select_admin_or_own ON public.audit_logs
    FOR SELECT USING (actor_user_id = auth.uid() OR public.is_admin(auth.uid()));

CREATE POLICY system_error_logs_select_admin ON public.system_error_logs
    FOR SELECT USING (public.is_admin(auth.uid()));

-- ============================================================================
-- 8. PRIVATE SUPABASE STORAGE BUCKETS & POLICIES
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
    ('retinal-images', 'retinal-images', FALSE, 15728640, ARRAY['image/jpeg', 'image/png']),
    ('gradcam-heatmaps', 'gradcam-heatmaps', FALSE, 10485760, ARRAY['image/png']),
    ('screening-reports', 'screening-reports', FALSE, 20971520, ARRAY['application/pdf'])
ON CONFLICT (id) DO UPDATE SET
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Storage objects are scoped to private access; folder 1 is owner user UUID.
CREATE POLICY storage_private_owner_select ON storage.objects
    FOR SELECT USING (
        bucket_id IN ('retinal-images', 'gradcam-heatmaps', 'screening-reports')
        AND auth.uid() IS NOT NULL
        AND (
            auth.uid()::text = (storage.foldername(name))[1]
            OR public.is_admin(auth.uid())
        )
    );

CREATE POLICY storage_private_owner_insert ON storage.objects
    FOR INSERT WITH CHECK (
        bucket_id IN ('retinal-images', 'gradcam-heatmaps', 'screening-reports')
        AND auth.uid() IS NOT NULL
        AND auth.uid()::text = (storage.foldername(name))[1]
    );

CREATE POLICY storage_private_owner_delete ON storage.objects
    FOR DELETE USING (
        bucket_id IN ('retinal-images', 'gradcam-heatmaps', 'screening-reports')
        AND auth.uid() IS NOT NULL
        AND (
            auth.uid()::text = (storage.foldername(name))[1]
            OR public.is_admin(auth.uid())
        )
    );
