-- 0003_images_and_screenings.sql
-- Retinal images, image quality assessments, screening sessions, and batch screening tables.

-- ============================================================================
-- 1. RETINAL IMAGES & QUALITY ASSESSMENTS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.retinal_images (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
    uploaded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    eye_side TEXT NOT NULL DEFAULT 'unknown' CHECK (eye_side IN ('left', 'right', 'unknown')),
    storage_bucket TEXT NOT NULL DEFAULT 'retinal-images',
    storage_path TEXT NOT NULL UNIQUE,
    original_filename TEXT NOT NULL,
    mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png')),
    file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes > 0),
    sha256_hash TEXT NOT NULL,
    width_px INTEGER CHECK (width_px > 0),
    height_px INTEGER CHECK (height_px > 0),
    camera_model TEXT,
    field_of_view TEXT,
    dilation_status TEXT CHECK (dilation_status IN ('dilated', 'undilated', 'unknown')),
    capture_timestamp TIMESTAMPTZ,
    exif_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    processing_status TEXT NOT NULL DEFAULT 'uploaded' CHECK (
        processing_status IN ('uploaded', 'validated', 'queued', 'processed', 'failed', 'deleted')
    ),
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_retinal_images_patient ON public.retinal_images(patient_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_retinal_images_uploaded_by ON public.retinal_images(uploaded_by) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_retinal_images_sha256 ON public.retinal_images(sha256_hash);

CREATE TRIGGER trg_retinal_images_updated_at
    BEFORE UPDATE ON public.retinal_images
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.image_quality_assessments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    image_id UUID NOT NULL REFERENCES public.retinal_images(id) ON DELETE CASCADE,
    assessed_by_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    assessment_source TEXT NOT NULL DEFAULT 'automated' CHECK (
        assessment_source IN ('automated', 'clinician', 'model_preprocessor')
    ),
    quality_grade TEXT NOT NULL DEFAULT 'pending' CHECK (
        quality_grade IN ('gradable', 'borderline', 'ungradable', 'pending')
    ),
    quality_score NUMERIC(5, 4) CHECK (quality_score >= 0 AND quality_score <= 1),
    blur_score NUMERIC(6, 4),
    illumination_score NUMERIC(6, 4),
    foreground_ratio NUMERIC(5, 4),
    artifact_flags JSONB NOT NULL DEFAULT '[]'::jsonb,
    notes TEXT,
    assessed_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_image_quality_image ON public.image_quality_assessments(image_id, assessed_at DESC);

-- ============================================================================
-- 2. SCREENING SESSIONS & BATCHES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.screening_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
    created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    screening_date TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    screening_type TEXT NOT NULL DEFAULT 'routine' CHECK (
        screening_type IN ('routine', 'follow_up', 'batch', 'research')
    ),
    status TEXT NOT NULL DEFAULT 'created' CHECK (
        status IN (
            'created',
            'images_uploaded',
            'analyzing',
            'predicted',
            'under_review',
            'reviewed',
            'completed',
            'failed'
        )
    ),
    left_eye_image_id UUID REFERENCES public.retinal_images(id) ON DELETE SET NULL,
    right_eye_image_id UUID REFERENCES public.retinal_images(id) ON DELETE SET NULL,
    clinical_context JSONB NOT NULL DEFAULT '{}'::jsonb,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_screening_sessions_patient ON public.screening_sessions(patient_id, screening_date DESC);
CREATE INDEX IF NOT EXISTS idx_screening_sessions_created_by ON public.screening_sessions(created_by, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_screening_sessions_status ON public.screening_sessions(status);

CREATE TRIGGER trg_screening_sessions_updated_at
    BEFORE UPDATE ON public.screening_sessions
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.screening_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    batch_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (
        status IN ('pending', 'processing', 'completed', 'partial_failure', 'failed')
    ),
    total_images INTEGER NOT NULL DEFAULT 0 CHECK (total_images >= 0),
    processed_images INTEGER NOT NULL DEFAULT 0 CHECK (processed_images >= 0),
    failed_images INTEGER NOT NULL DEFAULT 0 CHECK (failed_images >= 0),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_screening_batches_created_by ON public.screening_batches(created_by, created_at DESC);

CREATE TRIGGER trg_screening_batches_updated_at
    BEFORE UPDATE ON public.screening_batches
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.screening_batch_images (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id UUID NOT NULL REFERENCES public.screening_batches(id) ON DELETE CASCADE,
    image_id UUID NOT NULL REFERENCES public.retinal_images(id) ON DELETE CASCADE,
    screening_session_id UUID REFERENCES public.screening_sessions(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'queued' CHECK (
        status IN ('queued', 'processing', 'completed', 'failed')
    ),
    error_message TEXT,
    processed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    UNIQUE (batch_id, image_id)
);

CREATE INDEX IF NOT EXISTS idx_batch_images_batch ON public.screening_batch_images(batch_id, status);

CREATE TRIGGER trg_screening_batch_images_updated_at
    BEFORE UPDATE ON public.screening_batch_images
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
