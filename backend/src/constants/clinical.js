export const DR_GRADE_LABELS = Object.freeze({
  0: 'No DR',
  1: 'Mild Non-Proliferative DR',
  2: 'Moderate Non-Proliferative DR',
  3: 'Severe Non-Proliferative DR',
  4: 'Proliferative DR',
});

export const DR_MODEL_CLASS_NAMES = Object.freeze([
  'No DR (0)',
  'Mild (1)',
  'Moderate (2)',
  'Severe (3)',
  'Prolif (4)',
]);

export const USER_ROLES = Object.freeze({
  UNAUTHORIZED_USER: 'unauthorized_user',
  CLINICIAN: 'clinician',
  DOCTOR: 'doctor',
  RESEARCHER: 'researcher',
  ADMIN: 'admin',
});

export const CLINICAL_STAFF_ROLES = Object.freeze([
  USER_ROLES.CLINICIAN,
  USER_ROLES.DOCTOR,
  USER_ROLES.ADMIN,
]);

export const SCREENING_ALLOWED_ROLES = Object.freeze([
  ...CLINICAL_STAFF_ROLES,
  USER_ROLES.UNAUTHORIZED_USER,
]);

export const SAFETY_DISCLAIMERS = Object.freeze({
  MODEL_PREDICTION:
    'Model-generated retinal screening output for decision support and research only. Not an autonomous medical diagnosis.',
  LLM_EXPLANATION:
    'AI-generated explanation based strictly on supplied prediction data and retrieved evidence (when enabled). Clinical decisions must be made by qualified professionals.',
  GRADCAM:
    'Grad-CAM highlights spatial regions influencing model activation and does not constitute confirmed lesion detection.',
  GLAUCOMA_SCREENING:
    'A negative or low glaucoma probability from a fundus image model does not rule out glaucoma; clinical optic nerve head evaluation, IOP measurement, and visual field testing remain essential.',
  REFERRAL_SUPPORT:
    'Configurable screening-support referral guidance only; not an autonomous clinical decision.',
  LONGITUDINAL_COMPARISON:
    'Longitudinal screening comparison summarizes historical model outputs over time and does not independently diagnose clinical disease progression.',
  CALIBRATION_NOTE:
    'Model softmax and sigmoid probabilities are uncalibrated confidence scores unless explicitly marked as calibrated.',
});
