# FundasImg — Glaucoma Model Improvement (Phase 1 Plan)

> **Status:** Phase 1 Complete — **Awaiting Review & Approval.** No dataset downloads, model training, calibration fitting, threshold changes, or production file modifications have been performed.

## 0. Isolation & Production Safeguards
All experimental assets live strictly inside `glaucoma-experiments/`:
- Existing production checkpoint (`Retinal_Disease_Detection/experiments/efficientnet_b0_v2_imbalance_cont/best_model.pth`) is **untouched**.
- Existing DR classification weights, logic, and evaluation pipeline are **untouched**.
- Existing FastAPI inference service contracts (`ai-service/app/main.py`) are **untouched**.
- Existing `50%` production glaucoma threshold is **unchanged**.
- Existing `odir_test_clean.csv` (`39` glaucoma-positive / `441` negative) is **strictly locked** and will never be used for training, checkpoint selection, calibration fitting, or threshold tuning.

---

## 1. Dataset Availability, Licensing & Metadata Assessment

| Dataset | Total Images | Glaucoma Pos / Neg | Image FOV | Official Download Source | Licensing Terms | Patient ID Available? | Key Notes |
|---|---:|---|---|---|---|---|---|
| **ODIR-5K** *(local baseline)* | 4,829 clean (6,392 raw) | Train: `215 / 3,114` (`56 NaN`)<br>Val: `28 / 420` (`277 NaN`)<br>Test: `39 / 441` (`239 NaN`) | Full fundus | Already present locally | Existing research dataset | **Yes** (`patient_id`) | Eye-level keyword labels; diseased non-glaucoma eyes are `NaN` in val/test; `30` train / `5` val / `6` test `neg` rows have `patient_G == 1`. |
| **REFUGE** *(MICCAI 2018)* | **1,200** | Official stratified split (`400` train / `400` val / `400` test; ~10% pos ≈ `120 / 1,080`) *(verify exact counts on downloaded metadata)* | Full fundus | [refuge.grand-challenge.org](https://refuge.grand-challenge.org/) (account required); mirrors on Figshare / Kaggle / Hugging Face | **Academic / non-commercial research & benchmarking.** Commercial use restricted. Figshare mirrors often CC BY 4.0. Citation required (*Orlando et al., MedIA 2020*). | **No** (anonymized filenames) | Includes clinical glaucoma labels **plus** pixel-wise optic disc/cup segmentation masks (`OD`/`OC`) — useful for training an optional ONH localizer/cropper. |
| **ORIGA** *(ORIGA-light)* | **650** | `168` pos / `482` neg | Full fundus | Historically A*STAR portal; community/benchmark mirrors on Kaggle & Figshare | **Verify per mirror.** Original release required institutional request; repackaged Figshare/Kaggle mirrors cite CC BY 4.0 or MIT. Citation required (*Zhang et al., IEEE EMBS 2010*). | **No** (scrubbed sequential IDs) | Singapore Malay Eye Study (SiMES) cohort; includes binary glaucoma labels and manual OD/OC contours. Confirm source license before commercial deployment. |
| **DRISHTI-GS** *(IIIT-H / Aravind)* | **101** | `70` pos / `31` neg (`50` train / `51` test) | Full fundus (ONH-centered, high-res `2896×1944` PNG) | [CVIT IIIT-H Portal](http://cvit.iiit.ac.in/projects/mip/drishti-gs/mip-dataset2/Home.php) (registration form); Kaggle mirror | **Non-commercial academic/research & educational use.** Citation required (*Sivaswamy et al., ISBI 2014*). | **No** (suppressed/blacked out on image; Excel sheets `image_lvl_diagnosis_*.xls`) | Multi-expert clinical annotations + CDR/notching info from an **Indian clinical cohort** (Aravind Eye Hospital) — high-value **locked external test set**. |
| **ACRIMA** *(FISABIO, Spain)* | **705** | `396` pos / `309` neg | **Cropped Optic Disc ONLY** | [Figshare DOI: 10.6084/m9.figshare.7613135](https://doi.org/10.6084/m9.figshare.7613135); Zenodo (`10.5281/zenodo.10674885`); Kaggle | **CC BY 4.0** (attribution required). | **No** (renamed `Im001_ACRIMA` / `Im686_g_ACRIMA`) | **CRITICAL FOV MISMATCH:** Pre-cropped around the optic disc — **must NOT** be mixed raw with full-fundus images! Mixing creates a shortcut where the model associates crop scale/borders with glaucoma. |

> **Licensing Reminder:** REFUGE, DRISHTI-GS, and historical ORIGA restrict **commercial** use of raw images/annotations. Before any commercial deployment of FundasImg, confirm dataset rights or substitute commercially permitted clinical data.

---

## 2. Label Compatibility & Quality Audit

| Dataset | Ground-Truth Definition | Compatible with ODIR `glaucoma_label`? | Uncertain / Suspect Policy | Required Verification on Download |
|---|---|---|---|---|
| **ODIR-5K** | Eye-level keyword parsing (`glaucoma` → `1`; `normal fundus` → `0`; `G==0` DR enriched to `0` in train only) | Baseline reference | **Keep `suspected glaucoma` (`7` train, `3` test) as `NULL` — never relabel as `0`.** Flag the `30` train / `5` val / `6` test `neg` rows where `patient_G == 1` for review (`exclude` from clean glaucoma training sensitivity checks or inspect manually). | Verify against `full_df.csv` before creating Phase 2 manifests. |
| **REFUGE** | Clinical glaucoma diagnosis (clinical assessment + IOP/visual field/OCT criteria in challenge protocol) | **Yes (full-fundus binary `0/1`)** | No `"suspect"` class in standard split; verify exact label sheet column names when downloaded. | Confirm exact positive/negative counts per official split (`train`/`val`/`test`); verify no missing labels or corrupt files. |
| **ORIGA** | Clinical glaucoma diagnosis (`GON+` / `GON-`) + CDR / OD-OC contours | **Yes (full-fundus binary `0/1`)** | Exclude any ungraded/ambiguous entries as `NULL`. | Verify exact `168/482` label column mapping (`Glaucoma` `0` vs `1`); check for exact/near-duplicate pairs across images since patient IDs are scrubbed. |
| **DRISHTI-GS** | Multi-expert clinical grading (`Normal` vs `Glaucomatous`) in `image_lvl_diagnosis_*.xls` | **Yes (full-fundus ONH-centered binary `0/1`)** | Preserve grader disagreement / borderline cases as metadata; do not silently coerce uncertain labels. | Parse official `.xls` sheets and verify mapping for all 101 images; keep **entirely held out** as external test. |
| **ACRIMA** | Expert-verified binary fundus classification **after optic-disc cropping** (`_g_` → `1`, else `0`) | **NO for raw full-fundus training** *(Yes ONLY for dedicated optic-disc-ROI crop model)* | Binary only (no suspect grade). | Use **only** in a separate ROI-crop ablation after confirming optic-disc cropper parity across ODIR/REFUGE/DRISHTI-GS. |

---

## 3. Dataset Preparation Strategy

1. **Standardized Manifest Schema** (`glaucoma-experiments/manifests/*.csv`):
   Columns: `image_id`, `dataset`, `split`, `image_path`, `sha256`, `patient_id` (`null` if unavailable), `eye_side`, `fov_type` (`full_fundus` | `onh_crop`), `glaucoma_label` (`0` | `1` | `null`), `label_source`, `raw_label_text`, `quality_flag`.
2. **Leakage Prevention (mandatory before any training):**
   - Exact **SHA-256 deduplication** across **all** datasets combined (cross-dataset mirrors sometimes share images).
   - **Perceptual hash (pHash / dHash)** near-duplicate screening to catch resized/recompressed copies and prevent train↔val↔test contamination where `patient_id` is unavailable.
   - Preserve ODIR's existing patient-level split strictly (`0` patient overlap).
   - Preserve REFUGE's official `train` / `val` / `test` split boundaries.
   - Quarantine **all** `"suspected glaucoma"` and ambiguous rows (`glaucoma_label = null`).
3. **Preprocessing Parity:**
   - **Full-fundus track:** Reuse deterministic `crop_fundus_square()` from `Retinal_Disease_Detection/src/fundus_preprocess.py` (testing `288×288` baseline vs `384×384` ablation on validation only).
   - **Optic-disc ROI track (optional follow-up):** Train/apply a consistent optic-disc cropper (e.g., leveraging REFUGE/ORIGA/DRISHTI-GS OD masks — never peeking at test masks during inference!) so **every** dataset (ODIR, REFUGE, ORIGA, DRISHTI-GS, ACRIMA) shares the same FOV before combining.

---

## 4. Proposed Training, Validation & External Testing Split

| Role | Included Datasets / Splits | Est. Glaucoma Pos / Neg *(before dedup)* | Rules |
|---|---|---:|---|
| **Training** | • `ODIR-5K` `train` *(excluding flagged ambiguous `patient_G==1` negs in clean ablation)*<br>• `REFUGE` official `train` (400)<br>• `ORIGA` train subset (~70% stratified, ~455) | **~373+ pos** *(up from `215` — check exact REFUGE count on download)*<br>**~3,811+ neg** *(Wait: keep `ODIR` `DR>0 & G==0` negs tagged so we can ablate balanced vs DR-enriched negatives!)* | Augmentation only on train; zero leakage from val/internal test/external test. |
| **Validation** *(checkpoint selection, calibration fitting, threshold analysis)* | • `ODIR-5K` `val` (`28 / 420`)<br>• `REFUGE` official `val` (400)<br>• `ORIGA` val subset (~30% stratified, ~195 — *or hold out ORIGA's test portion separately*) | **~118+ pos**<br>**~925+ neg** | Used **only** for early stopping, checkpoint selection, Platt/temperature scaling calibration, and operating-threshold selection. |
| **Internal Locked Test** *(existing untouched benchmark)* | • `ODIR-5K` `test` (`39 / 441` + separate `G==0 & DR>0` confounding check `n=223`) | **`39` pos / `441` neg** | **100% locked.** Never used for training, checkpoint selection, calibration, or threshold tuning. Enables apples-to-apples comparison against current `best_model.pth` (`Sens=61.54%`, `Spec=95.24%`, `ROC-AUC=0.8605`, `PR-AUC=0.6130`). |
| **External Locked Test** *(out-of-distribution clinical cohorts)* | • **`DRISHTI-GS`** (all **101** images — Aravind Eye Hospital, India)<br>• **`REFUGE` official `test`** (**400** images, held out from training/val!) | **`~110` pos / `~391` neg** *(exact REFUGE count verified on download)* | **100% locked.** True multi-site external validation across different cameras, populations, and institutions. |
| **Separate FOV Ablation Only** | • **`ACRIMA`** (`396` pos / `309` neg, optic-disc crops) | `396` pos / `309` neg | **Excluded from full-fundus track.** Used only if Phase 2/3 evaluates a dedicated ONH-cropped glaucoma model. |

*(Note: Because ORIGA lacks patient IDs, an alternative even stricter split is to keep **entire ORIGA** in training OR **entire ORIGA** as an additional external validation set — we can decide in Phase 2 once exact files are downloaded and near-duplicate checked.)*

---

## 5. Planned Phase 2+ Experiment Design (NOT Started Yet)

### Model Tracks to Compare
1. **Track A — Dedicated Glaucoma Binary Model:**
   - Standalone `EfficientNet-B0` (or B2 comparison) trained solely for binary glaucoma classification (eliminates gradient competition and `2,789` unlabelled APTOS batch dilution).
   - Preserves the existing DR model 100% untouched.
2. **Track B — Existing Multitask Architecture (Isolated Copy):**
   - Same `RetinalMultiTaskModel(efficientnet_b0)` architecture, retrained inside `glaucoma-experiments/runs/`.
   - **Fix checkpoint selection:** composite score using `val_gl_roc_auc` + `val_gl_pr_auc` (and DR `macro_f1` for Track B) instead of `dr_macro_f1` alone.
   - Compare class-imbalance handling (`pos_weight` tuned on val vs Focal Loss), stronger regularization (weight decay, dropout, mixup/color/affine augmentations), and early stopping on validation loss / PR-AUC (addressing epoch 10→20 overfitting).

### Calibration Plan (Post-Training, Validation-Only)
- Compare **Temperature Scaling** (1-parameter logit scaling) vs **Platt Scaling** (2-parameter logistic regression on logits), fit strictly on the **validation** split.
- Report calibration metrics **separately** from classification metrics: **ECE**, **Brier Score**, **NLL**, and reliability diagrams on both validation and locked test splits.

### Evaluation Reporting Requirements
Every experimental run will save `config.json`, `training_history.csv`, per-dataset metrics, and false-negative case lists covering:
- Confusion matrix (`TN`, `FP`, `FN`, `TP`)
- Sensitivity / Recall & False-Negative Rate (FNR)
- Specificity
- Precision & F1-score
- ROC-AUC & PR-AUC
- Per-dataset breakdown (`ODIR`, `REFUGE`, `ORIGA`, `DRISHTI-GS`, and `ODIR G==0 & DR>0` confounding slice)

---

## 6. Remaining Requirements Before Phase 2 Can Start
1. **User approval** of this Phase 1 dataset strategy, split design, and ACRIMA exclusion from full-fundus training.
2. **Dataset downloads** into `glaucoma-experiments/datasets/raw/`:
   - **REFUGE:** Register & download from Grand Challenge (or approved Figshare/Kaggle mirror).
   - **ORIGA:** Download from verified mirror & confirm license acceptability.
   - **DRISHTI-GS:** Register & download from IIIT-H CVIT portal (or Kaggle mirror) including `image_lvl_diagnosis_*.xls`.
   - **ACRIMA:** Optional (only if approving a dedicated ONH-crop ablation) via Figshare DOI `10.6084/m9.figshare.7613135`.
3. **Manifest builder & dedup script (Phase 2):** Write script to verify exact file counts, SHA-256 + perceptual hash dedup, label mappings, and zero cross-split leakage before any training begins.
4. **Hardware decision:** Confirm whether training runs locally on DirectML (existing `~320s/epoch` for 6,174 images) or on a CUDA GPU environment (e.g., Colab/Kaggle/cloud) for faster controlled ablations.
