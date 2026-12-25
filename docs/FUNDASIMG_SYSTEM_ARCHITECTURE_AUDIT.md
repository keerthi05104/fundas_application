# FundasImg — Complete System Architecture & UI Redesign Preparation Audit

**Audit Date:** 2026-12-24  
**Scope:** Full read-only source-code inspection across `frontend/`, `backend/`, `backend/supabase/migrations/` (`0001`–`0014`), `ai-service/`, `docs/`, and `glaucoma-experiments/`  
**Mode:** Inspection & documentation only — **zero application source files modified**, **zero credentials or secrets exposed**

---

## 1. Executive Summary

FundasImg is a full-stack retinal disease screening platform designed around **simultaneous multi-task AI screening** (5-grade Diabetic Retinopathy `0–4` and independent binary Glaucoma probability), **Grad-CAM visual attention explainability**, **deterministic referral-support rules**, **two distinct Qwen2.5-3B conversational/explanation workflows**, **Supabase Auth/PostgreSQL/Storage with Row Level Security (RLS)**, and **clinical review / PDF reporting / research evaluation**.

### Architectural Snapshot

| Layer | Technology & Version | Scale | Operational Status |
|---|---|---|---|
| **Frontend** | React `19.0`, Vite `6.2`, React Router `7.4`, Tailwind CSS `4.0` (`@tailwindcss/vite`), Axios `1.8`, Recharts `2.15`, Lucide React `0.475` | `46` source files, **`16` pages** (4 auth + 12 app), **`14` reusable components**, `3` React contexts, `7` service files | **Implemented** (functional; has design-token bypasses, legacy demo remnants, and missing Admin / Research-write / Patient-dashboard pages) |
| **Backend API** | Node.js `>=20` ESM, Express `4.21`, Zod `3.24`, Pino `9.6`, Multer `1.4`, PDFKit `0.16`, Swagger UI Express `5.0` | `73` source files, **`12` modules**, **`74` `/api/v1` endpoints** (60 in OpenAPI), `7` middleware, `4` integration clients | **Implemented** (no controller layer; mixed RLS vs `service_role` writes; 6 concrete bugs identified) |
| **Database & Storage** | Supabase PostgreSQL (`pgcrypto`), Supabase Auth (JWT), Supabase Storage (private buckets) | `14` SQL migrations, **`36` effective tables**, `15` effective DB functions, **RLS enabled on all 36 tables**, `3` private buckets | **Implemented** (note syntax defect `);051` in `0006_research_and_monitoring.sql:81` and 1 orphan function) |
| **Retinal AI Service** | Python FastAPI `>=0.115`, PyTorch `>=2.4`, Torchvision `>=0.19`, NumPy, Pillow | `4` Python modules (`app/`), `2` cached model files from GitHub (`RetinalMultiTaskModel` + `crop_fundus_square`) | **Implemented** (strict `weights_only=True` loader; **no mock fallback**; requires configured `.pth` checkpoint) |
| **Conversational & Explanation LLM** | Ollama (default local) or OpenAI-compatible HTTP API running `qwen2.5:3b` (`Qwen2.5-3B-Instruct`) | Shared `qwen-llm.client.js`; `ai-analysis` (single-prediction, staff-only, RAG-capable) & `assistant` (multi-turn SSE, all roles, no RAG) | **Implemented** (process-local concurrency cap `2`; strict PII stripping in `assistant`) |
| **Knowledge Retrieval (RAG)** | External `RetinaRAG` HTTP service | `retina-rag.client.js` + `rag.routes.js` (`GET /status`, `POST /query`) | **Disabled by default** (`RAG_ENABLED=false`; no local vector DB or embeddings) |
| **GLAUCOMA R&D** | Isolated Python experiments (`glaucoma-experiments/`) | Track A (dedicated binary) & Track B (glaucoma-aware multitask), locked manifest & integrity audit | **Preparation complete** — full training intentionally blocked; production model untouched |

### High-Priority Findings Before Redesign
1. **No blocking architectural barrier to a UI redesign** — `12` of `14` reusable components are pure presentational or thin state wrappers; only `AiInsightsPanel` makes direct API calls, and `AppLayout` consumes `useAuth` / `useActivePatient`.
2. **Design-token bypass is the biggest UI debt** — arbitrary hex utilities (`bg-[#F8F9FA]`, `text-[#1D2939]`, etc.) bypass `@theme` tokens across almost every page; `html { font-size: 14px; }` shrinks all `rem` utilities to `87.5%`; partial palette overrides (`navy`, `blue`, `teal`, `amber`, `rose`) leak default Tailwind shades if accidentally used.
3. **Several concrete functional bugs should be scheduled separately (or carefully preserved vs. fixed)** — including `u.entropy` vs `u.entropy_score` in `assistant.service.js`, missing `user` arg on cached prediction return in `predictions.service.js`, unredacted `clinicalNotes` in patient-downloaded PDFs (`reports.service.js` + `pdf-generator.js`), `supabaseAuth.js` placeholder mismatch, `DoctorReviewPage` queue re-fetch loop + unbound `overrideReason`, and **14 routes missing from OpenAPI**.
4. **Missing UI surface area** — no Admin role/audit UI, no Research model/dataset write UI, no patient-tailored Dashboard view, no manual Image Quality grading UI, and no 404 page.

### Overall System Architecture

```mermaid
flowchart TB
    User["User Browser (Clinician / Doctor / Admin / Patient / Researcher)"]

    subgraph Frontend["React 19 + Vite SPA (port 5173)"]
        UI["Pages (16) & Reusable Components (14)"]
        AuthCtx["AuthContext (Supabase Auth JS)"]
        AxiosClient["httpClient (Axios + Bearer JWT)"]
        FetchSSE["assistantService.streamMessage (fetch SSE)"]
    end

    subgraph Backend["Node.js + Express REST API (port 5000 /api/v1)"]
        MW["helmet -> cors -> json -> pinoHttp -> rateLimit -> authenticate -> authorize -> validate"]
        Modules["12 Feature Modules (74 endpoints)"]
        RetinalClient["retinal-model.client.js"]
        LlmClient["qwen-llm.client.js"]
        RagClient["retina-rag.client.js"]
        StorageSvc["storage.service.js"]
    end

    subgraph Supabase["Supabase Platform"]
        SBAuth["Supabase Auth (JWT + auth.users)"]
        PG["PostgreSQL (36 tables, RLS + Triggers)"]
        Storage["Private Storage (retinal-images, gradcam-heatmaps, screening-reports)"]
    end

    subgraph AIService["Python FastAPI Service"]
        FastAPI["/health, /status, /predict (X-API-Key)"]
        EffNet["RetinalMultiTaskModel (EfficientNet-B0, 288px) + Grad-CAM"]
    end

    Ollama["Ollama / OpenAI-Compatible LLM (qwen2.5:3b)"]
    RetinaRAG["External RetinaRAG Service (Optional, Disabled by Default)"]

    User --> UI
    UI --> AuthCtx
    AuthCtx -->|"Sign in / Reset / Session"| SBAuth
    UI --> AxiosClient
    UI --> FetchSSE
    AxiosClient -->|"HTTPS + Bearer JWT"| MW
    FetchSSE -->|"HTTPS + Bearer JWT (SSE)"| MW
    MW --> Modules
    MW -->|"auth.getUser(token)"| SBAuth
    Modules -->|"req.supabase (RLS) or admin"| PG
    Modules --> StorageSvc
    StorageSvc -->|"service_role"| Storage
    Modules --> RetinalClient
    RetinalClient -->|"multipart/form-data + X-API-Key"| FastAPI
    FastAPI --> EffNet
    Modules --> LlmClient
    LlmClient -->|"POST /api/chat (NDJSON) or /v1/chat/completions (SSE)"| Ollama
    Modules -.->|"RAG_ENABLED=true only"| RagClient
    RagClient -.->|"POST /query"| RetinaRAG
```

---

## 2. Complete Repository Structure

```text
FundasImg/
├── .gitignore                        # Excludes node_modules, .venv*, dist, .env* (!.env.example), model_cache, *.pth/*.pt, logs
├── README.md                         # Top-level project overview
├── FUNDASIMG_AUDIT_REPORT.md         # Prior operational readiness / connectivity audit
├── .agents/skills/fundasimg-clinical-ui/SKILL.md  # Clinical enterprise UI design skill & token specification
├── docs/
│   ├── CONVERSATIONAL_ASSISTANT.md   # Qwen2.5-3B Ollama assistant design & setup documentation
│   └── FUNDASIMG_SYSTEM_ARCHITECTURE_AUDIT.md  # This document
├── frontend/                         # React 19 + Vite + Tailwind v4 SPA
│   ├── index.html                    # HTML shell, Inter font link, root div, hardcoded body bg/text
│   ├── vite.config.js                # Vite config (port 5173 strictPort, react + tailwindcss plugins; no proxy/alias)
│   ├── package.json                  # Frontend dependencies & scripts (dev/build/preview)
│   ├── .env.example                  # Public Vite env var template (4 vars)
│   ├── public/favicon.svg            # Application favicon
│   └── src/
│       ├── main.jsx                  # React StrictMode entry point + index.css import
│       ├── App.jsx                   # Provider tree + React Router route definitions (lazy-loaded app pages)
│       ├── styles/index.css          # Tailwind v4 @theme tokens, 14px root, scrollbars, .ui-* primitives
│       ├── constants/clinical.js     # Roles, DR grades, status/referral/quality metadata, disclaimers
│       ├── utils/formatters.js       # Date, percent, score, file size, age, error extraction helpers
│       ├── routes/ProtectedRoute.jsx # Auth gate + optional role gate + redirect-to-login state
│       ├── context/                  # AuthContext, ActivePatientContext, NotificationContext
│       ├── services/                 # api/, auth/, patients/, screening/, reports/, analytics/, assistant/
│       ├── components/               # layout/, common/, patients/, screening/, ai-insights/
│       ├── pages/                    # auth/, dashboard/, patients/, screening/, history/, doctor-review/, reports/, assistant/, analytics/, settings/
│       └── demo/demoData.js          # Orphaned 1,219-line legacy demo dataset (never imported)
├── backend/                          # Node.js + Express REST API (ESM)
│   ├── package.json                  # Backend dependencies & scripts (start/dev/test/check)
│   ├── .env.example                  # 45 env variable templates matching env.js 1:1
│   ├── tests/backend.test.js         # Node test runner suite
│   ├── src/
│   │   ├── server.js                 # Env validation, app creation, HTTP listen, SIGINT/SIGTERM graceful close
│   │   ├── app.js                    # Express middleware stack, Swagger mount, /api/v1 router, error handlers
│   │   ├── config/                   # env.js, ai.config.js, storage.config.js, supabase.js
│   │   ├── constants/clinical.js     # Frozen DR labels, roles, safety disclaimers
│   │   ├── docs/openapi.js           # OpenAPI 3.0.3 spec builder (documents 60 of 74 endpoints)
│   │   ├── integrations/             # retinal-model/, llm/, rag/, supabase/ clients
│   │   ├── middleware/               # authenticate, authorize, validate, upload, rate-limiter, audit-log, error-handler
│   │   ├── modules/                  # 12 feature modules (routes, validator, service, repository)
│   │   ├── utils/                    # actor-projection, api-response, async-handler, errors, image-metadata, logger, pagination, pdf-generator
│   │   └── validators/common.js      # Shared UUID & route param Zod schemas
│   └── supabase/migrations/          # Sequential SQL migrations 0001–0014
├── ai-service/                       # Separate Python FastAPI inference microservice
│   ├── .env.example                  # Inference service env var templates (10 vars)
│   ├── requirements.txt              # FastAPI, PyTorch, Torchvision, Pillow, Requests, Dotenv
│   ├── CHECKPOINT_SPEC.md            # Expected checkpoint format, architecture & preprocessing specification
│   ├── app/
│   │   ├── __init__.py               # Package marker
│   │   ├── main.py                   # FastAPI app, lifespan model load, X-API-Key auth, /health, /status, /predict
│   │   ├── model_loader.py           # GitHub code sync, local/URL checkpoint loader (weights_only=True, strict=True)
│   │   └── gradcam.py                # Forward/backward hook Grad-CAM + pure-NumPy jet overlay (PNG base64)
│   └── model_cache/                  # Gitignored runtime cache (currently holds cached src/model.py & fundus_preprocess.py)
└── glaucoma-experiments/             # Isolated R&D workspace (NOT imported by production)
    ├── PHASE1_DATASET_AND_SPLIT_PLAN.md
    ├── config/                       # phase1_experiment_plan.json, track_a_dedicated.json, track_b_multitask.json
    ├── datasets/manifests/           # glaucoma_manifest.csv, conflict/duplicate/provenance/checksum reports
    ├── runs/                         # 4 GPU smoke-test JSON artifacts (288px & 384px, RTX 3050 4 GB)
    └── src/                          # prepare_manifests.py, model_tracks.py, calibration.py, train_glaucoma_exp.py (full training blocked)
```

