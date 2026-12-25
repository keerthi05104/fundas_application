# FundasImg — Conversational AI Assistant (`qwen2.5:3b` via Ollama)

This guide documents the screening-aware conversational AI assistant integrated into FundasImg. It operates **independently alongside** the EfficientNet-B0 retinal inference pipeline without modifying image preprocessing, checkpoints, or prediction calculations, and **without RAG, embeddings, or vector databases**.

## 1. Architecture
```text
React Frontend (/assistant, ScreeningDetailPage "Ask AI Assistant")
  │  Bearer JWT (existing Supabase Auth session)
  ▼
Node.js / Express Backend (/api/v1/assistant/*)
  │  • authenticate + Zod validation + rate limiting + concurrency guard
  │  • req.supabase (RLS-enforced) → assistant_conversations & assistant_messages
  │  • Non-PII authoritative screening context fetched live under caller RLS
  ▼
Shared LLM Client (backend/src/integrations/llm/qwen-llm.client.js)
  │  • Local: Ollama HTTP API (/api/chat, /api/tags) with model qwen2.5:3b
  │  • Production: Separately hosted Ollama OR openai_compatible endpoint
```

## 2. Ollama & Model Requirements (Local Development)
- **Ollama version:** `0.40.24` (or newer)
- **Model:** `qwen2.5:3b` (~1.9 GB)
- **Default local endpoint:** `http://localhost:11434`
- Pull model (if not already downloaded):
  ```powershell
  ollama pull qwen2.5:3b
  ```
- Verify Ollama is running and the model is present:
  ```powershell
  curl http://localhost:11434/api/tags
  ```

## 3. Environment Configuration (`backend/.env`)
All URLs, model names, generation limits, timeouts, and concurrency caps are configured via `backend/.env` (never exposed to the frontend):

```env
LLM_PROVIDER=ollama
LLM_BASE_URL=http://localhost:11434
LLM_MODEL_NAME=qwen2.5:3b
LLM_API_KEY=
LLM_MAX_TOKENS=900
LLM_TEMPERATURE=0.2
LLM_TIMEOUT_MS=90000
LLM_MAX_CONCURRENCY=2
LLM_CONTEXT_MAX_MESSAGES=12
LLM_CONTEXT_MAX_CHARS=12000
```

> Do not overwrite an existing `backend/.env` containing your Supabase keys. Copy new keys from `backend/.env.example` as needed.

## 4. Database Persistence & Migration
Migration: [0014_assistant_conversations.sql](file:///c:/Users/Keerthi%20K/Documents/linkedin-project/testing/FundasImg/backend/supabase/migrations/0014_assistant_conversations.sql)

- `public.assistant_conversations` — user-owned conversation metadata (`user_id`, optional nullable `screening_session_id`, `title`, `audience`, `llm_provider`, `llm_model_name`, `metadata`, `last_message_at`, timestamps).
- `public.assistant_messages` — user & assistant messages (`conversation_id` `ON DELETE CASCADE`, `user_id`, `role`, `content`, `status`, `is_ai_generated`, `token_usage`, `latency_ms`, `created_at`).
- **RLS policies:** Strict `user_id = auth.uid()` isolation on both tables; attaching a `screening_session_id` additionally verifies `public.can_access_patient(auth.uid(), ss.patient_id)`.
- **Privacy:** No patient-identifying fields (`full_name`, `contact_email`, `contact_phone`, `date_of_birth`, `external_patient_code`) are duplicated in conversation tables or sent to Qwen.

## 5. Backend API Endpoints (`/api/v1/assistant`)
All endpoints require an authenticated Supabase Bearer JWT (`authenticate` middleware).

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/v1/assistant/status` | Probe Ollama reachability & whether `qwen2.5:3b` is installed (`ready` / `model_missing` / `unreachable`) |
| `POST` | `/api/v1/assistant/conversations` | Create general or screening-linked conversation |
| `GET` | `/api/v1/assistant/conversations` | List authenticated user's conversations (paginated) |
| `GET` | `/api/v1/assistant/conversations/:conversationId` | Retrieve messages + refreshed non-PII screening summary (if linked) |
| `POST` | `/api/v1/assistant/conversations/:conversationId/messages` | Send message (`stream: false` JSON or `?stream=true` / `stream: true` SSE) |
| `DELETE` | `/api/v1/assistant/conversations/:conversationId` | Delete user's conversation and cascaded messages |

## 6. Frontend Integration
- **Route:** `/assistant` (supports `?screeningId=<uuid>` to start a screening-aware conversation directly from a screening detail view).
- **Navigation:** Added `AI Assistant` in `AppLayout.jsx`.
- **Screening integration:** Added `Ask AI Assistant` button in `ScreeningDetailPage.jsx`.
- **Service:** `frontend/src/services/assistant/assistantService.js` (uses existing `getApiBaseUrl()` and `getAccessToken()`).
- **UI:** `frontend/src/pages/assistant/AssistantPage.jsx` (conversation history sidebar/drawer, progressive SSE streaming, Stop/Retry, starter prompts, read-only screening context banner, medical safety notice).

## 7. Local Startup Commands
Start services in separate terminals:
```powershell
# 1. Ensure Ollama is running with qwen2.5:3b
ollama serve
>> .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000                 
# 2. Backend Express API (port 5000)
cd backend
npm run dev

# 3. Frontend Vite App (port 5173)
cd frontend
npm run dev
```

*(The FastAPI EfficientNet-B0 inference service on port `8000` remains completely independent.)*

## 8. Production Deployment Requirements
- Static/PaaS hosts such as **Vercel** or **Render** do **not** run Ollama automatically.
- Deploy either:
  - A **separately hosted, privately networked Ollama instance** (`LLM_PROVIDER=ollama`, `LLM_BASE_URL=https://<private-ollama-host>`, `LLM_MODEL_NAME=qwen2.5:3b`, optional reverse-proxy bearer token via `LLM_API_KEY`), **or**
  - An **OpenAI-compatible hosted inference endpoint** (`LLM_PROVIDER=openai_compatible`, `LLM_BASE_URL=https://<provider-host>`, `LLM_MODEL_NAME=<model-id>`, `LLM_API_KEY=<secret>`).
- Never expose an unauthenticated Ollama port to the public internet, and never place LLM credentials in `frontend/.env`.
