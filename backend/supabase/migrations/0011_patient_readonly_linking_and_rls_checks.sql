-- 0011_patient_readonly_linking_and_rls_checks.sql
-- 1. Enforces read-only mode on deletion_requested/archived patients across clinical tables.
-- 2. Adds explicit WITH CHECK constraints on UPDATE RLS policies from 0007.
-- 3. Adds verified patient-account linking workflow (patient_link_requests + RPCs)
--    so owning clinicians/admins can initiate links requiring verified email & patient acceptance.

-- ============================================================================
-- 1. ACTIVE-PATIENT HELPER & READ-ONLY DELETION-REQUEST GUARDS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_patient_active(target_patient_id UUID)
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
          AND p.record_status = 'active'
    );
$$;

-- Block new medical info writes on deletion_requested / archived patients
DROP POLICY IF EXISTS patient_med_info_insert ON public.patient_medical_information;
CREATE POLICY patient_med_info_insert ON public.patient_medical_information
    FOR INSERT WITH CHECK (
        recorded_by = auth.uid()
        AND public.can_access_patient(auth.uid(), patient_id)
        AND public.is_clinical_staff(auth.uid())
        AND public.is_patient_active(patient_id)
    );

DROP POLICY IF EXISTS patient_med_info_update ON public.patient_medical_information;
CREATE POLICY patient_med_info_update ON public.patient_medical_information
    FOR UPDATE
    USING (
        (recorded_by = auth.uid() OR public.is_admin(auth.uid()))
        AND public.can_access_patient(auth.uid(), patient_id)
    )
    WITH CHECK (
        (recorded_by = auth.uid() OR public.is_admin(auth.uid()))
        AND public.can_access_patient(auth.uid(), patient_id)
        AND public.is_patient_active(patient_id)
    );

-- Block new retinal image uploads on deletion_requested / archived patients & harden UPDATE WITH CHECK
DROP POLICY IF EXISTS retinal_images_insert ON public.retinal_images;
CREATE POLICY retinal_images_insert ON public.retinal_images
    FOR INSERT WITH CHECK (
        uploaded_by = auth.uid()
        AND public.can_access_patient(auth.uid(), patient_id)
        AND public.is_clinical_staff(auth.uid())
        AND public.is_patient_active(patient_id)
    );

DROP POLICY IF EXISTS retinal_images_update ON public.retinal_images;
CREATE POLICY retinal_images_update ON public.retinal_images
    FOR UPDATE
    USING (
        (uploaded_by = auth.uid() OR public.is_admin(auth.uid()))
        AND public.can_access_patient(auth.uid(), patient_id)
    )
    WITH CHECK (
        (uploaded_by = auth.uid() OR public.is_admin(auth.uid()))
        AND public.can_access_patient(auth.uid(), patient_id)
    );

-- Block new screening creation on deletion_requested / archived patients & harden UPDATE WITH CHECK
DROP POLICY IF EXISTS screening_sessions_insert ON public.screening_sessions;
CREATE POLICY screening_sessions_insert ON public.screening_sessions
    FOR INSERT WITH CHECK (
        created_by = auth.uid()
        AND public.can_access_patient(auth.uid(), patient_id)
        AND public.is_clinical_staff(auth.uid())
        AND public.is_patient_active(patient_id)
    );

DROP POLICY IF EXISTS screening_sessions_update ON public.screening_sessions;
CREATE POLICY screening_sessions_update ON public.screening_sessions
    FOR UPDATE
    USING (
        (created_by = auth.uid() OR public.is_admin(auth.uid()))
        AND public.can_access_patient(auth.uid(), patient_id)
    )
    WITH CHECK (
        (created_by = auth.uid() OR public.is_admin(auth.uid()))
        AND public.can_access_patient(auth.uid(), patient_id)
    );

-- Block new doctor reviews on deletion_requested / archived patients & harden UPDATE WITH CHECK
DROP POLICY IF EXISTS doctor_reviews_insert ON public.doctor_reviews;
CREATE POLICY doctor_reviews_insert ON public.doctor_reviews
    FOR INSERT WITH CHECK (
        reviewed_by = auth.uid()
        AND (public.has_role(auth.uid(), 'doctor') OR public.has_role(auth.uid(), 'admin'))
        AND public.can_access_patient(auth.uid(), patient_id)
        AND public.is_patient_active(patient_id)
    );

DROP POLICY IF EXISTS doctor_reviews_update ON public.doctor_reviews;
CREATE POLICY doctor_reviews_update ON public.doctor_reviews
    FOR UPDATE
    USING (
        (reviewed_by = auth.uid() OR public.is_admin(auth.uid()))
        AND public.can_access_patient(auth.uid(), patient_id)
    )
    WITH CHECK (
        (reviewed_by = auth.uid() OR public.is_admin(auth.uid()))
        AND public.can_access_patient(auth.uid(), patient_id)
    );

-- Prevent background/service writes from creating new predictions on inactive/deletion_requested patients
CREATE OR REPLACE FUNCTION public.guard_active_patient_for_prediction()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT public.is_patient_active(NEW.patient_id) THEN
        RAISE EXCEPTION 'Cannot create prediction for an inactive or deletion-requested patient'
            USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_predictions_guard_active_patient ON public.predictions;
