# FundasImg — Complete System Testing, Database Connectivity & GitHub Integration Audit Report

**Audit Date:** 2026-12-19  
**Project Root:** `c:\Users\Keerthi K\Documents\linkedin-project\testing\FundasImg`  
**Target Supabase Project:** `aqbnyhluuqhojerfzpif.supabase.co` (project name: `FUNDAS IMG`)  
**Audit Mode:** Live runtime testing + read-only Git/config inspection using isolated, ephemeral synthetic test accounts (`aud*-*@example.test`) and synthetic 64×64 PNG images (all synthetic auth users, patients, rows, and uploaded test objects cleaned up post-run; zero application code, database schemas, migrations, or Git history modified).

> [!IMPORTANT]
> **Executive Verdict: NOT YET END-TO-END OPERATIONAL IN LIVE BROWSER, AI, OR GITHUB MODES.**
> - **Supabase PostgreSQL & Storage (via Express API):** Genuine runtime connectivity and persistence are **confirmed operational** across `34/34` tables, 3 private buckets, RLS cross-user isolation, triggers, RPCs, audit logging, and full Express server restarts — **except** `POST /api/v1/patients` fails live (`403 RLS_POLICY_DENIED` / PG `42501`) because of a self-querying RLS policy bug on `INSERT ... RETURNING *`.
> - **Frontend (`http://localhost:5173`):** Running and builds cleanly (`2160` modules), but `frontend/.env` does **not** exist (`VITE_SUPABASE_INJECTED: false`), locking the browser UI into in-memory Demo Mode.
> - **GitHub & CI/CD:** **NOT initialized or connected.** There is no `.git` folder, no root `.gitignore`, no remote, no `.github/workflows`, and no deployment config inside `FundasImg`. Running `git status` inside `FundasImg` mistakenly walks up to an empty stray `.git` repository in `C:\Users\Keerthi K`.
> - **AI/ML, LLM & RAG:** Python `ai-service` (`:8000`) is offline with no `.env` and no `.pth` checkpoint; Ollama (`Qwen2.5-3B-Instruct`, `:11434`) is offline; `RetinaRAG` (`:8100`) is intentionally disabled (`RAG_ENABLED=false`) and offline.

---

## 1. Integration & Persistence Verification Matrix

| Component | Required Verification | Actual Runtime Result | Status |
|---|---|---|---|
| **Frontend → Backend** | API requests and responses | Vite dev server responds `200`, builds cleanly (`2160` modules), **but** `frontend/.env` is missing (`VITE_SUPABASE_INJECTED: false`), so Demo Mode intercepts requests in memory instead of calling Express. | **FAIL (Blocked by missing `.env`)** |
| **Backend → Supabase** | Actual database queries | Express initializes `sb_publishable_` and `sb_secret_` clients cleanly; `34/34` tables accessible; `SELECT`, `UPDATE`, `DELETE`, RPCs, triggers, and `audit_logs` verified live. `POST /api/v1/patients` (`INSERT ... RETURNING *`) fails with `403 RLS_POLICY_DENIED` (`42501`). | **PARTIAL (1 Critical Bug)** |
| **Backend → Storage** | Actual file upload and retrieval | `retinal-images` (`8888`-byte synthetic PNG) & `screening-reports` (`2898`-byte PDF) uploaded via Express, downloaded via `admin.storage` & `signedUrl`, SHA-256 exact match verified. `gradcam-heatmaps` verified via direct admin smoke test only (ML offline). | **PASS** *(Grad-CAM E2E blocked by ML)* |
| **Authentication → RLS** | User-scoped database access | JWT verified via `auth.getUser()`, request-scoped `req.supabase` enforces RLS: invalid/missing JWT → `401`, unroled → `403`, cross-clinician GET/PATCH → `404`, anon → `0` rows & `42501` on RPC, trigger blocks `owner_user_id` reassignment (`42501`). | **PASS** |
| **Patient → Images** | Correct foreign-key association | Synthetic left/right eye PNGs stored with `retinal_images.patient_id = patient.id`, `image_quality_assessments.image_id` created, duplicate SHA-256 detection reuses existing record. | **PASS** |
| **Images → Screenings** | Correct session association | `POST /api/v1/screenings` links `left_eye_image_id` & `right_eye_image_id`; confirmed `retinal_images.screening_session_id = screening.id` in PostgreSQL and `GET /screenings/:id` returns both images. | **PASS** |
| **Screening → ML** | Actual inference request | `POST /api/v1/predictions/analyze` attempts `:8000` and honestly returns `503 RETINAL_INFERENCE_UNREACHABLE`. No `.env`, no `.pth` checkpoint, no running FastAPI process. | **BLOCKED** |
| **ML → Database** | Prediction persistence | Cannot verify successful prediction insert until `ai-service` (`:8000`) is running with a valid `.pth` checkpoint. (Note: `inference_jobs` has `1` row and `system_error_logs` has `4` rows logged from failed attempts.) | **BLOCKED** |
| **Backend → Frontend** | Correct response structure | Backend unit tests (`12/12 PASS`), OpenAPI spec (`42` paths at `/api/docs.json`), and live JSON/PDF response shapes match frontend services. Minor mismatch: `ConflictError`/`ForbiddenError` swallow custom error codes (`PATIENT_READ_ONLY` emitted as `CONFLICT`). | **PARTIAL** |
| **Local Git → GitHub** | Repository synchronization | No `.git` directory inside `FundasImg`; walks up to empty `C:/Users/Keerthi K/.git` (`master`, no commits, no remotes). `gh` CLI not installed. | **FAIL (Not Connected)** |
| **GitHub → Deployment** | CI/CD, if configured | No `.github/workflows/`, `Dockerfile`, `vercel.json`, `netlify.toml`, `render.yaml`, or `railway.json` exist anywhere in `FundasImg`. | **FAIL (Not Configured)** |

