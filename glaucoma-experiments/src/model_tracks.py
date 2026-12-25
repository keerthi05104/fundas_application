"""
Experimental model definitions for Phase 2 Glaucoma Improvement.
- Track A: Dedicated binary glaucoma classifier (isolated from DR model).
- Track B: Existing RetinalMultiTaskModel imported read-only from the training repo.
"""

from __future__ import annotations

import sys
from pathlib import Path

import torch
import torch.nn as nn
from torchvision.models import (
    EfficientNet_B0_Weights,
    EfficientNet_B2_Weights,
    efficientnet_b0,
    efficientnet_b2,
)

TRAINING_REPO_SRC = Path(
    r"C:\Users\Keerthi K\Documents\linkedin-project\testing\fundas\Retinal_Disease_Detection\src"
)
if str(TRAINING_REPO_SRC) not in sys.path:
    sys.path.insert(0, str(TRAINING_REPO_SRC))

from fundus_preprocess import crop_fundus_square  # noqa: E402,F401
from model import RetinalMultiTaskModel  # noqa: E402,F401


class DedicatedGlaucomaModel(nn.Module):
    """
    Track A: Standalone binary glaucoma screening model returning {"glaucoma_logits": (B, 1)}.
    Completely independent of the deployed DR classifier.
    """

    def __init__(
        self,
        pretrained: bool = True,
        dropout_rate: float = 0.40,
        backbone_name: str = "efficientnet_b0",
    ):
        super().__init__()
        self.backbone_name = backbone_name
        if backbone_name == "efficientnet_b0":
            weights = EfficientNet_B0_Weights.DEFAULT if pretrained else None
            base = efficientnet_b0(weights=weights)
            feature_size = 1280
        elif backbone_name == "efficientnet_b2":
            weights = EfficientNet_B2_Weights.DEFAULT if pretrained else None
            base = efficientnet_b2(weights=weights)
            feature_size = 1408
        else:
            raise ValueError(f"Unsupported backbone for Track A: {backbone_name}")

        self.backbone = base.features
        self.avgpool = base.avgpool
        self.shared_dropout = nn.Dropout(dropout_rate)
        self.glaucoma_head = nn.Sequential(
            nn.Linear(feature_size, 256),
            nn.ReLU(inplace=True),
            nn.Dropout(dropout_rate),
            nn.Linear(256, 1),
        )

    def forward(self, images: torch.Tensor) -> dict[str, torch.Tensor]:
        feat = self.backbone(images)
        feat = self.avgpool(feat)
        feat = torch.flatten(feat, start_dim=1)
        feat = self.shared_dropout(feat)
        return {"glaucoma_logits": self.glaucoma_head(feat)}