---

## 3. Frontend Architecture

### 3.1 Entry Point, Build & Environment
- **`frontend/index.html`**: Loads Google Font `Inter` (`400;500;600;700`), favicon `/favicon.svg`, sets title `FundasImg — Retinal Screening Platform`, applies hardcoded `<body class="bg-[#F2F4F6] text-[#344054] antialiased">`, mounts `#root` via `/src/main.jsx`.
- **`frontend/src/main.jsx`**: Imports `./styles/index.css` and renders `<StrictMode><App /></StrictMode>`.
- **`frontend/vite.config.js`**: Plugins `[react(), tailwindcss()]`, dev server locked to port `5173` (`strictPort: true`). **No path aliases (`@/`) and no Vite dev proxy** are configured — browser sends cross-origin requests directly to `VITE_API_BASE_URL` (requires CORS in backend `FRONTEND_URL`).
- **Environment variable names (`frontend/.env.example`, no values):**
  - `VITE_API_BASE_URL` — Backend REST API base URL (fallback `http://localhost:5000/api/v1` in `httpClient.js`).
  - `VITE_APP_NAME` — Brand name (fallback `'FundasImg'` in `constants/clinical.js`).
  - `VITE_SUPABASE_URL` — Supabase project URL for browser auth (`supabaseAuth.js`).
  - `VITE_SUPABASE_ANON_KEY` — Public anon/publishable key for browser auth (`supabaseAuth.js`). Never place `service_role` keys here.

### 3.2 Routing & Role-Based Access (`frontend/src/App.jsx`)
All 12 authenticated pages are code-split via `React.lazy` with `<Suspense fallback={<RouteFallback />}>`; the 4 auth pages load eagerly.

| Route Path | Page Component | Layout | `ProtectedRoute` Restriction |
|---|---|---|---|
| `/login` | `LoginPage` | `AuthPageShell` | Public (authenticated users redirected to `state.from.pathname \|\| /dashboard`) |
| `/register` | `RegisterPage` | `AuthPageShell` | Public |
| `/forgot-password` | `ForgotPasswordPage` | `AuthPageShell` | Public |
| `/reset-password` | `ResetPasswordPage` | `AuthPageShell` | Public |
| `/` (index) | `<Navigate to="/dashboard" replace />` | `AppLayout` | Authenticated |
| `/dashboard` | `DashboardPage` | `AppLayout` | Authenticated (metrics internally gated to `CLINICAL_STAFF_ROLES`) |
| `/patients` | `PatientsPage` | `AppLayout` | Authenticated (create/delete buttons gated to `CLINICAL_STAFF_ROLES`) |
| `/patients/:patientId` | `PatientDetailPage` | `AppLayout` | Authenticated (edit/medical-info gated to `CLINICAL_STAFF_ROLES` + `record_status === 'active'`) |
| `/screenings/new` | `NewScreeningPage` | `AppLayout` | `CLINICAL_STAFF_ROLES` (`clinician`, `doctor`, `admin`) |
| `/screenings/batch` | `BatchScreeningPage` | `AppLayout` | `CLINICAL_STAFF_ROLES` (`clinician`, `doctor`, `admin`) |
| `/screenings/:screeningId` | `ScreeningDetailPage` | `AppLayout` | Authenticated |
| `/history` | `ScreeningHistoryPage` | `AppLayout` | Authenticated |
| `/reviews` | `DoctorReviewPage` | `AppLayout` | `['doctor', 'admin']` |
| `/reports` | `ReportsPage` | `AppLayout` | Authenticated (Batch tab gated to `CLINICAL_STAFF_ROLES`) |
| `/reports/:reportId` | `ReportsPage` | `AppLayout` | Authenticated |
| `/assistant` | `AssistantPage` | `AppLayout` | Authenticated |
| `/analytics` | `AnalyticsPage` | `AppLayout` | `['clinician', 'doctor', 'admin', 'researcher']` |
| `/settings` | `SettingsPage` | `AppLayout` | Authenticated |
| `*` (nested) | `<Navigate to="/dashboard" replace />` | `AppLayout` | Authenticated (unauthenticated redirects to `/login`) |

### 3.3 State Management & Contexts
Provider nesting in `App.jsx`: `NotificationProvider` → `AuthProvider` → `ActivePatientProvider` → `BrowserRouter`.

1. **`AuthContext` (`src/context/AuthContext.jsx`):**
   - Manages `session`, `user`, `profile` (fetched from `GET /profile`), `roles` (`profile?.roles || []`), `isAuthenticated`, `loading`, `sessionExpiredMessage`, `authConfigured`.
   - Provides `login`, `register`, `logout`, `refreshProfile`, `hasAnyRole`, `clearSessionExpiredMessage`.
   - **Demo mode is deactivated:** `isDemoAvailable: false`, `isDemoMode: false`, `loginDemo()` always throws; legacy `sessionStorage` key `'retinal_dev_demo_session'` is only cleared (never written).
   - Supabase JS SDK persists auth tokens in `localStorage` (`persistSession: true`, `autoRefreshToken: true`, `detectSessionInUrl: true`).
2. **`ActivePatientContext` (`src/context/ActivePatientContext.jsx`):**
   - In-memory only (not persisted across reload): `activePatient`, `setActivePatient`, `clearActivePatient`, plus `dashboardRefreshVersion` counter + `triggerDashboardRefresh()`.
3. **`NotificationContext` (`src/context/NotificationContext.jsx`):**
   - Toast queue capped at 5 items, auto-dismissed via `setTimeout` (`durationMs` default `5000`).

### 3.4 API Communication Layer (`frontend/src/services/`)
- **`api/httpClient.js`:** Axios singleton (`timeout: 45000`, `Accept: application/json`), base URL from `VITE_API_BASE_URL`.
  - Request interceptor injects `Authorization: Bearer <accessToken>` from `AuthContext` callback.
  - Response interceptor normalizes failures into `ApiClientError(message, { status, code, details })`; `401` triggers `unauthorizedHandler()` (clears session, sets expiration message, signs out).
  - Contains dead `registerDevDemoHandler` adapter hook (always registered with `null`).
- **7 Domain Services:** `systemService.js`, `patientsService.js`, `screeningService.js`, `reportsService.js`, `analyticsService.js`, `assistantService.js`, `auth/supabaseAuth.js`.
- **Important deviation:** `assistantService.streamMessage()` uses **native `fetch`** instead of Axios for SSE streaming (`?stream=true`), which **bypasses Axios's centralized `401` unauthorized interceptor**.
- **9 unused service methods** exist in `src/services/` with zero callers: `getHealth`, `getModelStatus`, `getRagStatus`, `deleteImage`, `recordImageQuality`, `getPrediction`, `getAiAnalysis`, `getReview`, `sendMessage` (non-streaming assistant).

### 3.5 CSS, Tailwind v4 & Design Tokens (`frontend/src/styles/index.css`)
- **Framework:** Tailwind CSS v4 (`@import "tailwindcss";` + `@theme`).
- **Typography:** `Inter`, headings `font-weight: 600`, tight tracking (`-0.025em` / `-0.035em`).
  - **Key gotcha:** `html { font-size: 14px; }` scales **every** `rem`-based Tailwind spacing/sizing/font utility down to `87.5%` of standard `16px`. (e.g., `.ui-btn-primary` `height: 2.25rem` renders at `31.5px`, not `36px`.)
- **Core Tokens (`@theme`):**
  - Primary / Sidebar: `--color-primary: #172F46`, hover `#203A52`
  - Secondary / Info: `--color-secondary: #426B80`
  - Positive: `--color-positive: #4F817A`
  - Surfaces: `--color-bg: #F2F4F6`, `--color-surface: #FFFFFF`, `--color-surface-subtle: #F8F9FA`
  - Text: `--color-text-strong: #1D2939`, `--color-text: #344054`, `--color-muted: #667085`, `--color-placeholder: #98A2B3`
  - Borders: `--color-border: #D8DEE5`, `--color-border-subtle: #E8ECF0`
  - Semantic: `--color-warning: #875F1A`, `--color-danger: #833B35`
- **Partial scale overrides:** `navy`, `blue`, `teal`, `amber`, and `rose` only define selected shades (missing `300–500`, `950`, etc.), so using an undefined shade silently falls back to Tailwind's bright default palette.
- **Custom properties:** `--app-radius-sm: 6px` (unused), `--app-radius-md: 9px`, `--app-radius-lg: 12px`, `--shadow-card`, `--shadow-dropdown`.
- **Component classes:** `.ui-surface`, `.ui-btn-primary`, `.ui-btn-secondary`, `.ui-btn-accent`, `.ui-input`, `.ui-label`, `.ui-table-head`, `.ui-table-cell`. Missing: `.ui-btn-danger`, `.ui-btn-ghost`, `.ui-textarea`. Duplicate: `.surface-card` mirrors `.ui-surface`.

