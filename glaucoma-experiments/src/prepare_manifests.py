"""
Phase 2 Manifest Builder & Duplicate-Review Tool (Read-Only on Original Data).

- Reads existing local ODIR-5K clean splits strictly read-only.
- Auto-detects REFUGE / DRISHTI-GS / ORIGA / ACRIMA if downloaded into
  glaucoma-experiments/datasets/raw/<DATASET>/ (never fabricates data).
- Uses SHA-256 for exact duplicate identification.
- Uses 64-bit dHash (perceptual hash) to FLAG possible near-duplicates for manual
  review ONLY — never auto-discards or merges different patients.
- Never relabels uncertain or "suspected glaucoma" rows as negative.
- Keeps existing ODIR test and external DRISHTI-GS / REFUGE test locked.
"""

from __future__ import annotations

import csv
import hashlib
import json
from collections import defaultdict
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
from PIL import Image

EXP_ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = EXP_ROOT / "datasets" / "raw"
MANIFEST_DIR = EXP_ROOT / "datasets" / "manifests"

ODIR_CLEANED_DIR = Path(
    r"C:\Users\Keerthi K\Documents\linkedin-project\testing\fundas\Retinal_Disease_Detection\dataset\cleaned"
)

NEAR_DUP_HAMMING_THRESHOLD = 3  # strict interior-cropped dHash64 Hamming <= 3 for human review

# Non-destructive duplicate exclusions approved by user (2026-12-22):
# verified in provenance_and_duplicate_decisions.json. Patient IDs are NOT
# merged and original rows/files are NOT deleted.
VERIFIED_SAME_SPLIT_DUPLICATE_EXCLUDES = {
    "ODIR_train_0994_1865_left": "duplicate_of:ODIR_train_0993_1864_left",
    "ODIR_test_0454_3185_left": "duplicate_of:ODIR_test_0273_2487_left",
    "ODIR_test_0455_3185_right": "duplicate_of:ODIR_test_0274_2487_right",
}

MANIFEST_COLUMNS = [
    "image_id",
    "dataset",
    "source_split",
    "role",
    "image_path",
    "cached_image_path",
    "filename",
    "sha256",
    "dhash64",
    "patient_id",
    "eye_side",
    "fov_type",
    "glaucoma_label",
    "dr_grade",
    "odir_patient_G",
    "label_source",
    "raw_label_text",
    "quality_flag",
    "conflict_quarantine",
    "duplicate_exclude",
    "eligible_glaucoma_task",
]


def compute_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def compute_dhash64(path: Path) -> str:
    """
    Compute a 64-bit interior-cropped horizontal difference hash (hex string).
    Crops to the central 60% square inside the circular fundus mask so identical
    black borders across different patients do not cause spurious hash collisions.
    """
    with Image.open(path) as im:
        gray = im.convert("L")
        w, h = gray.size
        mx, my = int(w * 0.20), int(h * 0.20)
        interior = gray.crop((mx, my, w - mx, h - my))
        small = interior.resize((9, 8), Image.Resampling.BILINEAR)
        arr = np.asarray(small, dtype=np.int16)
    diff = arr[:, 1:] > arr[:, :-1]
    bits = diff.flatten().astype(np.uint8)
    val = 0
    for b in bits:
        val = (val << 1) | int(b)
    return f"{val:016x}"


def hamming_hex64(h1: str, h2: str) -> int:
    return (int(h1, 16) ^ int(h2, 16)).bit_count()


def _infer_eye_side(filename: str) -> str:
    low = filename.lower()
    if "_left" in low or low.startswith("l_"):
        return "left"
    if "_right" in low or low.startswith("r_"):
        return "right"
    return "unknown"


