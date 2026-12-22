-- 0012_audit_hardening_rls_and_linking.sql
-- Hardens archived patient audit access (admin-only), clinical table write-protection triggers,
-- UPDATE RLS policies, patient_link_requests protections, single pending invitation uniqueness,
-- RPC execute privileges, expired/locked RPC state persistence, and identity verification.

-- ============================================================================
-- 1. PRIORITY 1: ARCHIVED PATIENT AUDIT ACCESS (ADMIN-ONLY)
-- ============================================================================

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
          AND (
              public.is_admin(check_uid)
              OR (
                  p.deleted_at IS NULL
                  AND (
                      p.owner_user_id = check_uid
                      OR p.patient_user_id = check_uid
                  )
              )
          )
    );
$$;

-- Allow admins to audit soft-deleted images and their quality records for historical/archived audits;
-- non-admins remain strictly restricted to deleted_at IS NULL via can_access_patient + deleted_at check.
DROP POLICY IF EXISTS retinal_images_select ON public.retinal_images;
CREATE POLICY retinal_images_select ON public.retinal_images
    FOR SELECT USING (
        (deleted_at IS NULL OR public.is_admin(auth.uid()))
        AND public.can_access_patient(auth.uid(), patient_id)
    );

DROP POLICY IF EXISTS image_quality_select ON public.image_quality_assessments;
CREATE POLICY image_quality_select ON public.image_quality_assessments
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.retinal_images ri
            WHERE ri.id = image_id
              AND (ri.deleted_at IS NULL OR public.is_admin(auth.uid()))
              AND public.can_access_patient(auth.uid(), ri.patient_id)
        )
    );

-- ============================================================================
-- 2. PRIORITY 3 & 4: PATIENT UPDATE GUARD + SCOPED LINK-RPC AUTHORIZATION
-- ============================================================================

CREATE OR REPLACE FUNCTION public.protect_patient_update_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    caller_uid UUID := auth.uid();
    v_rpc_id_text TEXT := NULLIF(current_setting('app.patient_link_rpc_id', true), '');
    v_rpc_id UUID;
    v_valid_link_rpc BOOLEAN := FALSE;