### 3.6 Form Handling & Validation
- **No form library** (no React Hook Form / Formik / Zod on frontend). All forms use manual React `useState`, HTML5 attributes (`required`, `minLength`, etc.), and ad-hoc client-side checks (e.g., `SettingsPage` validates profile fields manually; `PatientFormModal` and `NewScreeningPage` rely on HTML + backend Zod `422` errors).

### 3.7 Complete Page-by-Page Inventory (All 16 Pages)

| # | Page & File | Layout | Key Child Components | API Endpoints Consumed | Data & Actions | States & Role Gate |
|---|---|---|---|---|---|---|
| 1 | `LoginPage` (`pages/auth/LoginPage.jsx`) | `AuthPageShell` | `ErrorAlert`, `UnavailableBanner` | Supabase Auth `signInWithPassword` → `GET /profile` | Email/password sign-in, forgot/register links | `!authConfigured`, `submitting`, `error`, `sessionExpiredMessage`; Public |
| 2 | `RegisterPage` (`pages/auth/RegisterPage.jsx`) | `AuthPageShell` | `ErrorAlert`, `UnavailableBanner` | Supabase Auth `signUp` | Full name, email, password (min 8) registration | `!authConfigured`, `submitting`, `error`, `completed`; Public |
| 3 | `ForgotPasswordPage` (`pages/auth/ForgotPasswordPage.jsx`) | `AuthPageShell` | `ErrorAlert`, `UnavailableBanner` | Supabase Auth `resetPasswordForEmail` | Request password reset email | `!configured`, `submitting`, `error`, `sent`; Public |
| 4 | `ResetPasswordPage` (`pages/auth/ResetPasswordPage.jsx`) | `AuthPageShell` | `ErrorAlert`, `UnavailableBanner` | Supabase Auth `updateUser` | New password + confirmation | `!configured`, `submitting`, `error`; Public |
| 5 | `DashboardPage` (`pages/dashboard/DashboardPage.jsx`) | `AppLayout` | `PageHeader`, `StatusBadge`, `CardGridSkeleton`, `LoadingSkeleton`, `EmptyState`, `ErrorAlert`, Recharts `AreaChart`/`PieChart` | `GET /system/dashboard-summary` | 6 KPI cards, AI service statuses, trend & status charts, recent predictions/batches/screenings; refresh & drill-down links | Non-staff restricted fallback, skeletons, error+retry, empty; Route open, API staff-only |
| 6 | `PatientsPage` (`pages/patients/PatientsPage.jsx`) | `AppLayout` | `PageHeader`, `StatusBadge`, `DataTablePagination`, `EmptyState`, `ErrorAlert`, `LoadingSkeleton`, `PatientFormModal` | `GET /patients`, `POST /patients`, `DELETE /patients/:id` | Search (debounced server), consent filter, **page-local sort**, paginate, register, soft-delete (`window.confirm`) | Loading, error+retry, empty; Register/delete staff-only |
| 7 | `PatientDetailPage` (`pages/patients/PatientDetailPage.jsx`) | `AppLayout` | `PageHeader`, `ClinicalDisclaimer`, `PatientFormModal`, `StatusBadge`, `EmptyState`, `ErrorAlert`, `LoadingSkeleton` | `GET /patients/:id`, `/timeline`, `/images`, `/reports`, `PATCH /patients/:id`, `PUT /patients/:id/medical-info` | Demographics, medical info form (HbA1c, diabetes, IOP, HTN, FH glaucoma), longitudinal timeline, image gallery, reports | Loading, error+retry, read-only banner (`record_status!=='active'`); Edits staff-only |
| 8 | `NewScreeningPage` (`pages/screening/NewScreeningPage.jsx`) | `AppLayout` | `PageHeader`, `ErrorAlert`, `UnavailableBanner`, `StatusBadge`, `PatientFormModal`, `PredictionResultPanel`, `ReferralSupportCard`, `GradCamViewer`, `AiInsightsPanel` | `GET /patients`, `GET /patients/:id/screenings`, `POST /patients`, `POST /images/upload`, `POST /screenings`, `POST /predictions/analyze`, `POST /reports/generate` | 3-step workflow: patient/session select, drag-drop upload w/ progress, Grad-CAM toggle, run/re-run inference, generate report | Upload progress, inference spinner, `UnavailableBanner`, report loading; `CLINICAL_STAFF_ROLES` |
| 9 | `BatchScreeningPage` (`pages/screening/BatchScreeningPage.jsx`) | `AppLayout` | `PageHeader`, `StatusBadge`, `ErrorAlert` | `GET /patients`, `GET /screenings/batches`, `POST /screenings/batches/validate-mapping`, `POST /images/upload`, `POST /screenings/batches`, `POST /batches/:id/retry`, `GET /batches/:id`, `GET /reports/batches/:id/{csv,pdf}`, `POST /reports/batches/:id/generate` | Manual vs CSV mapping, max 50 images, per-row upload status, retry failed, CSV/PDF export | Per-row status, processing, retrying, csv validation errors; `CLINICAL_STAFF_ROLES` |
| 10 | `ScreeningHistoryPage` (`pages/history/ScreeningHistoryPage.jsx`) | `AppLayout` | `PageHeader`, `StatusBadge`, `DataTablePagination`, `EmptyState`, `ErrorAlert`, `LoadingSkeleton` | `GET /patients`, `GET /screenings` | Patient/status URL-synced filters, **page-local search**, pagination, link to detail | Loading, error+retry, empty; Authenticated |
| 11 | `ScreeningDetailPage` (`pages/history/ScreeningDetailPage.jsx`) | `AppLayout` | `PageHeader`, `StatusBadge`, `EmptyState`, `ErrorAlert`, `LoadingSkeleton`, `PredictionResultPanel`, `ReferralSupportCard`, `GradCamViewer`, `AiInsightsPanel` | `GET /screenings/:id`, `GET /screenings/:id/predictions`, `GET /images/:id`, `POST /reports/generate` | Session metadata, images gallery, predictions (DR+glaucoma+Grad-CAM+AI insights), reviews, reports, Ask Assistant link | Loading, error+retry, empty; Authenticated |
| 12 | `DoctorReviewPage` (`pages/doctor-review/DoctorReviewPage.jsx`) | `AppLayout` | `PageHeader`, `StatusBadge`, `EmptyState`, `ErrorAlert`, `LoadingSkeleton`, `PredictionResultPanel`, `ReferralSupportCard`, `GradCamViewer` | `GET /screenings`, `GET /screenings/:id`, `GET /screenings/:id/predictions`, `GET /images/:id`, `POST /reviews`, `PATCH /reviews/:id` | Status queue filter, case view (`selectedPreds[0]` only), doctor review form, AI-vs-clinician banner | Queue/detail loading, error+retry, empty, saving; `['doctor', 'admin']` |
| 13 | `ReportsPage` (`pages/reports/ReportsPage.jsx`) | `AppLayout` | `PageHeader`, `ClinicalDisclaimer`, `StatusBadge`, `EmptyState`, `ErrorAlert`, `LoadingSkeleton` | `GET /patients`, `GET /patients/:id/reports`, `GET /screenings/batches`, `GET /reports/batches`, `GET /reports/:id`, `GET /reports/:id/pdf`, `GET /reports/batches/:id/{csv,pdf}`, `POST /reports/batches/:id/generate` | Individual vs Consolidated Batch tabs, report viewer, PDF/CSV downloads | Loading, error (no retry), empty; Batch tab staff-only |
| 14 | `AssistantPage` (`pages/assistant/AssistantPage.jsx`) | `AppLayout` (no `PageHeader`) | `StatusBadge`, `LoadingSkeleton`, `UnavailableBanner` | `GET /assistant/status`, `GET/POST/DELETE /assistant/conversations`, `GET /conversations/:id`, `POST /conversations/:id/messages?stream=true` (SSE fetch) | History sidebar/drawer, tone selector, collapsible screening context, starter prompts, SSE chat, stop/retry, char counter (4000) | Loading, streaming, error+retry, dead `isDemoMode` branch; Authenticated |
| 15 | `AnalyticsPage` (`pages/analytics/AnalyticsPage.jsx`) | `AppLayout` | `PageHeader`, `ClinicalDisclaimer`, `StatusBadge`, `EmptyState`, `ErrorAlert`, `LoadingSkeleton`, Recharts `BarChart` | `GET /research/{models,datasets,evaluations,comparisons,fairness}` | External-only filter, model cards, dataset isolation table, metric chart + confusion matrices (max 2), fairness table, raw comparison JSON | Loading, error+retry, empty; Staff + `researcher` |
| 16 | `SettingsPage` (`pages/settings/SettingsPage.jsx`) | `AppLayout` | `PageHeader`, `StatusBadge`, `ErrorAlert`, `LoadingSkeleton` | `GET/PATCH /profile`, `GET/POST /profile/consents`, `GET /system/ai-status` | DB-derived profile completion summary / Edit Profile mode, role badges, grant consents (no revoke), raw AI status JSON | Profile load/save/field errors, extra loading; Authenticated |

> **Gap note:** Pages requested in many clinical specs that **do not exist yet**: dedicated **System Administration** (user/role/audit management), **Research write/registry management** (`AnalyticsPage` is read-only), **Patient-tailored Dashboard**, **manual Image Quality grading UI**, and a **404 Not Found page**.

---

## 4. Frontend Component Hierarchy

```mermaid
flowchart TD
    Main["main.jsx (StrictMode + index.css)"]
    App["App.jsx"]
    Notif["NotificationProvider"]
    Auth["AuthProvider"]
    ActivePt["ActivePatientProvider"]
    Router["BrowserRouter"]

    ToastStack["NotificationStack"]
    AuthShell["AuthPageShell"]
    AuthPages["Login / Register / ForgotPassword / ResetPassword"]
    Protected["ProtectedRoute (auth + role gate)"]
    Layout["AppLayout (Dark Navy Sidebar + Top Header + Outlet)"]

    subgraph Common["Shared Presentational Primitives"]
        PH["PageHeader"]
        SB["StatusBadge"]
        SF["StateFeedback (Loading/CardGrid/Empty/Error/Unavailable)"]
        CD["ClinicalDisclaimer"]
        DTP["DataTablePagination"]
        Mod["Modal"]
    end

    subgraph FeaturePages["Lazy-Loaded App Pages (12)"]
        Dash["DashboardPage (Recharts Area/Pie)"]
        Pts["PatientsPage + PatientFormModal"]
        PtDet["PatientDetailPage + PatientFormModal"]
        NewScr["NewScreeningPage + PatientFormModal"]
        BatchScr["BatchScreeningPage"]
        Hist["ScreeningHistoryPage"]
        ScrDet["ScreeningDetailPage"]
        DocRev["DoctorReviewPage"]
        Rep["ReportsPage"]
        Asst["AssistantPage (SSE Chat)"]
        Ana["AnalyticsPage (Recharts Bar)"]
        Set["SettingsPage"]
    end

    subgraph ScreeningComp["Clinical Result Components"]
        PredPanel["PredictionResultPanel"]
        RefCard["ReferralSupportCard"]
        GradCam["GradCamViewer"]
        AiIns["AiInsightsPanel (calls /ai-analysis API)"]
    end

    Main --> App
    App --> Notif --> Auth --> ActivePt --> Router
    Notif --> ToastStack
    Router --> AuthPages
    AuthPages --> AuthShell
    Router --> Protected --> Layout
    Layout --> FeaturePages
    FeaturePages --> Common
    NewScr --> ScreeningComp
    ScrDet --> ScreeningComp
    DocRev --> PredPanel
    DocRev --> RefCard
    DocRev --> GradCam
```

