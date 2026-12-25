# FundasImg — Retinal Screening Frontend

Production-oriented React 19 + Vite 6 + Tailwind CSS v4 frontend for the Retinal Disease Detection and Screening Platform. Communicates exclusively with the independent Express.js backend (`VITE_API_BASE_URL`) and uses Supabase Auth public anon credentials solely for user sign-in and session management.

---

## Tech Stack

- **Framework:** React `^19.0.0`, Vite `^6.2.2`, React Router DOM `^7.4.0`
- **Styling:** Tailwind CSS `^4.0.15` (`@tailwindcss/vite`), Inter font (Google Fonts)
- **Icons & Charts:** `lucide-react` `^0.475.0`, `recharts` `^2.15.1`
- **HTTP & Auth:** `axios` `^1.8.4`, `@supabase/supabase-js` `^2.49.1`

---

## Security Boundaries

- **Never** add `SUPABASE_SERVICE_ROLE_KEY`, `GITHUB_TOKEN`, `LLM_API_KEY`, or private AI credentials to `frontend/.env`. Variables prefixed with `VITE_` are bundled into the browser.
- All database queries, private storage access, AI inference, LLM explanations, PDF report generation, and research metrics go through the Express.js REST API (`/api/v1`).

---

## Environment Variables (`frontend/.env.example`)

| Variable | Purpose |
|---|---|
| `VITE_API_BASE_URL` | Express backend REST base URL (fallback: `http://localhost:5000/api/v1`) |
| `VITE_APP_NAME` | Application display name (fallback: `FundasImg`) |
| `VITE_SUPABASE_URL` | Supabase project URL for authentication |
| `VITE_SUPABASE_ANON_KEY` | Supabase public anon/publishable key for authentication |

---

## Windows PowerShell Setup & Startup

```powershell
cd "c:\Users\Keerthi K\Documents\linkedin-project\testing\FundasImg\frontend"
npm install
Copy-Item .env.example .env
# Edit .env and set VITE_API_BASE_URL, VITE_SUPABASE_URL, and VITE_SUPABASE_ANON_KEY
npm run dev
```

Build production bundle:

```powershell
npm run build
npm run preview
```

---

## Frontend Directory Structure

