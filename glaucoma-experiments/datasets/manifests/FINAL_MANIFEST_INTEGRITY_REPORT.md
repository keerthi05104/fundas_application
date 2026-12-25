# FundasImg — Final Manifest Integrity Report (Pre-Training Gate)

**Generated:** 2026-12-22  
**Full Training Status:** `BLOCKED_AWAITING_EXPLICIT_APPROVAL`  
**External Datasets:** `REFUGE` (`PENDING`), `DRISHTI-GS` (`PENDING`)  
**Production Model / Pipeline:** Untouched (`best_model.pth`, SHA-256 `a650a9ed4637222297b70cade744d2fd904d627832ad70ef8b46b9c72f1ec995`, mtime `2026-12-17T00:33:42.508899`)

---

## 1. Cross-Split Pair Provenance Investigation: `3281_right.jpg` vs `4480_right.jpg`

Verified directly against official ODIR-5K `data.xlsx`, `full_df.csv`, raw `Training Images/` (`1936×1296`), `preprocessed_images/` (`512×512`), `cache_288/`, and visual side-by-side inspection.

| Attribute | `3281_right.jpg` (`train`) | `4480_right.jpg` (`locked_internal_test`) |
|---|---|---|
| `image_id` | `ODIR_train_2249_3281_right` | `ODIR_test_0661_4480_right` |
| `patient_id` | `ODIR:3281` | `ODIR:4480` |
| Age / Sex (`data.xlsx`) | **58 / Male** | **63 / Female** |
| Left Keywords | `normal fundus，lens dust` | `moderate non proliferative retinopathy` |
| Right Keywords | `normal fundus` | `moderate non proliferative retinopathy` |
| Patient Flags (`N, D, G`) | `1, 0, 0` | `0, 1, 0` |
| `glaucoma_label` / `dr_grade` | `0` / `0` | `NULL` / `2` |
| `eligible_glaucoma_task` | `True` | **`False`** |
| Raw Dimensions / Bytes | `1936×1296` / `84,126 B` | `1936×1296` / `85,585 B` |

**Pixel & Structural Verification:**
- Raw `512px`: `MAE = 0.027381`, `rgb_corr = 0.973383`, **`interior_grad_corr = 0.319979`**, native `max_abs_diff_u8 = 160`, `pct_identical_pixels = 50.0045%` (black border mask).
- `cache_288`: `max_abs_u8 = 148`, `mean_abs_u8 = 11.155169`, `pct_identical_pixels = 16.2170%`.
- Fellow eye (`3281_left` vs `4480_left`): `interior_grad_corr = 0.267752`, native `max_abs_diff_u8 = 149`.
- **Visual inspection:** Completely different retinal vasculature, optic disc size/cup morphology, FOV framing notch, and central reflex. High raw RGB correlation was an artifact of the shared `1936×1296` camera border mask and smooth orange illumination gradient.

**Verdict & Decision:** `DISTINCT_PHOTOGRAPHS_FALSE_POSITIVE`. **Zero cross-split leakage.** Both records are retained separately; `4480_right.jpg` is additionally already excluded from Track A glaucoma evaluation (`glaucoma_label = NULL`).

---

## 2. Exact-Pixel Matches Across Different ODIR Patient IDs

All three exact/near-exact-pixel duplicate pairs were verified against `data.xlsx`, `full_df.csv`, raw `Training Images/` (`2304×1728`), `preprocessed_images/`, `cache_288/`, and visual side-by-side inspection. **No patient records were merged or deleted.**