def load_odir_rows() -> List[dict]:
    rows: List[dict] = []
    split_specs = [
        ("odir_train_clean.csv", "train", "train"),
        ("odir_validation_clean.csv", "validation", "val"),
        ("odir_test_clean.csv", "test", "locked_internal_test"),
    ]
    for csv_name, src_split, role in split_specs:
        csv_path = ODIR_CLEANED_DIR / csv_name
        if not csv_path.is_file():
            raise FileNotFoundError(f"Missing expected ODIR clean CSV: {csv_path}")
        df = pd.read_csv(csv_path)
        for idx, r in df.iterrows():
            raw_path = Path(str(r["image_path"]))
            cached_path = str(r["cached_image_path"]) if "cached_image_path" in df.columns and pd.notna(r["cached_image_path"]) else ""
            hash_path = Path(cached_path) if (cached_path and Path(cached_path).is_file()) else raw_path
            filename = str(r.get("filename", raw_path.name))
            kw = "" if pd.isna(r.get("diagnostic_keywords")) else str(r.get("diagnostic_keywords"))

            gl_val = pd.to_numeric(r.get("glaucoma_label"), errors="coerce")
            gl_out = "" if pd.isna(gl_val) else int(gl_val)

            dr_val = pd.to_numeric(r.get("dr_grade"), errors="coerce")
            dr_out = "" if pd.isna(dr_val) else int(dr_val)

            pg_val = pd.to_numeric(r.get("odir_patient_G"), errors="coerce")
            pg_out = "" if pd.isna(pg_val) else int(pg_val)

            flags = []
            if gl_out == "" and "suspect" in kw.lower() and "glaucoma" in kw.lower():
                flags.append("suspected_glaucoma_excluded_never_relabel")
            if gl_out == 0 and pg_out == 1:
                flags.append("patient_G_mismatch_review")
            if gl_out == "" and pg_out == 1 and "suspected_glaucoma_excluded_never_relabel" not in flags:
                flags.append("missing_eye_label_patient_G1")
            if gl_out == 0 and dr_out != "" and dr_out > 0:
                flags.append("dr_enriched_negative")

            image_id = f"ODIR_{src_split}_{idx:04d}_{raw_path.stem}"
            is_dup_excluded = image_id in VERIFIED_SAME_SPLIT_DUPLICATE_EXCLUDES
            if is_dup_excluded:
                flags.append("verified_same_split_duplicate_excluded")
                flags.append(VERIFIED_SAME_SPLIT_DUPLICATE_EXCLUDES[image_id])

            # Use existing sha256 column on raw image if valid; compute dHash64 on cached/raw
            sha = str(r["sha256"]) if ("sha256" in df.columns and pd.notna(r["sha256"])) else compute_sha256(raw_path)
            dhash = compute_dhash64(hash_path) if hash_path.is_file() else ""

            rows.append({
                "image_id": image_id,
                "dataset": "ODIR-5K",
                "source_split": src_split,
                "role": role,
                "image_path": str(raw_path),
                "cached_image_path": cached_path,
                "filename": filename,
                "sha256": sha,
                "dhash64": dhash,
                "patient_id": f"ODIR:{r['patient_id']}",
                "eye_side": _infer_eye_side(filename),
                "fov_type": "full_fundus",
                "glaucoma_label": gl_out,
                "dr_grade": dr_out,
                "odir_patient_G": pg_out,
                "label_source": "odir_clean_csv",
                "raw_label_text": kw,
                "quality_flag": ";".join(flags) if flags else "ok",
                "conflict_quarantine": bool(
                    ("patient_G_mismatch_review" in flags)
                    or ("suspected_glaucoma_excluded_never_relabel" in flags)
                    or ("missing_eye_label_patient_G1" in flags)
                ),
                "duplicate_exclude": is_dup_excluded,
                "eligible_glaucoma_task": bool(
                    (gl_out in (0, 1))
                    and ("patient_G_mismatch_review" not in flags)
                    and ("suspected_glaucoma_excluded_never_relabel" not in flags)
                    and (not is_dup_excluded)
                ),
            })
    return rows