```text
frontend/
├── index.html                           # Root HTML, Inter font, favicon, #root mount
├── vite.config.js                       # Vite + React + Tailwind v4 plugin (port 5173)
├── public/
│   └── favicon.svg                      # App favicon
└── src/
    ├── main.jsx                         # React StrictMode mount + index.css import
    ├── App.jsx                          # Context providers + React Router + lazy routes
    ├── styles/
    │   └── index.css                    # Tailwind v4 @theme tokens & .ui-* classes
    ├── constants/
    │   └── clinical.js                  # Roles, DR grades, statuses, disclaimers
    ├── utils/
    │   └── formatters.js                # Date, percent, score, size, age, error helpers
    ├── routes/
    │   └── ProtectedRoute.jsx           # Auth & role-based route guard
    ├── context/
    │   ├── AuthContext.jsx              # Supabase session, /profile, roles, login/logout
    │   ├── ActivePatientContext.jsx     # Active patient header chip + dashboard refresh tick
    │   └── NotificationContext.jsx      # Global toast queue (max 5, auto-dismiss)
    ├── services/
    │   ├── api/
    │   │   ├── httpClient.js            # Axios instance, Bearer token, 401/error handling
    │   │   └── systemService.js         # Health, AI status, dashboard summary, profile, consents
    │   ├── auth/
    │   │   └── supabaseAuth.js          # Supabase Auth wrapper (sign in/up/reset/out)
    │   ├── patients/
    │   │   └── patientsService.js       # Patient CRUD, medical info, timeline, sub-resources
    │   ├── screening/
    │   │   └── screeningService.js      # Images, screenings, batches, predictions, AI analysis, reviews
    │   ├── reports/
    │   │   └── reportsService.js        # Individual & batch report generation + PDF/CSV downloads
    │   ├── analytics/
    │   │   └── analyticsService.js      # Models, datasets, evaluations, comparisons, fairness
    │   └── assistant/
    │       └── assistantService.js      # Conversational AI CRUD + SSE streaming via fetch
    ├── components/
    │   ├── layout/
    │   │   └── AppLayout.jsx            # Dark navy sidebar, mobile drawer, sticky header
    │   ├── common/
    │   │   ├── AuthPageShell.jsx        # Centered shell for auth screens
    │   │   ├── ClinicalDisclaimer.jsx   # Restrained clinical warning/info callout
    │   │   ├── DataTablePagination.jsx  # Server-paginated table footer controls
    │   │   ├── Modal.jsx                # Accessible dialog wrapper (Escape key close)
    │   │   ├── NotificationStack.jsx    # Floating toast stack bound to NotificationContext
    │   │   ├── PageHeader.jsx           # Standardized title, eyebrow, subtitle, backLink, actions
    │   │   ├── StateFeedback.jsx        # LoadingSkeleton, CardGridSkeleton, EmptyState, ErrorAlert, UnavailableBanner
    │   │   └── StatusBadge.jsx          # Semantic tone pill badge
    │   ├── patients/
    │   │   └── PatientFormModal.jsx     # Create/edit patient modal form
    │   ├── screening/
    │   │   ├── PredictionResultPanel.jsx # Independent DR (0–4) & Glaucoma outputs + uncertainty
    │   │   ├── GradCamViewer.jsx        # Original vs. Grad-CAM overlay viewer with opacity/task toggle
    │   │   └── ReferralSupportCard.jsx  # Rule-based referral urgency & triggered rules
    │   └── ai-insights/
    │       └── AiInsightsPanel.jsx      # Qwen2.5-3B screening explanation + follow-up Q&A
    ├── pages/
    │   ├── auth/
    │   │   ├── LoginPage.jsx
    │   │   ├── RegisterPage.jsx
    │   │   ├── ForgotPasswordPage.jsx
    │   │   └── ResetPasswordPage.jsx
    │   ├── dashboard/
    │   │   └── DashboardPage.jsx
    │   ├── patients/
    │   │   ├── PatientsPage.jsx
    │   │   └── PatientDetailPage.jsx
    │   ├── screening/
    │   │   ├── NewScreeningPage.jsx
    │   │   └── BatchScreeningPage.jsx
    │   ├── history/
    │   │   ├── ScreeningHistoryPage.jsx
    │   │   └── ScreeningDetailPage.jsx
    │   ├── doctor-review/
    │   │   └── DoctorReviewPage.jsx
    │   ├── reports/
    │   │   └── ReportsPage.jsx
    │   ├── assistant/
    │   │   └── AssistantPage.jsx
    │   ├── analytics/
    │   │   └── AnalyticsPage.jsx
    │   └── settings/
    │       └── SettingsPage.jsx
    └── demo/
        └── demoData.js                  # Legacy/orphaned sample data (not imported)
```

---

## Navigation Menu Structure (`AppLayout.jsx`)

Role shorthand: `CLINICAL_STAFF` = `clinician`, `doctor`, `admin`.

### Group 1: Clinical
| Menu Label | Route | Icon (`lucide-react`) | Visible Roles |
|---|---|---|---|
| Dashboard | `/dashboard` | `LayoutDashboard` | All authenticated |
| Patients | `/patients` | `Users` | All authenticated |
| New Screening | `/screenings/new` | `ScanEye` | `clinician`, `doctor`, `admin` |
| Batch Screening | `/screenings/batch` | `Layers` | `clinician`, `doctor`, `admin` |

### Group 2: Records & Review
| Menu Label | Route | Icon (`lucide-react`) | Visible Roles |
|---|---|---|---|
| Screening History | `/history` | `History` | All authenticated |
| Reports | `/reports` | `FileText` | All authenticated |
| Doctor Review | `/reviews` | `ClipboardCheck` | `doctor`, `admin` |

### Group 3: Tools & System
| Menu Label | Route | Icon (`lucide-react`) | Visible Roles |
|---|---|---|---|
| AI Assistant | `/assistant` | `MessageSquareText` | All authenticated |
| Research & Analytics | `/analytics` | `BarChart3` | `clinician`, `doctor`, `admin`, `researcher` |
| Settings & Profile | `/settings` | `Settings` | All authenticated |

