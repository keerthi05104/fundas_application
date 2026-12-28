# FundasImg — AI Inference Service (`ai-service`)

FastAPI + PyTorch (`EfficientNet-B0` multi-task) inference service for Diabetic Retinopathy grading (0–4), independent Glaucoma binary screening, and Grad-CAM heatmaps.

## Dedicated Python Environment (Important)

This workspace has **two** virtual environments:

| Environment | Python | Purpose |
|---|---|---|
| `ai-service\.venv` | **3.12.10** | **Correct environment** — includes `torch 2.4.1+cpu`, `torchvision 0.19.1+cpu`, `fastapi`, `uvicorn`, and all model dependencies. |
| `FundasImg\.venv` (root) | 3.13.14 | Does **not** contain `torch`. Running `uvicorn` from it fails with `ModuleNotFoundError: No module named 'torch'`. |

## Start the Service (Windows PowerShell)

### Option 1 — Recommended startup script (always picks `ai-service\.venv`)
```powershell
cd "c:\Users\Keerthi K\Documents\linkedin-project\testing\FundasImg\ai-service"
.\start.ps1
```

Optional host/port override:
```powershell
.\start.ps1 -BindHost 127.0.0.1 -Port 8001
```

### Option 2 — Activate `ai-service\.venv` directly
```powershell
cd "c:\Users\Keerthi K\Documents\linkedin-project\testing\FundasImg\ai-service"
.\.venv\Scripts\Activate.ps1
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### Option 3 — Invoke the venv interpreter directly (no activation needed)
```powershell
cd "c:\Users\Keerthi K\Documents\linkedin-project\testing\FundasImg\ai-service"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

## Verify
- `GET http://127.0.0.1:8000/health` → `{"status":"ok","ready":true,"model_status":"ready"}`
- `GET http://127.0.0.1:8000/status` → architecture, checkpoint filename/epoch/SHA-256, device, and supported tasks
- `POST http://127.0.0.1:8000/predict` → multipart form fields `image`, `include_gradcam`, `glaucoma_threshold`

If `RETINAL_MODEL_API_KEY` is set in `ai-service/.env`, include header `X-API-Key: <key>`.

## Troubleshooting: `WinError 10048` on Port 8000
If port `8000` is already bound by an existing process:
```powershell
Get-NetTCPConnection -LocalPort 8000 | Select-Object LocalAddress, LocalPort, State, OwningProcess
```
Stop the stale process (if safe) or pass `-Port 8001` to `.\start.ps1` and align `RETINAL_MODEL_API_URL` in `backend/.env`.
