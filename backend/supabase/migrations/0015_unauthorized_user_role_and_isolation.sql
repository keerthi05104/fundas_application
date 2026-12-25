-- 0015_unauthorized_user_role_and_isolation.sql
-- 1. Replaces the legacy 'patient' login role with 'unauthorized_user'.
-- 2. Automatically assigns 'unauthorized_user' to every new signup without a role
--    (and backfills any existing profile with no active role).
-- 3. Allows 'unauthorized_user' to create/manage ONLY their own self-owned records
--    and run image uploads, screenings, predictions, AI explanations, batches, and reports
--    exclusively on their own data.
-- 4. Strictly enforces owner-only data isolation in PostgreSQL RLS so an
--    'unauthorized_user' can NEVER see data analyzed by doctors, clinicians, or other users.
-- 5. Keeps clinician, doctor, admin, and researcher privileges unchanged.
--
-- Note: The 'patient' value inside `ai_analysis_sessions.audience` and
-- `assistant_conversations.audience` represents explanation tone ("patient-friendly"),
-- NOT a login role, so those columns are intentionally unchanged.

-- ============================================================================
-- 1. REPLACE 'patient' WITH 'unauthorized_user' IN public.user_roles
-- ============================================================================

-- Remove any pre-existing CHECK constraint on public.user_roles.role regardless of auto-name
DO $$
DECLARE
    con_name TEXT;
BEGIN
    FOR con_name IN
        SELECT c.conname
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = 'user_roles'
          AND c.contype = 'c'
          AND pg_get_constraintdef(c.oid) ILIKE '%role%'
    LOOP
        EXECUTE format('ALTER TABLE public.user_roles DROP CONSTRAINT %I', con_name);
    END LOOP;
END;
$$;

-- Avoid UNIQUE(user_id, role) collisions if a user somehow has both rows
DELETE FROM public.user_roles ur_old
WHERE ur_old.role = 'patient'
  AND EXISTS (
      SELECT 1
      FROM public.user_roles ur_new
      WHERE ur_new.user_id = ur_old.user_id
        AND ur_new.role = 'unauthorized_user'
  );

UPDATE public.user_roles
SET role = 'unauthorized_user'
WHERE role = 'patient';

ALTER TABLE public.user_roles
    ADD CONSTRAINT chk_user_roles_role
    CHECK (role IN ('unauthorized_user', 'clinician', 'doctor', 'researcher', 'admin'));

-- Backfill any existing profile that has zero active, unrevoked roles
INSERT INTO public.user_roles (user_id, role)
SELECT p.id, 'unauthorized_user'
FROM public.profiles p
WHERE NOT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    WHERE ur.user_id = p.id
      AND ur.is_active = TRUE
      AND ur.revoked_at IS NULL
)
ON CONFLICT (user_id, role) DO NOTHING;

-- ============================================================================
-- 2. DEFAULT SIGNUP TRIGGER: ALWAYS ASSIGN 'unauthorized_user'
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.profiles (id, email, full_name)
    VALUES (
        NEW.id,
        NEW.email,
        COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')
    )
    ON CONFLICT (id) DO NOTHING;

    -- Every signup without an explicitly assigned elevated role starts as 'unauthorized_user'.
    -- Never automatically grant clinician, doctor, researcher, or admin privileges.
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, 'unauthorized_user')
    ON CONFLICT (user_id, role) DO NOTHING;

    RETURN NEW;
END;
$$;

-- ============================================================================
-- 3. AUTHORIZATION HELPERS & STRICT OWN-DATA ISOLATION
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_unauthorized_user(check_uid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT public.has_role(check_uid, 'unauthorized_user');
$$;

CREATE OR REPLACE FUNCTION public.can_run_screening(check_uid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT public.is_clinical_staff(check_uid)
        OR public.is_unauthorized_user(check_uid);
$$;

-- Strict own-data isolation:
--   - Admin: full read access (including archived rows for compliance auditing).
--   - Everyone else (clinician, doctor, unauthorized_user, researcher):
--     ONLY non-deleted records where owner_user_id = check_uid.
--   - An unauthorized_user can NEVER access records created or analyzed by
--     doctors, clinicians, or other users.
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
                  AND p.owner_user_id = check_uid
              )
          )
    );
$$;

-- Keep MVCC-safe inlined SELECT policy (from 0013) aligned with can_access_patient()
DROP POLICY IF EXISTS patients_select_authorized ON public.patients;
CREATE POLICY patients_select_authorized ON public.patients
    FOR SELECT USING (
        public.is_admin(auth.uid())
        OR (
            deleted_at IS NULL
            AND owner_user_id = auth.uid()
        )
    );

-- ============================================================================
-- 4. SELF-SERVICE SCREENING / IMAGE ANALYSIS POLICIES FOR unauthorized_user
--    (Scoped strictly to records where owner_user_id = auth.uid())
-- ============================================================================

DROP POLICY IF EXISTS patients_insert_clinical ON public.patients;
CREATE POLICY patients_insert_clinical ON public.patients
    FOR INSERT WITH CHECK (
        owner_user_id = auth.uid()
        AND public.can_run_screening(auth.uid())
    );

DROP POLICY IF EXISTS patient_med_info_insert ON public.patient_medical_information;
CREATE POLICY patient_med_info_insert ON public.patient_medical_information
    FOR INSERT WITH CHECK (
        recorded_by = auth.uid()
        AND public.can_access_patient(auth.uid(), patient_id)
        AND public.can_run_screening(auth.uid())
        AND public.is_patient_active(patient_id)
    );