BEGIN
    -- Allow service_role/migration contexts where auth.uid() is NULL
    IF caller_uid IS NULL THEN
        RETURN NEW;
    END IF;

    -- Scoped single-purpose path: allow accept_patient_link_request RPC to set patient_user_id
    -- ONLY when backed by a verified accepted invitation row and no other patient columns change.
    IF v_rpc_id_text IS NOT NULL AND NEW.patient_user_id IS DISTINCT FROM OLD.patient_user_id THEN
        BEGIN
            v_rpc_id := v_rpc_id_text::uuid;
        EXCEPTION WHEN invalid_text_representation THEN
            v_rpc_id := NULL;
        END;

        IF v_rpc_id IS NOT NULL THEN
            SELECT EXISTS (
                SELECT 1
                FROM public.patient_link_requests r
                WHERE r.id = v_rpc_id
                  AND r.patient_id = OLD.id
                  AND r.status = 'accepted'
                  AND r.target_user_id = caller_uid
                  AND OLD.patient_user_id IS NULL
                  AND NEW.patient_user_id = caller_uid
            ) INTO v_valid_link_rpc;

            IF v_valid_link_rpc
               AND NEW.owner_user_id IS NOT DISTINCT FROM OLD.owner_user_id
               AND NEW.external_patient_code IS NOT DISTINCT FROM OLD.external_patient_code
               AND NEW.full_name IS NOT DISTINCT FROM OLD.full_name
               AND NEW.date_of_birth IS NOT DISTINCT FROM OLD.date_of_birth
               AND NEW.sex_at_birth IS NOT DISTINCT FROM OLD.sex_at_birth
               AND NEW.demographic_group IS NOT DISTINCT FROM OLD.demographic_group
               AND NEW.contact_phone IS NOT DISTINCT FROM OLD.contact_phone
               AND NEW.contact_email IS NOT DISTINCT FROM OLD.contact_email
               AND NEW.consent_status IS NOT DISTINCT FROM OLD.consent_status
               AND NEW.retention_until IS NOT DISTINCT FROM OLD.retention_until
               AND NEW.record_status IS NOT DISTINCT FROM OLD.record_status
               AND NEW.deletion_requested_at IS NOT DISTINCT FROM OLD.deletion_requested_at
               AND NEW.deletion_requested_by IS NOT DISTINCT FROM OLD.deletion_requested_by
               AND NEW.deletion_reason IS NOT DISTINCT FROM OLD.deletion_reason
               AND NEW.archived_at IS NOT DISTINCT FROM OLD.archived_at
               AND NEW.archived_by IS NOT DISTINCT FROM OLD.archived_by
               AND NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at
               AND NEW.anonymized_at IS NOT DISTINCT FROM OLD.anonymized_at
            THEN
                RETURN NEW;
            END IF;
        END IF;

        RAISE EXCEPTION 'Unauthorized patient_user_id update'
            USING ERRCODE = '42501';
    END IF;

    -- Prevent edits to archived records
    IF OLD.record_status = 'archived' OR OLD.deleted_at IS NOT NULL THEN
        RAISE EXCEPTION 'Archived patient record is immutable'
            USING ERRCODE = '42501';
    END IF;

    -- Read-only deletion_requested patients can only be archived by an administrator
    IF OLD.record_status = 'deletion_requested' THEN
        IF NOT (
            public.is_admin(caller_uid)
            AND NEW.record_status = 'archived'
            AND NEW.deleted_at IS NOT NULL
            AND NEW.archived_at IS NOT NULL
            AND NEW.owner_user_id IS NOT DISTINCT FROM OLD.owner_user_id
            AND NEW.patient_user_id IS NOT DISTINCT FROM OLD.patient_user_id
            AND NEW.external_patient_code IS NOT DISTINCT FROM OLD.external_patient_code
            AND NEW.full_name IS NOT DISTINCT FROM OLD.full_name
            AND NEW.date_of_birth IS NOT DISTINCT FROM OLD.date_of_birth
            AND NEW.sex_at_birth IS NOT DISTINCT FROM OLD.sex_at_birth
            AND NEW.demographic_group IS NOT DISTINCT FROM OLD.demographic_group
            AND NEW.contact_phone IS NOT DISTINCT FROM OLD.contact_phone
            AND NEW.contact_email IS NOT DISTINCT FROM OLD.contact_email
            AND NEW.consent_status IS NOT DISTINCT FROM OLD.consent_status
            AND NEW.retention_until IS NOT DISTINCT FROM OLD.retention_until
            AND NEW.deletion_requested_at IS NOT DISTINCT FROM OLD.deletion_requested_at
            AND NEW.deletion_requested_by IS NOT DISTINCT FROM OLD.deletion_requested_by
            AND NEW.deletion_reason IS NOT DISTINCT FROM OLD.deletion_reason
        ) THEN
            RAISE EXCEPTION 'Patient record is in read-only deletion_requested status'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    IF NOT public.is_admin(caller_uid) THEN
        IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id THEN
            RAISE EXCEPTION 'Only administrators may reassign patient owner_user_id'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.patient_user_id IS DISTINCT FROM OLD.patient_user_id THEN
            RAISE EXCEPTION 'Only administrators or verified acceptance RPC may modify patient_user_id'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.record_status = 'archived' OR NEW.deleted_at IS NOT NULL THEN
            RAISE EXCEPTION 'Only administrators may archive patient records'
                USING ERRCODE = '42501';
        END IF;

        IF OLD.retention_until IS NOT NULL
           AND NEW.retention_until IS NOT NULL
           AND NEW.retention_until < OLD.retention_until THEN
            RAISE EXCEPTION 'Only administrators may shorten an existing retention period'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

-- ============================================================================
-- 3. PRIORITY 3: RLS UPDATE POLICIES & CLINICAL TABLE WRITE-PROTECTION TRIGGERS
-- ============================================================================

DROP POLICY IF EXISTS patient_med_info_update ON public.patient_medical_information;
CREATE POLICY patient_med_info_update ON public.patient_medical_information
    FOR UPDATE
    USING (
        (recorded_by = auth.uid() OR public.is_admin(auth.uid()))
        AND public.can_access_patient(auth.uid(), patient_id)
        AND public.is_patient_active(patient_id)
    )
    WITH CHECK (
        (recorded_by = auth.uid() OR public.is_admin(auth.uid()))
        AND public.can_access_patient(auth.uid(), patient_id)
        AND public.is_patient_active(patient_id)
    );