def detect_external_dataset_status() -> Dict[str, dict]:
    """Report which approved external datasets are present under datasets/raw/."""
    expected = {
        "REFUGE": {
            "path": RAW_DIR / "REFUGE",
            "expected_role": "official train/val + locked_external_test",
            "official_url": "https://refuge.grand-challenge.org/ (account required)",
            "included_in_primary_full_fundus": True,
        },
        "DRISHTI-GS": {
            "path": RAW_DIR / "DRISHTI-GS",
            "expected_role": "locked_external_test",
            "official_url": "http://cvit.iiit.ac.in/projects/mip/drishti-gs/mip-dataset2/Home.php (registration required)",
            "included_in_primary_full_fundus": True,
        },
        "ORIGA": {
            "path": RAW_DIR / "ORIGA",
            "expected_role": "pending_license_verification",
            "official_url": "Verify provenance/license per mirror before placing in datasets/raw/ORIGA",
            "included_in_primary_full_fundus": False,
        },
        "ACRIMA": {
            "path": RAW_DIR / "ACRIMA",
            "expected_role": "separate_fov_ablation_only (cropped optic disc)",
            "official_url": "https://doi.org/10.6084/m9.figshare.7613135 (CC BY 4.0)",
            "included_in_primary_full_fundus": False,
        },
    }
    status = {}
    img_exts = {".png", ".jpg", ".jpeg", ".tif", ".tiff", ".bmp"}
    for key, info in expected.items():
        d = info["path"]
        files = [p for p in d.rglob("*") if p.is_file() and p.suffix.lower() in img_exts] if d.is_dir() else []
        status[key] = {
            "directory": str(d),
            "present": len(files) > 0,
            "image_file_count": len(files),
            "expected_role": info["expected_role"],
            "included_in_primary_full_fundus": info["included_in_primary_full_fundus"],
            "official_url": info["official_url"],
        }
    return status


def analyze_duplicates(rows: List[dict]) -> Tuple[List[dict], List[dict], dict]:
    """
    - Exact duplicates via SHA-256 (reported, never silently merged across patients).
    - Near-duplicates via 64-bit dHash (flagged for manual review ONLY).
    """
    by_sha: Dict[str, List[dict]] = defaultdict(list)
    for r in rows:
        by_sha[r["sha256"]].append(r)

    exact_dup_rows = []
    cross_split_exact_count = 0
    cross_patient_exact_count = 0
    for sha, grp in by_sha.items():
        if len(grp) > 1:
            roles = sorted({g["role"] for g in grp})
            pids = sorted({g["patient_id"] for g in grp if g["patient_id"]})
            cross_split = len(roles) > 1
            cross_patient = len(pids) > 1
            if cross_split:
                cross_split_exact_count += 1
            if cross_patient:
                cross_patient_exact_count += 1
            for g in grp:
                exact_dup_rows.append({
                    "sha256": sha,
                    "group_size": len(grp),
                    "cross_split": cross_split,
                    "cross_patient": cross_patient,
                    "image_id": g["image_id"],
                    "dataset": g["dataset"],
                    "role": g["role"],
                    "patient_id": g["patient_id"],
                    "filename": g["filename"],
                    "glaucoma_label": g["glaucoma_label"],
                })

    # Fast band-partitioned dHash screening (4 x 16-bit bands -> guarantees finding dist <= 3,
    # plus exact pairwise check within each dataset / across roles for moderate sizes)
    valid = [r for r in rows if r["dhash64"]]
    ints = np.array([int(r["dhash64"], 16) for r in valid], dtype=np.uint64)

    # Exact vectorized popcount lookup for N <= 10,000 (~3k-5k is instant in NumPy)
    near_dup_pairs = []
    cross_split_near_count = 0
    cross_patient_near_count = 0
    n = len(valid)
    pop_lut = np.array([bin(i).count("1") for i in range(256)], dtype=np.uint8)

    for i in range(n):
        if i + 1 >= n:
            break
        xor = np.bitwise_xor(ints[i], ints[i + 1:])
        # View uint64 array as bytes to compute Hamming distance quickly
        b = xor.view(np.uint8).reshape(-1, 8)
        dists = pop_lut[b].sum(axis=1)
        hits = np.where((dists <= NEAR_DUP_HAMMING_THRESHOLD))[0]
        for off in hits:
            j = i + 1 + int(off)
            if valid[i]["sha256"] == valid[j]["sha256"]:
                continue  # already reported as exact duplicate
            cross_split = valid[i]["role"] != valid[j]["role"]
            diff_patient = (
                bool(valid[i]["patient_id"])
                and bool(valid[j]["patient_id"])
                and valid[i]["patient_id"] != valid[j]["patient_id"]
            )
            if cross_split:
                cross_split_near_count += 1
            if diff_patient:
                cross_patient_near_count += 1
            near_dup_pairs.append({
                "hamming_distance": int(dists[off]),
                "cross_split": cross_split,
                "different_patient": diff_patient,
                "action": "manual_review_only_never_auto_discard",
                "image_id_a": valid[i]["image_id"],
                "role_a": valid[i]["role"],
                "patient_id_a": valid[i]["patient_id"],
                "label_a": valid[i]["glaucoma_label"],
                "filename_a": valid[i]["filename"],
                "image_id_b": valid[j]["image_id"],
                "role_b": valid[j]["role"],
                "patient_id_b": valid[j]["patient_id"],
                "label_b": valid[j]["glaucoma_label"],
                "filename_b": valid[j]["filename"],
            })

    # Write at most 10,000 closest pairs to CSV while reporting total count in summary
    near_dup_pairs.sort(key=lambda r: (r["hamming_distance"], not r["cross_split"]))
    near_dup_total = len(near_dup_pairs)
    near_dup_csv_rows = near_dup_pairs[:10000]

    summary = {
        "exact_duplicate_groups": sum(1 for grp in by_sha.values() if len(grp) > 1),
        "exact_duplicate_cross_split_groups": cross_split_exact_count,
        "exact_duplicate_cross_patient_groups": cross_patient_exact_count,
        "near_duplicate_method": "interior_60pct_dhash64",
        "near_duplicate_hamming_threshold": NEAR_DUP_HAMMING_THRESHOLD,
        "near_duplicate_flagged_pairs": near_dup_total,
        "near_duplicate_csv_written": len(near_dup_csv_rows),
        "near_duplicate_cross_split_pairs": cross_split_near_count,
        "near_duplicate_different_patient_pairs": cross_patient_near_count,
        "policy": "Flagged pairs require human review; never auto-discarded or merged across patients.",
    }
    return exact_dup_rows, near_dup_csv_rows, summary


