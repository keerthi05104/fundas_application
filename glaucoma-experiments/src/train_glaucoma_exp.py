"""
Controlled Phase 2 Experimental Trainer (Track A & Track B).

- Isolated inside glaucoma-experiments/runs/ (refuses to write outside).
- Never touches the deployed production checkpoint or DR inference pipeline.
- Strictly uses role=='train' for training and role=='val' for validation/selection.
- Supports --smoke-test for 4 GB VRAM memory/timing verification BEFORE full training.
"""

from __future__ import annotations

import argparse
import csv
import json
import random
import time
from pathlib import Path
from typing import Optional

import numpy as np
import pandas as pd
import torch
import torch.nn as nn
import torch.nn.functional as F
from PIL import Image
from torch.optim import AdamW
from torch.optim.lr_scheduler import CosineAnnealingLR
from torch.utils.data import DataLoader, Dataset
from torchvision import transforms

from model_tracks import DedicatedGlaucomaModel, RetinalMultiTaskModel, crop_fundus_square

EXP_ROOT = Path(__file__).resolve().parent.parent
RUNS_DIR = EXP_ROOT / "runs"


def set_seed(seed: int = 42):
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)
    torch.backends.cudnn.deterministic = True
    torch.backends.cudnn.benchmark = False


class BinaryFocalLossWithLogits(nn.Module):
    def __init__(self, alpha: float = 0.75, gamma: float = 2.0):
        super().__init__()
        self.alpha = alpha
        self.gamma = gamma

    def forward(self, logits: torch.Tensor, targets: torch.Tensor) -> torch.Tensor:
        bce = F.binary_cross_entropy_with_logits(logits, targets, reduction="none")
        probs = torch.sigmoid(logits)
        pt = targets * probs + (1.0 - targets) * (1.0 - probs)
        alpha_t = targets * self.alpha + (1.0 - targets) * (1.0 - self.alpha)
        return (alpha_t * ((1.0 - pt) ** self.gamma) * bce).mean()


def get_transforms(image_size: int, training: bool):
    ops = []
    if training:
        ops.extend([
            transforms.RandomHorizontalFlip(p=0.5),
            transforms.RandomVerticalFlip(p=0.5),
            transforms.RandomRotation(degrees=20),
            transforms.RandomAffine(degrees=0, translate=(0.03, 0.03), scale=(0.94, 1.06)),
            transforms.ColorJitter(brightness=0.15, contrast=0.15, saturation=0.10, hue=0.02),
        ])
    ops.extend([
        transforms.Resize((image_size, image_size)),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])
    return transforms.Compose(ops)


class ManifestGlaucomaDataset(Dataset):
    """Loads strictly from glaucoma_manifest.csv filtered to allowed role."""

    def __init__(
        self,
        manifest_df: pd.DataFrame,
        image_size: int = 288,
        training: bool = False,
        track: str = "a",
        exclude_mismatch_flag: bool = True,
        exclude_duplicate_flag: bool = True,
    ):
        df = manifest_df.copy()
        if exclude_mismatch_flag:
            if "conflict_quarantine" in df.columns:
                q_mask = df["conflict_quarantine"].astype(str).str.lower().isin({"true", "1"})
                df = df[~q_mask]
            elif "quality_flag" in df.columns:
                df = df[~df["quality_flag"].astype(str).str.contains("patient_G_mismatch_review", na=False)]
        if exclude_duplicate_flag:
            if "duplicate_exclude" in df.columns:
                d_mask = df["duplicate_exclude"].astype(str).str.lower().isin({"true", "1"})
                df = df[~d_mask]
            elif "quality_flag" in df.columns:
                df = df[~df["quality_flag"].astype(str).str.contains("verified_same_split_duplicate_excluded", na=False)]

        if track == "a":
            # Dedicated glaucoma model: train/val ONLY on explicitly labeled glaucoma 0/1 rows
            gl = pd.to_numeric(df["glaucoma_label"], errors="coerce")
            df = df[gl.notna()].copy()
        else:
            # Track B multitask: keep rows with either glaucoma OR DR label
            gl = pd.to_numeric(df["glaucoma_label"], errors="coerce")
            dr = pd.to_numeric(df["dr_grade"], errors="coerce")
            df = df[gl.notna() | dr.notna()].copy()

        self.df = df.reset_index(drop=True)
        self.image_size = image_size
        self.tf = get_transforms(image_size=image_size, training=training)

        self.gl_raw = pd.to_numeric(self.df["glaucoma_label"], errors="coerce")
        self.dr_raw = pd.to_numeric(self.df["dr_grade"], errors="coerce")
        self.gl_mask = self.gl_raw.notna().to_numpy(dtype=bool)
        self.dr_mask = self.dr_raw.notna().to_numpy(dtype=bool)
        self.gl_labels = self.gl_raw.fillna(-1.0).to_numpy(dtype=np.float32)
        self.dr_labels = self.dr_raw.fillna(-1).to_numpy(dtype=np.int64)

    def __len__(self):
        return len(self.df)

    def __getitem__(self, idx: int):
        row = self.df.iloc[idx]
        cached = str(row.get("cached_image_path", "") or "")
        raw_p = str(row["image_path"])
        if cached and cached != "nan" and Path(cached).is_file():
            with Image.open(cached) as im:
                rgb = im.convert("RGB")
        else:
            with Image.open(raw_p) as im:
                rgb = crop_fundus_square(im, target_size=self.image_size)
        return {
            "image": self.tf(rgb),
            "glaucoma_label": torch.tensor(float(self.gl_labels[idx]), dtype=torch.float32),
            "glaucoma_mask": torch.tensor(bool(self.gl_mask[idx]), dtype=torch.bool),
            "dr_label": torch.tensor(int(self.dr_labels[idx]), dtype=torch.long),
            "dr_mask": torch.tensor(bool(self.dr_mask[idx]), dtype=torch.bool),
        }


