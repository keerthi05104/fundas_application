-- 0009_unified_workflow_links.sql
-- Unifies relational links across patients, screening sessions, retinal images,
-- predictions, screening batches, and consolidated batch reports.

-- 1. Link retinal_images directly to an optional screening_session_id
ALTER TABLE public.retinal_images
    ADD COLUMN IF NOT EXISTS screening_session_id UUID REFERENCES public.screening_sessions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_retinal_images_screening_session
    ON public.retinal_images(screening_session_id)
    WHERE deleted_at IS NULL;

-- 2. Link screening_sessions to an optional batch_id
ALTER TABLE public.screening_sessions
    ADD COLUMN IF NOT EXISTS batch_id UUID REFERENCES public.screening_batches(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_screening_sessions_batch
    ON public.screening_sessions(batch_id);

-- 3. Enrich screening_batch_images with patient_id & prediction_id for end-to-end traceability
ALTER TABLE public.screening_batch_images
    ADD COLUMN IF NOT EXISTS patient_id UUID REFERENCES public.patients(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS prediction_id UUID REFERENCES public.predictions(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS idx_batch_images_patient ON public.screening_batch_images(patient_id);
CREATE INDEX IF NOT EXISTS idx_batch_images_prediction ON public.screening_batch_images(prediction_id);

-- 4. Prevent duplicate completed predictions for the same (screening_session_id, image_id)
CREATE UNIQUE INDEX IF NOT EXISTS uq_predictions_completed_session_image
    ON public.predictions(screening_session_id, image_id)
    WHERE status = 'completed';

-- 5. Support consolidated batch reports alongside individual patient/screening reports
ALTER TABLE public.screening_reports
    ALTER COLUMN screening_session_id DROP NOT NULL,
    ALTER COLUMN patient_id DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS report_scope TEXT NOT NULL DEFAULT 'screening' CHECK (report_scope IN ('screening', 'batch')),
    ADD COLUMN IF NOT EXISTS batch_id UUID REFERENCES public.screening_batches(id) ON DELETE CASCADE;

ALTER TABLE public.screening_reports
    DROP CONSTRAINT IF EXISTS chk_report_scope_target;

ALTER TABLE public.screening_reports
    ADD CONSTRAINT chk_report_scope_target CHECK (
        (report_scope = 'screening' AND screening_session_id IS NOT NULL AND patient_id IS NOT NULL)
        OR (report_scope = 'batch' AND batch_id IS NOT NULL)
    );

CREATE INDEX IF NOT EXISTS idx_screening_reports_batch
    ON public.screening_reports(batch_id, generated_at DESC);

-- Update screening_reports RLS select policy to cover batch reports owned by creator or admin
DROP POLICY IF EXISTS screening_reports_select ON public.screening_reports;
CREATE POLICY screening_reports_select ON public.screening_reports
    FOR SELECT USING (
        (report_scope = 'screening' AND public.can_access_patient(auth.uid(), patient_id))
        OR (
            report_scope = 'batch'
            AND (generated_by = auth.uid() OR public.is_admin(auth.uid()))
        )
    );