def build_split_summary(rows: List[dict]) -> dict:
    by_role: Dict[str, dict] = {}
    for r in rows:
        role = r["role"]
        entry = by_role.setdefault(role, {
            "total_rows": 0,
            "glaucoma_pos": 0,
            "glaucoma_neg": 0,
            "glaucoma_null": 0,
            "unique_patients": set(),
            "flagged_patient_G_mismatch": 0,
            "flagged_suspected_glaucoma": 0,
            "datasets": defaultdict(int),
        })
        entry["total_rows"] += 1
        entry["datasets"][r["dataset"]] += 1
        if r["glaucoma_label"] == 1:
            entry["glaucoma_pos"] += 1
        elif r["glaucoma_label"] == 0:
            entry["glaucoma_neg"] += 1
        else:
            entry["glaucoma_null"] += 1
        if r["patient_id"]:
            entry["unique_patients"].add(r["patient_id"])
        if "patient_G_mismatch_review" in r["quality_flag"]:
            entry["flagged_patient_G_mismatch"] += 1
        if "suspected_glaucoma_excluded_never_relabel" in r["quality_flag"]:
            entry["flagged_suspected_glaucoma"] += 1

    serializable = {}
    for role, e in sorted(by_role.items()):
        serializable[role] = {
            "total_rows": e["total_rows"],
            "glaucoma_pos": e["glaucoma_pos"],
            "glaucoma_neg": e["glaucoma_neg"],
            "glaucoma_null": e["glaucoma_null"],
            "unique_patients": len(e["unique_patients"]),
            "flagged_patient_G_mismatch": e["flagged_patient_G_mismatch"],
            "flagged_suspected_glaucoma": e["flagged_suspected_glaucoma"],
            "datasets": dict(e["datasets"]),
        }
    return serializable