DROP POLICY IF EXISTS retinal_images_update ON public.retinal_images;
CREATE POLICY retinal_images_update ON public.retinal_images
    FOR UPDATE
    USING (
        (uploaded_by = auth.uid() OR public.is_admin(auth.uid()))
        AND public.can_access_patient(auth.uid(), patient_id)
        AND public.is_patient_active(patient_id)
    )
    WITH CHECK (
        (uploaded_by = auth.uid() OR public.is_admin(auth.uid()))
        AND public.can_access_patient(auth.uid(), patient_id)
        AND public.is_patient_active(patient_id)
    );

DROP POLICY IF EXISTS screening_sessions_update ON public.screening_sessions;
CREATE POLICY screening_sessions_update ON public.screening_sessions
    FOR UPDATE
    USING (
        (created_by = auth.uid() OR public.is_admin(auth.uid()))
        AND public.can_access_patient(auth.uid(), patient_id)
        AND public.is_patient_active(patient_id)
    )
    WITH CHECK (
        (created_by = auth.uid() OR public.is_admin(auth.uid()))
        AND public.can_access_patient(auth.uid(), patient_id)
        AND public.is_patient_active(patient_id)
    );

DROP POLICY IF EXISTS doctor_reviews_update ON public.doctor_reviews;
CREATE POLICY doctor_reviews_update ON public.doctor_reviews
    FOR UPDATE
    USING (
        (reviewed_by = auth.uid() OR public.is_admin(auth.uid()))
        AND (public.has_role(auth.uid(), 'doctor') OR public.has_role(auth.uid(), 'admin'))
        AND public.can_access_patient(auth.uid(), patient_id)
        AND public.is_patient_active(patient_id)
    )
    WITH CHECK (
        (reviewed_by = auth.uid() OR public.is_admin(auth.uid()))
        AND (public.has_role(auth.uid(), 'doctor') OR public.has_role(auth.uid(), 'admin'))
        AND public.can_access_patient(auth.uid(), patient_id)
        AND public.is_patient_active(patient_id)
    );

-- Database triggers blocking direct/service-role writes when patient is not active
CREATE OR REPLACE FUNCTION public.guard_active_patient_direct()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.patient_id IS NOT NULL AND NOT public.is_patient_active(NEW.patient_id) THEN
        RAISE EXCEPTION 'Clinical writes are blocked because patient % is not active', NEW.patient_id
            USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_active_patient_via_image()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_patient_id UUID;
BEGIN
    SELECT ri.patient_id INTO v_patient_id
    FROM public.retinal_images ri
    WHERE ri.id = NEW.image_id;

    IF v_patient_id IS NULL OR NOT public.is_patient_active(v_patient_id) THEN
        RAISE EXCEPTION 'Image quality writes are blocked because patient is not active'
            USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_active_patient_via_prediction()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_patient_id UUID;
BEGIN
    SELECT pr.patient_id INTO v_patient_id
    FROM public.predictions pr
    WHERE pr.id = NEW.prediction_id;

    IF v_patient_id IS NULL OR NOT public.is_patient_active(v_patient_id) THEN
        RAISE EXCEPTION 'Prediction child writes are blocked because patient is not active'
            USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_active_patient_via_analysis()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_patient_id UUID;
BEGIN
    SELECT s.patient_id INTO v_patient_id
    FROM public.ai_analysis_sessions s
    WHERE s.id = NEW.analysis_session_id;

    IF v_patient_id IS NULL OR NOT public.is_patient_active(v_patient_id) THEN
        RAISE EXCEPTION 'AI analysis writes are blocked because patient is not active'
            USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_predictions_guard_active_patient ON public.predictions;
CREATE TRIGGER trg_predictions_guard_active_patient
    BEFORE INSERT OR UPDATE ON public.predictions
    FOR EACH ROW EXECUTE FUNCTION public.guard_active_patient_direct();

DROP TRIGGER IF EXISTS trg_patient_med_info_guard_active ON public.patient_medical_information;
CREATE TRIGGER trg_patient_med_info_guard_active
    BEFORE INSERT OR UPDATE ON public.patient_medical_information
    FOR EACH ROW EXECUTE FUNCTION public.guard_active_patient_direct();

DROP TRIGGER IF EXISTS trg_retinal_images_guard_active ON public.retinal_images;
CREATE TRIGGER trg_retinal_images_guard_active
    BEFORE INSERT OR UPDATE ON public.retinal_images
    FOR EACH ROW EXECUTE FUNCTION public.guard_active_patient_direct();

