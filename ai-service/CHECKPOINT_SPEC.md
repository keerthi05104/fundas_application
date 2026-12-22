# AI Inference Service — Checkpoint, Architecture & Preprocessing Specification

This document describes the exact runtime contract implemented by:
- [main.py](file:///c:/Users/Keerthi%20K/Documents/linkedin-project/testing/FundasImg/ai-service/app/main.py)
- [model_loader.py](file:///c:/Users/Keerthi%20K/Documents/linkedin-project/testing/FundasImg/ai-service/app/model_loader.py)
- [gradcam.py](file:///c:/Users/Keerthi%20K/Documents/linkedin-project/testing/FundasImg/ai-service/app/gradcam.py)
- [.env.example](file:///c:/Users/Keerthi%20K/Documents/linkedin-project/testing/FundasImg/ai-service/.env.example)

> **Status:** No `.pth` checkpoint or `ai-service/.env` is currently configured on disk. Do not point `RETINAL_MODEL_CHECKPOINT_PATH` to an unverified file.

## 1. Expected Model Source Repository
- Default repo: `https://github.com/keerthi05104/Retinal-Disease-Detection-Model` (`RETINAL_MODEL_GITHUB_REF=main`)
- Synced once at startup (when `ALLOW_GITHUB_SYNC=true`) into:
  `MODEL_CACHE_DIR/<owner>__<repo>/<git_ref>/src/`
- Required files fetched from repo:
  - `src/model.py` — must export `get_compute_device()` and `RetinalMultiTaskModel(pretrained=False, dropout_rate=..., backbone_name=...)`
  - `src/fundus_preprocess.py` — must export `crop_fundus_square(image: PIL.Image, target_size: int) -> PIL.Image`

## 2. Architecture & Output Contract
- **Class:** `RetinalMultiTaskModel` (PyTorch `nn.Module`, loaded with `pretrained=False`, `.eval()`)
- **Default Backbone:** `efficientnet_b0` (seeded in `0008_seed_baseline_models_and_configs.sql` as `retinal-multitask-efficientnet-b0` / version `main-efficientnet_b0-288`)
- **Grad-CAM-compatible backbones** (`gradcam.py` L18–L26):
  - `densenet121` → hooks `model.backbone[0]` (`backbone.features`)
  - `efficientnet_b0` / `efficientnet_b2` → hooks `model.backbone[-1]`
- **Required `forward(tensor)` output dictionary:**
  - `outputs["dr_logits"]`: shape `(B, 5)` — 5-class Diabetic Retinopathy logits, labels: `["No DR (0)", "Mild (1)", "Moderate (2)", "Severe (3)", "Prolif (4)"]` (softmax applied at inference)
  - `outputs["glaucoma_logits"]`: shape `(B, 1)` — binary Glaucoma logit (sigmoid applied at inference, default threshold `0.5`)

## 3. Exact Checkpoint Format (`.pth`)
Loaded via `torch.load(resolved_ckpt, map_location="cpu", weights_only=True)`:

| Key | Required? | Type | Default if omitted | Notes |
|---|---|---|---|---|
| `model_state_dict` | **Yes** | `dict[str, Tensor]` | — | Loaded via `model.load_state_dict(ckpt["model_state_dict"])` |
| `backbone_name` | Recommended | `str` | `"efficientnet_b0"` | Must match `RetinalMultiTaskModel` & Grad-CAM target layer |
| `image_size` | Recommended | `int` | `288` | Passed to `crop_fundus_square` and `transforms.Resize` |
| `dropout_rate` | Optional | `float` | `0.30` | Passed to `RetinalMultiTaskModel` constructor |
| `epoch` | Optional | `int` | `None` | Returned in `/status` and `/predict` `model_metadata` |

Because `weights_only=True` is enforced for safety, the checkpoint **must not** contain arbitrary pickled Python objects (only tensors and primitive Python metadata).

## 4. Expected Model Path & Environment Variables
- **Default cache directory:** `MODEL_CACHE_DIR=./model_cache` (ignored by both `.gitignore` files)
- **Preferred local path:** `ai-service/model_cache/best_model.pth` (or any absolute path)
- **Env variables (`ai-service/.env`):**
  - `RETINAL_MODEL_CHECKPOINT_PATH`: local filesystem path to verified `.pth` file (takes precedence over URL)
  - `RETINAL_MODEL_CHECKPOINT_URL`: optional direct/release URL downloaded once to `MODEL_CACHE_DIR/checkpoints/<filename>`
  - `GITHUB_TOKEN`: optional token if the model repo or release asset is private
  - `RETINAL_MODEL_API_KEY`: optional shared secret checked via `X-API-Key` header against Express backend
  - `HOST=0.0.0.0`, `PORT=8000`

If neither path nor URL is set, `/health` returns `{"status":"degraded","ready":false,"model_status":"awaiting_checkpoint"}` and `/predict` returns HTTP `503`.

## 5. Exact Image Preprocessing Pipeline (`main.py` L65–L73, L136–L143)
1. Decode uploaded bytes via `PIL.Image.open(io.BytesIO(raw_bytes))`.
2. Call `crop_fundus_square(im, target_size=state.input_size)` (default `288`).
3. `torchvision.transforms.Compose`:
   - `transforms.Resize((image_size, image_size))`
   - `transforms.ToTensor()` (scales `[0, 255]` → `[0.0, 1.0]`, CHW)
   - `transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225])` (ImageNet normalization)
4. Add batch dimension (`.unsqueeze(0)`) and move to `state.device`.

## 6. Runtime Endpoints
- `GET /health` — liveness & model readiness
- `GET /status` — full architecture, commit SHA, checkpoint filename, epoch, SHA-256, device, supported tasks
- `POST /predict` — multipart form fields: `image` (file), `include_gradcam` (`bool`, default `true`), `glaucoma_threshold` (`float`, default `0.5`)