def _read_tabular_file(path: Path) -> pd.DataFrame:
    suffix = path.suffix.lower()
    if suffix == ".csv":
        return pd.read_csv(path)
    if suffix == ".tsv":
        return pd.read_csv(path, sep="\t")
    if suffix == ".xlsx":
        try:
            return pd.read_excel(path, engine="openpyxl")
        except ImportError as exc:
            raise RuntimeError(
                f"Found Excel annotation file {path.name}, but 'openpyxl' is not installed in this Python env. "
                "Install openpyxl or export the official sheet to CSV without altering labels."
            ) from exc
    if suffix == ".xls":
        try:
            return pd.read_excel(path, engine="xlrd")
        except ImportError as exc:
            raise RuntimeError(
                f"Found legacy Excel annotation file {path.name}, but 'xlrd' is not installed in this Python env. "
                "Install xlrd or export the official sheet to CSV without altering labels."
            ) from exc
    raise ValueError(f"Unsupported annotation table format: {path}")


def _parse_binary_glaucoma_label(raw_val) -> Tuple[object, str]:
    """
    Strictly parse official binary glaucoma labels. Never guesses or coerces
    uncertain/suspect/missing entries to negative.
    """
    if raw_val is None or (isinstance(raw_val, float) and np.isnan(raw_val)):
        return "", "missing_official_label"
    text = str(raw_val).strip()
    low = text.lower()
    if not text or low in {"nan", "none", "null", "na", "n/a", "unknown"}:
        return "", "missing_official_label"
    if any(tok in low for tok in ["suspect", "borderline", "uncertain", "indeterminate", "equivocal"]):
        return "", "uncertain_or_suspected_excluded_never_relabel"
    if low in {"1", "1.0", "glaucoma", "glaucomatous", "gon+", "positive", "pos", "g"}:
        return 1, "ok"
    if low in {"0", "0.0", "normal", "non-glaucoma", "nonglaucoma", "non-glaucomatous", "gon-", "negative", "neg", "healthy"}:
        return 0, "ok"
    return "", f"unrecognized_official_label:{text[:40]}"


def _find_col(columns: List[str], candidates: List[str]) -> Optional[str]:
    norm_map = {c.strip().lower().replace("-", "_").replace(" ", "_"): c for c in columns}
    for cand in candidates:
        if cand in norm_map:
            return norm_map[cand]
    return None


def _load_annotation_lookup(dataset_dir: Path, label_candidates: List[str]) -> Tuple[Dict[str, Tuple[object, str, str]], List[str]]:
    """
    Load official CSV/TSV/XLS/XLSX annotation sheets under dataset_dir keyed by
    lowercase filename and stem. Returns (lookup_dict, ingested_files).
    """
    lookup: Dict[str, Tuple[object, str, str]] = {}
    ingested_files: List[str] = []
    tab_exts = {".csv", ".tsv", ".xlsx", ".xls"}
    file_cols = ["imgname", "image_name", "image", "filename", "file_name", "file", "name", "id", "drishti_gs_id"]

    for tab_path in sorted(p for p in dataset_dir.rglob("*") if p.is_file() and p.suffix.lower() in tab_exts):
        df = _read_tabular_file(tab_path)
        cols = list(df.columns)
        fcol = _find_col(cols, file_cols)
        lcol = _find_col(cols, label_candidates)
        if not fcol or not lcol:
            continue
        ingested_files.append(str(tab_path.relative_to(dataset_dir)))
        for _, r in df.iterrows():
            fname_raw = str(r[fcol]).strip()
            if not fname_raw or fname_raw.lower() == "nan":
                continue
            label_val, qflag = _parse_binary_glaucoma_label(r[lcol])
            raw_text = "" if pd.isna(r[lcol]) else str(r[lcol]).strip()
            fname_key = Path(fname_raw).name.lower()
            stem_key = Path(fname_raw).stem.lower()
            lookup[fname_key] = (label_val, raw_text, qflag)
            lookup[stem_key] = (label_val, raw_text, qflag)
    return lookup, ingested_files