| Pair | Role(s) | Cross-Split? | Source Metadata (`data.xlsx`) | Raw File Size / Pixel Diff | `cache_288` Diff | Verdict & Decision |
|---|---|---|---|---|---|---|
| `2487_left.jpg` (`ODIR:2487`) vs `3185_left.jpg` (`ODIR:3185`) | Both `locked_internal_test` | **No** | Both **63 / Male**, `normal fundus` OU, `N=1, D=0, G=0`, `gl=0`, `dr=0` | `130,097 B` vs `130,079 B` (18 B); `99.9555%` identical, `grad_corr = 0.999996`, `max_abs_u8 = 11` | `99.4334%` identical, `mean_abs = 0.003219` | **TRUE_DUPLICATE_REENCODED_SAME_SPLIT.** Do not merge patient IDs. Report both raw (`474`) and unique-eye (`472` combined w/ right eye) counts at eval. |
| `2487_right.jpg` (`ODIR:2487`) vs `3185_right.jpg` (`ODIR:3185`) | Both `locked_internal_test` | **No** | Both **63 / Male**, `normal fundus` OU, `N=1, D=0, G=0`, `gl=0`, `dr=0` | `125,949 B` vs `125,943 B` (6 B); `99.8489%` identical, `grad_corr = 0.999998`, `max_abs_u8 = 16` | `97.9926%` identical, `mean_abs = 0.010895` | **TRUE_DUPLICATE_REENCODED_SAME_SPLIT.** Same patient OD/OS entered under two IDs inside test only (zero train-test leak). |
| `1864_left.jpg` (`ODIR:1864`) vs `1865_left.jpg` (`ODIR:1865`) | Both `train` | **No** | Both **65 / Male**, L: `laser spot，chorioretinal atrophy，glaucoma` (`G=1, O=1`, `gl=1`, `dr=NULL`). R: `1864`=`laser spot`, `1865`=`refractive media opacity` (neither R eye is in manifest) | `142,867 B` vs `142,866 B` (1 B); `99.9902%` identical, `grad_corr = 1.000000`, `max_abs_u8 = 4` | `99.9687%` identical, `mean_abs = 0.000185` | **TRUE_DUPLICATE_REENCODED_SAME_SPLIT.** Do not merge patient IDs. `train` has `215` eligible positive rows representing **`214` unique glaucoma-positive eyes**. |

> **Fellow-eye note (`1864_right` vs `1865_right`):** Neither file is in `odir_train_clean.csv` or `glaucoma_manifest.csv`. Visually they share matching peripheral laser scars and optic disc morphology with different media haze (`interior_grad_corr = 0.5052`), consistent with the same 65-year-old male photographed twice.