DROP TRIGGER IF EXISTS trg_screening_sessions_guard_active ON public.screening_sessions;
CREATE TRIGGER trg_screening_sessions_guard_active
    BEFORE INSERT OR UPDATE ON public.screening_sessions
    FOR EACH ROW EXECUTE FUNCTION public.guard_active_patient_direct();

DROP TRIGGER IF EXISTS trg_screening_batch_images_guard_active ON public.screening_batch_images;
CREATE TRIGGER trg_screening_batch_images_guard_active
    BEFORE INSERT OR UPDATE ON public.screening_batch_images
    FOR EACH ROW EXECUTE FUNCTION public.guard_active_patient_direct();

DROP TRIGGER IF EXISTS trg_referral_recs_guard_active ON public.referral_recommendations;
CREATE TRIGGER trg_referral_recs_guard_active
    BEFORE INSERT OR UPDATE ON public.referral_recommendations
    FOR EACH ROW EXECUTE FUNCTION public.guard_active_patient_direct();

DROP TRIGGER IF EXISTS trg_ai_analysis_sessions_guard_active ON public.ai_analysis_sessions;
CREATE TRIGGER trg_ai_analysis_sessions_guard_active
    BEFORE INSERT OR UPDATE ON public.ai_analysis_sessions
    FOR EACH ROW EXECUTE FUNCTION public.guard_active_patient_direct();

DROP TRIGGER IF EXISTS trg_doctor_reviews_guard_active ON public.doctor_reviews;
CREATE TRIGGER trg_doctor_reviews_guard_active
    BEFORE INSERT OR UPDATE ON public.doctor_reviews
    FOR EACH ROW EXECUTE FUNCTION public.guard_active_patient_direct();

DROP TRIGGER IF EXISTS trg_screening_reports_guard_active ON public.screening_reports;
CREATE TRIGGER trg_screening_reports_guard_active
    BEFORE INSERT OR UPDATE ON public.screening_reports
    FOR EACH ROW EXECUTE FUNCTION public.guard_active_patient_direct();

DROP TRIGGER IF EXISTS trg_image_quality_guard_active ON public.image_quality_assessments;
CREATE TRIGGER trg_image_quality_guard_active
    BEFORE INSERT OR UPDATE ON public.image_quality_assessments
    FOR EACH ROW EXECUTE FUNCTION public.guard_active_patient_via_image();

DROP TRIGGER IF EXISTS trg_pred_probs_guard_active ON public.prediction_probabilities;
CREATE TRIGGER trg_pred_probs_guard_active
    BEFORE INSERT OR UPDATE ON public.prediction_probabilities
    FOR EACH ROW EXECUTE FUNCTION public.guard_active_patient_via_prediction();

DROP TRIGGER IF EXISTS trg_pred_explanations_guard_active ON public.prediction_explanations;
CREATE TRIGGER trg_pred_explanations_guard_active
    BEFORE INSERT OR UPDATE ON public.prediction_explanations
    FOR EACH ROW EXECUTE FUNCTION public.guard_active_patient_via_prediction();

DROP TRIGGER IF EXISTS trg_pred_uncertainties_guard_active ON public.prediction_uncertainties;
CREATE TRIGGER trg_pred_uncertainties_guard_active
    BEFORE INSERT OR UPDATE ON public.prediction_uncertainties
    FOR EACH ROW EXECUTE FUNCTION public.guard_active_patient_via_prediction();

DROP TRIGGER IF EXISTS trg_ai_analysis_msgs_guard_active ON public.ai_analysis_messages;
CREATE TRIGGER trg_ai_analysis_msgs_guard_active
    BEFORE INSERT OR UPDATE ON public.ai_analysis_messages
    FOR EACH ROW EXECUTE FUNCTION public.guard_active_patient_via_analysis();

DROP TRIGGER IF EXISTS trg_ai_analysis_evidence_guard_active ON public.ai_analysis_evidence;
CREATE TRIGGER trg_ai_analysis_evidence_guard_active
    BEFORE INSERT OR UPDATE ON public.ai_analysis_evidence
    FOR EACH ROW EXECUTE FUNCTION public.guard_active_patient_via_analysis();

