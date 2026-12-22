"""
FastAPI inference service wrapping RetinalMultiTaskModel from:
https://github.com/keerthi05104/Retinal-Disease-Detection-Model
"""

from __future__ import annotations

import io
import math
import os
import time
from contextlib import asynccontextmanager
from typing import Optional

import numpy as np
import torch
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from PIL import Image
from torchvision import transforms

from app.gradcam import generate_gradcam_png_base64
from app.model_loader import LoadedModelState, load_retinal_model

load_dotenv()

DR_CLASS_LABELS = [
    "No DR (0)",
    "Mild (1)",
    "Moderate (2)",
    "Severe (3)",
    "Prolif (4)",
]

_state: Optional[LoadedModelState] = None


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global _state
    _state = load_retinal_model()
    yield


app = FastAPI(
    title="Retinal Multi-Task Inference Service",
    version="1.0.0",
    description="Dedicated PyTorch inference API for RetinalMultiTaskModel (5-class DR + binary Glaucoma).",
    lifespan=lifespan,
)


def verify_api_key(x_api_key: Optional[str] = Header(default=None)):
    expected = os.getenv("RETINAL_MODEL_API_KEY", "").strip()
    if expected and x_api_key != expected:
        raise HTTPException(status_code=401, detail="Invalid or missing X-API-Key")


def _get_state() -> LoadedModelState:
    if _state is None:
        raise HTTPException(status_code=503, detail="Inference service still initializing")
    return _state


def _build_transform(image_size: int):
    return transforms.Compose([
        transforms.Resize((image_size, image_size)),
        transforms.ToTensor(),
        transforms.Normalize(
            mean=[0.485, 0.456, 0.406],
            std=[0.229, 0.224, 0.225],
        ),
    ])


def _binary_entropy(p: float) -> tuple[float, float]:
    p_clamped = min(max(p, 1e-7), 1.0 - 1e-7)
    entropy = -(p_clamped * math.log(p_clamped) + (1.0 - p_clamped) * math.log(1.0 - p_clamped))
    normalized = entropy / math.log(2.0)
    return float(entropy), float(min(max(normalized, 0.0), 1.0))


@app.get("/health", dependencies=[Depends(verify_api_key)])
def health():
    state = _get_state()
    return {
        "status": "ok" if state.ready else "degraded",
        "ready": state.ready,
        "model_status": state.status,
    }


@app.get("/status", dependencies=[Depends(verify_api_key)])
def status():
    state = _get_state()
    return {
        "ready": state.ready,
        "status": state.status,
        "error": state.error,
        "architecture": f"RetinalMultiTaskModel({state.backbone})",
        "framework": "pytorch",
        "backbone": state.backbone,
        "input_size": state.input_size,
        "git_repository": state.git_repository,
        "git_ref": state.git_ref,
        "commit_sha": state.commit_sha,
        "checkpoint_loaded": state.ready,
        "checkpoint_filename": state.checkpoint_filename,
        "checkpoint_epoch": state.checkpoint_epoch,
        "checkpoint_sha256": state.checkpoint_sha256,
        "device": str(state.device) if state.device is not None else None,
        "supported_tasks": {
            "diabetic_retinopathy": {"classes": 5, "labels": DR_CLASS_LABELS},
            "glaucoma": {"type": "binary", "activation": "sigmoid"},
        },
    }


@app.post("/predict", dependencies=[Depends(verify_api_key)])
async def predict(
    image: UploadFile = File(...),
    include_gradcam: bool = Form(default=True),
    glaucoma_threshold: float = Form(default=0.5),
):
    state = _get_state()
    if not state.ready or state.model is None or state.crop_fundus_square_fn is None:
        raise HTTPException(
            status_code=503,
            detail=state.error or "Model checkpoint is not loaded. Cannot run inference.",
        )

    raw_bytes = await image.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded image file is empty")

    try:
        with Image.open(io.BytesIO(raw_bytes)) as im:
            cropped_rgb = state.crop_fundus_square_fn(im, target_size=state.input_size)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid image file: {exc}") from exc

    tf = _build_transform(state.input_size)
    input_tensor = tf(cropped_rgb).unsqueeze(0).to(state.device)

    t0 = time.perf_counter()
    with torch.no_grad():
        outputs = state.model(input_tensor)
        dr_probs_tensor = torch.softmax(outputs["dr_logits"].float().cpu(), dim=1)[0]
        gl_prob = float(torch.sigmoid(outputs["glaucoma_logits"].squeeze(1).float().cpu())[0].item())

    dr_probs = dr_probs_tensor.numpy().astype(float)
    pred_grade = int(np.argmax(dr_probs))
    max_prob = float(dr_probs[pred_grade])
    sorted_probs = np.sort(dr_probs)[::-1]
    margin_top2 = float(sorted_probs[0] - sorted_probs[1])
    dr_entropy = float(-np.sum(dr_probs * np.log(np.clip(dr_probs, 1e-7, 1.0))))
    dr_norm_entropy = float(min(max(dr_entropy / math.log(len(DR_CLASS_LABELS)), 0.0), 1.0))

    gl_detected = bool(gl_prob >= glaucoma_threshold)
    gl_entropy, gl_norm_entropy = _binary_entropy(gl_prob)

    gradcam_payload = None
    if include_gradcam:
        dr_b64, layer_name = generate_gradcam_png_base64(
            state.model, input_tensor, cropped_rgb, task="dr", class_index=pred_grade
        )
        gl_b64, _ = generate_gradcam_png_base64(
            state.model, input_tensor, cropped_rgb, task="glaucoma"
        )
        gradcam_payload = {
            "dr_heatmap_png_base64": dr_b64,
            "glaucoma_heatmap_png_base64": gl_b64,
            "target_layer": layer_name,
        }

    duration_ms = int((time.perf_counter() - t0) * 1000)

    return {
        "status": "completed",
        "model_metadata": {
            "architecture": f"RetinalMultiTaskModel({state.backbone})",
            "backbone": state.backbone,
            "input_size": state.input_size,
            "git_repository": state.git_repository,
            "git_ref": state.git_ref,
            "commit_sha": state.commit_sha,
            "checkpoint_filename": state.checkpoint_filename,
            "checkpoint_epoch": state.checkpoint_epoch,
            "checkpoint_sha256": state.checkpoint_sha256,
            "inference_duration_ms": duration_ms,
        },
        "dr": {
            "supported": True,
            "predicted_grade": pred_grade,
            "predicted_label": DR_CLASS_LABELS[pred_grade],
            "confidence": round(max_prob, 6),
            "probabilities": [
                {
                    "class_index": idx,
                    "class_label": label,
                    "probability": round(float(dr_probs[idx]), 6),
                }
                for idx, label in enumerate(DR_CLASS_LABELS)
            ],
            "uncertainty": {
                "entropy": round(dr_entropy, 6),
                "normalized_entropy": round(dr_norm_entropy, 6),
                "margin_top2": round(margin_top2, 6),
                "max_probability": round(max_prob, 6),
            },
        },
        "glaucoma": {
            "supported": True,
            "probability": round(gl_prob, 6),
            "threshold": float(glaucoma_threshold),
            "detected": gl_detected,
            "uncertainty": {
                "entropy": round(gl_entropy, 6),
                "normalized_entropy": round(gl_norm_entropy, 6),
                "margin_from_threshold": round(abs(gl_prob - float(glaucoma_threshold)), 6),
            },
        },
        "gradcam": gradcam_payload,
    }
