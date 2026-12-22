# Retinal Disease Detection & Screening Platform — Backend & AI Service

Production-oriented Node.js + Express.js backend and companion Python PyTorch inference service for retinal disease screening, multi-task AI inference, Grad-CAM explainability, Qwen2.5-3B-Instruct analysis orchestration, optional RetinaRAG integration, clinician review, PDF reporting, and research evaluation.

## Architecture Overview

```text
+--------------------------------+       REST (/api/v1)       +-----------------------------------+
|  Separate Vite + React App     | -------------------------> |  Node.js + Express.js Backend     |
|  (VITE_API_BASE_URL)           |     CORS (FRONTEND_URL)    |  (ES Modules, Zod, RLS, OpenAPI)  |
+--------------------------------+                            +-----------------------------------+
                                                                 |            |             |
                      +------------------------------------------+            |             +--------------------------+
                      v                                                       v                                        v
     +-----------------------------------+                 +-----------------------------------+     +----------------------------------+
     |  Supabase Platform                |                 |  Python Inference Service         |     |  Qwen2.5-3B-Instruct Provider    |
     |  - PostgreSQL + RLS Policies      |                 |  (FastAPI + PyTorch)              |     |  (Ollama / OpenAI-compatible)    |
     |  - Supabase Auth (JWT)            |                 |  - RetinalMultiTaskModel          |     +----------------------------------+
     |  - Private Storage Buckets        |                 |  - 5-class DR + Binary Glaucoma   |                      |
     +-----------------------------------+                 |  - Grad-CAM + Uncertainty         |     +----------------------------------+
                                                           +-----------------------------------+     |  Optional RetinaRAG (Disabled    |
                                                                                                     |  by default: RAG_ENABLED=false)  |
                                                                                                     +----------------------------------+
```

## Implemented vs. External Configuration Required

### Implemented & Ready
- **Express.js REST API (`/api/v1`)** with ES Modules, Zod validation, Helmet, CORS for Vite (`FRONTEND_URL`), rate limiting, Pino structured logging, centralized error handling, and Swagger UI at `/api/docs`.
- **Supabase PostgreSQL Schema & RLS (`supabase/migrations/0001`–`0008`)**: Normalized tables for users, roles, consents, patients, medical history, retinal images, quality assessments, screenings, batch screenings, AI models/versions, predictions, probabilities, Grad-CAM explanations, uncertainties, AI analysis sessions/messages/evidence, referral recommendations, doctor reviews, screening reports, research datasets/evaluations/fairness/comparisons, inference jobs, audit logs, and error logs.
- **Private Storage Integration**: Private buckets (`retinal-images`, `gradcam-heatmaps`, `screening-reports`) accessed exclusively via authenticated checks and short-lived signed URLs.
- **Python Retinal Inference Service (`ai-service/`)**: Faithfully wraps `RetinalMultiTaskModel` and `crop_fundus_square` from `https://github.com/keerthi05104/Retinal-Disease-Detection-Model` (5-class DR + binary Glaucoma + Grad-CAM + predictive entropy uncertainty). Caches model source/weights locally instead of downloading per request.
- **Qwen2.5-3B-Instruct Orchestration**: Provider-agnostic client (`ollama` or `openai_compatible`), strict safety prompts, prediction preservation, and honest fallback notices when offline.
- **Optional RetinaRAG Interface**: Disabled by default (`RAG_ENABLED=false`). Never fabricates documents or citations.
- **PDF & JSON Screening Reports**: Generated with `pdfkit` and stored in private Supabase Storage.

### Requires External Credentials / Artifacts Before Live Execution
1. **Supabase Project**: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, plus running SQL migrations `0001` through `0008`.
2. **Trained Model Checkpoint (`.pth`)**: The GitHub model repo excludes `.pth` checkpoint files via `.gitignore`. Supply `RETINAL_MODEL_CHECKPOINT_PATH` or `RETINAL_MODEL_CHECKPOINT_URL` in `ai-service/.env` so `/predict` can load the trained weights. Until supplied, `/predict` strictly returns HTTP `503` without fabricating predictions.
3. **Qwen2.5-3B-Instruct Runtime**: Local Ollama (`ollama run qwen2.5:3b-instruct` or configured model tag) or an OpenAI-compatible inference server.
4. **RetinaRAG (Future)**: Leave `RAG_ENABLED=false` until the external RetinaRAG HTTP service is deployed.

---

## Windows PowerShell Setup & Startup Commands

### 1. Backend Setup (`backend/`)

```powershell
cd "c:\Users\Keerthi K\Documents\linkedin-project\testing\FundasImg\backend"
npm install
Copy-Item .env.example .env
# Edit .env and fill in SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, etc.
```

Run backend tests and syntax check:

```powershell
npm run check
npm test
```

Start the Express backend (development watch mode or production):

```powershell
# Development
npm run dev

# Production
npm start
```

Open API documentation in browser once running:
- Swagger UI: `http://localhost:5000/api/docs`
- OpenAPI JSON: `http://localhost:5000/api/docs.json`
- Health Check: `http://localhost:5000/api/v1/health`

### 2. Supabase Migrations

Apply the SQL files in `backend/supabase/migrations/` in numeric order (`0001` through `0008`) via the Supabase Dashboard SQL Editor or Supabase CLI:

```powershell
cd "c:\Users\Keerthi K\Documents\linkedin-project\testing\FundasImg\backend"
supabase db push
```

### 3. Python Retinal Inference Service (`ai-service/`)

```powershell
cd "c:\Users\Keerthi K\Documents\linkedin-project\testing\FundasImg\ai-service"
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
# Edit ai-service\.env and set RETINAL_MODEL_CHECKPOINT_PATH to your trained best_model.pth
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### 4. Separate Vite + React Frontend Integration

Keep the Vite frontend in its own independent directory/repository outside `backend/`.

1. In the Vite frontend `.env`:
   ```env
   VITE_API_BASE_URL=http://localhost:5000/api/v1
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
   ```
2. **Never** put `SUPABASE_SERVICE_ROLE_KEY`, `GITHUB_TOKEN`, or `LLM_API_KEY` into Vite `VITE_*` variables.
3. Set `FRONTEND_URL=http://localhost:5173` in `backend/.env` so Express CORS allows your Vite dev server.