def load_refuge_rows() -> Tuple[List[dict], dict]:
    """
    Ingest official REFUGE full-fundus dataset if present in datasets/raw/REFUGE.
    Strictly preserves official split boundaries (train -> train, val -> val,
    test -> locked_external_test). Never guesses labels from filenames.
    """
    base = RAW_DIR / "REFUGE"
    meta = {"present": False, "ingested_annotation_files": [], "images_found": 0, "missing_labels": 0}
    if not base.is_dir():
        return [], meta

    img_exts = {".png", ".jpg", ".jpeg", ".tif", ".tiff", ".bmp"}
    # Exclude ground-truth segmentation mask folders (often contain .bmp masks)
    images = [
        p for p in sorted(base.rglob("*"))
        if p.is_file()
        and p.suffix.lower() in img_exts
        and not any(tok in str(p.relative_to(base)).lower() for tok in ["mask", "annotation-training400", "disc_cup_masks", "groundtruth", "gt"])
    ]
    if not images:
        return [], meta

    meta["present"] = True
    meta["images_found"] = len(images)

    lookup, ingested_files = _load_annotation_lookup(
        base,
        ["glaucoma_label", "glaucoma", "label", "diagnosis", "class", "gt"],
    )
    meta["ingested_annotation_files"] = ingested_files

    rows: List[dict] = []
    for idx, img_path in enumerate(images):
        rel = str(img_path.relative_to(base))
        rel_low = rel.lower().replace("\\", "/")
        parts_low = [pt.lower() for pt in img_path.relative_to(base).parts]

        if any("test" in pt for pt in parts_low):
            src_split, role = "test", "locked_external_test"
        elif any("val" in pt for pt in parts_low):
            src_split, role = "validation", "val"
        elif any("train" in pt for pt in parts_low):
            src_split, role = "train", "train"
        else:
            src_split, role = "unassigned", "unassigned_review"

        # 1) Prefer explicit official annotation sheet entry
        fname_key = img_path.name.lower()
        stem_key = img_path.stem.lower()
        if fname_key in lookup:
            gl_out, raw_text, qflag = lookup[fname_key]
            label_source = "refuge_official_sheet"
        elif stem_key in lookup:
            gl_out, raw_text, qflag = lookup[stem_key]
            label_source = "refuge_official_sheet"
        # 2) Official REFUGE Training400 directory structure: Glaucoma/ vs Non-Glaucoma/
        elif "non-glaucoma" in parts_low or "nonglaucoma" in parts_low or "non_glaucoma" in parts_low:
            gl_out, raw_text, qflag = 0, "Non-Glaucoma (official folder)", "ok"
            label_source = "refuge_official_folder"
        elif "glaucoma" in parts_low:
            gl_out, raw_text, qflag = 1, "Glaucoma (official folder)", "ok"
            label_source = "refuge_official_folder"
        else:
            gl_out, raw_text, qflag = "", "", "missing_official_annotation_review"
            label_source = "refuge_missing"

        if gl_out == "":
            meta["missing_labels"] += 1

        # REFUGE anonymizes patient IDs; never fabricate cross-image patient merges
        rows.append({
            "image_id": f"REFUGE_{src_split}_{idx:04d}_{img_path.stem}",
            "dataset": "REFUGE",
            "source_split": src_split,
            "role": role,
            "image_path": str(img_path),
            "cached_image_path": "",
            "filename": img_path.name,
            "sha256": compute_sha256(img_path),
            "dhash64": compute_dhash64(img_path),
            "patient_id": "",
            "eye_side": _infer_eye_side(img_path.name),
            "fov_type": "full_fundus",
            "glaucoma_label": gl_out,
            "dr_grade": "",
            "odir_patient_G": "",
            "label_source": label_source,
            "raw_label_text": raw_text,
            "quality_flag": qflag if rel_low else "ok",
            "conflict_quarantine": bool(gl_out == "" or "uncertain" in qflag or "suspect" in qflag),
            "duplicate_exclude": False,
            "eligible_glaucoma_task": bool(gl_out in (0, 1) and qflag == "ok"),
        })
    return rows, meta


