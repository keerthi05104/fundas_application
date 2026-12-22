"""
Lightweight PyTorch Grad-CAM generator for RetinalMultiTaskModel.
Generates spatial attention overlays without altering original fundus images.
"""

from __future__ import annotations

import base64
import io
from typing import Optional, Tuple

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image


def _resolve_target_layer(model: torch.nn.Module) -> Tuple[torch.nn.Module, str]:
    backbone_name = getattr(model, "backbone_name", "efficientnet_b0")
    if hasattr(model, "backbone"):
        if backbone_name == "densenet121":
            # model.backbone is nn.Sequential(densenet.features, ReLU)
            return model.backbone[0], "backbone.features"
        # efficientnet_b0 / efficientnet_b2: model.backbone is Sequential of feature blocks
        return model.backbone[-1], f"backbone[-1]({backbone_name})"
    raise ValueError("Model does not expose a compatible backbone attribute for Grad-CAM")


def _apply_jet_colormap(cam_01: np.ndarray) -> np.ndarray:
    """Pure-NumPy jet-like colormap returning uint8 RGB (H, W, 3) without OpenCV/matplotlib."""
    r = np.clip(1.5 - np.abs(4.0 * cam_01 - 3.0), 0.0, 1.0)
    g = np.clip(1.5 - np.abs(4.0 * cam_01 - 2.0), 0.0, 1.0)
    b = np.clip(1.5 - np.abs(4.0 * cam_01 - 1.0), 0.0, 1.0)
    rgb = np.stack([r, g, b], axis=-1)
    return (rgb * 255.0).astype(np.uint8)


def generate_gradcam_png_base64(
    model: torch.nn.Module,
    input_tensor: torch.Tensor,
    base_rgb_image: Image.Image,
    task: str,
    class_index: Optional[int] = None,
    alpha: float = 0.42,
) -> Tuple[Optional[str], str]:
    """
    Computes Grad-CAM for `task` ('dr' or 'glaucoma') and overlays it onto
    `base_rgb_image`. Returns (base64_png_str, target_layer_name).
    """
    target_layer, layer_name = _resolve_target_layer(model)
    activations = []
    gradients = []

    def fwd_hook(_module, _inp, output):
        activations.append(output.detach())

    def bwd_hook(_module, _grad_in, grad_out):
        gradients.append(grad_out[0].detach())

    h_fwd = target_layer.register_forward_hook(fwd_hook)
    h_bwd = target_layer.register_full_backward_hook(bwd_hook)

    try:
        model.zero_grad(set_to_none=True)
        tensor = input_tensor.clone().detach().requires_grad_(True)
        outputs = model(tensor)

        if task == "dr":
            logits = outputs["dr_logits"]
            idx = int(logits.argmax(dim=1).item()) if class_index is None else int(class_index)
            score = logits[0, idx]
        elif task == "glaucoma":
            score = outputs["glaucoma_logits"][0, 0]
        else:
            raise ValueError(f"Unsupported Grad-CAM task: {task}")

        score.backward()

        if not activations or not gradients:
            return None, layer_name

        act = activations[0][0]   # (C, H, W)
        grad = gradients[0][0]    # (C, H, W)
        weights = grad.mean(dim=(1, 2), keepdim=True)
        cam = (weights * act).sum(dim=0)
        cam = F.relu(cam)

        cam_np = cam.cpu().numpy()
        max_val = float(cam_np.max())
        if max_val > 1e-8:
            cam_np = (cam_np - float(cam_np.min())) / (max_val - float(cam_np.min()) + 1e-8)
        else:
            cam_np = np.zeros_like(cam_np)

        w, h = base_rgb_image.size
        cam_resized = np.asarray(
            Image.fromarray((cam_np * 255).astype(np.uint8)).resize((w, h), Image.Resampling.BILINEAR),
            dtype=np.float32,
        ) / 255.0

        heatmap_rgb = _apply_jet_colormap(cam_resized).astype(np.float32)
        orig_rgb = np.asarray(base_rgb_image.convert("RGB"), dtype=np.float32)
        blended = np.clip((1.0 - alpha) * orig_rgb + alpha * heatmap_rgb, 0, 255).astype(np.uint8)

        out_img = Image.fromarray(blended)
        buf = io.BytesIO()
        out_img.save(buf, format="PNG")
        return base64.b64encode(buf.getvalue()).decode("ascii"), layer_name
    finally:
        h_fwd.remove()
        h_bwd.remove()
        model.zero_grad(set_to_none=True)