**Layout Chrome (`AppLayout.jsx`):**
- Sticky dark navy sidebar (`w-64`, `hidden lg:block`) with grouped nav links, signed-in user card (name, primary role badge, email), and **Sign out** button.
- Responsive mobile slide-out drawer (`role="dialog"`).
- Sticky top header bar displaying mobile menu button, workspace label, optional **Active Patient** chip (with link to `/patients/:id` and clear button), and **"Decision Support Only"** status badge.

---

## Complete Route Table (`src/App.jsx`)

| Path | Page Component | Layout | Access |
|---|---|---|---|
| `/login` | `LoginPage` | `AuthPageShell` | Public |
| `/register` | `RegisterPage` | `AuthPageShell` | Public |
| `/forgot-password` | `ForgotPasswordPage` | `AuthPageShell` | Public |
| `/reset-password` | `ResetPasswordPage` | `AuthPageShell` | Public |
| `/` | Redirect → `/dashboard` | `AppLayout` | Authenticated |
| `/dashboard` | `DashboardPage` | `AppLayout` | Authenticated (metrics gated to `CLINICAL_STAFF`) |
| `/patients` | `PatientsPage` | `AppLayout` | Authenticated (create/delete gated to `CLINICAL_STAFF`) |
| `/patients/:patientId` | `PatientDetailPage` | `AppLayout` | Authenticated (edit/medical info gated to `CLINICAL_STAFF` & active status) |
| `/screenings/new` | `NewScreeningPage` | `AppLayout` | `clinician`, `doctor`, `admin` |
| `/screenings/batch` | `BatchScreeningPage` | `AppLayout` | `clinician`, `doctor`, `admin` |
| `/screenings/:screeningId` | `ScreeningDetailPage` | `AppLayout` | Authenticated |
| `/history` | `ScreeningHistoryPage` | `AppLayout` | Authenticated |
| `/reviews` | `DoctorReviewPage` | `AppLayout` | `doctor`, `admin` |
| `/reports` | `ReportsPage` | `AppLayout` | Authenticated (Batch tab gated to `CLINICAL_STAFF`) |
| `/reports/:reportId` | `ReportsPage` | `AppLayout` | Authenticated |
| `/assistant` | `AssistantPage` | `AppLayout` | Authenticated |
| `/analytics` | `AnalyticsPage` | `AppLayout` | `clinician`, `doctor`, `admin`, `researcher` |
| `/settings` | `SettingsPage` | `AppLayout` | Authenticated |
| `*` (nested) | Redirect → `/dashboard` | `AppLayout` | Authenticated (unauthenticated → `/login`) |

---

## Implemented Features by Module

### 1. Authentication (`pages/auth/*`, `AuthContext.jsx`, `supabaseAuth.js`)
- Email/password **Sign In** with session-expired banner and return-to-route redirect.
- **Registration** (full name, email, password min 8 chars) with confirmation state.
- **Forgot Password** reset email request and **Reset Password** update form.
- Demo login is **disabled** (`isDemoAvailable = false`, `isDemoMode = false`).

### 2. Dashboard (`DashboardPage.jsx`)
- Live KPI summary cards (Patients, Screenings, Images, Pending/Awaiting Review, Completed, Failed).
- AI services availability row (Retinal Model, AI Assistant, Knowledge Retrieval).
- Recharts **AreaChart** (screening trend) and **PieChart** (status breakdown).
- Latest predictions list, recent batch runs, and recent screenings table with quick navigation.
- Non-staff users see a simplified navigation notice instead of aggregate clinic metrics.

### 3. Patient Management (`PatientsPage.jsx`, `PatientDetailPage.jsx`, `PatientFormModal.jsx`)
- Server-paginated patient directory (15 per page) with debounced search and consent filter.
- Patient registration & edit modal (`PatientFormModal`).
- Patient profile page with demographics, consent status, read-only deletion-request lock indicator, editable **structured medical metadata** (diabetes status/duration, HbA1c, hypertension, family history of glaucoma, IOP L/R, clinical notes), **longitudinal screening timeline** (left/right eye comparison), uploaded **retinal image gallery**, and patient **reports list**.
- Safe soft-delete / deletion-request workflow.

