-- 0001_extensions_and_enums.sql
-- Core PostgreSQL extensions and shared trigger helpers for the Retinal Disease Detection Platform.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Automatically keep updated_at current on row updates
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = timezone('utc', now());
    RETURN NEW;
END;
$$;