-- ============================================================================
-- 4. PRIORITY 4 & 6: LINK REQUEST INTEGRITY, SINGLE PENDING INVITE & IDENTITY RPC
-- ============================================================================

ALTER TABLE public.patient_link_requests
    ADD COLUMN IF NOT EXISTS failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
    ADD COLUMN IF NOT EXISTS max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts >= 1);

-- Safely resolve any duplicate pending requests per patient before adding unique index
WITH ranked_pending AS (
    SELECT
        id,
        ROW_NUMBER() OVER (
            PARTITION BY patient_id
            ORDER BY created_at DESC, id DESC
        ) AS rn
    FROM public.patient_link_requests
    WHERE status = 'pending'
)
UPDATE public.patient_link_requests plr
SET status = 'revoked',
    responded_at = timezone('utc', now())
FROM ranked_pending rp
WHERE plr.id = rp.id
  AND rp.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS uq_patient_link_requests_one_pending_per_patient
    ON public.patient_link_requests(patient_id)
    WHERE status = 'pending';

-- Require contact_email on record and exact email match when initiating link invitations
DROP POLICY IF EXISTS patient_link_requests_insert ON public.patient_link_requests;
CREATE POLICY patient_link_requests_insert ON public.patient_link_requests
    FOR INSERT WITH CHECK (
        initiated_by = auth.uid()
        AND public.is_clinical_staff(auth.uid())
        AND public.is_patient_active(patient_id)
        AND EXISTS (
            SELECT 1 FROM public.patients p
            WHERE p.id = patient_id
              AND (p.owner_user_id = auth.uid() OR public.is_admin(auth.uid()))
              AND p.contact_email IS NOT NULL
              AND length(trim(p.contact_email)) > 0
              AND lower(trim(p.contact_email)) = lower(trim(target_email))
        )
    );

-- Strengthen USING & WITH CHECK on direct updates by owner/admin
DROP POLICY IF EXISTS patient_link_requests_update_owner_or_admin ON public.patient_link_requests;
CREATE POLICY patient_link_requests_update_owner_or_admin ON public.patient_link_requests
    FOR UPDATE
    USING (
        EXISTS (
            SELECT 1 FROM public.patients p
            WHERE p.id = patient_id
              AND p.deleted_at IS NULL
              AND (p.owner_user_id = auth.uid() OR public.is_admin(auth.uid()))
        )
    )
    WITH CHECK (
        status IN ('revoked', 'expired')
        AND EXISTS (
            SELECT 1 FROM public.patients p
            WHERE p.id = patient_id
              AND p.deleted_at IS NULL
              AND (p.owner_user_id = auth.uid() OR public.is_admin(auth.uid()))
        )
    );

-- Prevent direct PostgREST tampering of protected invitation columns
CREATE OR REPLACE FUNCTION public.protect_patient_link_request_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    caller_uid UUID := auth.uid();
    v_rpc_id TEXT := NULLIF(current_setting('app.patient_link_rpc_id', true), '');
BEGIN
    IF caller_uid IS NULL THEN
        RETURN NEW;
    END IF;

    -- Trusted linking RPCs set app.patient_link_rpc_id to the locked row id
    IF v_rpc_id IS NOT NULL AND v_rpc_id = OLD.id::text THEN
        RETURN NEW;
    END IF;

    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.patient_id IS DISTINCT FROM OLD.patient_id
       OR NEW.initiated_by IS DISTINCT FROM OLD.initiated_by
       OR NEW.target_email IS DISTINCT FROM OLD.target_email
       OR NEW.target_user_id IS DISTINCT FROM OLD.target_user_id
       OR NEW.verification_code_hash IS DISTINCT FROM OLD.verification_code_hash
       OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
       OR NEW.failed_attempts IS DISTINCT FROM OLD.failed_attempts
       OR NEW.max_attempts IS DISTINCT FROM OLD.max_attempts
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
    THEN
        RAISE EXCEPTION 'Protected patient_link_requests columns cannot be modified directly'
            USING ERRCODE = '42501';
    END IF;

    IF OLD.status <> 'pending' OR NEW.status NOT IN ('revoked', 'expired') THEN
        RAISE EXCEPTION 'Direct updates may only transition pending invitations to revoked or expired'
            USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_patient_link_requests_protect_columns ON public.patient_link_requests;
