-- 0014_assistant_conversations.sql
-- Adds persistent, user-isolated conversational AI tables for general educational
-- and optional screening-aware assistant chats powered by Qwen2.5-3B (Ollama).
--
-- Why separate tables from ai_analysis_sessions?
--   `ai_analysis_sessions` requires NOT NULL FKs to `screening_sessions`, `predictions`,
--   and `patients` for single-prediction clinical reports. Conversational assistant chats
--   must also support general educational questions (no screening/prediction required)
--   and screening-level conversations across authorized user roles.
--
-- Privacy:
--   No patient-identifying fields (name, email, phone, DOB) are duplicated here.
--   Screening context is fetched live under caller RLS on each request.

-- ============================================================================
-- 1. TABLES & INDEXES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.assistant_conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    screening_session_id UUID REFERENCES public.screening_sessions(id) ON DELETE SET NULL,
    title TEXT NOT NULL DEFAULT 'New Conversation' CHECK (char_length(title) BETWEEN 1 AND 160),
    audience TEXT NOT NULL DEFAULT 'clinician' CHECK (audience IN ('clinician', 'patient', 'research')),
    llm_provider TEXT NOT NULL DEFAULT 'ollama',
    llm_model_name TEXT NOT NULL DEFAULT 'qwen2.5:3b',
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    last_message_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_assistant_conversations_user_recent
    ON public.assistant_conversations(user_id, last_message_at DESC);

CREATE INDEX IF NOT EXISTS idx_assistant_conversations_screening
    ON public.assistant_conversations(screening_session_id)
    WHERE screening_session_id IS NOT NULL;

CREATE TRIGGER trg_assistant_conversations_updated_at
    BEFORE UPDATE ON public.assistant_conversations
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.assistant_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES public.assistant_conversations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    content TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 16000),
    status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'failed', 'cancelled')),
    is_ai_generated BOOLEAN NOT NULL DEFAULT FALSE,
    token_usage JSONB NOT NULL DEFAULT '{}'::jsonb,
    latency_ms INTEGER,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_assistant_messages_conversation_time
    ON public.assistant_messages(conversation_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_assistant_messages_user
    ON public.assistant_messages(user_id);

-- ============================================================================
-- 2. ROW LEVEL SECURITY (STRICT USER ISOLATION)
-- ============================================================================

ALTER TABLE public.assistant_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assistant_messages ENABLE ROW LEVEL SECURITY;

-- Conversations: owner-only SELECT, INSERT, UPDATE, DELETE
DROP POLICY IF EXISTS assistant_conversations_select_own ON public.assistant_conversations;
CREATE POLICY assistant_conversations_select_own ON public.assistant_conversations
    FOR SELECT USING (user_id = auth.uid());

DROP POLICY IF EXISTS assistant_conversations_insert_own ON public.assistant_conversations;
CREATE POLICY assistant_conversations_insert_own ON public.assistant_conversations
    FOR INSERT WITH CHECK (
        user_id = auth.uid()
        AND (
            screening_session_id IS NULL
            OR EXISTS (
                SELECT 1
                FROM public.screening_sessions ss
                WHERE ss.id = screening_session_id
                  AND public.can_access_patient(auth.uid(), ss.patient_id)
            )
        )
    );

DROP POLICY IF EXISTS assistant_conversations_update_own ON public.assistant_conversations;
CREATE POLICY assistant_conversations_update_own ON public.assistant_conversations
    FOR UPDATE
    USING (user_id = auth.uid())
    WITH CHECK (
        user_id = auth.uid()
        AND (
            screening_session_id IS NULL
            OR EXISTS (
                SELECT 1
                FROM public.screening_sessions ss
                WHERE ss.id = screening_session_id
                  AND public.can_access_patient(auth.uid(), ss.patient_id)
            )
        )
    );

DROP POLICY IF EXISTS assistant_conversations_delete_own ON public.assistant_conversations;
CREATE POLICY assistant_conversations_delete_own ON public.assistant_conversations
    FOR DELETE USING (user_id = auth.uid());

-- Messages: owner-only and must belong to a conversation owned by auth.uid()
DROP POLICY IF EXISTS assistant_messages_select_own ON public.assistant_messages;
CREATE POLICY assistant_messages_select_own ON public.assistant_messages
    FOR SELECT USING (
        user_id = auth.uid()
        AND EXISTS (
            SELECT 1
            FROM public.assistant_conversations c
            WHERE c.id = conversation_id
              AND c.user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS assistant_messages_insert_own ON public.assistant_messages;
CREATE POLICY assistant_messages_insert_own ON public.assistant_messages
    FOR INSERT WITH CHECK (
        user_id = auth.uid()
        AND EXISTS (
            SELECT 1
            FROM public.assistant_conversations c
            WHERE c.id = conversation_id
              AND c.user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS assistant_messages_delete_own ON public.assistant_messages;
CREATE POLICY assistant_messages_delete_own ON public.assistant_messages
    FOR DELETE USING (user_id = auth.uid());
