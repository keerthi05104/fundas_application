"""
Validation-only probability calibration for binary glaucoma logits:
- Temperature Scaling (1-parameter T > 0 minimizing NLL)
- Platt Scaling (2-parameter logistic transform a * logit + b minimizing NLL)

Evaluates calibration strictly separately from classification metrics:
- Expected Calibration Error (ECE)
- Brier Score
- Negative Log-Likelihood (NLL)
- Reliability diagram bins
"""

from __future__ import annotations

import numpy as np
import torch
import torch.nn.functional as F


def sigmoid_np(logits: np.ndarray) -> np.ndarray:
    x = np.clip(np.asarray(logits, dtype=np.float64), -50.0, 50.0)
    return 1.0 / (1.0 + np.exp(-x))


def compute_calibration_metrics(
    y_true: np.ndarray,
    probs: np.ndarray,
    n_bins: int = 15,
) -> dict:
    """Compute ECE, Brier score, NLL, and reliability bins (separate from ROC/PR/Sens/Spec)."""
    y = np.asarray(y_true, dtype=np.float64)
    p = np.clip(np.asarray(probs, dtype=np.float64), 1e-7, 1.0 - 1e-7)

    brier = float(np.mean((p - y) ** 2))
    nll = float(-np.mean(y * np.log(p) + (1.0 - y) * np.log(1.0 - p)))

    edges = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    bins = []
    n = len(y)
    for i in range(n_bins):
        lo, hi = edges[i], edges[i + 1]
        if i == n_bins - 1:
            mask = (p >= lo) & (p <= hi)
        else:
            mask = (p >= lo) & (p < hi)
        count = int(mask.sum())
        if count > 0:
            avg_conf = float(p[mask].mean())
            avg_acc = float(y[mask].mean())
            ece += (count / n) * abs(avg_acc - avg_conf)
            bins.append({
                "bin_low": round(float(lo), 4),
                "bin_high": round(float(hi), 4),
                "count": count,
                "mean_predicted_prob": round(avg_conf, 5),
                "empirical_positive_rate": round(avg_acc, 5),
            })

    return {
        "n": int(n),
        "n_bins": n_bins,
        "ece": round(float(ece), 6),
        "brier_score": round(brier, 6),
        "nll": round(nll, 6),
        "reliability_bins": bins,
    }


def _assert_validation_split_only(split_name: str):
    if "test" in split_name.lower():
        raise ValueError(
            f"Refusing to fit calibration on split '{split_name}'. "
            "Calibration MUST be fit strictly on validation data only."
        )


def fit_temperature_scaling(
    val_logits: np.ndarray,
    val_labels: np.ndarray,
    split_name: str = "val",
) -> dict:
    """Fit single scalar temperature T > 0 on validation logits only."""
    _assert_validation_split_only(split_name)
    logits_t = torch.tensor(val_logits, dtype=torch.float64)
    labels_t = torch.tensor(val_labels, dtype=torch.float64)

    log_t = torch.nn.Parameter(torch.zeros(1, dtype=torch.float64))
    optimizer = torch.optim.LBFGS([log_t], lr=0.1, max_iter=100)

    def closure():
        optimizer.zero_grad()
        temp = torch.exp(log_t).clamp(min=1e-2, max=100.0)
        loss = F.binary_cross_entropy_with_logits(logits_t / temp, labels_t)
        loss.backward()
        return loss

    optimizer.step(closure)
    temperature = float(torch.exp(log_t).clamp(min=1e-2, max=100.0).item())
    return {"method": "temperature_scaling", "temperature": temperature}


def apply_temperature_scaling(logits: np.ndarray, params: dict) -> np.ndarray:
    return sigmoid_np(np.asarray(logits, dtype=np.float64) / float(params["temperature"]))


def fit_platt_scaling(
    val_logits: np.ndarray,
    val_labels: np.ndarray,
    split_name: str = "val",
) -> dict:
    """Fit 2-parameter Platt scaling (a * logit + b) on validation logits only."""
    _assert_validation_split_only(split_name)
    logits_t = torch.tensor(val_logits, dtype=torch.float64)
    labels_t = torch.tensor(val_labels, dtype=torch.float64)

    a = torch.nn.Parameter(torch.ones(1, dtype=torch.float64))
    b = torch.nn.Parameter(torch.zeros(1, dtype=torch.float64))
    optimizer = torch.optim.LBFGS([a, b], lr=0.1, max_iter=100)

    def closure():
        optimizer.zero_grad()
        scaled = a * logits_t + b
        loss = F.binary_cross_entropy_with_logits(scaled, labels_t)
        loss.backward()
        return loss

    optimizer.step(closure)
    return {"method": "platt_scaling", "a": float(a.item()), "b": float(b.item())}


def apply_platt_scaling(logits: np.ndarray, params: dict) -> np.ndarray:
    return sigmoid_np(float(params["a"]) * np.asarray(logits, dtype=np.float64) + float(params["b"]))