---

## 5. Backend Architecture

### 5.1 Server Initialization & Middleware Pipeline (`server.js`, `app.js`)
- **`backend/src/server.js`:** Calls `validateEnv(process.env)` synchronously (exits `1` on failure), instantiates `createApp()`, starts `app.listen(env.PORT)`, registers `SIGINT`/`SIGTERM` graceful `server.close()`. **Gaps:** no forced shutdown timeout and no `unhandledRejection`/`uncaughtException` handlers.
- **`backend/src/app.js` exact execution order:**
  1. `trust proxy = 1`
  2. `helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } })`
  3. `cors({ origin, credentials: true, methods, allowedHeaders: ['Content-Type','Authorization'] })` — splits `FRONTEND_URL` on `,`; blocks unknown origins with plain `Error` (results in `500`, not `403`).
  4. `express.json({ limit: '2mb' })` & `express.urlencoded({ extended: true, limit: '2mb' })`
  5. `pinoHttp({ logger })` (skipped when `NODE_ENV === 'test'`)
  6. **Unauthenticated & un-rate-limited docs:** `GET /api/docs.json` & `USE /api/docs` (Swagger UI)
  7. `/api/v1` router with `createApiRateLimiter()` (default `200 req / 15 min`) mounting all 12 module routers
  8. `notFoundHandler` (`404`) → `errorHandler` (maps `AppError`, `MulterError`, and Postgres/PostgREST codes `23505`, `23503`, `23514`, `22P02`, `PGRST116`, `P0002`, `42501`; persists `>=500` errors to `system_error_logs` via `getSupabaseAdmin()`).

### 5.2 Backend Request Lifecycle Diagram

```mermaid
flowchart LR
    FE["Frontend (Bearer JWT)"] --> RL["Express + Rate Limiter (API / Inference)"]
    RL --> Auth["authenticate middleware (auth.getUser + user_roles)"]
    Auth --> Authz["authorize middleware (optional role check)"]
    Authz --> Val["validate / multer upload middleware (Zod -> req.validated*)"]
    Val --> Route["Module *.routes.js (NO controller layer)"]
    Route --> Svc["*.service.js (business logic + actor projection)"]
    Svc --> Repo["*.repository.js (missing in system, rag, research)"]
    Repo --> ClientRLS["req.supabase (User JWT -> PostgreSQL RLS)"]
    Repo --> ClientAdmin["getSupabaseAdmin() (service_role -> bypasses RLS)"]
    Svc --> Ext["External Integrations (FastAPI / Ollama / RetinaRAG / Storage)"]
    Svc --> Audit["recordAuditLog() -> audit_logs (admin, best-effort)"]
    ClientRLS --> PG["Supabase PostgreSQL"]
    ClientAdmin --> PG
    Ext --> Err["errorHandler (AppError / PG codes -> system_error_logs)"]
```

**Observed deviations from the ideal layered pattern:**
- **No controller layer** in any of the 12 modules — routes call services directly inside `asyncHandler(...)`.
- **Missing repository layer** in `research` (service queries Supabase directly); **missing service & repository** in `system` and `rag`.
- **Route directly calling repository:** `patients.routes.js` calls `getPatientById` inside `GET /:patientId/images`.
- **Cross-module direct table queries** bypassing owning repositories in `screenings.service.js` and `reports.service.js`.
- **Mixed RLS vs. `service_role` writes:** `profiles`, `patients`, and `assistant` write via `req.supabase` (RLS), while `ai-analysis`, `predictions`, `reports`, and `research` write via `getSupabaseAdmin()` (bypassing RLS), and `images`, `screenings`, and `reviews` mix both.

### 5.3 Shared Middleware & Utilities
- **Middleware (`backend/src/middleware/`):** `authenticate.js` (attaches `req.user` & request-scoped `req.supabase`), `authorize.js` (role check + `authz.role_denied` audit log), `validate.js` (Zod `safeParse` → `422` or `req.validated{Body,Query,Params}`), `upload.js` (Multer memory storage, JPEG/PNG only, field `'image'`/`'images'`), `rate-limiter.js` (API default `200/15m`, Inference hardcoded `30/60s`), `audit-log.js` (best-effort insert to `audit_logs`), `error-handler.js`.
- **Utilities (`backend/src/utils/`):** `actor-projection.js` (redacts internal IDs, storage paths, `raw_output`, `clinical_notes`, `override_reason` for non-staff actors), `api-response.js` (`{ success, data, meta: { pagination } }`), `async-handler.js`, `errors.js` (typed `AppError` hierarchy), `image-metadata.js` (magic bytes, MIME match, `image-size >= 64x64`, SHA-256), `logger.js` (Pino singleton with credential redaction), `pagination.js` (page `1+`, limit `1–100`), `pdf-generator.js` (PDFKit A4 portrait screening & A4 landscape batch PDFs).
- **Supabase client factories (`backend/src/config/supabase.js`):**
  - `getSupabaseAdmin()` — singleton `service_role` client (bypasses RLS; privileged writes, Storage ops, audit/error logs).
  - `getSupabaseAuthClient()` — singleton `anon` client (JWT verification via `auth.getUser(token)`).
  - `getSupabaseUserClient(accessToken)` — per-request `anon` client carrying caller `Authorization: Bearer <token>` so PostgreSQL RLS policies are enforced.

---

## 6. Backend Module Breakdown (All 12 Modules)

| Module (`backend/src/modules/`) | Files Present | Responsibility | Tables / Buckets Touched | Client Mode (Write) | Dependencies |
|---|---|---|---|---|---|
| `system` | `routes` only | Health check, AI/model status probes, dashboard summary aggregates | `patients`, `retinal_images`, `screening_sessions`, `screening_batches`, `predictions` | Read-only (`req.supabase`) | `retinal-model`, `qwen-llm`, `retina-rag` |
| `profiles` | `routes`, `validator`, `service`, `repository` | Authenticated profile CRUD & platform/patient consents | `profiles`, `user_roles`, `user_consents`, `patients` | `req.supabase` (RLS) | `patients.repository`, `actor-projection` |
| `patients` | `routes`, `validator`, `service`, `repository` | Patient CRUD, retention & deletion-request workflow, admin archive, verified email+code patient-account linking RPCs, medical info, longitudinal timeline | `patients`, `patient_medical_information`, `patient_link_requests`, `user_consents`, `screening_sessions`, `predictions` | `req.supabase` (RLS) + RPCs | `screenings.service`, `images.service`, `reports.service` |
| `images` | `routes`, `validator`, `service`, `repository` | Fundus image validation/upload, signed URL retrieval, quality assessments, soft-delete | `retinal_images`, `image_quality_assessments`, `screening_sessions`, `predictions` / bucket `retinal-images` | Mixed (`req.supabase` + `admin` for slot/quality/Storage) | `patients`, `screenings.repository`, `storage.service`, `image-metadata` |
| `screenings` | `routes`, `validator`, `service`, `repository` | Screening sessions, CSV patient-filename validation, synchronous sequential batch processing (max 50), retry failed | `screening_sessions`, `screening_batches`, `screening_batch_images`, `patients`, `retinal_images`, `predictions*`, `doctor_reviews`, `screening_reports` / `retinal-images` | Mixed (`admin` for links/batch updates) | `images.repository`, `patients`, `predictions.service` |
| `predictions` | `routes`, `validator`, `service`, `repository`, `referral-rules.service` | Multi-task FastAPI inference, Grad-CAM PNG uploads, uncertainty & referral rule evaluation, duplicate prevention unless `forceRerun` | `model_versions`, `ai_models`, `inference_jobs`, `predictions`, `prediction_probabilities`, `prediction_uncertainties`, `prediction_explanations`, `referral_recommendations` / `retinal-images`, `gradcam-heatmaps` | `admin` (reads via `req.supabase`) | `patients`, `images.repository`, `screenings.repository`, `retinal-model`, `storage.service` |
| `ai-analysis` | `routes`, `validator`, `service`, `repository` | Clinical-staff-only Qwen2.5-3B single-prediction explanations + follow-ups + optional RetinaRAG + deterministic fallback | `ai_analysis_sessions`, `ai_analysis_messages`, `ai_analysis_evidence` (+ reads) | `admin` (reads via `req.supabase`) | `images`, `patients`, `predictions.repository`, `qwen-llm`, `retina-rag` |
| `assistant` | `routes`, `validator`, `service`, `repository` | Multi-turn educational & screening-aware Qwen chat (all roles, SSE streaming, zero RAG, PII stripped) | `assistant_conversations`, `assistant_messages` (+ live reads) | `req.supabase` (RLS) | `images`, `predictions`, `screenings`, `qwen-llm` |
| `rag` | `routes` only | Thin authenticated proxy to optional external RetinaRAG (`RAG_ENABLED=false` by default) | None | None | `retina-rag.client` |
| `reviews` | `routes`, `validator`, `service`, `repository` | Doctor/admin reviews separate from AI output; computes AI agreement flags & updates screening status | `doctor_reviews`, `predictions`, `screening_sessions` | Mixed (`admin` for session status update) | `patients`, `predictions.repository`, `screenings.repository` |
| `reports` | `routes`, `validator`, `service`, `repository` | Single-screening & batch consolidated JSON/PDF/CSV reports | `screening_reports` (+ direct reads) / bucket `screening-reports` | `admin` (reads via `req.supabase`) | `patients`, `screenings.repository`, `pdf-generator`, `storage.service` |
| `research` | `routes`, `validator`, `service` (no repo) | Model/version registry, dataset registry, internal/external evaluation runs, comparisons, fairness | `ai_models`, `model_versions`, `research_datasets`, `class_distribution_reports`, `model_evaluation_runs`, `dataset_evaluations`, `model_comparison_results`, `fairness_evaluations` | `admin` writes, `req.supabase` reads | None |

---

