import { getAiConfig } from '../../config/ai.config.js';
import { SAFETY_DISCLAIMERS } from '../../constants/clinical.js';

/**
 * Evaluates configurable screening-support referral rules (Gap 5).
 * Returns non-diagnostic screening-support guidance and explicit rule reasons.
 */
export function evaluateReferralRules({
  drSupported,
  drGrade,
  drConfidence,
  drNormalizedEntropy,
  glaucomaSupported,
  glaucomaProbability,
  glaucomaDetected,
  imageQualityGrade = 'gradable',
  thresholdsOverride = null,
}) {
  const { referralAndUncertainty } = getAiConfig();
  const cfg = { ...referralAndUncertainty, ...(thresholdsOverride || {}) };

  const triggeredRules = [];
  const reasons = [];

  const drUncertain =
    Boolean(drSupported) &&
    drGrade !== null &&
    (drConfidence < cfg.drMaxProbThreshold ||
      (drNormalizedEntropy !== null &&
        drNormalizedEntropy !== undefined &&
        drNormalizedEntropy > cfg.drEntropyThreshold));

  const glaucomaUncertain =
    Boolean(glaucomaSupported) &&
    glaucomaProbability !== null &&
    glaucomaProbability >= cfg.glaucomaUncertainBandLow &&
    glaucomaProbability <= cfg.glaucomaUncertainBandHigh;

  const isUncertain = drUncertain || glaucomaUncertain;

  if (imageQualityGrade === 'ungradable') {
    triggeredRules.push('IMAGE_QUALITY_UNGRADABLE');
    reasons.push('Image quality assessed as ungradable; repeat fundus capture recommended.');
    return {
      isUncertain: true,
      uncertaintyReason: 'Image quality is ungradable',
      recommendationLevel: 'repeat_image_quality_review',
      urgency: 'priority',
      triggeredRules,
      reasons,
      ruleConfigSnapshot: cfg,
      disclaimer: SAFETY_DISCLAIMERS.REFERRAL_SUPPORT,
    };
  }

  if (drSupported && drGrade !== null && drGrade >= cfg.urgentDrMinGrade) {
    triggeredRules.push('URGENT_DR_GRADE');
    reasons.push(
      `Model DR grade (${drGrade}) meets or exceeds urgent threshold (${cfg.urgentDrMinGrade}).`
    );
  } else if (drSupported && drGrade !== null && drGrade >= cfg.referableDrMinGrade) {
    triggeredRules.push('REFERABLE_DR_GRADE');
    reasons.push(
      `Model DR grade (${drGrade}) meets or exceeds referable threshold (${cfg.referableDrMinGrade}).`
    );
  }

  if (glaucomaSupported && glaucomaDetected) {
    triggeredRules.push('GLAUCOMA_SCREEN_POSITIVE');
    reasons.push(
      `Model glaucoma probability (${Number(glaucomaProbability).toFixed(3)}) meets or exceeds threshold (${cfg.glaucomaThreshold}).`
    );
  }

  if (drSupported && drGrade >= cfg.referableDrMinGrade && glaucomaSupported && glaucomaDetected) {
    triggeredRules.push('COEXISTING_DR_AND_GLAUCOMA_RISK');
    reasons.push('Simultaneous referable DR and positive glaucoma screening flags detected.');
  }

  if (drUncertain) {
    triggeredRules.push('DR_HIGH_UNCERTAINTY');
    reasons.push(
      `DR prediction uncertainty triggered (confidence=${Number(drConfidence).toFixed(3)}, normalizedEntropy=${Number(drNormalizedEntropy ?? 0).toFixed(3)}).`
    );
  }

  if (glaucomaUncertain) {
    triggeredRules.push('GLAUCOMA_BORDERLINE_BAND');
    reasons.push(
      `Glaucoma probability (${Number(glaucomaProbability).toFixed(3)}) falls inside borderline uncertainty band [${cfg.glaucomaUncertainBandLow}, ${cfg.glaucomaUncertainBandHigh}].`
    );
  }

  let recommendationLevel = 'routine_rescreen';
  let urgency = 'routine';

  if (triggeredRules.includes('URGENT_DR_GRADE')) {
    recommendationLevel = 'urgent_ophthalmology_referral';
    urgency = 'urgent';
  } else if (
    triggeredRules.includes('REFERABLE_DR_GRADE') ||
    triggeredRules.includes('GLAUCOMA_SCREEN_POSITIVE')
  ) {
    recommendationLevel = 'non_urgent_ophthalmology_review';
    urgency = 'priority';
  } else if (isUncertain) {
    recommendationLevel = 'manual_clinician_review_uncertainty';
    urgency = 'indeterminate';
  } else {
    reasons.push(
      'Model outputs are below referral thresholds; routine rescreening and qualified clinician confirmation apply.'
    );
  }

  const uncertaintyReasons = [];
  if (drUncertain) uncertaintyReasons.push('Low DR confidence or high predictive entropy');
  if (glaucomaUncertain) uncertaintyReasons.push('Glaucoma probability in borderline band');

  return {
    isUncertain,
    uncertaintyReason: uncertaintyReasons.length > 0 ? uncertaintyReasons.join('; ') : null,
    recommendationLevel,
    urgency,
    triggeredRules,
    reasons,
    ruleConfigSnapshot: cfg,
    disclaimer: SAFETY_DISCLAIMERS.REFERRAL_SUPPORT,
  };
}
