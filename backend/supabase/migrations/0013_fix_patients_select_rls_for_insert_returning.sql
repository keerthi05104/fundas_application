-- 0013_fix_patients_select_rls_for_insert_returning.sql
-- Fixes PostgreSQL 42501 ("new row violates row-level security policy for table patients")
-- during `INSERT ... RETURNING *` (used by POST /api/v1/patients).
--
-- Root cause:
--   `patients_select_authorized` previously called `public.can_access_patient(auth.uid(), id)`,
--   which is a STABLE SQL function that re-queries `public.patients`. Under PostgreSQL MVCC,
--   a STABLE function only sees the statement's start snapshot and cannot observe the newly
--   inserted uncommitted row returned by `RETURNING *`.
--
-- Security equivalence:
--   Matches the exact authorization rule defined in 0012's `can_access_patient()`:
--     1. Administrators may read all rows (including archived rows for compliance auditing).
--     2. Non-admins may read only non-deleted rows where they are owner_user_id or patient_user_id.
--     3. Unauthenticated callers (`auth.uid() IS NULL`) receive zero rows.
--   Does NOT modify INSERT/UPDATE policies or `protect_patient_update_columns()`.

DROP POLICY IF EXISTS patients_select_authorized ON public.patients;
CREATE POLICY patients_select_authorized ON public.patients
    FOR SELECT USING (
        public.is_admin(auth.uid())
        OR (
            deleted_at IS NULL
            AND (
                owner_user_id = auth.uid()
                OR patient_user_id = auth.uid()
            )
        )
    );