Detailed JSON record: [provenance_and_duplicate_decisions.json](file:///c:/Users/Keerthi%20K/Documents/linkedin-project/testing/FundasImg/glaucoma-experiments/datasets/manifests/provenance_and_duplicate_decisions.json).

---

## 3. Sample Counts, Quarantines & Verified Track A / Track B Parity

Verified by actually instantiating `ManifestGlaucomaDataset` in `train_glaucoma_exp.py` for both tracks (`exclude_mismatch_flag=True`, `image_size=384`):

| Split | Original Rows | Orig Pos / Neg / Null | Unique Patients | Quarantined Rows | Track A Eligible (Pos / Neg) | Track B Total (DR-only) | Track B Eligible Gl (Pos / Neg) | Exact Glaucoma ID Parity |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| `train` | 3,385 | 215 / 3,114 / 56 | 1,959 | **43** | **3,299** (215 / 3,084)* | 3,342 (43) | **3,299** (215 / 3,084)* | **TRUE** (`0` diff) |
| `val` | 725 | 28 / 420 / 277 | 420 | **7** | **443** (28 / 415) | 718 (275) | **443** (28 / 415) | **TRUE** (`0` diff) |
| `locked_internal_test` | 719 | 39 / 441 / 239 | 420 | **10** | **474** (39 / 435)** | 709 (235) | **474** (39 / 435)** | **TRUE** (`0` diff) |
| `locked_external_test` | 0 | 0 / 0 / 0 | 0 | 0 | 0 (0 / 0) | 0 (0) | 0 (0 / 0) | **TRUE** (`0` diff) |

\* `train` includes 1 re-encoded duplicate pair (`1864_left` / `1865_left`) → **`214` unique glaucoma-positive eyes** (`3,298` unique eyes total).  
\** `locked_internal_test` includes 2 re-encoded duplicate pairs (`2487` / `3185` OD & OS) → **`472` unique eligible eyes** (`39` pos / `433` neg).  
- **`quarantined_leaked_into_datasets`:** `[]` (all `60` `conflict_quarantine=True` rows are blocked in both Track A and Track B).

---

## 4. Patient-Level & Hash Split Integrity

- **Cross-split `patient_id` overlaps:** `0` across all 6 split pairs (`train__val`, `train__locked_internal_test`, `train__locked_external_test`, `val__locked_internal_test`, `val__locked_external_test`, `locked_internal_test__locked_external_test`).
- **Cross-split `sha256` overlaps:** `0` across all 6 split pairs.
- **Cross-split verified true-duplicate images:** **`0`** (all 3 true duplicate pairs reside strictly inside the same split).
- **Test isolation:** `locked_internal_test` (`ODIR test`) and `locked_external_test` (`DRISHTI-GS` + `REFUGE test`, pending) are never used for training, calibration (`fit_split: "val_only"`), or checkpoint selection.
- **Full training guard:** Confirmed in `train_glaucoma_exp.py` lines 284–288 (`raise SystemExit(...)` unless `--smoke-test`).

---

## 5. External Dataset Status

- **REFUGE** (`datasets/raw/REFUGE`): `PENDING` — official archive & annotations not yet downloaded.
- **DRISHTI-GS** (`datasets/raw/DRISHTI-GS`): `PENDING` — official archive & annotations not yet downloaded. (Note: `openpyxl`/`xlrd` are not installed in `.venv-torch-cuda`; export `.xls`/`.xlsx` sheets to CSV or approve installing those packages prior to ingestion.)

---

## 6. SHA-256 Checksums of Final Manifest, Reports, Configs & Scripts

Recorded in [final_manifest_checksums.json](file:///c:/Users/Keerthi%20K/Documents/linkedin-project/testing/FundasImg/glaucoma-experiments/datasets/manifests/final_manifest_checksums.json):

| File (relative to `glaucoma-experiments/`) | Size (bytes) | SHA-256 |
|---|---:|---|
| `datasets/manifests/glaucoma_manifest.csv` | 2,531,842 | `fc7d9ca65907f37c31cc9fd4671875f57a16834473a9fb46e0fd250c74b659ea` |
| `datasets/manifests/manifest_summary.json` | 5,246 | `ee5a39b637bc6816fe48c40e1d2df7ed5075e52c291229bf8410c838717ce99e` |
| `datasets/manifests/odir_patient_g_conflict_report.csv` | 18,010 | `8877e447f8ebf33f66e734dc3b36e663c274ea9ef71f16a0cb28fa2e06fd5e07` |
| `datasets/manifests/raw_archive_checksums.json` | 866 | `ed3e6f0002f773784a54b1af6744bae4e0092404607a71cd244ddff92fc0013a` |
| `datasets/manifests/exact_duplicate_report.csv` | 102 | `d6b08a840faa3c418682d7e7c6e08df8d82a08ad51599cb21e9a24b5436f2ea7` |
| `datasets/manifests/near_duplicate_analysis.json` | 12,681 | `d26ab6425efe80eff585a1ac6f929b9564cf29fc9f8705b563cbaf4a818ab67d` |
| `datasets/manifests/near_duplicate_sample_review.csv` | 150,082 | `7f44a36eda6ef500c350b7a7b96000733f5a2c828967287bcccc53a3b1f07f5d` |
| `config/track_a_dedicated.json` | 881 | `5e13398b8d92a6ce29cd01d2f1e889d66f0cda771c5eaab98cff8a767645b1a1` |
| `config/track_b_multitask.json` | 930 | `c87c452318d6c05469c34c2644cfd82d723acd60e9f701e382eef26f1376f333` |
| `config/phase1_experiment_plan.json` | 5,182 | `99a6f51a676b48677a64ad5353781348a7b1e779cac090f253e61b1d1200eeeb` |
| `src/prepare_manifests.py` | 31,008 | `f1b08403c88d3a5f1a96e8d5537c6ac6677de8269cc2b3c4f04cf2edd61223ae` |
| `src/model_tracks.py` | 2,401 | `858237cf9df86842596a15dad74896ee44044a081239c6d358291b68aa21cbf9` |
| `src/calibration.py` | 4,466 | `0a6830b6fbba0146e76b926c0bd6ee9c2e76d1b8469ae52b0737b50c1248c03c` |
| `src/train_glaucoma_exp.py` | 12,650 | `5fa7f19cbad53c3d93ad77a13dd046b1d75d7fb9803196edc839f3c9247e3fdc` |

---

## 7. Open Decisions Before Unlocking Training

1. Confirm whether to keep the 3 same-split duplicate rows (`1865_left.jpg` in `train`, `3185_left.jpg` and `3185_right.jpg` in `locked_internal_test`) as-is for parity with prior ODIR evaluations, or exclude those redundant image rows via a non-destructive flag (without merging patient IDs).
2. Download official **REFUGE** and **DRISHTI-GS** archives into `glaucoma-experiments/datasets/raw/` when ready.
3. Provide explicit approval to unlock Track A / Track B training.