CREATE TRIGGER trg_predictions_guard_active_patient
    BEFORE INSERT ON public.predictions
    FOR EACH ROW EXECUTE FUNCTION public.guard_active_patient_for_prediction();

-- ============================================================================
-- 2. VERIFIED PATIENT-ACCOUNT LINKING WORKFLOW
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.patient_link_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
    initiated_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    target_email TEXT NOT NULL,
    target_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    verification_code_hash TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'accepted', 'declined', 'revoked', 'expired')),
    expires_at TIMESTAMPTZ NOT NULL,
    responded_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_patient_link_requests_patient
    ON public.patient_link_requests(patient_id, status);
CREATE INDEX IF NOT EXISTS idx_patient_link_requests_email
    ON public.patient_link_requests(lower(target_email), status);

CREATE TRIGGER trg_patient_link_requests_updated_at
    BEFORE UPDATE ON public.patient_link_requests
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.patient_link_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY patient_link_requests_select ON public.patient_link_requests
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.patients p
            WHERE p.id = patient_id
              AND p.deleted_at IS NULL
              AND (p.owner_user_id = auth.uid() OR public.is_admin(auth.uid()))
        )
        OR lower(target_email) = lower(COALESCE(auth.jwt() ->> 'email', ''))
        OR target_user_id = auth.uid()
    );

CREATE POLICY patient_link_requests_insert ON public.patient_link_requests
    FOR INSERT WITH CHECK (
        initiated_by = auth.uid()
        AND public.is_clinical_staff(auth.uid())
        AND public.is_patient_active(patient_id)
        AND EXISTS (
            SELECT 1 FROM public.patients p
            WHERE p.id = patient_id
              AND (p.owner_user_id = auth.uid() OR public.is_admin(auth.uid()))
        )
    );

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
    );

-- Verified patient acceptance RPC executed under the authenticated patient's JWT (req.supabase)
CREATE OR REPLACE FUNCTION public.accept_patient_link_request(
    p_link_id UUID,
    p_code_hash TEXT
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
    caller_email TEXT := lower(COALESCE(auth.jwt() ->> 'email', ''));
    email_verified BOOLEAN := FALSE;
    req_row public.patient_link_requests%ROWTYPE;
    pat_row public.patients%ROWTYPE;
    now_ts TIMESTAMPTZ := timezone('utc', now());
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

    IF req_row.status <> 'pending' THEN
        RAISE EXCEPTION 'Patient link request is no longer pending'
            USING ERRCODE = '23514';
    END IF;

    IF req_row.expires_at <= now_ts THEN
        UPDATE public.patient_link_requests
        SET status = 'expired'
        WHERE id = req_row.id;
        RAISE EXCEPTION 'Patient link request has expired'
            USING ERRCODE = '23514';
    END IF;

    IF lower(req_row.target_email) <> caller_email THEN
        RAISE EXCEPTION 'Authenticated account email does not match target patient link invitation'
            USING ERRCODE = '42501';
    END IF;

    IF req_row.verification_code_hash <> p_code_hash THEN
        RAISE EXCEPTION 'Invalid link verification code'
            USING ERRCODE = '42501';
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

    IF pat_row.patient_user_id IS NOT NULL AND pat_row.patient_user_id <> caller_uid THEN
        RAISE EXCEPTION 'Patient record is already linked to another user account'
            USING ERRCODE = '23505';
    END IF;

    UPDATE public.patients
    SET patient_user_id = caller_uid
    WHERE id = pat_row.id;

    UPDATE public.patient_link_requests
    SET status = 'accepted',
        target_user_id = caller_uid,
        responded_at = now_ts
    WHERE id = req_row.id;

    -- Assign only the lowest-privilege 'patient' role; never grant clinical/admin roles
    INSERT INTO public.user_roles (user_id, role, granted_by)
    VALUES (caller_uid, 'patient', req_row.initiated_by)
    ON CONFLICT (user_id, role) DO NOTHING;

    RETURN QUERY
    SELECT req_row.id, pat_row.id, caller_uid, 'accepted'::TEXT, now_ts;
END;
$$;

-- Verified patient decline RPC executed under the authenticated patient's JWT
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
    caller_email TEXT := lower(COALESCE(auth.jwt() ->> 'email', ''));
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

    IF lower(req_row.target_email) <> caller_email THEN
        RAISE EXCEPTION 'Not authorized to decline this link request'
            USING ERRCODE = '42501';
    END IF;

    IF req_row.status <> 'pending' THEN
        RAISE EXCEPTION 'Patient link request is not pending'
            USING ERRCODE = '23514';
    END IF;

    UPDATE public.patient_link_requests
    SET status = 'declined',
        target_user_id = caller_uid,
        responded_at = now_ts
    WHERE id = req_row.id;

    RETURN QUERY
    SELECT req_row.id, req_row.patient_id, 'declined'::TEXT, now_ts;
END;
$$;