## 7. API Endpoint Inventory (`74` Endpoints under `/api/v1`)

Role shorthand: `STAFF = clinician | doctor | admin`; `AUTH = any authenticated user`. Endpoints marked `[undoc]` are **missing from `backend/src/docs/openapi.js`**.

| Module | Method & Path | Access | Notes / Middleware |
|---|---|---|---|
| **Docs** | `GET /api/docs`, `GET /api/docs.json` | Public | Unauthenticated Swagger UI & OpenAPI JSON (60/74 routes) |
| **System** | `GET /api/v1/health` | Public | Liveness JSON |
| | `GET /api/v1/system/model-status` | `AUTH` | No role restriction (exposes downstream error/config details) |
| | `GET /api/v1/system/ai-status` | `AUTH` | Combined model + LLM + RAG probe (no role restriction) |
| | `GET /api/v1/system/dashboard-summary` | `STAFF` | 6 Supabase queries + 3 AI probes |
| **Profile** | `GET /api/v1/profile` | `AUTH` | Own profile + active roles |
| | `PATCH /api/v1/profile` | `AUTH` | `updateProfileSchema` + audit |
| | `GET /api/v1/profile/consents` `[undoc]` | `AUTH` | Merged own + linked patient consents |
| | `POST /api/v1/profile/consents` `[undoc]` | `AUTH` | `consentSchema` + audit |
| **Patients** | `GET /api/v1/patients/link-requests/mine` `[undoc]` | `AUTH` | Pending link requests for caller email |
| | `POST /api/v1/patients/link-requests/:linkId/accept` `[undoc]` | `AUTH` | RPC `accept_patient_link_request` + audit |
| | `POST /api/v1/patients/link-requests/:linkId/decline` `[undoc]` | `AUTH` | RPC `decline_patient_link_request` + audit |
| | `POST /api/v1/patients` | `STAFF` | `createPatientSchema` + audit |
| | `GET /api/v1/patients` | `STAFF + patient` | Paginated, search, consent filter |
| | `GET /api/v1/patients/:patientId` | `STAFF + patient` | Detail + latest medical metadata |
| | `PATCH /api/v1/patients/:patientId` | `STAFF` | Owner or admin only |
| | `DELETE /api/v1/patients/:patientId` | `STAFF` | Sets `record_status='deletion_requested'` (read-only lock; OpenAPI description stale) |
| | `POST /api/v1/patients/:patientId/archive` `[undoc]` | `admin` | Sets `archived` + `deleted_at` |
| | `GET /api/v1/patients/:patientId/link-requests` `[undoc]` | `STAFF` | Owner/admin list |
| | `POST /api/v1/patients/:patientId/link-requests` `[undoc]` | `STAFF` | **`503 LINK_DELIVERY_NOT_CONFIGURED` in production** |
| | `POST /api/v1/patients/:patientId/link-requests/:linkId/revoke` `[undoc]` | `STAFF` | Owner/admin revoke |
| | `DELETE /api/v1/patients/:patientId/link` `[undoc]` | `admin` | Unlink patient user account |
| | `PUT /api/v1/patients/:patientId/medical-info` | `STAFF` | Structured multimodal metadata |
| | `GET /api/v1/patients/:patientId/timeline` | `STAFF + patient` | Longitudinal screening timeline |
| | `GET /api/v1/patients/:patientId/screenings` | `STAFF + patient` | Patient screening sessions |
| | `GET /api/v1/patients/:patientId/images` | `STAFF + patient` | Hardcoded `{ page: 1, limit: 100 }` |
| | `GET /api/v1/patients/:patientId/consents` `[undoc]` | `STAFF + patient` | Patient-scoped consents |
| | `GET /api/v1/patients/:patientId/reports` | `STAFF + patient` | Patient-scoped reports |
| **Images** | `GET /api/v1/images` | `STAFF + patient` | Paginated image list |
| | `POST /api/v1/images/upload` | `STAFF` | Multer single `'image'` + magic bytes + SHA-256 + private Storage upload |
| | `GET /api/v1/images/:imageId` | `STAFF + patient` | Metadata + short-lived signed URL |
| | `POST /api/v1/images/:imageId/quality` `[undoc]` | `STAFF` | Insert `image_quality_assessments` |
| | `DELETE /api/v1/images/:imageId` | `STAFF` | Soft-delete DB + best-effort Storage delete |
| **Screenings** | `POST /api/v1/screenings` | `STAFF` | Create session |
| | `GET /api/v1/screenings` | `STAFF + patient` | Paginated; `patientId` & `status` filters (no `search`) |
| | `GET /api/v1/screenings/batches` | `STAFF` | Paginated batch list |
| | `POST /api/v1/screenings/batches/validate-mapping` | `STAFF` | Validate CSV mapping rows |
| | `POST /api/v1/screenings/batches` | `STAFF` | Synchronous sequential processing (max 50) |
| | `POST /api/v1/screenings/batches/:batchId/retry` | `STAFF` | Retry failed items |
| | `GET /api/v1/screenings/batches/:batchId` | `STAFF` | Batch status & item breakdown |
| | `GET /api/v1/screenings/:screeningId` | `STAFF + patient` | Full session + images + reviews + reports |
| | `GET /api/v1/screenings/:screeningId/predictions` | `STAFF + patient` | Session predictions + signed Grad-CAM URLs |
| **Predictions** | `POST /api/v1/predictions/analyze` | `STAFF` | Inference rate limiter (`30/60s`); calls FastAPI |
| | `GET /api/v1/predictions/:predictionId` | `STAFF + patient` | Prediction detail (actor-redacted) |
| **AI Analysis** | `POST /api/v1/ai-analysis` | `STAFF` | Inference rate limiter; no audit log |
| | `GET /api/v1/ai-analysis/:analysisId` | `STAFF` | Fetch session, messages, evidence |
| | `POST /api/v1/ai-analysis/:analysisId/messages` | `STAFF` | Follow-up Q&A (last 6 turns + optional RAG) |
| **Assistant** | `GET /api/v1/assistant/status` | `AUTH` | Ollama/OpenAI-compatible readiness probe |
| | `POST /api/v1/assistant/conversations` | `AUTH` | Create general or screening-linked chat |
| | `GET /api/v1/assistant/conversations` | `AUTH` | Own conversations |
| | `GET /api/v1/assistant/conversations/:conversationId` | `AUTH` | Conversation + messages |
| | `DELETE /api/v1/assistant/conversations/:conversationId` | `AUTH` | Delete own conversation |
| | `POST /api/v1/assistant/conversations/:conversationId/messages` | `AUTH` | Inference rate limiter; JSON `201` or SSE `?stream=true` |
| **RAG** | `GET /api/v1/rag/status` | `AUTH` | No role restriction |
| | `POST /api/v1/rag/query` | `AUTH` | `503 RAG_DISABLED` by default; no role restriction |
| **Reviews** | `POST /api/v1/reviews` | `doctor \| admin` | Independent review + AI agreement calc |
| | `GET /api/v1/reviews/:reviewId` | `STAFF + patient` | Actor-redacted |
| | `PATCH /api/v1/reviews/:reviewId` | `doctor \| admin` | Update review |
| **Reports** | `POST /api/v1/reports/generate` | `STAFF` | Generate screening JSON/PDF |
| | `GET /api/v1/reports/batches` | `STAFF` | List consolidated batch reports |
| | `POST /api/v1/reports/batches/:batchId/generate` | `STAFF` | Missing `validateBody` middleware |
| | `GET /api/v1/reports/batches/:batchId/csv` | `STAFF` | CSV stream (no formula-injection escaping) |
| | `GET /api/v1/reports/batches/:batchId/pdf` | `STAFF` | Landscape PDF stream |
| | `GET /api/v1/reports/:reportId` | `STAFF + patient` | Actor-redacted JSON |
| | `GET /api/v1/reports/:reportId/pdf` | `STAFF + patient` | **Streams stored PDF verbatim (patient redaction bypass)** |
| **Research** | `GET /api/v1/research/models` | `STAFF + researcher` | Registered models & versions |
| | `POST /api/v1/research/models` | `researcher \| admin` | Register inactive model version (no activation endpoint) |
| | `GET /api/v1/research/datasets` `[undoc]` | `STAFF + researcher` | Registered research datasets |
| | `POST /api/v1/research/datasets` `[undoc]` | `researcher \| admin` | Register dataset w/ leakage flags |
| | `GET /api/v1/research/evaluations` | `STAFF + researcher` | Missing `validateQuery` middleware |
| | `POST /api/v1/research/evaluations` | `researcher \| admin` | Record evaluation run |
| | `GET /api/v1/research/comparisons` | `STAFF + researcher` | Model comparison results |
| | `POST /api/v1/research/comparisons` | `researcher \| admin` | Record comparison |
| | `GET /api/v1/research/fairness` | `STAFF + researcher` | Missing `validateQuery` middleware |
| | `POST /api/v1/research/fairness` | `researcher \| admin` | Record group-wise fairness evaluation |

---

## 8. Database Architecture (`0001`–`0014`)

- **Extensions:** `pgcrypto` only (for `gen_random_uuid()`). No `pgvector` or `uuid-ossp`.
- **Custom PostgreSQL ENUM types:** **None** — despite `0001_extensions_and_enums.sql`'s filename, all vocabularies use `TEXT` + inline `CHECK (col IN (...))`.
- **Effective tables:** **`36` tables**, ALL with **RLS ENABLED**.
- **Critical migration syntax defect:** `backend/supabase/migrations/0006_research_and_monitoring.sql` line `81` ends with `);051` (stray literal `051` after semicolon on `fairness_evaluations`). Re-running migrations from scratch fails until cleaned up.
- **Orphan DB function:** `guard_active_patient_for_prediction()` (created in `0011`) was detached from its trigger in `0012` (replaced by `guard_active_patient_direct()`) but never dropped.

### Entity-Relationship Diagram (Verified From SQL Foreign Keys)