---

## 2. Complete Application Testing Results

### 2.1 Automated Unit Tests & Build Checks
- **Backend Unit Tests (`cd backend; npm test`)**: **12/12 PASS** (6 suites, `1905.98ms`) — env validation, PNG signature/dimension validation, referral & uncertainty rules, Qwen prompt safety / RAG disabled behavior, PDF buffer generation, HTTP `401`/`404`/docs guards.
- **Frontend Production Build (`npx vite build --outDir <scratch>`)**: **PASS** (`2160` modules transformed, built in `10.54s`). Warning: `index-*.js` chunk is `608.04 kB` (>500 kB minified).
- **Live Frontend Dev Server (`http://localhost:5173`)**: **HTTP 200**, serves React root `<div id="root">` and `/@vite/client`.

### 2.2 Live End-to-End Runtime Test Table

> Note: Initial test script run (`verify_live.mjs`) used 5 mismatched payload field names (`sex`, `terms_of_service`, `format: 'both'`, etc.), which correctly triggered `422 VALIDATION_ERROR`. Those 5 tests were immediately re-executed with exact Zod-validated payloads in `verify_targeted.mjs`; the results below reflect the exact validated runtime behavior.

| Test ID | Test Name | Expected Result | Actual Result | Status | Error (Redacted) | File / Endpoint |
|---|---|---|---|---|---|---|
| **DB-SCHEMA-1** | Remote PostgreSQL schema tables | All `34` migration tables exist | `34/34` exact tables present | **PASS** | — | `supabase/migrations/0001–0012` |
| **STG-BUCKETS** | Verify 3 private Storage buckets | 3 buckets, `public: false` | `retinal-images`, `gradcam-heatmaps`, `screening-reports` all exist, `public: false`, `0` pre-existing objects | **PASS** | — | Supabase Storage |
| **STG-GRADCAM-DIRECT** | Direct admin upload/signedURL smoke test on `gradcam-heatmaps` | Upload & signed URL SHA-256 match | Uploaded 64×64 PNG, signed URL fetched `200`, SHA-256 matched *(ACL smoke test only; not ML-generated)* | **PASS** | — | `gradcam-heatmaps` |
| **RLS-ANON-1** | Unauthenticated `anon` blocked from tables & RPC | `0` rows / permission denied | `patients=0`, `audit_logs=0`, `accept_patient_link_request` → `42501` | **PASS** | `permission denied for function accept_patient_link_request` | `0007` / `0012` RLS |
| **SYS-HEALTH** | Backend `GET /api/v1/health` | `200 OK` | `200`, `status=ok` | **PASS** | — | `GET /api/v1/health` |
| **SYS-DOCS** | OpenAPI docs `GET /api/docs.json` | `200` with spec paths | `200`, `42` documented paths | **PASS** | — | `GET /api/docs.json` |
| **WF-A5** | Invalid Bearer JWT rejected | `401 UNAUTHORIZED` | `401 UNAUTHORIZED` | **PASS** | `Invalid or expired Supabase authentication token` | `authenticate.js` |
| **WF-A6** | Missing Bearer JWT rejected | `401 UNAUTHORIZED` | `401 UNAUTHORIZED` | **PASS** | — | `authenticate.js` |
| **WF-A2** | Unroled user `GET /profile` | `200`, `roles: []` | `200`, `roles=[]` | **PASS** | — | `GET /api/v1/profile` |
| **WF-A3** | Unroled user `POST /patients` blocked | `403 FORBIDDEN` | `403 FORBIDDEN` | **PASS** | `Access denied. Required role(s): clinician, doctor, admin` | `authorize.js` |
| **WF-A4** | Roled clinician `GET /profile` | `200`, `["clinician","doctor"]` | `200`, `roles=["clinician","doctor"]` | **PASS** | — | `GET /api/v1/profile` |
| **WF-PROF-UPD** | Update profile `PATCH /profile` | `200` updated name | `200`, `full_name="Dr. Audit Clinician A"` | **PASS** | — | `PATCH /api/v1/profile` |
| **WF-CONS-PLAT** | Record platform consent (`user_platform`) | `201 Created` | `201` (`screening_processing`) | **PASS** | — | `POST /api/v1/profile/consents` |
| **WF-CONS-PAT** | Record clinical consent (`patient_clinical`) | `201 Created` | `201` (`screening_processing` linked to `patientId`) | **PASS** | — | `POST /api/v1/profile/consents` |
| **RBAC-BOUND** | Role boundaries (`researcher` / `patient` vs clinical) | `403` clinical, `200` research | `resDash=403`, `patDash=403`, `resCreatePat=403`, `patBatch=403`, `resModels=200` | **PASS** | — | `authorize.js` |
| **WF-B1** | Create patient via `POST /api/v1/patients` | `201 Created` with UUID | `403 RLS_POLICY_DENIED` | **FAIL** | `Access denied by database security policy` (PG `42501`) | `patients.repository.js` / `0010` |
| **DB-INS-RET** | Direct user-JWT `patients.insert().select('*').single()` | Row returned | Failed with PG `42501` | **FAIL** | `new row violates row-level security policy for table "patients"` | `patients_select_authorized` |
| **DB-RLS-DIAG** | User-JWT `patients.insert()` (no RETURNING) then `SELECT` | Both succeed | `insertErr=none`, `selectOk=true` | **PASS** | — | `patients_select_authorized` |
| **WF-B2** | `GET` own patient `/patients/:id` | `200` matching ID | `200`, `idMatch=true` | **PASS** | — | `GET /api/v1/patients/:id` |
| **WF-B3** | `PATCH` own patient `/patients/:id` | `200` updated phone | `200`, `contact_phone="+1-555-0199"` | **PASS** | — | `PATCH /api/v1/patients/:id` |
| **WF-B3b** | `PUT /patients/:id/medical-info` | `200` saved | `200 OK` | **PASS** | — | `PUT /api/v1/patients/:id/medical-info` |
| **WF-B4** | Cross-clinician RLS isolation on patient | `404`/`403` GET & PATCH | `GET=404`, `PATCH=404` | **PASS** | — | `patients` RLS |
| **RLS-TRIG-OWN** | Trigger blocks non-admin `owner_user_id` change | `42501` error | `errCode=42501` | **PASS** | `Only administrators may reassign patient owner_user_id` | `protect_patient_update_columns` |
| **WF-C1** | Upload synthetic 64×64 left-eye PNG | `201` with ID & `signedUrl` | `201`, `signedUrl` issued | **PASS** | — | `POST /api/v1/images/upload` |
| **WF-C1b** | Upload synthetic 64×64 right-eye PNG | `201` with ID | `201` | **PASS** | — | `POST /api/v1/images/upload` |
| **WF-C2** | Verify `retinal-images` Storage object bytes | Exact `8888` bytes, SHA-256 match | `8888` bytes, `shaMatch=true` | **PASS** | — | `retinal-images` bucket |
| **WF-C3** | Verify `retinal_images` & QA rows match Storage path | `pathMatch=true`, `width_px=64`, QA ≥ 1 | `pathMatch=true`, `width=64`, `qaRows=1` | **PASS** | — | `retinal_images`, `image_quality_assessments` |
| **WF-C4** | Retrieve image via 300s Signed URL | `200` & SHA-256 match | `HTTP 200`, `8888` bytes, `shaMatch=true` | **PASS** | — | `storage.service.js` |
| **WF-C5** | Duplicate image SHA-256 detection | `200`, `isDuplicate=true` | `200`, `isDup=true`, same ID reused | **PASS** | — | `POST /api/v1/images/upload` |
| **WF-C6** | Cross-clinician RLS isolation on image | `404`/`403` | `GET=404` | **PASS** | — | `GET /api/v1/images/:id` |
| **WF-D1** | Create screening session w/ L & R images | `201 Created` | `201` | **PASS** | — | `POST /api/v1/screenings` |
| **WF-D2** | Retrieve screening & verify DB FK links | `200`, `imgs=2`, `dbFkLinked=true` | `200`, `imgs=2`, L/R match, `dbFkLinked=true` | **PASS** | — | `GET /api/v1/screenings/:id` |
| **WF-E1** | Submit AI/ML inference (`ai-service` down) | `201` prediction stored | `503 RETINAL_INFERENCE_UNREACHABLE` | **BLOCKED** | `Retinal inference service is unreachable at http://localhost:8000: fetch failed` | `POST /api/v1/predictions/analyze` |
| **WF-LLM** | Qwen2.5-3B analysis (`POST /ai-analysis`) | `201` analysis session | `404 NOT_FOUND` on dummy UUID; Ollama `:11434` `ECONNREFUSED` + no prediction exists | **BLOCKED** | `Prediction not found` (requires ML `:8000` + Ollama `:11434`) | `POST /api/v1/ai-analysis` |
| **WF-RAG** | RAG disabled status & query guard | `disabled` & `503 RAG_DISABLED` | `status=disabled` (`200`), query `503 RAG_DISABLED` | **PASS** | `RetinaRAG integration is disabled (RAG_ENABLED=false)...` | `GET /rag/status`, `POST /rag/query` |
| **WF-REV** | Clinician review create, get & update | `201` POST, `200` GET, `200` PATCH | `POST=201`, `GET=200`, `PATCH=200` (`Updated synthetic note`) | **PASS** | — | `/api/v1/reviews` |
| **WF-F1** | Generate JSON+PDF report (`json_and_pdf`) | `201` w/ Storage path & `signedPdfUrl` | `201`, object stored in `screening-reports` | **PASS** | — | `POST /api/v1/reports/generate` |
| **WF-F2** | Download PDF & verify Storage + signed URL match | `200`, `%PDF-`, SHA-256 match | `API=200`, `%PDF-=true`, `2898` bytes, `storageMatch=true`, `signedUrlStatus=200`, `signedUrlMatch=true` | **PASS** | — | `GET /api/v1/reports/:id/pdf` |
| **WF-F3** | Cross-clinician RLS isolation on report | `404`/`403` | `GET=404` | **PASS** | — | `GET /api/v1/reports/:id` |
| **WF-DASH** | Dashboard summary stats | `200` accurate counts | `200`, `totalPatients=1`, `totalScreenings=1`, `totalImages=2`, `completedScreenings=1` | **PASS** | — | `GET /api/v1/system/dashboard-summary` |
| **WF-PAT-SUB** | Patient sub-resources | All `200 OK` | `timeline=200`, `screenings=200`, `images=200`, `reports=200`, `consents=200` | **PASS** | — | `GET /api/v1/patients/:id/*` |
| **WF-LISTS** | Core & Research list endpoints | All `200 OK` | `patients(1)`, `images(1)`, `screenings(1)`, `batches(0)`, `batchReports(0)`, `research/models(2)`, `datasets(0)`, `evaluations(0)`, `comparisons(0)`, `fairness(0)` — all `200` | **PASS** | — | `/patients`, `/images`, `/screenings`, `/research/*` |
| **WF-LINK-1** | Initiate patient account link (dev mode) | `201` with ID & dev code | `201`, invite created + dev verification code issued | **PASS** | — | `POST /patients/:id/link-requests` |
| **WF-LINK-2** | Patient lists invite, accepts RPC, reads own record | `mine=200`, `accept=200`, `get=200` | `mine=200 (cnt=1)`, `accept=200`, `patGet=200` | **PASS** | — | `accept_patient_link_request` RPC |
| **WF-AUDIT** | Audit logs persisted in PostgreSQL | `audit_logs` rows > 0 | `15` entries persisted (`patient.link_accepted`, `patient.link_initiated`, `doctor_review.created`, `screening.created`, `image.duplicate_reused`, `image.uploaded`, `authz.role_denied`, etc.) | **PASS** | — | `public.audit_logs` |
| **PERSIST-RESTART** | Data survives full Express restart | All GETs return `200` | `pat=200`, `img=200`, `scr=200`, `rev=200`, `rep=200` after kill & fresh spawn | **PASS** | — | Express → PostgreSQL + Storage |
| **WF-RO** | `DELETE` → `deletion_requested` read-only lock | `DELETE=200`, upload=`409`, `GET=200` | `DELETE=200`, upload=`409` (`code: CONFLICT`, `details: {"code":"PATIENT_READ_ONLY"}`), `GET=200` | **PASS** *(code bug)* | Emitted `CONFLICT` instead of `PATIENT_READ_ONLY` | `DELETE /patients/:id`, `errors.js` |
| **WF-ARCH** | Admin early archival & clinician block | `archive=200`, clinician `GET=404` | `archive=200 (record_status=archived)`, clinician `GET=404` | **PASS** | — | `POST /api/v1/patients/:id/archive` |
| **DB-DELETE** | Hard `DELETE` synthetic test record | Row removed cleanly | `delErr=none`, `existsAfter=false` | **PASS** | — | `public.patients` |
| **SYS-MODEL** | `GET /api/v1/system/model-status` | `200` reporting model status | `200`, `reachable: false`, `githubTokenConfigured: false` | **PASS** | — | `GET /api/v1/system/model-status` |
| **SYS-AI** | `GET /api/v1/system/ai-status` | `200` reporting AI/LLM/RAG | `200`, retinalModel unreachable, LLM unreachable, RAG disabled | **PASS** | — | `GET /api/v1/system/ai-status` |
| **WF-UI** | Live browser login & upload via Vite UI | Real auth + API call | Blocked: `frontend/.env` missing (`VITE_SUPABASE_INJECTED: false`) | **BLOCKED** | Demo Mode intercepts requests | `frontend/.env` / `supabaseAuth.js` |
| **WF-BATCH** | Batch screening upload & ML processing | `201` batch + items | Not live-executed (ML `:8000` offline) | **BLOCKED** | — | `POST /api/v1/screenings/batches` |