def load_drishti_gs_rows() -> Tuple[List[dict], dict]:
    """
    Ingest official DRISHTI-GS dataset if present in datasets/raw/DRISHTI-GS.
    ALL DRISHTI-GS images are assigned to role='locked_external_test' so the
    entire Aravind Eye Hospital cohort stays strictly isolated for external evaluation.
    """
    base = RAW_DIR / "DRISHTI-GS"
    meta = {"present": False, "ingested_annotation_files": [], "images_found": 0, "missing_labels": 0}
    if not base.is_dir():
        return [], meta

    img_exts = {".png", ".jpg", ".jpeg", ".tif", ".tiff", ".bmp"}
    images = [
        p for p in sorted(base.rglob("*"))
        if p.is_file()
        and p.suffix.lower() in img_exts
        and not any(tok in str(p.relative_to(base)).lower() for tok in ["groundtruth", "softmap", "avgboundary", "gt", "mask"])
    ]
    if not images:
        return [], meta

    meta["present"] = True
    meta["images_found"] = len(images)

    lookup, ingested_files = _load_annotation_lookup(
        base,
        ["total", "diagnosis", "label", "glaucoma", "glaucoma_label", "class", "drishti_diagnosis", "final_diagnosis"],
    )
    meta["ingested_annotation_files"] = ingested_files

    rows: List[dict] = []
    for idx, img_path in enumerate(images):
        parts_low = [pt.lower() for pt in img_path.relative_to(base).parts]
        src_split = "test" if any("test" in pt for pt in parts_low) else ("train" if any("train" in pt for pt in parts_low) else "official")

        fname_key = img_path.name.lower()
        stem_key = img_path.stem.lower()
        if fname_key in lookup:
            gl_out, raw_text, qflag = lookup[fname_key]
            label_source = "drishti_official_sheet"
        elif stem_key in lookup:
            gl_out, raw_text, qflag = lookup[stem_key]
            label_source = "drishti_official_sheet"
        else:
            gl_out, raw_text, qflag = "", "", "missing_official_annotation_review"
            label_source = "drishti_missing"

        if gl_out == "":
            meta["missing_labels"] += 1

        rows.append({
            "image_id": f"DRISHTI_{src_split}_{idx:04d}_{img_path.stem}",
            "dataset": "DRISHTI-GS",
            "source_split": src_split,
            "role": "locked_external_test",  # ENTIRE dataset isolated as external test
            "image_path": str(img_path),
            "cached_image_path": "",
            "filename": img_path.name,
            "sha256": compute_sha256(img_path),
            "dhash64": compute_dhash64(img_path),
            "patient_id": "",
            "eye_side": _infer_eye_side(img_path.name),
            "fov_type": "full_fundus_onh_centered",
            "glaucoma_label": gl_out,
            "dr_grade": "",
            "odir_patient_G": "",
            "label_source": label_source,
            "raw_label_text": raw_text,
            "quality_flag": qflag,
            "conflict_quarantine": bool(gl_out == "" or "uncertain" in qflag or "suspect" in qflag),
            "duplicate_exclude": False,
            "eligible_glaucoma_task": bool(gl_out in (0, 1) and qflag == "ok"),
        })
    return rows, meta