```mermaid
erDiagram
    AUTH_USERS["auth.users"] ||--|| PROFILES : "id CASCADE"
    PROFILES ||--o{ USER_ROLES : "user_id CASCADE"
    PROFILES ||--o{ USER_CONSENTS : "user_id CASCADE"
    PROFILES ||--o{ PATIENTS : "owner_user_id RESTRICT"
    PROFILES ||--o{ PATIENTS : "patient_user_id SET NULL"
    PROFILES ||--o{ ASSISTANT_CONVERSATIONS : "user_id CASCADE"

    PATIENTS ||--o{ USER_CONSENTS : "patient_id SET NULL"
    PATIENTS ||--o{ PATIENT_MEDICAL_INFORMATION : "patient_id CASCADE"
    PATIENTS ||--o{ PATIENT_LINK_REQUESTS : "patient_id CASCADE"
    PATIENTS ||--o{ RETINAL_IMAGES : "patient_id CASCADE"
    PATIENTS ||--o{ SCREENING_SESSIONS : "patient_id CASCADE"
    PATIENTS ||--o{ PREDICTIONS : "patient_id CASCADE"
    PATIENTS ||--o{ DOCTOR_REVIEWS : "patient_id CASCADE"
    PATIENTS ||--o{ SCREENING_REPORTS : "patient_id CASCADE"

    RETINAL_IMAGES ||--o{ IMAGE_QUALITY_ASSESSMENTS : "image_id CASCADE"
    SCREENING_SESSIONS o|--o{ RETINAL_IMAGES : "screening_session_id SET NULL"
    SCREENING_SESSIONS ||--o| RETINAL_IMAGES : "left_eye / right_eye SET NULL"
    SCREENING_BATCHES ||--o{ SCREENING_SESSIONS : "batch_id SET NULL"
    SCREENING_BATCHES ||--o{ SCREENING_BATCH_IMAGES : "batch_id CASCADE"
    RETINAL_IMAGES ||--o{ SCREENING_BATCH_IMAGES : "image_id CASCADE"
    SCREENING_SESSIONS ||--o{ SCREENING_BATCH_IMAGES : "screening_session_id SET NULL"
    PREDICTIONS ||--o{ SCREENING_BATCH_IMAGES : "prediction_id SET NULL"
    SCREENING_BATCHES ||--o{ SCREENING_REPORTS : "batch_id CASCADE"

    AI_MODELS ||--o{ MODEL_VERSIONS : "model_id CASCADE"
    MODEL_VERSIONS ||--o{ MODEL_ARTIFACTS : "model_version_id CASCADE"
    MODEL_VERSIONS ||--o{ MODEL_EVALUATION_RUNS : "model_version_id CASCADE"
    MODEL_VERSIONS ||--o{ PREDICTIONS : "model_version_id RESTRICT"
    RESEARCH_DATASETS ||--o{ DATASET_EVALUATIONS : "dataset_id RESTRICT"
    RESEARCH_DATASETS ||--o{ CLASS_DISTRIBUTION_REPORTS : "dataset_id CASCADE"
    MODEL_EVALUATION_RUNS ||--o{ DATASET_EVALUATIONS : "evaluation_run_id CASCADE"
    DATASET_EVALUATIONS ||--o{ FAIRNESS_EVALUATIONS : "dataset_evaluation_id CASCADE"
    MODEL_VERSIONS ||--o{ MODEL_COMPARISON_RESULTS : "baseline/candidate CASCADE"

    SCREENING_SESSIONS ||--o{ PREDICTIONS : "screening_session_id CASCADE"
    RETINAL_IMAGES ||--o{ PREDICTIONS : "image_id CASCADE"
    PREDICTIONS ||--o{ PREDICTION_PROBABILITIES : "prediction_id CASCADE"
    PREDICTIONS ||--o{ PREDICTION_EXPLANATIONS : "prediction_id CASCADE"
    PREDICTIONS ||--o{ PREDICTION_UNCERTAINTIES : "prediction_id CASCADE"
    PREDICTIONS ||--o{ REFERRAL_RECOMMENDATIONS : "prediction_id CASCADE"
    PREDICTIONS ||--o{ INFERENCE_JOBS : "prediction_id SET NULL"
    PREDICTIONS ||--o{ DOCTOR_REVIEWS : "prediction_id SET NULL"
    PREDICTIONS ||--o{ AI_ANALYSIS_SESSIONS : "prediction_id CASCADE"

    AI_ANALYSIS_SESSIONS ||--o{ AI_ANALYSIS_MESSAGES : "analysis_session_id CASCADE"
    AI_ANALYSIS_SESSIONS ||--o{ AI_ANALYSIS_EVIDENCE : "analysis_session_id CASCADE"
    AI_ANALYSIS_MESSAGES ||--o{ AI_ANALYSIS_EVIDENCE : "message_id CASCADE"

    SCREENING_SESSIONS ||--o{ DOCTOR_REVIEWS : "screening_session_id CASCADE"
    SCREENING_SESSIONS ||--o{ SCREENING_REPORTS : "screening_session_id CASCADE"
    SCREENING_SESSIONS ||--o{ ASSISTANT_CONVERSATIONS : "screening_session_id SET NULL"
    ASSISTANT_CONVERSATIONS ||--o{ ASSISTANT_MESSAGES : "conversation_id CASCADE"
```

*(Stand-alone / observability tables referencing `profiles`: `ai_provider_configurations` [no FKs], `audit_logs`, `system_error_logs`.)*

### Key Table Groups, Key Constraints & RLS Evolution
1. **Identity & Patients (`0002`, `0010`–`0013`):**
   - `profiles` (column-level UPDATE grant blocks `is_active`/`email` tampering; signup trigger `on_auth_user_created` never grants roles).
   - `user_roles` (`UNIQUE(user_id, role)`, `role CHECK IN ('patient','clinician','doctor','researcher','admin')`).
   - `user_consents` (scoped by `chk_consent_subject_patient` in `0010`).
   - `patients` (`UNIQUE(owner_user_id, external_patient_code)`, `record_status` lifecycle `active -> deletion_requested -> archived -> anonymized`). **Fix `0013`:** inlined `patients_select_authorized` to avoid PostgreSQL MVCC snapshot failure during `INSERT ... RETURNING *`.
   - `patient_link_requests` (`0011`–`0012`): partial unique index enforces **1 `pending` request per patient**; brute-force lockout (`failed_attempts / max_attempts = 5`).
   - `patient_medical_information`: multimodal clinical context.
2. **Images & Screenings (`0003`, `0009`):**
   - `retinal_images` (`UNIQUE(storage_path)`, `mime_type IN ('image/jpeg','image/png')`, soft-delete `deleted_at`, `screening_session_id` added `0009`).
   - `image_quality_assessments`, `screening_sessions` (`batch_id` added `0009`), `screening_batches`, `screening_batch_images` (`UNIQUE(batch_id, image_id)`).
3. **Models & Predictions (`0004`, `0009`):**
   - `ai_models`, `model_versions`, `model_artifacts`, `model_evaluation_runs`.
   - `predictions` (`CHECK (is_model_generated = TRUE)`, **partial unique index `uq_predictions_completed_session_image`** where `status = 'completed'`).
   - `prediction_probabilities`, `prediction_explanations`, `prediction_uncertainties`.
4. **LLM, Clinical Review, Reports & Assistant (`0005`, `0009`, `0014`):**
   - `ai_provider_configurations`, `ai_analysis_sessions` (requires non-null screening/prediction/patient FKs), `ai_analysis_messages`, `ai_analysis_evidence`.
   - `referral_recommendations` (`CHECK (is_screening_support_only = TRUE)`).
   - `doctor_reviews` (separate from AI output; tracks `agrees_with_ai_dr` / `agrees_with_ai_glaucoma`).
   - `screening_reports` (`chk_report_scope_target` allows either `'screening'` or `'batch'` scope since `0009`).
   - `assistant_conversations` & `assistant_messages` (`0014`): owner-only (`user_id = auth.uid()`) **separate from `ai_analysis_sessions`** so general educational chats require no screening/prediction FK and store zero PII.
5. **Research & Monitoring (`0006`):** `research_datasets` (`chk_external_lock`: locked external datasets cannot have `split_role='training'`), `dataset_evaluations`, `fairness_evaluations`, `model_comparison_results` (`baseline <> candidate`), `class_distribution_reports`, `inference_jobs`, `audit_logs`, `system_error_logs`.

### Critical Triggers & Functions
- **`protect_patient_update_columns()` (`0012`):** Enforces read-only lock after `deletion_requested`/`archived`, blocks non-admins from changing `owner_user_id`/`patient_user_id` or shortening `retention_until`, and scopes RPC updates via GUC `app.patient_link_rpc_id`.
- **Active-patient write-guard triggers (`0012`):** `guard_active_patient_direct()` (9 tables), `guard_active_patient_via_image()`, `guard_active_patient_via_prediction()`, `guard_active_patient_via_analysis()` — block writes to non-active patients **even from `service_role`**.
- **Link RPCs (`0012`, `SECURITY DEFINER`, `authenticated` only):** `accept_patient_link_request(4-arg)` (checks verified email, exact email match, expiry, attempt cap, grants `'patient'` role), `decline_patient_link_request`.

### Private Supabase Storage Buckets (`0007`)
All three buckets have `public = FALSE` and owner/admin RLS policies scoping folder segment `1` to `auth.uid()::text`:
- **`retinal-images`** — max `15 MB`, `['image/jpeg', 'image/png']`. Path: `${userId}/${patientId}/${imageUuid}.${ext}`.
- **`gradcam-heatmaps`** — max `10 MB`, `['image/png']`. Path: `${userId}/${patientId}/${predictionId}_${task}_${uuid8}.png`.
- **`screening-reports`** — max `20 MB`, `['application/pdf']`. Path generated in `reports.service.js`.

### Baseline Seed Data (`0008`)
- `ai_models`: `retinal-multitask-efficientnet-b0` (`is_active: true`, `dr_num_classes: 5`, `supports_glaucoma: true`) and `retfound-foundation-candidate` (`is_active: false`, `is_foundation_candidate: true`).
- `model_versions`: `main-efficientnet_b0-288` (`backbone: efficientnet_b0`, `input_size: 288`, `dropout_rate: 0.300`, `calibrated: false`, `is_default: true`).
- `ai_provider_configurations`: `retinal-python-inference` (`enabled`), `qwen-llm` (`enabled`, `explanation_only: true`), `retina-rag` (`disabled`).

---

## 9. AI Inference & Screening Workflow

### 9.1 FastAPI Inference Service (`ai-service/app/`)
- **`main.py`:** `FastAPI("Retinal Multi-Task Inference Service", lifespan=lifespan)`. Loads model once at startup into `_state`. **No CORS middleware** (backend-to-service only). `verify_api_key` checks `X-API-Key` against `RETINAL_MODEL_API_KEY` (**open if env var is unset**).
  - `GET /health` → `{ status, ready, model_status }`
  - `GET /status` → architecture, backbone, input size, git ref/commit, checkpoint filename/epoch/SHA-256, device, supported tasks
  - `POST /predict` (`multipart/form-data`: `image`, `include_gradcam=true`, `glaucoma_threshold=0.5`) → returns `model_metadata`, `dr` (5-class softmax + entropy + top-2 margin), `glaucoma` (sigmoid + binary entropy + margin from threshold), `gradcam` (base64 PNGs for **both** tasks + `target_layer`).
