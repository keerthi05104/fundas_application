# FundasImg — Retinal Screening Frontend

Production-oriented React + Vite + Tailwind CSS frontend for the Retinal Disease Detection and Screening Platform. Communicates exclusively with the independent Express.js backend (`VITE_API_BASE_URL`) and uses Supabase Auth public anon credentials solely for user sign-in and session management.

## Security Boundaries
- **Never** add `SUPABASE_SERVICE_ROLE_KEY`, `GITHUB_TOKEN`, `LLM_API_KEY`, or private AI credentials to `frontend/.env`. Variables prefixed with `VITE_` are bundled into the browser.
- All database queries, private storage access, AI inference, LLM explanations, PDF report generation, and research metrics go through the Express.js REST API (`/api/v1`).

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