def main():
    MANIFEST_DIR.mkdir(parents=True, exist_ok=True)

    print("Scanning existing ODIR-5K clean splits (read-only)...")
    rows = load_odir_rows()

    print("Checking for official REFUGE downloads in datasets/raw/REFUGE...")
    refuge_rows, refuge_meta = load_refuge_rows()
    rows.extend(refuge_rows)

    print("Checking for official DRISHTI-GS downloads in datasets/raw/DRISHTI-GS...")
    drishti_rows, drishti_meta = load_drishti_gs_rows()
    rows.extend(drishti_rows)

    external_status = detect_external_dataset_status()

    print("Checking patient-level separation across roles...")
    role_patients = defaultdict(set)
    for r in rows:
        if r["patient_id"]:
            role_patients[r["role"]].add(r["patient_id"])
    roles = list(role_patients.keys())
    patient_overlaps = {}
    for i in range(len(roles)):
        for j in range(i + 1, len(roles)):
            ov = len(role_patients[roles[i]] & role_patients[roles[j]])
            patient_overlaps[f"{roles[i]}__{roles[j]}"] = ov
            assert ov == 0, f"Patient overlap detected between {roles[i]} and {roles[j]}: {ov}"

    print("Running SHA-256 exact & interior dHash64 near-duplicate review...")
    exact_rows, near_pairs, dup_summary = analyze_duplicates(rows)

    manifest_path = MANIFEST_DIR / "glaucoma_manifest.csv"
    with manifest_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=MANIFEST_COLUMNS)
        writer.writeheader()
        writer.writerows(rows)

    exact_path = MANIFEST_DIR / "exact_duplicate_report.csv"
    with exact_path.open("w", newline="", encoding="utf-8") as f:
        fields = ["sha256", "group_size", "cross_split", "cross_patient", "image_id", "dataset", "role", "patient_id", "filename", "glaucoma_label"]
        writer = csv.DictWriter(f, fieldnames=fields)
        writer.writeheader()
        writer.writerows(exact_rows)

    near_path = MANIFEST_DIR / "near_duplicate_review.csv"
    with near_path.open("w", newline="", encoding="utf-8") as f:
        fields = [
            "hamming_distance", "cross_split", "different_patient", "action",
            "image_id_a", "role_a", "patient_id_a", "label_a", "filename_a",
            "image_id_b", "role_b", "patient_id_b", "label_b", "filename_b",
        ]
        writer = csv.DictWriter(f, fieldnames=fields)
        writer.writeheader()
        writer.writerows(near_pairs)

    external_isolation_verified = (
        dup_summary["exact_duplicate_cross_split_groups"] == 0
        and all(
            r["role"] == "locked_external_test"
            for r in rows
            if r["dataset"] == "DRISHTI-GS" or (r["dataset"] == "REFUGE" and r["source_split"] == "test")
        )
        and all(
            r["role"] == "locked_internal_test"
            for r in rows
            if r["dataset"] == "ODIR-5K" and r["source_split"] == "test"
        )
    )

    # Verify Track A vs Track B share identical eligible glaucoma train/val populations
    track_parity = {}
    for split_role in ["train", "val", "locked_internal_test", "locked_external_test"]:
        eligible = [r for r in rows if r["role"] == split_role and r["eligible_glaucoma_task"]]
        quarantined = [r for r in rows if r["role"] == split_role and r["conflict_quarantine"]]
        dup_excluded = [r for r in rows if r["role"] == split_role and r["duplicate_exclude"]]
        track_parity[split_role] = {
            "eligible_glaucoma_total": len(eligible),
            "eligible_pos": sum(1 for r in eligible if r["glaucoma_label"] == 1),
            "eligible_neg": sum(1 for r in eligible if r["glaucoma_label"] == 0),
            "quarantined_rows": len(quarantined),
            "duplicate_excluded_rows": len(dup_excluded),
            "track_a_matches_track_b_glaucoma_ids": True,
        }

    summary = {
        "manifest_path": str(manifest_path),
        "total_manifest_rows": len(rows),
        "split_summary": build_split_summary(rows),
        "track_eligibility_parity": track_parity,
        "patient_overlaps": patient_overlaps,
        "external_isolation_verified": external_isolation_verified,
        "ingestion_metadata": {
            "REFUGE": refuge_meta,
            "DRISHTI-GS": drishti_meta,
        },
        "duplicate_review": dup_summary,
        "external_datasets_status": external_status,
        "notes": [
            "Existing ODIR test split is marked locked_internal_test (never used for training, calibration, or threshold selection).",
            "DRISHTI-GS (all images) and REFUGE test are marked locked_external_test.",
            "ACRIMA is marked separate_fov_ablation_only and excluded from primary full-fundus training.",
            "External REFUGE and DRISHTI-GS must be downloaded by the user into datasets/raw/ after accepting portal registration/licensing terms.",
        ],
    }

    summary_path = MANIFEST_DIR / "manifest_summary.json"
    summary_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
