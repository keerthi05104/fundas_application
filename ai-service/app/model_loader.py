"""
GitHub-backed model & checkpoint loader for RetinalMultiTaskModel.
Syncs repository files once into MODEL_CACHE_DIR (never per request) and loads
the trained .pth checkpoint when available.
"""

from __future__ import annotations

import hashlib
import importlib.util
import os
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Optional
from urllib.parse import urlparse

import requests
import torch


@dataclass
class LoadedModelState:
    ready: bool
    status: str
    error: Optional[str]
    git_repository: str
    git_ref: str
    commit_sha: Optional[str]
    backbone: str
    input_size: int
    dropout_rate: float
    checkpoint_path: Optional[str]
    checkpoint_filename: Optional[str]
    checkpoint_epoch: Optional[int]
    checkpoint_sha256: Optional[str]
    model: Optional[Any]
    device: Optional[Any]
    crop_fundus_square_fn: Optional[Any]


def _parse_github_owner_repo(repo_url: str) -> str:
    parsed = urlparse(repo_url)
    path = parsed.path.strip("/")
    if path.endswith(".git"):
        path = path[:-4]
    return path


def _github_headers(token: str) -> dict[str, str]:
    headers = {"Accept": "application/vnd.github.raw+json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def _sync_repo_files(cache_dir: Path, repo_url: str, git_ref: str, token: str) -> tuple[Path, Optional[str]]:
    owner_repo = _parse_github_owner_repo(repo_url)
    repo_cache = cache_dir / owner_repo.replace("/", "__") / git_ref
    src_dir = repo_cache / "src"
    src_dir.mkdir(parents=True, exist_ok=True)

    model_file = src_dir / "model.py"
    preprocess_file = src_dir / "fundus_preprocess.py"
    commit_sha: Optional[str] = None

    allow_sync = os.getenv("ALLOW_GITHUB_SYNC", "true").lower() == "true"
    if allow_sync and (not model_file.exists() or not preprocess_file.exists()):
        headers = _github_headers(token)
        # Resolve commit SHA for traceability
        commit_resp = requests.get(
            f"https://api.github.com/repos/{owner_repo}/commits/{git_ref}",
            headers={"Accept": "application/vnd.github+json", **({"Authorization": f"Bearer {token}"} if token else {})},
            timeout=15,
        )
        if commit_resp.ok:
            commit_sha = commit_resp.json().get("sha")

        for rel_path in ("src/model.py", "src/fundus_preprocess.py"):
            resp = requests.get(
                f"https://api.github.com/repos/{owner_repo}/contents/{rel_path}?ref={git_ref}",
                headers=headers,
                timeout=20,
            )
            resp.raise_for_status()
            target = repo_cache / rel_path
            target.write_bytes(resp.content)

    return repo_cache, commit_sha


def _import_module_from_path(name: str, file_path: Path):
    spec = importlib.util.spec_from_file_location(name, str(file_path))
    if spec is None or spec.loader is None:
        raise ImportError(f"Could not load module from {file_path}")
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def load_retinal_model() -> LoadedModelState:
    repo_url = os.getenv(
        "RETINAL_MODEL_GITHUB_REPOSITORY",
        "https://github.com/keerthi05104/Retinal-Disease-Detection-Model",
    )
    git_ref = os.getenv("RETINAL_MODEL_GITHUB_REF", "main")
    token = os.getenv("GITHUB_TOKEN", "")
    cache_dir = Path(os.getenv("MODEL_CACHE_DIR", "./model_cache")).resolve()
    cache_dir.mkdir(parents=True, exist_ok=True)

    ckpt_path_env = os.getenv("RETINAL_MODEL_CHECKPOINT_PATH", "").strip()
    ckpt_url_env = os.getenv("RETINAL_MODEL_CHECKPOINT_URL", "").strip()

    commit_sha: Optional[str] = None
    try:
        repo_cache, commit_sha = _sync_repo_files(cache_dir, repo_url, git_ref, token)
        model_mod = _import_module_from_path("cached_retinal_model", repo_cache / "src" / "model.py")
        prep_mod = _import_module_from_path(
            "cached_fundus_preprocess", repo_cache / "src" / "fundus_preprocess.py"
        )
    except Exception as exc:
        return LoadedModelState(
            ready=False,
            status="repo_sync_failed",
            error=f"Unable to sync or import model source from {repo_url}@{git_ref}: {exc}",
            git_repository=repo_url,
            git_ref=git_ref,
            commit_sha=commit_sha,
            backbone="efficientnet_b0",
            input_size=288,
            dropout_rate=0.30,
            checkpoint_path=None,
            checkpoint_filename=None,
            checkpoint_epoch=None,
            checkpoint_sha256=None,
            model=None,
            device=None,
            crop_fundus_square_fn=None,
        )

    resolved_ckpt: Optional[Path] = None
    if ckpt_path_env:
        candidate = Path(ckpt_path_env).expanduser().resolve()
        if candidate.is_file():
            resolved_ckpt = candidate
        else:
            return LoadedModelState(
                ready=False,
                status="checkpoint_missing",
                error=f"Configured RETINAL_MODEL_CHECKPOINT_PATH does not exist: {candidate}",
                git_repository=repo_url,
                git_ref=git_ref,
                commit_sha=commit_sha,
                backbone="efficientnet_b0",
                input_size=288,
                dropout_rate=0.30,
                checkpoint_path=str(candidate),
                checkpoint_filename=candidate.name,
                checkpoint_epoch=None,
                checkpoint_sha256=None,
                model=None,
                device=None,
                crop_fundus_square_fn=prep_mod.crop_fundus_square,
            )
    elif ckpt_url_env:
        cached_ckpt = cache_dir / "checkpoints" / Path(urlparse(ckpt_url_env).path).name
        cached_ckpt.parent.mkdir(parents=True, exist_ok=True)
        if not cached_ckpt.exists():
            headers = {"Authorization": f"Bearer {token}"} if token else {}
            resp = requests.get(ckpt_url_env, headers=headers, stream=True, timeout=120)
            resp.raise_for_status()
            with cached_ckpt.open("wb") as f:
                for chunk in resp.iter_content(chunk_size=1048576):
                    if chunk:
                        f.write(chunk)
        resolved_ckpt = cached_ckpt

    if resolved_ckpt is None:
        return LoadedModelState(
            ready=False,
            status="awaiting_checkpoint",
            error=(
                "Repository code synced, but no trained .pth checkpoint is configured. "
                "Set RETINAL_MODEL_CHECKPOINT_PATH or RETINAL_MODEL_CHECKPOINT_URL in ai-service/.env."
            ),
            git_repository=repo_url,
            git_ref=git_ref,
            commit_sha=commit_sha,
            backbone="efficientnet_b0",
            input_size=288,
            dropout_rate=0.30,
            checkpoint_path=None,
            checkpoint_filename=None,
            checkpoint_epoch=None,
            checkpoint_sha256=None,
            model=None,
            device=None,
            crop_fundus_square_fn=prep_mod.crop_fundus_square,
        )

    try:
        ckpt = torch.load(resolved_ckpt, map_location="cpu", weights_only=True)
        backbone_name = ckpt.get("backbone_name", "efficientnet_b0")
        image_size = int(ckpt.get("image_size", 288))
        dropout_rate = float(ckpt.get("dropout_rate", 0.30))
        epoch = ckpt.get("epoch")

        device = model_mod.get_compute_device()
        model = model_mod.RetinalMultiTaskModel(
            pretrained=False,
            dropout_rate=dropout_rate,
            backbone_name=backbone_name,
        ).to(device)
        model.load_state_dict(ckpt["model_state_dict"])
        model.eval()

        return LoadedModelState(
            ready=True,
            status="ready",
            error=None,
            git_repository=repo_url,
            git_ref=git_ref,
            commit_sha=commit_sha,
            backbone=backbone_name,
            input_size=image_size,
            dropout_rate=dropout_rate,
            checkpoint_path=str(resolved_ckpt),
            checkpoint_filename=resolved_ckpt.name,
            checkpoint_epoch=int(epoch) if epoch is not None else None,
            checkpoint_sha256=_sha256_file(resolved_ckpt),
            model=model,
            device=device,
            crop_fundus_square_fn=prep_mod.crop_fundus_square,
        )
    except Exception as exc:
        return LoadedModelState(
            ready=False,
            status="checkpoint_load_failed",
            error=f"Failed to load PyTorch checkpoint {resolved_ckpt}: {exc}",
            git_repository=repo_url,
            git_ref=git_ref,
            commit_sha=commit_sha,
            backbone="efficientnet_b0",
            input_size=288,
            dropout_rate=0.30,
            checkpoint_path=str(resolved_ckpt),
            checkpoint_filename=resolved_ckpt.name,
            checkpoint_epoch=None,
            checkpoint_sha256=None,
            model=None,
            device=None,
            crop_fundus_square_fn=prep_mod.crop_fundus_square,
        )