### 4. Retinal Screening Workflows (`NewScreeningPage.jsx`, `BatchScreeningPage.jsx`)
- **Single Screening:** 3-step workflow — select or register patient (or link to existing session) → select eye side, screening type, camera/dilation/FOV, drag-and-drop JPEG/PNG upload with preview & progress bar → run AI inference with optional Grad-CAM → inspect prediction, referral card, Grad-CAM viewer, and AI Insights → generate PDF/JSON report.
- **Batch Screening:** Manual mapping workflow and CSV patient-to-filename mapping validation workflow; upload up to 50 images (max 15 MB each) with per-row status; process batch synchronously; retry failed items; view batch history; export CSV/PDF or save consolidated batch report.

### 5. Results, Explainability & AI Insights
- **`PredictionResultPanel`:** Displays **Diabetic Retinopathy (Grades 0–4)** and **Glaucoma (independent binary sigmoid probability + threshold)** separately with probability breakdown, uncertainty metrics, and explicit disclaimer that a negative glaucoma result does not prove an overall normal eye exam.
- **`GradCamViewer`:** Side-by-side / overlay comparison of original fundus image vs. DR or Glaucoma Grad-CAM attention heatmap with opacity slider and disclaimer.
- **`ReferralSupportCard`:** Deterministic rule-based urgency level, triggered rules, and reasoning.
- **`AiInsightsPanel`:** Generates grounded screening explanations for **Clinician**, **Patient**, and **Research** audiences via backend Qwen2.5-3B integration with follow-up Q&A.

### 6. Screening History & Detail (`ScreeningHistoryPage.jsx`, `ScreeningDetailPage.jsx`)
- Paginated screening history with patient filter, status filter (URL-synced), and current-page search.
- Screening detail page aggregating session metadata, clinical notes, linked fundus images, predictions (with Grad-CAM, Referral, AI Insights), clinician reviews, and reports, plus a deep link to **Ask AI Assistant** (`/assistant?screeningId=...`).

### 7. Doctor Review (`DoctorReviewPage.jsx`)
- Queue filtered by status (`predicted`, `under_review`, `reviewed`).
- Side-by-side prediction/Grad-CAM review and independent clinician assessment form (review status, DR grade, glaucoma assessment, findings, notes, follow-up plan, confirm referral) with AI vs. clinician agreement indicator.

### 8. Reports (`ReportsPage.jsx`)
- **Individual Reports tab:** Filter by patient, inspect structured report viewer (images, predictions, AI analysis, doctor reviews), and download PDF.
- **Consolidated Batch Reports tab (`CLINICAL_STAFF`):** Trigger batch CSV/PDF exports and save/view consolidated batch reports.

### 9. Conversational AI Assistant (`AssistantPage.jsx`)
- Multi-turn chat backed by local **Ollama / Qwen2.5-3B** with **SSE streaming** (`fetch`), stop generation (`AbortController`), and retry failed prompt.
- Persistent conversation history sidebar (mobile drawer), create/open/delete conversations, audience tone selector (`clinician`, `patient`, `research`), starter prompts, and optional read-only linked screening context banner.

### 10. Research & Analytics (`AnalyticsPage.jsx`)
- Read-only dashboard displaying registered models & foundation candidates, research dataset registry & leakage-isolation status, evaluation metrics bar chart (`Recharts`) + confusion matrices, external-validation filter toggle, group-wise fairness table, and model comparisons.

### 11. Settings & Profile (`SettingsPage.jsx`)
- DB-backed profile setup/summary flow (automatically switches between edit mode and read-only summary with **Edit Profile** / **Cancel**).
- Active role badges, consent history & grant buttons, backend/AI services status summary, and sign-out action.

---

## Current Design System Tokens (`src/styles/index.css`)