- **`model_loader.py`:** Syncs `src/model.py` and `src/fundus_preprocess.py` **from GitHub** (NOT HuggingFace) into `model_cache/` if missing and `ALLOW_GITHUB_SYNC=true` (note: skipping sync leaves `commit_sha=None`). Loads `.pth` from `RETINAL_MODEL_CHECKPOINT_PATH` or `RETINAL_MODEL_CHECKPOINT_URL` using **`torch.load(..., weights_only=True)`** and **`strict=True`**. Device priority: `cuda` → `torch_directml` → `cpu`.
- **Architecture (`RetinalMultiTaskModel`):** `efficientnet_b0` (`1280` features, default), `efficientnet_b2` (`1408`), or `densenet121` (`1024`) → shared `avgpool` + `Dropout(dropout_rate)` → two independent heads:
  - `dr_head`: `Linear(F, 256) -> ReLU -> Dropout -> Linear(256, 5)` (`No DR`, `Mild`, `Moderate`, `Severe`, `Prolif`)
  - `glaucoma_head`: `Linear(F, 256) -> ReLU -> Dropout -> Linear(256, 1)` (sigmoid, default threshold `0.50`)
- **Preprocessing (`crop_fundus_square` + `transforms`):** RGB convert → mask `max(RGB) > 12` (crops bounding box if `>=5%` foreground) → center black pad to square → **bicubic** resize to `input_size` (default `288×288`) → `ToTensor()` → ImageNet normalize.
- **Normal vs. Abnormal logic:** Verified across all three layers — **neither FastAPI nor backend nor frontend classifies an eye as "normal" purely from a negative glaucoma result**. DR and glaucoma are always evaluated independently; `coexisting_risk_flag` combines both (`dr >= 2 && glaucoma_detected`); `PredictionResultPanel.jsx` explicitly cautions that a negative glaucoma screen does not indicate an overall normal eye exam.
- **Grad-CAM (`gradcam.py`):** Targets `model.backbone[-1]` (`efficientnet_*`) or `model.backbone[0]` (`densenet121`). Pure-NumPy jet colormap alpha-blended (`0.42`) onto cropped RGB image, PNG base64-encoded without data URI prefix. Hooks always cleaned in `finally:`, **but** backward exceptions propagate unhandled as HTTP `500`.

### 9.2 Complete Retinal Screening Workflow Diagram

```mermaid
sequenceDiagram
    participant U as Clinician Browser
    participant API as Express Backend (/api/v1)
    participant SB as Supabase DB & Storage
    participant ML as FastAPI (EfficientNet-B0)
    participant LLM as Ollama (Qwen2.5-3B)

    U->>API: POST /images/upload (multipart image + patientId + eyeSide)
    API->>API: Validate magic bytes, MIME, >=64x64, SHA-256
    API->>SB: Upload to private bucket retinal-images (service_role)
    API->>SB: Insert retinal_images row + link screening slot (if sessionId)
    API-->>U: 201 Created (imageId, signedUrl)

    U->>API: POST /screenings (create session) or reuse existing
    API->>SB: Insert screening_sessions (RLS)

    U->>API: POST /predictions/analyze (screeningSessionId, imageId, includeGradcam)
    API->>SB: Check existing completed prediction + fetch active model_version
    API->>SB: Download original image from retinal-images
    API->>ML: POST /predict (multipart FormData + X-API-Key)
    ML->>ML: crop_fundus_square (288px) -> forward pass -> Grad-CAM (DR & Glaucoma)
    ML-->>API: JSON (dr, glaucoma, uncertainties, gradcam base64 PNGs)
    API->>API: Evaluate referral-rules.service.js (thresholds + quality + uncertainty)
    API->>SB: Upload heatmaps to gradcam-heatmaps bucket
    API->>SB: Persist predictions, probabilities, uncertainties, explanations, referrals (admin)
    API-->>U: 201 Created (prediction + referral + signed Grad-CAM URLs)

    Note over U,LLM: Optional, independent of prediction pipeline
    U->>API: POST /ai-analysis (predictionId, audience) [Staff]
    API->>LLM: POST /api/chat (structured prediction, optional RetinaRAG)
    LLM-->>API: Explanation text (or deterministic fallback on failure)
    API->>SB: Store ai_analysis_sessions / messages / evidence
    API-->>U: Grounded screening explanation
```

### 9.3 Referral & Uncertainty Rules (`referral-rules.service.js`)
Default thresholds from env: `drMaxProbThreshold=0.55`, `drEntropyThreshold=0.75`, `glaucomaThreshold=0.50`, `glaucomaUncertainBand=[0.40, 0.60]`, `referableDrMinGrade=2`, `urgentDrMinGrade=3`.
- `ungradable` image → short-circuit `repeat_image_quality_review` (`priority`, `isUncertain=true`).
- `dr >= urgentDrMinGrade` (`3`) → `urgent_ophthalmology_referral` (`urgent`).
- Else `dr >= referableDrMinGrade` (`2`) or `glaucomaDetected` → `non_urgent_ophthalmology_review` (`priority`).
- Else `drUncertain || glaucomaUncertain` → `manual_clinician_review_uncertainty` (`indeterminate`).
- Else → `routine_rescreen` (`routine`).

---

## 10. External Integrations & Environment Variables (Names Only)

| Integration | Caller → Target | Protocol / Auth | Config Env Var Names (NO values) |
|---|---|---|---|
| **Frontend → Backend** | Browser → Express `/api/v1` | HTTPS REST / SSE, `Authorization: Bearer <JWT>` | `VITE_API_BASE_URL`, `VITE_APP_NAME`, `FRONTEND_URL` |
| **Frontend → Supabase Auth** | Browser → Supabase Auth | `@supabase/supabase-js` anon key | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` |
| **Backend → Supabase** | Express → Auth, Postgres, Storage | `anon` JWT check, per-request JWT client, `service_role` admin | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET_{IMAGES,HEATMAPS,REPORTS}`, `SIGNED_URL_TTL_SECONDS`, `MAX_IMAGE_FILE_SIZE_BYTES` |
| **Backend → FastAPI** | Express → Python `/predict` | Multipart HTTP, `X-API-Key` | `RETINAL_MODEL_API_URL`, `RETINAL_MODEL_API_KEY`, `API_TIMEOUT`, `RETINAL_MODEL_GITHUB_{REPOSITORY,REF}`, `GITHUB_TOKEN` |
| **FastAPI Internal** | FastAPI → Local/URL checkpoint & GitHub | `weights_only=True` loader, optional Bearer token | `HOST`, `PORT`, `MODEL_CACHE_DIR`, `RETINAL_MODEL_CHECKPOINT_{PATH,URL}`, `RETINAL_MODEL_API_KEY`, `RETINAL_MODEL_GITHUB_{REPOSITORY,REF}`, `GITHUB_TOKEN`, `ALLOW_GITHUB_SYNC` |
| **Backend → LLM** | Express → Ollama / OpenAI-compat | JSON / NDJSON / SSE, optional Bearer | `LLM_PROVIDER`, `LLM_BASE_URL`, `LLM_MODEL_NAME`, `LLM_API_KEY`, `LLM_MAX_TOKENS`, `LLM_TEMPERATURE`, `LLM_TIMEOUT_MS`, `LLM_MAX_CONCURRENCY`, `LLM_CONTEXT_MAX_{MESSAGES,CHARS}` |
| **Backend → RetinaRAG** | Express → External RAG | JSON HTTP (`RAG_ENABLED=false`) | `RAG_ENABLED`, `RAG_API_URL`, `RAG_API_KEY`, `RAG_TOP_K` |
| **Backend Clinical/Ops** | Internal rules & limits | Process config | `PORT`, `NODE_ENV`, `LOG_LEVEL`, `RATE_LIMIT_{WINDOW_MS,MAX_REQUESTS}`, `DR_UNCERTAINTY_*`, `GLAUCOMA_*`, `REFERABLE_DR_MIN_GRADE`, `URGENT_DR_MIN_GRADE`, `{DEFAULT,MIN,MAX}_PATIENT_RETENTION_DAYS`, `PATIENT_LINK_EXPIRY_HOURS` |

### Independence of AI-Assisted Explanations vs. Prediction Model
- **Prediction model** (`EfficientNet-B0`) runs strictly inside FastAPI (`POST /predictions/analyze`) and owns DR grading, glaucoma probability, uncertainty metrics, and Grad-CAM heatmaps.
- **LLM (`qwen2.5:3b`)** never sees retinal images, never alters prediction rows, and runs through two separate backend modules:
  1. **`ai-analysis` (Staff-only, single-prediction report context):** Fetches completed prediction + image quality + optional patient medical info + optional RetinaRAG evidence → writes `ai_analysis_sessions` with deterministic fallback summary if LLM fails.
  2. **`assistant` (All roles, multi-turn SSE chat):** Uses `assistant_conversations` / `assistant_messages` (`0014`), strips all patient PII (`full_name`, `contact_email`, `contact_phone`, `date_of_birth`, `external_patient_code`), never invokes RAG, enforces single-process `inFlightConversations` lock, and caps context window (`LLM_CONTEXT_MAX_MESSAGES` / `LLM_CONTEXT_MAX_CHARS`).

---

## 11. Authentication & Authorization Flow

```mermaid
sequenceDiagram
    participant U as User Browser
    participant FE as React (AuthContext / httpClient)
    participant SBA as Supabase Auth
    participant BE as Express (authenticate / authorize)
    participant DB as PostgreSQL (RLS)

    U->>FE: Submit email + password (LoginPage)
    FE->>SBA: signInWithPassword(email, password)
    SBA-->>FE: Session (access_token JWT + refresh_token -> localStorage)
    FE->>BE: GET /api/v1/profile (Authorization: Bearer JWT)
    BE->>SBA: auth.getUser(token) via anon client
    SBA-->>BE: Verified auth.users identity (id, email)
    BE->>BE: Create per-request client with Bearer JWT
    BE->>DB: SELECT role FROM user_roles WHERE user_id=uid AND is_active=true AND revoked_at IS NULL
    DB-->>BE: Active role list (empty array on new signup until admin assigns)
    BE-->>FE: Profile + roles
    FE->>FE: ProtectedRoute evaluates isAuthenticated + hasAnyRole(allowedRoles)
    FE->>BE: Subsequent API call -> authenticate -> authorize -> RLS query
    Note over FE,BE: Any 401 on Axios calls unauthorizedHandler() -> signOut + redirect /login
```

- **Signup trigger safety:** `on_auth_user_created` creates a `profiles` row only — it **never auto-grants elevated roles**.
- **Two-layer defense:** Express `authorize(...roles)` protects routes (and logs `authz.role_denied` to `audit_logs`); PostgreSQL RLS + column-protection triggers enforce data ownership, active-patient write locks, and role boundaries on the DB side.

---

## 12. UI Redesign Readiness Assessment