CREATE TRIGGER trg_patient_link_requests_protect_columns
    BEFORE UPDATE ON public.patient_link_requests
    FOR EACH ROW EXECUTE FUNCTION public.protect_patient_link_request_columns();

-- Replace acceptance RPC with:
--   - verified email check
--   - patient identity verification (external_patient_code + date_of_birth when recorded)
--   - committed 'expired' & 'invalid_verification'/'locked' attempt persistence without rollback
--   - transaction-scoped GUC verified by protect_patient_update_columns()
DROP FUNCTION IF EXISTS public.accept_patient_link_request(UUID, TEXT);

CREATE OR REPLACE FUNCTION public.accept_patient_link_request(
    p_link_id UUID,
    p_code_hash TEXT,
    p_external_patient_code TEXT,
    p_date_of_birth DATE DEFAULT NULL
)
RETURNS TABLE (
    link_id UUID,
    patient_id UUID,
    patient_user_id UUID,
    status TEXT,
    responded_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    caller_uid UUID := auth.uid();
    caller_email TEXT := lower(trim(COALESCE(auth.jwt() ->> 'email', '')));
    email_verified BOOLEAN := FALSE;
    req_row public.patient_link_requests%ROWTYPE;
    pat_row public.patients%ROWTYPE;
    now_ts TIMESTAMPTZ := timezone('utc', now());
    v_next_attempts INTEGER;
    v_next_status TEXT;
BEGIN
    IF caller_uid IS NULL OR caller_email = '' THEN
        RAISE EXCEPTION 'Authenticated user with verified email is required'
            USING ERRCODE = '42501';
    END IF;

    SELECT (u.email_confirmed_at IS NOT NULL)
    INTO email_verified
    FROM auth.users u
    WHERE u.id = caller_uid;

    IF NOT COALESCE(email_verified, FALSE) THEN
        RAISE EXCEPTION 'Patient email address must be verified before linking account'
            USING ERRCODE = '42501';
    END IF;

    SELECT *
    INTO req_row
    FROM public.patient_link_requests r
    WHERE r.id = p_link_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Patient link request not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF lower(trim(req_row.target_email)) <> caller_email THEN
        RAISE EXCEPTION 'Authenticated account email does not match target patient link invitation'
            USING ERRCODE = '42501';
    END IF;

    IF req_row.status <> 'pending' THEN
        RAISE EXCEPTION 'Patient link request is no longer pending'
            USING ERRCODE = '23514';
    END IF;

    -- Persist expired state cleanly without rolling back the status update
    IF req_row.expires_at <= now_ts THEN
        PERFORM set_config('app.patient_link_rpc_id', req_row.id::text, true);
        UPDATE public.patient_link_requests
        SET status = 'expired',
            target_user_id = caller_uid,
            responded_at = now_ts
        WHERE id = req_row.id;
        PERFORM set_config('app.patient_link_rpc_id', '', true);

        RETURN QUERY
        SELECT req_row.id, req_row.patient_id, NULL::UUID, 'expired'::TEXT, now_ts;
        RETURN;
    END IF;

    SELECT *
    INTO pat_row
    FROM public.patients p
    WHERE p.id = req_row.patient_id
    FOR UPDATE;

    IF NOT FOUND OR pat_row.deleted_at IS NOT NULL OR pat_row.record_status <> 'active' THEN
        RAISE EXCEPTION 'Patient record is not active and cannot be linked'
            USING ERRCODE = '42501';
    END IF;

    IF pat_row.contact_email IS NULL OR lower(trim(pat_row.contact_email)) <> caller_email THEN
        RAISE EXCEPTION 'Patient contact_email on record is missing or does not match verified account'
            USING ERRCODE = '42501';
    END IF;

    IF pat_row.patient_user_id IS NOT NULL AND pat_row.patient_user_id <> caller_uid THEN
        RAISE EXCEPTION 'Patient record is already linked to another user account'
            USING ERRCODE = '23505';
    END IF;

    -- Verify one-time secret code AND secondary patient identity fields
    IF req_row.verification_code_hash <> p_code_hash
       OR lower(trim(pat_row.external_patient_code)) <> lower(trim(COALESCE(p_external_patient_code, '')))
       OR (pat_row.date_of_birth IS NOT NULL AND p_date_of_birth IS DISTINCT FROM pat_row.date_of_birth)
    THEN
        v_next_attempts := COALESCE(req_row.failed_attempts, 0) + 1;
        v_next_status := CASE
            WHEN v_next_attempts >= COALESCE(req_row.max_attempts, 5) THEN 'revoked'
            ELSE 'pending'
        END;

        PERFORM set_config('app.patient_link_rpc_id', req_row.id::text, true);
        UPDATE public.patient_link_requests
        SET failed_attempts = v_next_attempts,
            status = v_next_status,
            responded_at = CASE WHEN v_next_status = 'revoked' THEN now_ts ELSE responded_at END
        WHERE id = req_row.id;
        PERFORM set_config('app.patient_link_rpc_id', '', true);

        RETURN QUERY
        SELECT
            req_row.id,
            req_row.patient_id,
            NULL::UUID,
            CASE WHEN v_next_status = 'revoked' THEN 'locked' ELSE 'invalid_verification' END::TEXT,
            now_ts;
        RETURN;
    END IF;

    PERFORM set_config('app.patient_link_rpc_id', req_row.id::text, true);

    UPDATE public.patient_link_requests
    SET status = 'accepted',
        target_user_id = caller_uid,
        responded_at = now_ts
    WHERE id = req_row.id;

    UPDATE public.patients
    SET patient_user_id = caller_uid
    WHERE id = pat_row.id;

    PERFORM set_config('app.patient_link_rpc_id', '', true);

    -- Grant only the lowest-privilege 'patient' role; never grant clinical/admin roles
    INSERT INTO public.user_roles (user_id, role, granted_by)
    VALUES (caller_uid, 'patient', req_row.initiated_by)
    ON CONFLICT (user_id, role) DO NOTHING;

    RETURN QUERY
    SELECT req_row.id, pat_row.id, caller_uid, 'accepted'::TEXT, now_ts;
END;
$$;

-- Update decline RPC to set the scoped GUC for trigger verification
CREATE OR REPLACE FUNCTION public.decline_patient_link_request(p_link_id UUID)
RETURNS TABLE (
    link_id UUID,
    patient_id UUID,
    status TEXT,
    responded_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    caller_uid UUID := auth.uid();
    caller_email TEXT := lower(trim(COALESCE(auth.jwt() ->> 'email', '')));
    req_row public.patient_link_requests%ROWTYPE;
    now_ts TIMESTAMPTZ := timezone('utc', now());
BEGIN
    IF caller_uid IS NULL OR caller_email = '' THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = '42501';
    END IF;

    SELECT *
    INTO req_row
    FROM public.patient_link_requests r
    WHERE r.id = p_link_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Patient link request not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF lower(trim(req_row.target_email)) <> caller_email THEN
        RAISE EXCEPTION 'Not authorized to decline this link request'
            USING ERRCODE = '42501';
    END IF;

    IF req_row.status <> 'pending' THEN
        RAISE EXCEPTION 'Patient link request is not pending'
            USING ERRCODE = '23514';
    END IF;

    PERFORM set_config('app.patient_link_rpc_id', req_row.id::text, true);
    UPDATE public.patient_link_requests
    SET status = 'declined',
        target_user_id = caller_uid,
        responded_at = now_ts
    WHERE id = req_row.id;
    PERFORM set_config('app.patient_link_rpc_id', '', true);

    RETURN QUERY
    SELECT req_row.id, req_row.patient_id, 'declined'::TEXT, now_ts;
END;
$$;

-- Revoke PUBLIC/anon EXECUTE and grant only to authenticated role
REVOKE ALL ON FUNCTION public.accept_patient_link_request(UUID, TEXT, TEXT, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_patient_link_request(UUID, TEXT, TEXT, DATE) TO authenticated;

REVOKE ALL ON FUNCTION public.decline_patient_link_request(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decline_patient_link_request(UUID) TO authenticated;

-- ============================================================================
-- 5. PRIORITY 5: CONSENT SELECT VISIBILITY CLARITY
-- ============================================================================

DROP POLICY IF EXISTS user_consents_select_own ON public.user_consents;
CREATE POLICY user_consents_select_own ON public.user_consents
    FOR SELECT USING (
        user_id = auth.uid()
        OR (
            patient_id IS NOT NULL
            AND consent_subject IN ('patient_clinical', 'research_participation')
            AND public.can_access_patient(auth.uid(), patient_id)
        )
        OR public.is_admin(auth.uid())
    );
