export const APP_NAME = import.meta.env.VITE_APP_NAME || 'FundasImg';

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

export const DR_GRADES = Object.freeze([
  { grade: 0, label: 'No DR', shortLabel: 'Grade 0', tone: 'success' },
  { grade: 1, label: 'Mild DR', shortLabel: 'Grade 1', tone: 'info' },
  { grade: 2, label: 'Moderate DR', shortLabel: 'Grade 2', tone: 'warning' },
  { grade: 3, label: 'Severe DR', shortLabel: 'Grade 3', tone: 'critical' },
  { grade: 4, label: 'Proliferative DR', shortLabel: 'Grade 4', tone: 'critical' },
]);

export const SCREENING_STATUS_META = Object.freeze({
  created: { label: 'Created', tone: 'neutral' },
  images_uploaded: { label: 'Images Uploaded', tone: 'info' },
  analyzing: { label: 'Analyzing', tone: 'info' },
  predicted: { label: 'AI Predicted', tone: 'warning' },
  under_review: { label: 'Under Review', tone: 'warning' },
  reviewed: { label: 'Doctor Reviewed', tone: 'success' },
  completed: { label: 'Completed', tone: 'success' },
  failed: { label: 'Failed', tone: 'critical' },
});

export const REFERRAL_LEVEL_META = Object.freeze({
  routine_rescreen: {
    label: 'Routine Follow-Up / Rescreen',
    tone: 'success',
  },
  non_urgent_ophthalmology_review: {
    label: 'Further Clinical Evaluation Recommended',
    tone: 'warning',
  },
  urgent_ophthalmology_referral: {
    label: 'Priority / Urgent Ophthalmology Referral',
    tone: 'critical',
  },
  repeat_image_quality_review: {
    label: 'Repeat Capture — Image Quality Issue',
    tone: 'warning',
  },
  manual_clinician_review_uncertainty: {
    label: 'Unable to Determine — Manual Clinician Review',
    tone: 'warning',
  },
});

export const IMAGE_QUALITY_META = Object.freeze({
  gradable: { label: 'Acceptable Image Quality', tone: 'success' },
  borderline: { label: 'Borderline Quality', tone: 'warning' },
  ungradable: { label: 'Poor Quality — Recapture Required', tone: 'critical' },
  pending: { label: 'Quality Pending', tone: 'neutral' },
});

export const CLINICAL_DISCLAIMERS = Object.freeze({
  AI_DECISION_SUPPORT:
    'AI screening outputs are decision-support information only and do not constitute an autonomous medical diagnosis. Clinical interpretation by a qualified professional is required.',
  GRADCAM:
    'Grad-CAM highlights image regions that influenced the model activation and does not represent confirmed retinal lesion detection or a medically validated explanation.',
  GLAUCOMA:
    'A negative or low glaucoma probability from a fundus image model does not rule out glaucoma. Clinical optic nerve evaluation, IOP measurement, and visual field testing remain necessary.',
  REFERRAL:
    'Referral-support guidance reflects configured backend screening thresholds and does not replace professional medical judgment.',
  LONGITUDINAL:
    'Historical screening comparisons summarize past model outputs over time and do not establish confirmed clinical disease progression.',
});