DROP POLICY IF EXISTS retinal_images_insert ON public.retinal_images;
CREATE POLICY retinal_images_insert ON public.retinal_images
    FOR INSERT WITH CHECK (
        uploaded_by = auth.uid()
        AND public.can_access_patient(auth.uid(), patient_id)
        AND public.can_run_screening(auth.uid())
        AND public.is_patient_active(patient_id)
    );

DROP POLICY IF EXISTS screening_sessions_insert ON public.screening_sessions;
CREATE POLICY screening_sessions_insert ON public.screening_sessions
    FOR INSERT WITH CHECK (
        created_by = auth.uid()
        AND public.can_access_patient(auth.uid(), patient_id)
        AND public.can_run_screening(auth.uid())
        AND public.is_patient_active(patient_id)
    );

DROP POLICY IF EXISTS screening_batches_insert ON public.screening_batches;
CREATE POLICY screening_batches_insert ON public.screening_batches
    FOR INSERT WITH CHECK (
        created_by = auth.uid()
        AND public.can_run_screening(auth.uid())
    );

-- Defense-in-depth on direct owner-created rows for screening outputs:
-- Keep doctor_reviews INSERT/UPDATE strictly doctor|admin, research tables strictly
-- staff|researcher, and patient_link_requests INSERT/UPDATE strictly clinical staff.
-- Ensure unauthorized_user SELECT on predictions/images/screenings/ai_analysis/reports
-- also verifies caller ownership via can_access_patient() (already strict owner_user_id = auth.uid()).

-- ============================================================================
-- 5. UPDATE accept_patient_link_request RPC TO GRANT 'unauthorized_user'
-- ============================================================================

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
    caller_email_confirmed_at TIMESTAMPTZ;
    now_ts TIMESTAMPTZ := timezone('utc', now());
    req_row public.patient_link_requests%ROWTYPE;
    pat_row public.patients%ROWTYPE;
    v_attempts INTEGER;
    v_next_status TEXT;
BEGIN
    IF caller_uid IS NULL OR caller_email = '' THEN
        RAISE EXCEPTION 'Authenticated user with email is required to accept a link request'
            USING ERRCODE = '42501';
    END IF;

    SELECT au.email_confirmed_at
    INTO caller_email_confirmed_at
    FROM auth.users au
    WHERE au.id = caller_uid;

    IF caller_email_confirmed_at IS NULL THEN
        RAISE EXCEPTION 'Verified email address is required before accepting a patient link request'
            USING ERRCODE = '42501';
    END IF;

    SELECT * INTO req_row
    FROM public.patient_link_requests
    WHERE id = p_link_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Patient link request not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF req_row.status <> 'pending' THEN
        RAISE EXCEPTION 'Patient link request is no longer pending'
            USING ERRCODE = '22023';
    END IF;

    IF lower(trim(req_row.target_email)) <> caller_email THEN
        RAISE EXCEPTION 'Link request target email does not match authenticated user'
            USING ERRCODE = '42501';
    END IF;

    IF req_row.expires_at < now_ts THEN
        PERFORM set_config('app.patient_link_rpc_id', req_row.id::text, true);
        UPDATE public.patient_link_requests
        SET status = 'expired',
            responded_at = now_ts
        WHERE id = req_row.id;
        PERFORM set_config('app.patient_link_rpc_id', '', true);

        RETURN QUERY
        SELECT req_row.id, req_row.patient_id, NULL::UUID, 'expired'::TEXT, now_ts;
        RETURN;
    END IF;

    SELECT * INTO pat_row
    FROM public.patients
    WHERE id = req_row.patient_id
    FOR UPDATE;

    IF NOT FOUND OR pat_row.deleted_at IS NOT NULL OR pat_row.record_status <> 'active' THEN
        RAISE EXCEPTION 'Target patient record is not active or cannot be linked'
            USING ERRCODE = '22023';
    END IF;

    IF COALESCE(lower(trim(pat_row.contact_email)), '') = ''
       OR lower(trim(pat_row.contact_email)) <> caller_email THEN
        RAISE EXCEPTION 'Patient contact email no longer matches authenticated user'
            USING ERRCODE = '42501';
    END IF;

    IF pat_row.patient_user_id IS NOT NULL AND pat_row.patient_user_id <> caller_uid THEN
        RAISE EXCEPTION 'Patient record is already linked to another user account'
            USING ERRCODE = '23505';
    END IF;

    IF req_row.verification_code_hash <> p_code_hash
       OR lower(trim(COALESCE(p_external_patient_code, ''))) <> lower(trim(pat_row.external_patient_code))
       OR (pat_row.date_of_birth IS NOT NULL AND pat_row.date_of_birth IS DISTINCT FROM p_date_of_birth)
    THEN
        v_attempts := req_row.failed_attempts + 1;
        v_next_status := CASE WHEN v_attempts >= req_row.max_attempts THEN 'revoked' ELSE 'pending' END;

        PERFORM set_config('app.patient_link_rpc_id', req_row.id::text, true);
        UPDATE public.patient_link_requests
        SET failed_attempts = v_attempts,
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

    -- Assign only the lowest-privilege 'unauthorized_user' role; never grant clinical/admin roles
    INSERT INTO public.user_roles (user_id, role, granted_by)
    VALUES (caller_uid, 'unauthorized_user', req_row.initiated_by)
    ON CONFLICT (user_id, role) DO NOTHING;

    RETURN QUERY
    SELECT req_row.id, pat_row.id, caller_uid, 'accepted'::TEXT, now_ts;
END;
$$;

REVOKE ALL ON FUNCTION public.accept_patient_link_request(UUID, TEXT, TEXT, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_patient_link_request(UUID, TEXT, TEXT, DATE) TO authenticated;