| Token | Value | Usage |
|---|---|---|
| `--color-primary` / `--color-sidebar` | `#172F46` | Deep navy sidebar, primary actions |
| `--color-primary-hover` | `#203A52` | Primary hover state |
| `--color-secondary` / `--color-info` | `#426B80` | Secondary accents, links, focus outlines |
| `--color-positive` | `#4F817A` | Muted clinical teal positive states |
| `--color-bg` | `#F2F4F6` | Application page background |
| `--color-surface` | `#FFFFFF` | Cards, panels, tables, header |
| `--color-surface-subtle` | `#F8F9FA` | Subtle nested headers / surfaces |
| `--color-text-strong` | `#1D2939` | Headings and emphasized data |
| `--color-text` | `#344054` | Body text |
| `--color-muted` | `#667085` | Secondary descriptions and labels |
| `--color-border` | `#D8DEE5` | Primary borders |
| `--color-border-subtle` | `#E8ECF0` | Table dividers and subtle borders |
| `--color-warning` | `#875F1A` | Muted amber warning states |
| `--color-danger` | `#833B35` | Muted rose error/critical states |

- **Radii:** `--app-radius-sm: 6px`, `--app-radius-md: 9px`, `--app-radius-lg: 12px`
- **Shadows:** `--shadow-card`, `--shadow-dropdown`
- **Reusable CSS classes:** `.ui-surface`, `.ui-btn-primary`, `.ui-btn-secondary`, `.ui-btn-accent`, `.ui-input`, `.ui-label`, `.ui-table-head`, `.ui-table-cell`, `.tabular-nums`, `.text-page-title`
- **Note:** `html { font-size: 14px; }` scales all Tailwind `rem` values to 87.5% of the browser default.

---

## Known UI Redesign Notes & Gaps to Keep in Mind

- **Hardcoded hex colors** bypass `@theme` tokens across most pages/components (and some ad-hoc `slate-*` / off-token tints appear in `AppLayout`, `Modal`, `ProtectedRoute`, `NotificationStack`).
- **Missing reusable primitives:** No `.ui-btn-danger`, `.ui-btn-ghost`, or `.ui-textarea` utility class; `Modal.jsx` lacks focus trap and backdrop click-to-close; native `window.confirm()` is used in `PatientsPage` and `AssistantPage`.
- **Pages not yet implemented:** Admin user/role/audit management page, Research write/model-registration UI (`AnalyticsPage` is read-only), manual image-quality grading UI, dedicated patient-focused Dashboard view, and a 404 page.
- **Minor UX/data bugs to avoid carrying forward:**
  - `PatientsPage` sort and `ScreeningHistoryPage` search currently run on the loaded 15-row page only.
  - Dropdown patient selectors load a max of 100 patients (`limit: 100`).
  - `DoctorReviewPage` reviews only `selectedPreds[0]` (no multi-eye switcher), `overrideReason` has no dedicated input, and clicking a queue item re-fetches the queue.
  - `ReportsPage` renders `pending`/`processing` batch statuses using the red `critical` tone.
  - `src/demo/demoData.js` and `isDemoMode` branches in `AssistantPage.jsx` are unused remnants.
  - `assistantService.streamMessage` uses raw `fetch`, bypassing Axios's centralized 401 session-expired handler.
  - `supabaseAuth.js` placeholder check (`your-supabase-anon-key`) does not match `.env.example` (`your-supabase-anon-or-publishable-key`).

---

## UI Redesign Constraint — Preserve Existing Sections & Components

During any UI redesign or visual improvement, **all existing sections, navigation groups, routes, and components must remain intact as they are**:

- **Keep all navigation groups and menu items unchanged** (`Clinical`, `Records & Review`, `Tools & System` — same labels, routes, and role visibility).
- **Keep all 16 existing pages and their internal sections** (do not remove, hide, merge, or reorder functional sections on Dashboard, Patients, Patient Detail, New/Batch Screening, History, Screening Detail, Doctor Review, Reports, AI Assistant, Research & Analytics, or Settings & Profile).
- **Keep all existing reusable components and their contracts/props intact** (`AppLayout`, `AuthPageShell`, `PageHeader`, `StatusBadge`, `ClinicalDisclaimer`, `DataTablePagination`, `Modal`, `NotificationStack`, `StateFeedback`, `PatientFormModal`, `PredictionResultPanel`, `GradCamViewer`, `ReferralSupportCard`, `AiInsightsPanel`).
- **Keep all API integrations, contexts, routing, auth guards, and clinical/safety disclaimers unchanged** — focus UI changes on visual refinement, typography, spacing, token consistency, alignment, contrast, and responsiveness.