### Component Redesign Safety Matrix
- **Pure presentational / drop-in safe (`10`):** `AuthPageShell`, `ClinicalDisclaimer`, `DataTablePagination`, `Modal`, `PageHeader`, `StateFeedback` (5 exports), `StatusBadge`, `GradCamViewer`, `PredictionResultPanel`, `ReferralSupportCard`.
- **Thin context/state wrappers — preserve hooks & handlers (`3`):** `AppLayout` (preserve nav links, role filtering, activePatient chip, logout), `NotificationStack`, `PatientFormModal` (preserve submission payload shape).
- **API-coupled — preserve service calls during visual restyle (`1`):** `AiInsightsPanel` (calls `createAiAnalysis` & `sendAiFollowUp`).

### Design Inconsistencies to Eliminate in Redesign
1. **Pervasive hardcoded hex classes** (`bg-[#F8F9FA]`, `border-[#E8ECF0]`, `text-[#1D2939]`, `text-[#667085]`, etc.) bypass `@theme` tokens across nearly every page and component.
2. **Off-token drift colors:** `#8C6219` vs `#875F1A`, `#8E3B35` vs `#833B35`, `#B4BEC8` vs `#B8C2CC`, `#7FA9A2`, ad-hoc tints (`#CADBD6`, `#EEF3F6`, `#EEF4F3`, etc.), and raw `slate-*` classes (`ProtectedRoute`, `NotificationStack`, `AppLayout`, `Modal`).
3. **Inconsistent active-state patterns:** Sidebar uses `border-l-2 border-teal-600`, `DoctorReviewPage` uses `border-l-2 border-[#426B80]`, `ReportsPage` / `AssistantPage` use flat tinted backgrounds; segmented controls vary between dark navy solid pills and elevated white pills.
4. **Root `font-size: 14px`** compresses all Tailwind `rem` utilities to `87.5%`, and partial `@theme` palette scales allow accidental fallback to bright default Tailwind colors.
5. **Missing shared primitives:** `.ui-textarea`, `.ui-btn-danger`, `.ui-btn-ghost`, reusable `ConfirmModal` (replacing `window.confirm` in `PatientsPage` and `AssistantPage`), reusable `EmptyState` CTAs, and `ErrorAlert` retry callbacks. Duplicate: `.surface-card` vs `.ui-surface`.

### Responsive & Accessibility Gaps
- `Modal.jsx`: hardcoded `id="modal-title"`, **no focus trap**, no focus restore on close, no backdrop click-to-close.
- Mobile drawers (`AppLayout`, `AssistantPage`): `role="dialog" aria-modal="true"` lack `aria-label`/`aria-labelledby`, Escape key handler, and focus trap.
- `AssistantPage.jsx`: `<div role="button">` wraps a nested delete `<button>` (invalid interactive nesting); fixed `h-[calc(100vh-8.5rem)]` can clip when the header wraps on smaller viewports.
- `AnalyticsPage.jsx`: confusion matrix table lacks semantic `<th>` headers and `tabular-nums`.
- `ProtectedRoute.jsx`: Access Restricted screen uses `slate-*` and lacks a navigation link back to `/dashboard`.
- `CardGridSkeleton`: defaults `count = 4` inside a `lg:grid-cols-3` grid (orphans 1 skeleton card).

---

## 13. Technical Debt, Bugs & Architectural Weaknesses

| Severity | Area | Exact Location | Issue |
|---|---|---|---|
| **High** | Security / Privacy | `backend/src/modules/reports/reports.service.js:439` + `utils/pdf-generator.js:145` | `GET /reports/:reportId/pdf` streams stored PDF verbatim to patients — exposing `rev.clinicalNotes` that JSON endpoint strips via `sanitizeReportForActor`. |
| **High** | Migration | `backend/supabase/migrations/0006_research_and_monitoring.sql:81` | Stray `);051` syntax error breaks clean database migration replay. |
| **High** | Data Accuracy | `backend/src/modules/assistant/assistant.service.js:106` | Reads `u.entropy` instead of `u.entropy_score` — uncertainty entropy is silently `NaN`/`null` in assistant screening context. |
| **High** | Access / Redaction | `backend/src/modules/predictions/predictions.service.js:104` | Cache-hit branch calls `getPredictionDetail(supabase, existing.id)` without `user`, redacting staff fields (`raw_output`, `storage_path`, `requested_by`). |
| **Medium** | Security / Auth | `backend/src/modules/system/system.routes.js` & `rag/rag.routes.js` | `model-status`, `ai-status`, `rag/status`, and `rag/query` lack `authorize(...)` checks (open to patients). |
| **Medium** | Security / CSV | `backend/src/modules/reports/reports.service.js` | `exportBatchCsv` lacks CSV formula-injection neutralization (`=`, `+`, `-`, `@`). |
| **Medium** | Frontend Bug | `frontend/src/services/auth/supabaseAuth.js:10` | Checks `'your-supabase-anon-key'` instead of `.env.example`'s `'your-supabase-anon-or-publishable-key'`. |
| **Medium** | Frontend Bug | `frontend/src/pages/doctor-review/DoctorReviewPage.jsx:41-63,277,405` | Queue re-fetches on every row click (`selectedId` dep); `overrideReason` state has no bound input; bilateral screenings only expose `selectedPreds[0]`. |
| **Medium** | Frontend Bug | `frontend/src/pages/reports/ReportsPage.jsx:284-292` | `'pending'` and `'processing'` batch statuses render red (`critical`) badge. |
| **Medium** | Correctness | `backend/src/modules/system/system.routes.js:136-138` | Dashboard double-counts `'predicted'`/`'under_review'` in both `awaitingReviewScreenings` and `completedScreenings`. |
| **Medium** | Correctness | `backend/src/modules/predictions/predictions.service.js:172` | Hardcoded `dr.predicted_grade >= 2` instead of `cfg.referableDrMinGrade`. |
| **Medium** | Correctness | `backend/src/modules/reviews/reviews.service.js:165` | `createDoctorReview` sets `'under_review'` on `'in_progress'`, `updateDoctorReview` does not. |
| **Medium** | UX / Scale | `ScreeningHistoryPage`, `PatientsPage`, dropdowns (`limit: 100`) | Search (history) and sort (patients) run on the **current page of 15** only; patient pickers silently cap at 100. |
| **Medium** | Reliability | `screenings.service.js`, `assistant.service.js`, `predictions.service.js` | Synchronous in-request batch loop (max 50); single-process `inFlightConversations` Set; Grad-CAM PNG base64 stored in Postgres JSONB `raw_output`; missing Storage rollback on report/heatmap DB failure. |
| **Medium** | Auth / Token | `frontend/src/services/assistant/assistantService.js:75` | Raw `fetch` SSE call bypasses Axios `401` session-expiry handler. |
| **Low** | Drift / Hygiene | `openapi.js`, `demoData.js`, `SettingsPage`, `AnalyticsPage`, `BatchScreeningPage` | 14 endpoints missing from OpenAPI; orphaned `demoData.js` (1,219 lines) & `isDemoMode` branches; raw debug JSON in Settings/Analytics; unrevoked `previewUrl` object URLs in BatchScreening; `research`/`ai-analysis` writes lack audit logs; orphan DB function `guard_active_patient_for_prediction()`. |
| **Low** | Production Gap | `patients.service.js`, `rag`, `ai-service` | Production patient account linking throws `503 LINK_DELIVERY_NOT_CONFIGURED`; `RetinaRAG` disabled; `ai-service` leaves `X-API-Key` open when env var is blank; `Cors` rejection returns `500` instead of `403`. |

---

## 14. Recommended Frontend Redesign Architecture & Phased Strategy

### Target Frontend Design System Rules (Preserve Existing Clinical Palette)
- Keep the restrained clinical palette (`#172F46` navy sidebar/primary, `#426B80` secondary blue, `#4F817A` clinical teal, `#F2F4F6` cool grey background, `#FFFFFF` surfaces, `#344054` text, `#D8DEE5` border, muted amber `#875F1A`, muted rose `#833B35`) defined in `fundasimg-clinical-ui`.
- Complete full token definitions in `frontend/src/styles/index.css` so **zero raw hexes** and **zero default Tailwind neon shades** are needed in JSX.
- Standardize `html` root size (`16px` preferred for predictable `rem` scaling — audit sizes carefully if changed) and add missing primitives: `.ui-btn-danger`, `.ui-btn-ghost`, `.ui-textarea`, `ConfirmModal`, `SegmentedTabs`, and `ActivePatientBanner`.

### Safe Phased Redesign Order (Zero Backend Breakage)
1. **Phase A — Hygiene & Design-Token Foundation (CSS + Common Primitives):**
   - Replace partial palette scales & remove `.surface-card` duplicate; add missing `.ui-*` primitives.
   - Upgrade `Modal` (unique `useId()`, focus trap, restore focus, backdrop close), add `ConfirmModal`, fix `CardGridSkeleton` default count, add back-to-dashboard CTA in `ProtectedRoute`.
   - Remove dead `demoData.js` / `isDemoMode` branches / unused `registerDevDemoHandler` once confirmed unneeded.
2. **Phase B — Shell & Auth Flows:**
   - Restyle `AppLayout` (consistent active nav styling, accessible mobile drawer w/ Escape & `aria-label`, optional role-aware nav groups) and `AuthPageShell` + 4 auth pages using pure semantic tokens.
3. **Phase C — Core Clinical Workspace & Role Views:**
   - Redesign `DashboardPage` (add a clean **Patient-friendly overview** if desired), `PatientsPage` (replace `window.confirm` w/ `ConfirmModal`, clarify page-local vs server sort), and `PatientDetailPage`.
4. **Phase D — Screening, Results, Explainability & Review:**
   - Redesign `NewScreeningPage`, `BatchScreeningPage` (add object-URL cleanup), `ScreeningHistoryPage`, `ScreeningDetailPage`, `PredictionResultPanel`, `GradCamViewer`, `ReferralSupportCard`, `AiInsightsPanel`, and `DoctorReviewPage` (fix `selectedId` dependency loop & bilateral eye switcher in a separate functional pass).
5. **Phase E — Reports, Conversational Assistant, Analytics & Settings:**
   - Redesign `ReportsPage` (fix batch badge mapping), `AssistantPage` (fix nested `<button>`, switch to flex viewport height without `100vh-8.5rem` clipping, replace `window.confirm`, abstract model name consistently), `AnalyticsPage` (add semantic `<th>` to confusion matrices, format comparison deltas instead of raw `<pre>`), and `SettingsPage` (hide raw AI status JSON behind an admin/debug toggle).
6. **Phase F — Separate Backend Bug-Fix Pass (Outside UI Redesign):**
   - Fix `0006` `);051` syntax bug, patient PDF redaction leak, `u.entropy_score`, `getPredictionDetail` cache-hit `user` param, `dashboard-summary` double-count, `reviews` status update mismatch, `authorize` on `system`/`rag` probes, CSV formula escaping, and sync `openapi.js` with all 74 routes.

---

*This audit was generated strictly from read-only inspection of the FundasImg source tree. No application source files, migrations, checkpoints, or environment files were modified.*
