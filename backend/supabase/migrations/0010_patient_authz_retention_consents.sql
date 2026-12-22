-- 0010_patient_authz_retention_consents.sql
-- Hardens patient deletion lifecycle vs retention, protects ownership columns on update,
-- separates user platform consent from patient clinical/research consent, and enforces RLS.

-- ============================================================================
-- 1. ENSURE CORRECTED SIGNUP TRIGGER (NO AUTO CLINICAL ROLE)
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

    -- Roles are assigned separately through an authorized process.
    -- Never automatically grant clinician or administrator privileges.

    RETURN NEW;
END;
$$;

-- ============================================================================
-- 2. PATIENT DELETION LIFECYCLE & RETENTION INTEGRITY
-- ============================================================================

ALTER TABLE public.patients
    ADD COLUMN IF NOT EXISTS record_status TEXT NOT NULL DEFAULT 'active'
        CHECK (record_status IN ('active', 'deletion_requested', 'archived', 'anonymized')),
    ADD COLUMN IF NOT EXISTS deletion_reason TEXT,
    ADD COLUMN IF NOT EXISTS deletion_requested_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS archived_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS anonymized_at TIMESTAMPTZ;

-- Non-destructive backfill for any previously soft-deleted rows
UPDATE public.patients
SET
    record_status = 'archived',
    archived_at = COALESCE(archived_at, deleted_at)
WHERE deleted_at IS NOT NULL
  AND record_status = 'active';

CREATE INDEX IF NOT EXISTS idx_patients_owner_status
    ON public.patients(owner_user_id, record_status)
    WHERE deleted_at IS NULL;

-- Protect immutable ownership & prevent non-admin retention shortening
CREATE OR REPLACE FUNCTION public.protect_patient_update_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    caller_uid UUID := auth.uid();
BEGIN
    -- Allow service_role/migration contexts where auth.uid() is NULL
    IF caller_uid IS NULL THEN
        RETURN NEW;
    END IF;

    IF NOT public.is_admin(caller_uid) THEN
        IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id THEN
            RAISE EXCEPTION 'Only administrators may reassign patient owner_user_id'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.patient_user_id IS DISTINCT FROM OLD.patient_user_id THEN
            RAISE EXCEPTION 'Only administrators may modify linked patient_user_id'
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

DROP TRIGGER IF EXISTS trg_patients_protect_columns ON public.patients;
CREATE TRIGGER trg_patients_protect_columns
    BEFORE UPDATE ON public.patients
    FOR EACH ROW EXECUTE FUNCTION public.protect_patient_update_columns();

-- Allow administrators to inspect archived patient rows for legal/retention auditing
DROP POLICY IF EXISTS patients_select_authorized ON public.patients;
CREATE POLICY patients_select_authorized ON public.patients
    FOR SELECT USING (
        public.can_access_patient(auth.uid(), id)
        OR public.is_admin(auth.uid())
    );

-- ============================================================================
-- 3. CONSENT DISTINCTION & RLS ENFORCEMENT
-- ============================================================================

ALTER TABLE public.user_consents
    ADD COLUMN IF NOT EXISTS consent_subject TEXT NOT NULL DEFAULT 'user_platform'
        CHECK (consent_subject IN ('user_platform', 'patient_clinical', 'research_participation')),
    ADD COLUMN IF NOT EXISTS recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

-- Backfill existing patient-linked rows to patient_clinical
UPDATE public.user_consents
SET consent_subject = 'patient_clinical'
WHERE patient_id IS NOT NULL
  AND consent_subject = 'user_platform';

ALTER TABLE public.user_consents
    DROP CONSTRAINT IF EXISTS chk_consent_subject_patient;

ALTER TABLE public.user_consents
    ADD CONSTRAINT chk_consent_subject_patient CHECK (
        (consent_subject = 'user_platform' AND patient_id IS NULL)
        OR (consent_subject = 'patient_clinical' AND patient_id IS NOT NULL)
        OR (consent_subject = 'research_participation')
    );

CREATE INDEX IF NOT EXISTS idx_user_consents_patient
    ON public.user_consents(patient_id, consent_subject)
    WHERE patient_id IS NOT NULL;

DROP POLICY IF EXISTS user_consents_select_own ON public.user_consents;
CREATE POLICY user_consents_select_own ON public.user_consents
    FOR SELECT USING (
        user_id = auth.uid()
        OR (patient_id IS NOT NULL AND public.can_access_patient(auth.uid(), patient_id))
        OR public.is_admin(auth.uid())
    );

DROP POLICY IF EXISTS user_consents_insert_own ON public.user_consents;
CREATE POLICY user_consents_insert_own ON public.user_consents
    FOR INSERT WITH CHECK (
        user_id = auth.uid()
        AND (
            patient_id IS NULL
            OR public.can_access_patient(auth.uid(), patient_id)
        )
    );

DROP POLICY IF EXISTS user_consents_update_own ON public.user_consents;
CREATE POLICY user_consents_update_own ON public.user_consents
    FOR UPDATE
    USING (
        user_id = auth.uid()
        AND (patient_id IS NULL OR public.can_access_patient(auth.uid(), patient_id))
    )
    WITH CHECK (
        user_id = auth.uid()
        AND (patient_id IS NULL OR public.can_access_patient(auth.uid(), patient_id))
    );