---

## 3. Database Architecture & Connectivity Explanation

### 3.1 Environment & Client Initialization
- **Linked Project:** `backend/supabase/.temp/linked-project.json` points to `ref: "aqbnyhluuqhojerfzpif"` (`FUNDAS IMG`, org `rzpzwqolgvdgrjkbwxov`).
- **Environment File:** `backend/.env` **exists** and passes `validateEnv()` in [env.js](file:///c:/Users/Keerthi%20K/Documents/linkedin-project/testing/FundasImg/backend/src/config/env.js).
  - `SUPABASE_URL`: `https://aqbnyhluuqhojerfzpif.supabase.co`
  - `SUPABASE_ANON_KEY`: Present (modern `sb_publishable_...` format, length `46`, redacted)
  - `SUPABASE_SERVICE_ROLE_KEY`: Present (modern `sb_secret_...` format, length `41`, redacted)
  - `GITHUB_TOKEN`: **Empty** (`len=0`, only used by backend for optional private GitHub repo reads of model code).
  - `frontend/.env`: **MISSING**.
  - `ai-service/.env`: **MISSING**.
- **Three Supabase Clients ([supabase.js](file:///c:/Users/Keerthi%20K/Documents/linkedin-project/testing/FundasImg/backend/src/config/supabase.js)):**
  1. `getSupabaseAdmin()` — uses `SUPABASE_SERVICE_ROLE_KEY` (`sb_secret_...`) for server-privileged tasks only: private Storage upload/signed URLs/downloads, `audit_logs`, `system_error_logs`, `image_quality_assessments` insert, and screening eye-slot linking. Bypasses RLS.
  2. `getSupabaseAuthClient()` — uses `SUPABASE_ANON_KEY` (`sb_publishable_...`) to verify incoming Bearer JWTs via `auth.getUser(token)`.
  3. `getSupabaseUserClient(accessToken)` — creates a **request-scoped** client with `SUPABASE_ANON_KEY` + `Authorization: Bearer <accessToken>` header, attached as `req.supabase` in [authenticate.js](file:///c:/Users/Keerthi%20K/Documents/linkedin-project/testing/FundasImg/backend/src/middleware/authenticate.js). **Every clinical PostgreSQL query runs under this client so RLS policies are enforced inside PostgreSQL.**

### 3.2 Complete Data Flow
```text
Frontend (React + Vite :5173)
  │  [BLOCKED today: frontend/.env missing → Demo Mode intercepts in memory]
  │  [When configured: Supabase Auth JWT stored in session, attached as Bearer token]
  ▼
Backend API (Express :5000, /api/v1/*)
  │  1. authenticate.js validates JWT via getSupabaseAuthClient().auth.getUser(token)
  │  2. Queries public.user_roles via req.supabase (getSupabaseUserClient(token))
  │  3. authorize.js enforces route-level roles (CLINICAL_STAFF_ROLES / DOCTOR / ADMIN / RESEARCHER)
  │  4. Zod validator validates request body / query / params
  ▼
Supabase Client (@supabase/supabase-js v2.49.1 over HTTPS/PostgREST)
  │  • Clinical data → req.supabase (RLS enforced as auth.uid())
  │  • Storage / audit_logs / system_error_logs → getSupabaseAdmin() (service role)
  ▼
Supabase PostgreSQL & Private Storage (aqbnyhluuqhojerfzpif.supabase.co)
  │  • 34 tables with FK constraints, triggers (protect_patient_update_columns,
  │    handle_new_auth_user), RLS policies, and SECURITY DEFINER RPCs
  │  • 3 private Storage buckets (retinal-images, gradcam-heatmaps, screening-reports)
  ▼
Response back to Frontend
  • Standardized JSON envelope: { success: true, data: ... } or { success: false, error: { code, message, details } }
  • Binary PDF streaming for /reports/:reportId/pdf
  • 300s Signed URLs for private images and reports
```

### 3.3 Migrations & Remote Schema Synchronization (`0001`–`0012`)
All **34 exact tables** from `backend/supabase/migrations/0001`–`0012` exist on `aqbnyhluuqhojerfzpif.supabase.co`:
- **Users & Patients (`0002`, `0011`):** `profiles`, `user_roles`, `user_consents`, `patients`, `patient_medical_information`, `patient_link_requests`
- **Images & Screenings (`0003`):** `retinal_images`, `image_quality_assessments`, `screening_sessions`, `screening_batches`, `screening_batch_images`
- **Models & Predictions (`0004`):** `ai_models`, `model_versions`, `model_artifacts`, `model_evaluation_runs`, `predictions`, `prediction_probabilities`, `prediction_explanations`, `prediction_uncertainties`
- **LLM, RAG & Clinical Reports (`0005`):** `ai_provider_configurations`, `ai_analysis_sessions`, `ai_analysis_messages`, `ai_analysis_evidence`, `referral_recommendations`, `doctor_reviews`, `screening_reports`
- **Research & Monitoring (`0006`):** `research_datasets`, `dataset_evaluations`, `fairness_evaluations`, `model_comparison_results`, `class_distribution_reports`, `inference_jobs`, `audit_logs`, `system_error_logs`

**Pre-existing remote row counts before synthetic tests:**
- `auth.users`: `0` (zero real user accounts exist yet!)
- `ai_models`: `2` (1 active, 1 inactive)
- `model_versions`: `1` (`main-efficientnet_b0-288`)
- `ai_provider_configurations`: `3` (`retinal-python-inference` enabled, `qwen-llm` enabled, `retina-rag` disabled)
- `inference_jobs`: `1` *(created by failed inference probe / prior run)*
- `system_error_logs`: `4` *(logged 5xx responses such as `503 RETINAL_INFERENCE_UNREACHABLE`)*
- All patient, image, screening, report, review, consent, and audit tables: `0`

### 3.4 Exact Root Cause of `POST /api/v1/patients` Failure (`403 RLS_POLICY_DENIED`)
In [0010_patient_authz_retention_consents.sql](file:///c:/Users/Keerthi%20K/Documents/linkedin-project/testing/FundasImg/backend/supabase/migrations/0010_patient_authz_retention_consents.sql#L100-L105) (and originally [0007_rls_and_storage_policies.sql](file:///c:/Users/Keerthi%20K/Documents/linkedin-project/testing/FundasImg/backend/supabase/migrations/0007_rls_and_storage_policies.sql#L151-L152)):
```sql
CREATE POLICY patients_select_authorized ON public.patients
    FOR SELECT USING (
        public.can_access_patient(auth.uid(), id)
        OR public.is_admin(auth.uid())
    );
```
[patients.repository.js](file:///c:/Users/Keerthi%20K/Documents/linkedin-project/testing/FundasImg/backend/src/modules/patients/patients.repository.js#L24-L31) executes `.insert(row).select('*').single()`, which compiles to `INSERT ... RETURNING *`. PostgreSQL evaluates `patients_select_authorized` on the newly inserted tuple, calling `STABLE` SQL function `can_access_patient()`, which queries `public.patients`. Under PostgreSQL MVCC rules, a `STABLE` function sees only the statement's start snapshot — it cannot see the uncommitted inserted row — so it returns `false` and raises `42501: new row violates row-level security policy for table "patients"`.

**Runtime proof:**
- `WF-B1` (`POST /api/v1/patients` with valid Zod payload): **`403 RLS_POLICY_DENIED`**.
- Direct `userClient.from('patients').insert(...).select('*').single()`: **`42501`**.
- Direct `userClient.from('patients').insert(...)` (without `.select()`) followed by `SELECT`: **both PASS**.

---

## 4. Actual Database Persistence Results

| Operation | Verified Against | Result | Notes |
|---|---|---|---|
| **INSERT** | `patients` (API), `user_consents`, `retinal_images`, `image_quality_assessments`, `screening_sessions`, `doctor_reviews`, `screening_reports`, `patient_link_requests`, `audit_logs` | **PASS** *(except `POST /api/v1/patients` fails due to `patients_select_authorized`)* | Admin-seeded patient used to test downstream clinical modules cleanly. |
| **SELECT** | All 34 tables, `/patients/:id`, sub-resources, list endpoints, `/research/*`, `/dashboard-summary` | **PASS** | Exact counts matched live records (`totalPatients=1`, `totalScreenings=1`, `totalImages=2`). |
| **UPDATE** | `PATCH /profile`, `PATCH /patients/:id`, `PUT /patients/:id/medical-info`, `PATCH /reviews/:id`, `DELETE /patients/:id` (`deletion_requested`), `POST /patients/:id/archive` (`archived`) | **PASS** | Trigger `protect_patient_update_columns` blocked non-admin `owner_user_id` reassignment (`42501`). |
| **DELETE** | Hard `DELETE` on dedicated synthetic `patients` record + cleanup of all synthetic rows/users | **PASS** | `existsAfter=false`; post-run residual: `authUsers=0`, `patients=0`, `retinal_images=0`, `screening_reports=0`. |
| **Foreign Keys** | `retinal_images.patient_id`, `retinal_images.screening_session_id`, `screening_sessions.left_eye_image_id/right_eye_image_id`, `image_quality_assessments.image_id`, `user_consents.patient_id`, `screening_reports.screening_session_id` | **PASS** | Verified in PostgreSQL rows after API writes. |
| **RLS Restrictions** | Anon reads/RPC, unroled user, researcher/patient RBAC, cross-clinician isolation, patient link read grant | **PASS** | Cross-clinician GET/PATCH returned `404`; unlinked blocked, linked patient read own record (`200`). |
| **Restart Persistence** | Kill Express PID → spawn fresh Express PID → re-query | **PASS** | `pat=200`, `img=200`, `scr=200`, `rev=200`, `rep=200` after full restart. |

---

## 5. Supabase Storage Connectivity & Persistence Results

| Bucket | Public? | Max Size | Allowed MIME | Pre-existing Objects | Runtime Upload / Retrieval / Consistency | Status |
|---|---|---|---|---|---|---|
| `retinal-images` | `false` | 15 MB | `image/jpeg`, `image/png` | `0` | Uploaded 64×64 PNG (`8888` bytes) via `POST /api/v1/images/upload`. Confirmed object exists in Storage, `retinal_images.storage_path` matches exact key, `image_quality_assessments` row created, 300s `signedUrl` returned `HTTP 200` with exact SHA-256 match, cleaned up post-test. | **PASS** |
| `gradcam-heatmaps` | `false` | 10 MB | `image/png` | `0` | Direct `admin.storage` smoke test uploaded synthetic PNG, generated signed URL, fetched `HTTP 200` with exact SHA-256 match, deleted post-test. **End-to-end ML heatmap generation BLOCKED** because `ai-service` (`:8000`) is offline. | **PASS (ACL only) / BLOCKED (ML E2E)** |
| `screening-reports` | `false` | 20 MB | `application/pdf` | `0` | Generated via `POST /api/v1/reports/generate` (`format: 'json_and_pdf'`). Confirmed Storage object matches `screening_reports.pdf_storage_path`, `/reports/:id/pdf` returned `200` (`%PDF-`, `2898` bytes), `signedPdfUrl` returned `200`, exact SHA-256 match across API stream, signed URL, and direct Storage download; cross-clinician `GET` returned `404`; deleted post-test. | **PASS** |

---

## 6. GitHub Connectivity & Integration Status

### 6.1 Read-Only Git Checks Executed Inside `FundasImg`
| Command | Result |
|---|---|
| `git rev-parse --show-toplevel` | **`C:/Users/Keerthi K`** *(walks 4 directories above `FundasImg`!)* |
| `git status` | `On branch master` / `No commits yet` / Lists entire home directory as untracked (`Permission denied` warnings on system dirs). |
| `git branch -vv` | Empty output (no commits, no branch, no upstream tracking). |
| `git remote -v` | Empty output (**no remote configured**). |
| `git log -5 --oneline` | `fatal: your current branch 'master' does not have any commits yet` |
| `Get-Command gh` | Not installed. |
| `git config --list --show-origin` | Global `user.name=keerthi05104`, `user.email=keerthi05104@gmail.com`, `credential.helper=manager`. |

### 6.2 `.gitignore`, Secrets & CI/CD Audit
- **Local `.git` inside `FundasImg`:** **ABSENT** (`FundasImg/.git` does not exist; `../`, `../../`, `../../../` do not exist; `../../../../.git` exists at `C:/Users/Keerthi K/.git`).
- **Root `.gitignore`:** **ABSENT** (exists only inside `backend/.gitignore`, `frontend/.gitignore`, and `ai-service/.gitignore`).
- **Secrets protection inside sub-projects:** All three sub-directory `.gitignore` files exclude `.env` (and `backend`/`frontend` exclude `.env.*` while keeping `!.env.example`; `ai-service/.gitignore` excludes `.env`, `model_cache/`, `*.pth`, `*.pt`). **Risk:** Because there is no root `.gitignore`, accidentally running `git add .` at root or from `C:/Users/Keerthi K` would risk staging secrets if sub-dir `.gitignore` rules are not matched properly — though Git respects nested `.gitignore` files, initializing a dedicated repo in `FundasImg` with a root `.gitignore` is strongly recommended.
- **GitHub Actions / CI/CD / Deployment configs:** **NONE** — no `.github/workflows`, `Dockerfile`, `vercel.json`, `netlify.toml`, `render.yaml`, or `railway.json` found anywhere in `FundasImg`.
- **GitHub authentication:** Cannot test `git ls-remote` / push sync because no GitHub remote URL is configured for `FundasImg` and `gh` CLI is not installed. (Do **not** touch `C:/Users/Keerthi K/.git` without explicit approval.)

### 6.3 Important Distinction: GitHub vs. Supabase vs. Runtime vs. Deployment
- **GitHub** stores and versions the **source code** (currently **not connected** for `FundasImg`). Note: `RETINAL_MODEL_GITHUB_REPOSITORY=https://github.com/keerthi05104/Retinal-Disease-Detection-Model` in `backend/.env` is solely for the Python AI service to fetch model architecture source code — it is **not** a Git remote for `FundasImg` itself.
- **Supabase** (`aqbnyhluuqhojerfzpif.supabase.co`) provides the **PostgreSQL database, Authentication, and private file Storage** (currently **connected and live** via `backend/.env`).
- **Backend (`Express :5000`)** connects to **Supabase at runtime** using `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
- **GitHub → Deployment CI/CD** is a separate integration (not configured). Connecting GitHub does **not** automatically connect the app to Supabase or deploy it.

---

## 7. Frontend / Backend Integration Status

- **Working:** Vite (`:5173`) serves HTTP `200`, builds cleanly (`2160` modules), backend REST API (`:5000`) serves `42` OpenAPI paths and matches frontend service URLs. `AuthContext.jsx` and `httpClient.js` properly prioritize live Supabase JWTs over Demo Mode once configured.
- **Disconnected:** Missing `frontend/.env` leaves `isSupabaseAuthConfigured() === false` (`supabaseAuth.js` L3–L10, verified live via `VITE_SUPABASE_INJECTED: false`), trapping browser sessions in `demoData.js`.
- **UI / Role Defects Confirmed in Code:**
  1. [RegisterPage.jsx](file:///c:/Users/Keerthi%20K/Documents/linkedin-project/testing/FundasImg/frontend/src/pages/auth/RegisterPage.jsx#L40) claims new signups receive a *"default clinician role"*, contradicting `handle_new_auth_user()` (`0002`/`0010`), which assigns **zero** roles.
  2. [AppLayout.jsx](file:///c:/Users/Keerthi%20K/Documents/linkedin-project/testing/FundasImg/frontend/src/components/layout/AppLayout.jsx#L60) defaults `primaryRole = roles[0] || 'clinician'`, misleadingly displaying `'clinician'` for unroled users.
  3. [App.jsx](file:///c:/Users/Keerthi%20K/Documents/linkedin-project/testing/FundasImg/frontend/src/App.jsx#L85) + [DashboardPage.jsx](file:///c:/Users/Keerthi%20K/Documents/linkedin-project/testing/FundasImg/frontend/src/pages/dashboard/DashboardPage.jsx#L58) unconditionally fetch `CLINICAL_STAFF_ROLES`-only `GET /api/v1/system/dashboard-summary` (`403` for `patient`/`researcher`).
  4. [ReportsPage.jsx](file:///c:/Users/Keerthi%20K/Documents/linkedin-project/testing/FundasImg/frontend/src/pages/reports/ReportsPage.jsx#L68-L88) exposes the Batch Reports tab to non-clinical roles (`403` on `/screenings/batches` and `/reports/batches`).
  5. [ScreeningDetailPage.jsx](file:///c:/Users/Keerthi%20K/Documents/linkedin-project/testing/FundasImg/frontend/src/pages/history/ScreeningDetailPage.jsx#L50-L60) redundantly calls `GET /images/:id` even when `getScreeningDetail` returns image URLs.
  6. `PatientsPage.jsx` / `PatientDetailPage.jsx` lack UI controls/badges for `deletion_requested` read-only status, admin archival, patient clinical consents, and patient account linking.

---

## 8. ML, LLM & RAG Integration Status

- **ML Inference (`ai-service` on `:8000`):** **BLOCKED / OFFLINE**. Probe returned `ECONNREFUSED`. `ai-service/.env` does **not** exist; zero `.pth`, `.pt`, `.onnx`, or `.safetensors` checkpoints exist anywhere inside `FundasImg`. `POST /api/v1/predictions/analyze` returns `503 RETINAL_INFERENCE_UNREACHABLE` without mocking data.
- **LLM (`Ollama` / `Qwen2.5-3B-Instruct` on `:11434`):** **BLOCKED / OFFLINE**. Probe returned `ECONNREFUSED`. Additionally, `POST /api/v1/ai-analysis` requires an existing `predictionId` (`createAiAnalysisSchema`), so live LLM execution is blocked by both offline `ai-service` and offline Ollama.
- **RAG (`RetinaRAG` on `:8100`):** **DISABLED BY DESIGN (`RAG_ENABLED=false`)** & unreachable (`ECONNREFUSED`). Live `GET /api/v1/rag/status` returned `status: "disabled"`, `POST /api/v1/rag/query` returned `503 RAG_DISABLED`.

---

## 9. Failed & Blocked Tests Summary

### Failed (Application / Setup Defects)
1. **`WF-B1` & `DB-INS-RET` — `POST /api/v1/patients` returns `403 RLS_POLICY_DENIED` (`42501`)** *(App DB RLS bug)*.
2. **Local Git → GitHub** *(No `.git` in `FundasImg`, walks up to empty `C:/Users/Keerthi K/.git`, no remote, no `gh` CLI)*.
3. **GitHub → Deployment** *(No `.github/workflows` or deployment config files)*.
4. **Frontend live Supabase Auth (`VITE_SUPABASE_INJECTED: false`)** *(`frontend/.env` missing; locks browser into Demo Mode)*.

### Blocked (External Services / Prerequisites Missing)
1. **`WF-E1` (ML inference & `gradcam-heatmaps` E2E)** — `ai-service` (`:8000`) offline, no `.env`, no `.pth` checkpoint.
2. **`WF-LLM` (Qwen2.5-3B explanation)** — Ollama (`:11434`) offline + no real `predictionId` exists.
3. **`WF-BATCH` (Batch screening ML processing)** — `ai-service` (`:8000`) offline.
4. **`WF-UI` (Full live browser E2E)** — `frontend/.env` missing + zero pre-existing Supabase user accounts + `WF-B1` bug.

### Additional Code Bugs Confirmed Live
- **`ConflictError` & `ForbiddenError` custom `code` bug ([errors.js](file:///c:/Users/Keerthi%20K/Documents/linkedin-project/testing/FundasImg/backend/src/utils/errors.js#L31-L47)):** Second argument is always mapped to `details`, causing `PATIENT_READ_ONLY`, `LINK_REQUEST_EXPIRED`, `LINK_REQUEST_LOCKED`, and `INVALID_LINK_VERIFICATION` to emit generic `CONFLICT` / `FORBIDDEN`. Confirmed live in `WF-RO` (`code: "CONFLICT", details: {"code":"PATIENT_READ_ONLY"}`).

---

## 10. Exact Causes of Disconnected Components

1. **Patient Creation Disconnected:** `patients_select_authorized` calls `STABLE` self-querying `can_access_patient(auth.uid(), id)` during `INSERT ... RETURNING *`.
2. **Frontend Disconnected from Backend & Supabase:** `frontend/.env` does not exist, so Vite compiles `VITE_SUPABASE_URL=""` and `VITE_SUPABASE_ANON_KEY=""`, activating Demo Mode.
3. **Zero Provisioned Users:** `auth.users` has `0` accounts; no real user can sign in or hold clinical/admin roles yet.
4. **ML / Grad-CAM Disconnected:** FastAPI `ai-service` is not running and lacks `.env` + trained `.pth` model weights.
5. **LLM Disconnected:** Local Ollama (`:11434`) is not running, and `ai-analysis` requires a completed `predictionId`.
6. **RAG Disconnected (Intentional):** `RAG_ENABLED=false` and external `RetinaRAG` service (`:8100`) is offline.
7. **GitHub Disconnected:** `FundasImg` was never initialized as its own Git repository with a GitHub remote; `git` commands instead hit an empty stray repo at `C:/Users/Keerthi K/.git`.

---

## 11. Prioritized Corrective Actions

1. **[CRITICAL] Fix `patients_select_authorized` RLS policy (Migration `0013`):**
   Replace the `can_access_patient(auth.uid(), id)` call with direct column checks so `INSERT ... RETURNING *` succeeds under PostgreSQL MVCC without weakening RLS:
   ```sql
   DROP POLICY IF EXISTS patients_select_authorized ON public.patients;
   CREATE POLICY patients_select_authorized ON public.patients
       FOR SELECT USING (
           public.is_admin(auth.uid())
           OR (
               deleted_at IS NULL
               AND (owner_user_id = auth.uid() OR patient_user_id = auth.uid())
           )
       );
   ```
2. **[CRITICAL] Create `frontend/.env` and restart Vite:**
   Populate `VITE_API_BASE_URL=http://localhost:5000/api/v1`, `VITE_SUPABASE_URL=https://aqbnyhluuqhojerfzpif.supabase.co`, and `VITE_SUPABASE_ANON_KEY` (publishable key), then restart Vite so live Auth replaces Demo Mode.
3. **[CRITICAL] Provision at least one real clinical/admin user in Supabase:**
   Create an Auth user and grant an active role (`clinician` / `doctor` / `admin`) in `public.user_roles`.
4. **[HIGH] Initialize a dedicated Git repository inside `FundasImg` (with user approval):**
   Add a root `.gitignore` covering `.env`, `node_modules/`, `dist/`, `.venv*/`, `*.pth`, `*.pt`, `model_cache/`, logs; inspect/remove the accidental empty `C:/Users/Keerthi K/.git` only after confirming it is unused; run `git init`, add the intended GitHub remote, and push only after reviewing `git status`.
5. **[HIGH] Configure & start `ai-service` (`:8000`):**
   Create `ai-service/.env` with `RETINAL_MODEL_CHECKPOINT_PATH` (or `_URL`) pointing to the trained `RetinalMultiTaskModel` `.pth` file, start FastAPI on `:8000`, and confirm `/api/v1/system/model-status` reports `ready: true`.
6. **[HIGH] Fix frontend role/copy mismatches:**
   Correct [RegisterPage.jsx](file:///c:/Users/Keerthi%20K/Documents/linkedin-project/testing/FundasImg/frontend/src/pages/auth/RegisterPage.jsx#L40) copy, remove the `'clinician'` fallback in [AppLayout.jsx](file:///c:/Users/Keerthi%20K/Documents/linkedin-project/testing/FundasImg/frontend/src/components/layout/AppLayout.jsx#L60), gate `/system/dashboard-summary` and Batch Reports tab by `CLINICAL_STAFF_ROLES`, and add read-only `deletion_requested` indicators.
7. **[MEDIUM] Fix `ConflictError` / `ForbiddenError` custom `code` propagation ([errors.js](file:///c:/Users/Keerthi%20K/Documents/linkedin-project/testing/FundasImg/backend/src/utils/errors.js#L31-L47)):**
   Ensure `PATIENT_READ_ONLY`, `LINK_REQUEST_EXPIRED`, `LINK_REQUEST_LOCKED`, and `INVALID_LINK_VERIFICATION` appear in `error.code`.
8. **[LOW] Sync `openapi.js`, add CI/CD (`.github/workflows`), start Ollama (`:11434`) if LLM summaries are desired, and configure outbound email delivery before enabling production self-service patient linking.**

---

## 12. Final Operational Readiness Checklist

- [x] Remote Supabase PostgreSQL schema synchronized (`34/34` tables, `0001`–`0012`).
- [x] Private Supabase Storage buckets (`retinal-images`, `gradcam-heatmaps`, `screening-reports`) exist and enforce `public: false`.
- [x] RLS, cross-clinician isolation, triggers (`protect_patient_update_columns`), RPCs (`accept_patient_link_request`), audit logging, and backend restart persistence verified live.
- [x] Backend unit tests pass (`12/12`) and Vite production build passes (`2160` modules).
- [ ] Apply migration `0013` to fix `POST /api/v1/patients` (`403 RLS_POLICY_DENIED`).
- [ ] Create `frontend/.env` with `VITE_API_BASE_URL`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_ANON_KEY`.
- [ ] Provision real Supabase Auth user(s) and grant role(s) in `public.user_roles`.
- [ ] Initialize dedicated `.git` repo in `FundasImg`, add root `.gitignore`, connect GitHub remote, and set up CI/CD workflows (if deploying via GitHub).
- [ ] Configure `ai-service/.env` with `.pth` checkpoint and start FastAPI on `:8000` (and verify `gradcam-heatmaps` E2E + prediction persistence).
- [ ] Start Ollama (`Qwen2.5-3B-Instruct`, `:11434`) if LLM explanations are needed.
- [ ] Fix frontend role/copy mismatches and `ConflictError`/`ForbiddenError` custom `code` forwarding.
- [ ] Re-run live browser + API E2E verification after fixes are applied.
