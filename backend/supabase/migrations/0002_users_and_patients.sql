-- 0002_users_and_patients.sql
-- User access management and patient management tables.

-- ============================================================================
-- 1. PROFILES & ROLES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT UNIQUE,
    full_name TEXT NOT NULL DEFAULT '',
    phone TEXT,
    organization TEXT,
    license_number TEXT,
    specialization TEXT,
    avatar_url TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_profiles_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.user_roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('patient', 'clinician', 'doctor', 'researcher', 'admin')),
    granted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    granted_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    revoked_at TIMESTAMPTZ,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE (user_id, role)
);

CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON public.user_roles(user_id) WHERE is_active = TRUE;

CREATE TABLE IF NOT EXISTS public.user_consents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    patient_id UUID, -- FK added after patients table creation
    consent_type TEXT NOT NULL CHECK (
        consent_type IN (
            'screening_processing',
            'ai_assisted_analysis',
            'research_evaluation',
            'longitudinal_storage',
            'data_sharing'
        )
    ),
    consent_version TEXT NOT NULL DEFAULT '1.0',
    granted BOOLEAN NOT NULL,
    granted_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    ip_address INET,
    user_agent TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_user_consents_user_id ON public.user_consents(user_id);

CREATE TRIGGER trg_user_consents_updated_at
    BEFORE UPDATE ON public.user_consents
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Automatically provision profile & default role on Supabase auth signup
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

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- ============================================================================
-- 2. PATIENTS & MEDICAL INFORMATION
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.patients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    patient_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    external_patient_code TEXT NOT NULL,
    full_name TEXT NOT NULL,
    date_of_birth DATE,
    sex_at_birth TEXT CHECK (sex_at_birth IN ('female', 'male', 'intersex', 'unknown', 'prefer_not_to_say')),
    demographic_group TEXT, -- Optional self-reported evaluation metadata only; never inferred from images
    contact_phone TEXT,
    contact_email TEXT,
    consent_status TEXT NOT NULL DEFAULT 'pending' CHECK (consent_status IN ('pending', 'granted', 'revoked')),
    retention_until TIMESTAMPTZ,
    deletion_requested_at TIMESTAMPTZ,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    UNIQUE (owner_user_id, external_patient_code)
);

CREATE INDEX IF NOT EXISTS idx_patients_owner ON public.patients(owner_user_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_patients_patient_user ON public.patients(patient_user_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_patients_code ON public.patients(external_patient_code);

CREATE TRIGGER trg_patients_updated_at
    BEFORE UPDATE ON public.patients
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.user_consents
    ADD CONSTRAINT fk_user_consents_patient
    FOREIGN KEY (patient_id) REFERENCES public.patients(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.patient_medical_information (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
    recorded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    diabetes_status TEXT CHECK (diabetes_status IN ('none', 'type_1', 'type_2', 'gestational', 'unknown')),
    diabetes_duration_years NUMERIC(5, 2) CHECK (diabetes_duration_years >= 0),
    hba1c_percent NUMERIC(4, 2) CHECK (hba1c_percent >= 0 AND hba1c_percent <= 30),
    hypertension BOOLEAN,
    family_history_glaucoma BOOLEAN,
    intraocular_pressure_left_mmhg NUMERIC(5, 2) CHECK (intraocular_pressure_left_mmhg >= 0),
    intraocular_pressure_right_mmhg NUMERIC(5, 2) CHECK (intraocular_pressure_right_mmhg >= 0),
    visual_acuity_left TEXT,
    visual_acuity_right TEXT,
    prior_ocular_treatments TEXT,
    clinical_notes TEXT,
    additional_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_patient_med_info_patient ON public.patient_medical_information(patient_id, recorded_at DESC);

CREATE TRIGGER trg_patient_med_info_updated_at
    BEFORE UPDATE ON public.patient_medical_information
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