def compute_glaucoma_criterion(loss_mode: str, n_pos: int, n_neg: int, device: torch.device) -> nn.Module:
    if loss_mode == "focal":
        return BinaryFocalLossWithLogits(alpha=0.75, gamma=2.0)
    if loss_mode == "full_pos_weight":
        pw = float(max(1, n_neg) / max(1, n_pos))
        return nn.BCEWithLogitsLoss(pos_weight=torch.tensor([pw], device=device))
    # Default: sqrt_pos_weight
    pw = float(np.sqrt(max(1, n_neg) / max(1, n_pos)))
    return nn.BCEWithLogitsLoss(pos_weight=torch.tensor([pw], device=device))


def compute_selection_score(track: str, gl_pr_auc: float, gl_roc_auc: float, gl_f1: float, dr_macro_f1: Optional[float] = None) -> float:
    """Glaucoma-aware checkpoint selection (replaces DR-only Macro-F1)."""
    if track == "a":
        return float(0.50 * gl_pr_auc + 0.35 * gl_roc_auc + 0.15 * gl_f1)
    dr_f1 = dr_macro_f1 if dr_macro_f1 is not None else 0.0
    return float(0.40 * dr_f1 + 0.35 * gl_pr_auc + 0.25 * gl_roc_auc)


def run_smoke_test(args):
    """Verify CUDA GPU availability, FP16 AMP stability, gradient flow, and peak VRAM (< 4 GB)."""
    set_seed(args.seed)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    is_cuda = device.type == "cuda"

    manifest = pd.read_csv(args.manifest)
    train_df = manifest[manifest["role"] == "train"].copy()
    assert len(train_df) > 0, "No train rows found in manifest."

    ds = ManifestGlaucomaDataset(train_df.head(64), image_size=args.image_size, training=True, track=args.track)
    loader = DataLoader(ds, batch_size=args.batch_size, shuffle=False, num_workers=0, pin_memory=is_cuda)

    if args.track == "a":
        model = DedicatedGlaucomaModel(pretrained=False, dropout_rate=args.dropout, backbone_name=args.backbone).to(device)
    else:
        model = RetinalMultiTaskModel(pretrained=False, dropout_rate=args.dropout, backbone_name=args.backbone).to(device)

    gl_vals = pd.to_numeric(ds.df["glaucoma_label"], errors="coerce").dropna().astype(int)
    gl_criterion = compute_glaucoma_criterion(args.gl_loss, int((gl_vals == 1).sum()), int((gl_vals == 0).sum()), device)
    dr_criterion = nn.CrossEntropyLoss()
    optimizer = AdamW(model.parameters(), lr=args.head_lr, weight_decay=args.weight_decay)
    scaler = torch.amp.GradScaler("cuda", enabled=is_cuda)

    if is_cuda:
        torch.cuda.empty_cache()
        torch.cuda.reset_peak_memory_stats(device)

    model.train()
    step_times = []
    grad_norms = []
    for step, batch in enumerate(loader):
        if step >= 3:
            break
        t0 = time.perf_counter()
        imgs = batch["image"].to(device, non_blocking=is_cuda)
        optimizer.zero_grad(set_to_none=True)

        with torch.amp.autocast(device_type="cuda", enabled=is_cuda):
            out = model(imgs)
            gl_mask = batch["glaucoma_mask"].to(device)
            loss = out["glaucoma_logits"].sum() * 0.0
            if gl_mask.any():
                gl_labels = batch["glaucoma_label"].to(device)[gl_mask]
                gl_logits = out["glaucoma_logits"].squeeze(1)[gl_mask]
                loss = loss + gl_criterion(gl_logits, gl_labels)
            if args.track == "b":
                dr_mask = batch["dr_mask"].to(device)
                if dr_mask.any():
                    loss = loss + dr_criterion(out["dr_logits"][dr_mask], batch["dr_label"].to(device)[dr_mask])

        scaler.scale(loss).backward()
        scaler.unscale_(optimizer)

        # Verify gradients actually reached glaucoma_head!
        gl_grad_norm = float(torch.nn.utils.clip_grad_norm_(model.glaucoma_head.parameters(), max_norm=100.0).item())
        grad_norms.append(gl_grad_norm)

        scaler.step(optimizer)
        scaler.update()
        if is_cuda:
            torch.cuda.synchronize()
        step_times.append(time.perf_counter() - t0)

    peak_mb = float(torch.cuda.max_memory_allocated(device) / (1024 ** 2)) if is_cuda else None
    total_mb = float(torch.cuda.get_device_properties(0).total_memory / (1024 ** 2)) if is_cuda else None

    result = {
        "mode": "smoke_test",
        "track": args.track,
        "backbone": args.backbone,
        "image_size": args.image_size,
        "batch_size": args.batch_size,
        "grad_accum": args.grad_accum,
        "effective_batch_size": args.batch_size * args.grad_accum,
        "device": str(device),
        "device_name": torch.cuda.get_device_name(0) if is_cuda else "CPU",
        "amp_fp16_enabled": is_cuda,
        "steps_run": len(step_times),
        "avg_step_sec": round(float(np.mean(step_times)), 4),
        "glaucoma_head_grad_norms": [round(g, 5) for g in grad_norms],
        "glaucoma_head_received_gradients": all(g > 0 and np.isfinite(g) for g in grad_norms),
        "peak_vram_mb": round(peak_mb, 1) if peak_mb is not None else None,
        "total_vram_mb": round(total_mb, 1) if total_mb is not None else None,
        "vram_headroom_mb": round(total_mb - peak_mb, 1) if (peak_mb is not None and total_mb is not None) else None,
        "passed": all(g > 0 and np.isfinite(g) for g in grad_norms),
    }
    print(json.dumps(result, indent=2))
    if args.save_smoke_report:
        RUNS_DIR.mkdir(parents=True, exist_ok=True)
        out_p = RUNS_DIR / f"smoke_test_track_{args.track}_{args.image_size}_bs{args.batch_size}.json"
        out_p.write_text(json.dumps(result, indent=2), encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description="Phase 2 isolated glaucoma training & smoke-test harness.")
    parser.add_argument("--config", type=str, default=None, help="Optional JSON config path.")
    parser.add_argument("--manifest", type=str, default=str(EXP_ROOT / "datasets" / "manifests" / "glaucoma_manifest.csv"))
    parser.add_argument("--track", type=str, default="a", choices=["a", "b"])
    parser.add_argument("--backbone", type=str, default="efficientnet_b0", choices=["efficientnet_b0", "efficientnet_b2"])
    parser.add_argument("--image-size", type=int, default=288)
    parser.add_argument("--batch-size", type=int, default=8)
    parser.add_argument("--grad-accum", type=int, default=4)
    parser.add_argument("--dropout", type=float, default=0.40)
    parser.add_argument("--gl-loss", type=str, default="sqrt_pos_weight", choices=["sqrt_pos_weight", "full_pos_weight", "focal"])
    parser.add_argument("--head-lr", type=float, default=3e-4)
    parser.add_argument("--backbone-lr", type=float, default=1e-4)
    parser.add_argument("--weight-decay", type=float, default=1e-2)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--smoke-test", action="store_true", help="Run 3-step GPU smoke test only (no full training).")
    parser.add_argument("--save-smoke-report", action="store_true")
    args = parser.parse_args()

    if args.config:
        cfg = json.loads(Path(args.config).read_text(encoding="utf-8"))
        for k, v in cfg.items():
            if hasattr(args, k) and v is not None:
                setattr(args, k, v)

    if args.smoke_test:
        run_smoke_test(args)
        return

    raise SystemExit(
        "Phase 2 execution boundary: full training is intentionally blocked until dataset preparation, "
        "manifest review, config documentation, and GPU smoke tests are approved by the user."
    )


if __name__ == "__main__":
    main()
