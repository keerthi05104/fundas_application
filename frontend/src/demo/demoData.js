// Isolated development-only demo data & in-memory handler.
// Guarded by import.meta.env.DEV — never bundled or executed in production builds.

export const DEMO_CREDENTIALS = Object.freeze({
  email: 'demo@retinalcare.com',
  password: 'Demo@12345',
});

export const DEMO_PROFILE = Object.freeze({
  id: '00000000-0000-4000-8000-00000000d300',
  email: 'demo@retinalcare.com',
  full_name: 'Dr. Elena Vance (Demo)',
  phone: '+1-555-0148',
  organization: 'RetinaCare Demonstration Clinic',
  license_number: 'DEMO-OPH-4092',
  specialization: 'Ophthalmology & Retinal Screening',
  roles: ['doctor', 'clinician', 'researcher'],
  is_active: true,
});

function createFundusPreviewDataUrl({ label = 'Fundus', isHeatmap = false } = {}) {
  const bg = '#090D16';
  const discFill = isHeatmap ? '#F97316' : '#FDBA74';
  const maculaRing = isHeatmap ? '#EF4444' : '#991B1B';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320">
    <rect width="320" height="320" fill="${bg}"/>
    <circle cx="160" cy="160" r="132" fill="#7C2D12" stroke="#1E293B" stroke-width="3"/>
    <circle cx="160" cy="160" r="126" fill="#9A3412" opacity="0.65"/>
    <circle cx="208" cy="155" r="24" fill="${discFill}" opacity="0.9"/>
    <path d="M208 155 C180 120, 130 110, 80 125 M208 155 C175 185, 130 205, 85 192 M208 155 C165 148, 135 155, 105 162" stroke="#450A0A" stroke-width="3" fill="none" opacity="0.7"/>
    ${
      isHeatmap
        ? `<circle cx="132" cy="152" r="46" fill="${maculaRing}" opacity="0.48"/>
           <circle cx="132" cy="152" r="22" fill="#FACC15" opacity="0.55"/>`
        : `<circle cx="138" cy="160" r="18" fill="${maculaRing}" opacity="0.35"/>`
    }
    <text x="16" y="302" fill="#CBD5E1" font-family="sans-serif" font-size="11">${label} (DEMO)</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const DEMO_FUNDUS_LEFT = createFundusPreviewDataUrl({ label: 'Left Eye OS', isHeatmap: false });
const DEMO_FUNDUS_RIGHT = createFundusPreviewDataUrl({ label: 'Right Eye OD', isHeatmap: false });
const DEMO_HEATMAP_DR = createFundusPreviewDataUrl({ label: 'DR Grad-CAM', isHeatmap: true });
const DEMO_HEATMAP_GL = createFundusPreviewDataUrl({ label: 'Glaucoma Grad-CAM', isHeatmap: true });

function createInitialStore() {
  const pat1 = {
    id: '11111111-1111-4111-8111-111111111101',
    external_patient_code: 'DEMO-PAT-001',
    full_name: 'Marcus Sterling (Demo)',
    date_of_birth: '1968-05-14',
    sex_at_birth: 'male',
    demographic_group: 'Group A (Demo)',
    contact_phone: '+1-555-0191',
    contact_email: 'm.sterling@example.invalid',
    consent_status: 'granted',
    created_at: '2026-11-12T09:30:00.000Z',
    latestMedicalInformation: {
      diabetes_status: 'type_2',
      diabetes_duration_years: 9,
      hba1c_percent: 7.8,
      hypertension: true,
      family_history_glaucoma: false,
      intraocular_pressure_left_mmhg: 16,
      intraocular_pressure_right_mmhg: 15,
      clinical_notes: 'Demo sample clinical context.',
    },
  };

  const pat2 = {
    id: '11111111-1111-4111-8111-111111111102',
    external_patient_code: 'DEMO-PAT-002',
    full_name: 'Priya Nair (Demo)',
    date_of_birth: '1974-09-22',
    sex_at_birth: 'female',
    demographic_group: 'Group B (Demo)',
    contact_phone: '+1-555-0192',
    contact_email: 'p.nair@example.invalid',
    consent_status: 'granted',
    created_at: '2026-12-01T14:15:00.000Z',
    latestMedicalInformation: {
      diabetes_status: 'type_2',
      diabetes_duration_years: 14,
      hba1c_percent: 8.6,
      hypertension: true,
      family_history_glaucoma: true,
      intraocular_pressure_left_mmhg: 22,
      intraocular_pressure_right_mmhg: 19,
      clinical_notes: 'Demo sample history for multi-disease screening.',
    },
  };

  const img1 = {
    id: '22222222-2222-4222-8222-222222222201',
    patient_id: pat1.id,
    eye_side: 'left',
    original_filename: 'demo_os_fundus.png',
    mime_type: 'image/png',
    width_px: 1024,
    height_px: 1024,
    signedUrl: DEMO_FUNDUS_LEFT,
    qualityAssessment: {
      quality_grade: 'gradable',
      quality_score: 0.94,
      notes: 'Demo sample image quality assessment: gradable.',
    },
  };

  const img2 = {
    id: '22222222-2222-4222-8222-222222222202',
    patient_id: pat2.id,
    eye_side: 'right',
    original_filename: 'demo_od_fundus.png',
    mime_type: 'image/png',
    width_px: 1024,
    height_px: 1024,
    signedUrl: DEMO_FUNDUS_RIGHT,
    qualityAssessment: {
      quality_grade: 'gradable',
      quality_score: 0.91,
      notes: 'Demo sample image quality assessment: gradable.',
    },
  };

  const scr1 = {
    id: '33333333-3333-4333-8333-333333333301',
    patient_id: pat1.id,
    patients: {
      id: pat1.id,
      external_patient_code: pat1.external_patient_code,
      full_name: pat1.full_name,
      consent_status: pat1.consent_status,
    },
    screening_date: '2026-12-10T10:20:00.000Z',
    screening_type: 'routine',
    status: 'reviewed',
    left_eye_image_id: img1.id,
    right_eye_image_id: null,
  };

  const scr2 = {
    id: '33333333-3333-4333-8333-333333333302',
    patient_id: pat2.id,
    patients: {
      id: pat2.id,
      external_patient_code: pat2.external_patient_code,
      full_name: pat2.full_name,
      consent_status: pat2.consent_status,
    },
    screening_date: '2026-12-16T15:45:00.000Z',
    screening_type: 'follow_up',
    status: 'predicted',
    left_eye_image_id: null,
    right_eye_image_id: img2.id,
  };

  const pred1 = {
    id: '44444444-4444-4444-8444-444444444401',
    screening_session_id: scr1.id,
    image_id: img1.id,
    patient_id: pat1.id,
    eye_side: 'left',
    status: 'completed',
    is_model_generated: true,
    dr_supported: true,
    dr_grade: 2,
    dr_label: 'Moderate (2)',
    dr_confidence: 0.78,
    glaucoma_supported: true,
    glaucoma_detected: false,
    glaucoma_probability: 0.14,
    glaucoma_threshold: 0.5,
    coexisting_risk_flag: false,
    uncertain_prediction: false,
    uncertainty_reason: null,
    predicted_at: '2026-12-10T10:20:05.000Z',
    model_versions: {
      version_tag: 'demo-efficientnet_b0-288',
      backbone_name: 'efficientnet_b0',
      input_size: 288,
    },
    prediction_probabilities: [
      { disease_task: 'diabetic_retinopathy', class_index: 0, class_label: 'No DR (0)', probability: 0.04, is_predicted_class: false },
      { disease_task: 'diabetic_retinopathy', class_index: 1, class_label: 'Mild (1)', probability: 0.11, is_predicted_class: false },
      { disease_task: 'diabetic_retinopathy', class_index: 2, class_label: 'Moderate (2)', probability: 0.78, is_predicted_class: true },
      { disease_task: 'diabetic_retinopathy', class_index: 3, class_label: 'Severe (3)', probability: 0.05, is_predicted_class: false },
      { disease_task: 'diabetic_retinopathy', class_index: 4, class_label: 'Prolif (4)', probability: 0.02, is_predicted_class: false },
    ],
    prediction_uncertainties: [
      { disease_task: 'diabetic_retinopathy', normalized_entropy: 0.41, margin_top2: 0.67, is_calibrated: false },
      { disease_task: 'glaucoma', normalized_entropy: 0.58, margin_from_threshold: 0.36, is_calibrated: false },
    ],
    prediction_explanations: [
      {
        id: '55555555-5555-4555-8555-555555555501',
        target_task: 'diabetic_retinopathy',
        target_class_label: 'Moderate (2)',
        signedUrl: DEMO_HEATMAP_DR,
        disclaimer: 'Grad-CAM highlights spatial regions influencing model activation (Demo sample).',
      },
    ],
    referral_recommendations: [
      {
        id: '66666666-6666-4666-8666-666666666601',
        recommendation_level: 'non_urgent_ophthalmology_review',
        urgency: 'priority',
        triggered_rules: ['REFERABLE_DR_GRADE'],
        reasons: ['Demo DR grade (2) meets referable threshold (2).'],
        disclaimer: 'Demo screening-support guidance only.',
      },
    ],
  };

  const pred2 = {
    id: '44444444-4444-4444-8444-444444444402',
    screening_session_id: scr2.id,
    image_id: img2.id,
    patient_id: pat2.id,
    eye_side: 'right',
    status: 'completed',
    is_model_generated: true,
    dr_supported: true,
    dr_grade: 3,
    dr_label: 'Severe (3)',
    dr_confidence: 0.64,
    glaucoma_supported: true,
    glaucoma_detected: true,
    glaucoma_probability: 0.56,
    glaucoma_threshold: 0.5,
    coexisting_risk_flag: true,
    uncertain_prediction: true,
    uncertainty_reason: 'Glaucoma probability in borderline band [0.40, 0.60]',
    predicted_at: '2026-12-16T15:45:06.000Z',
    model_versions: {
      version_tag: 'demo-efficientnet_b0-288',
      backbone_name: 'efficientnet_b0',
      input_size: 288,
    },
    prediction_probabilities: [
      { disease_task: 'diabetic_retinopathy', class_index: 0, class_label: 'No DR (0)', probability: 0.02, is_predicted_class: false },
      { disease_task: 'diabetic_retinopathy', class_index: 1, class_label: 'Mild (1)', probability: 0.08, is_predicted_class: false },
      { disease_task: 'diabetic_retinopathy', class_index: 2, class_label: 'Moderate (2)', probability: 0.19, is_predicted_class: false },
      { disease_task: 'diabetic_retinopathy', class_index: 3, class_label: 'Severe (3)', probability: 0.64, is_predicted_class: true },
      { disease_task: 'diabetic_retinopathy', class_index: 4, class_label: 'Prolif (4)', probability: 0.07, is_predicted_class: false },
    ],
    prediction_uncertainties: [
      { disease_task: 'diabetic_retinopathy', normalized_entropy: 0.61, margin_top2: 0.45, is_calibrated: false },
      { disease_task: 'glaucoma', normalized_entropy: 0.99, margin_from_threshold: 0.06, is_calibrated: false },
    ],
    prediction_explanations: [
      {
        id: '55555555-5555-4555-8555-555555555502',
        target_task: 'diabetic_retinopathy',
        target_class_label: 'Severe (3)',
        signedUrl: DEMO_HEATMAP_DR,
        disclaimer: 'Grad-CAM highlights spatial regions influencing model activation (Demo sample).',
      },
      {
        id: '55555555-5555-4555-8555-555555555503',
        target_task: 'glaucoma',
        target_class_label: 'Glaucoma (1)',
        signedUrl: DEMO_HEATMAP_GL,
        disclaimer: 'Grad-CAM highlights spatial regions influencing model activation (Demo sample).',
      },
    ],
    referral_recommendations: [
      {
        id: '66666666-6666-4666-8666-666666666602',
        recommendation_level: 'urgent_ophthalmology_referral',
        urgency: 'urgent',
        triggered_rules: ['URGENT_DR_GRADE', 'GLAUCOMA_SCREEN_POSITIVE', 'COEXISTING_DR_AND_GLAUCOMA_RISK', 'GLAUCOMA_BORDERLINE_BAND'],
        reasons: [
          'Demo DR grade (3) meets or exceeds urgent threshold (3).',
          'Demo glaucoma probability (0.560) meets threshold (0.500) and falls inside borderline uncertainty band.',
        ],
        disclaimer: 'Demo screening-support guidance only.',
      },
    ],
  };

  const review1 = {
    id: '77777777-7777-4777-8777-777777777701',
    screening_session_id: scr1.id,
    prediction_id: pred1.id,
    patient_id: pat1.id,
    review_status: 'completed',
    clinician_dr_grade: 2,
    clinician_glaucoma_assessment: 'negative',
    agrees_with_ai_dr: true,
    agrees_with_ai_glaucoma: true,
    clinical_findings: 'Demo clinician finding: consistent with moderate NPDR.',
    clinical_notes: 'Follow-up ophthalmology visit scheduled.',
    follow_up_plan: 'Retinal clinic evaluation within 4–6 weeks',
    referral_confirmed: true,
    reviewed_at: '2026-12-11T09:10:00.000Z',
  };

  const report1 = {
    id: '88888888-8888-4888-8888-888888888801',
    screening_session_id: scr1.id,
    patient_id: pat1.id,
    report_number: 'DEMO-RPT-20261210-01',
    report_format: 'json_and_pdf',
    status: 'generated',
    generated_at: '2026-12-11T09:15:00.000Z',
    report_payload: {
      reportNumber: 'DEMO-RPT-20261210-01',
      generatedAt: '2026-12-11T09:15:00.000Z',
      disclaimers: {
        modelPrediction: 'DEMO REPORT — Sample demonstration screening data only.',
      },
      patient: {
        id: pat1.id,
        externalPatientCode: pat1.external_patient_code,
        fullName: pat1.full_name,
        sexAtBirth: pat1.sex_at_birth,
      },
      screening: {
        id: scr1.id,
        screeningDate: scr1.screening_date,
        screeningType: scr1.screening_type,
        status: scr1.status,
      },
      images: [
        {
          id: img1.id,
          eyeSide: 'left',
          originalFilename: img1.original_filename,
          widthPx: 1024,
          heightPx: 1024,
          qualityGrade: 'gradable',
        },
      ],
      predictions: [
        {
          id: pred1.id,
          eyeSide: 'left',
          modelVersionTag: 'demo-efficientnet_b0-288',
          drSupported: true,
          drGrade: 2,
          drLabel: 'Moderate (2)',
          drConfidence: 0.78,
          glaucomaSupported: true,
          glaucomaDetected: false,
          glaucomaProbability: 0.14,
          uncertainPrediction: false,
        },
      ],
      aiAnalysis: {
        llmModelName: 'Qwen2.5-3B-Instruct (Demo)',
        summaryText:
          'Demo explanation: Model output indicates Grade 2 (Moderate DR) with uncalibrated confidence 78% and negative glaucoma screen (14%). Clinician review confirmed.',
      },
      doctorReviews: [
        {
          id: review1.id,
          reviewStatus: review1.review_status,
          clinicianDrGrade: review1.clinician_dr_grade,
          clinicianGlaucomaAssessment: review1.clinician_glaucoma_assessment,
          clinicalFindings: review1.clinical_findings,
          clinicalNotes: review1.clinical_notes,
        },
      ],
    },
  };

  return {
    profile: { ...DEMO_PROFILE },
    consents: [
      {
        id: 'c0000001',
        consent_type: 'screening_processing',
        granted: true,
        created_at: '2026-12-01T08:00:00.000Z',
      },
    ],
    patients: [pat1, pat2],
    images: [img1, img2],
    screenings: [scr2, scr1],
    predictions: [pred1, pred2],
    reviews: [review1],
    reports: [report1],
    batches: [],
    analyses: [],
  };
}

let demoStore = null;

export function resetDemoStore() {
  demoStore = createInitialStore();
}

function getStore() {
  if (!demoStore) demoStore = createInitialStore();
  return demoStore;
}

function makeUuid(prefix = 'demo') {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

function parseBody(data) {
  if (!data) return {};
  if (typeof data === 'string') {
    try {
      return JSON.parse(data);
    } catch {
      return {};
    }
  }
  return data;
}

function okResponse(config, data, status = 200, meta = null) {
  return {
    data: {
      success: true,
      data,
      ...(meta ? { meta } : {}),
    },
    status,
    statusText: 'OK',
    headers: {},
    config,
  };
}

export async function handleDemoApiRequest(config) {
  const store = getStore();
  const method = (config.method || 'get').toLowerCase();
  const rawUrl = config.url || '/';
  const path = rawUrl.split('?')[0];
  const params = config.params || {};

  // Health & System Status
  if (method === 'get' && path === '/health') {
    return okResponse(config, { status: 'ok', service: 'demo-isolated-mode' });
  }
  if (method === 'get' && path === '/system/ai-status') {
    return okResponse(config, {
      mode: 'DEMO_ISOLATED',
      retinalModel: {
        ready: true,
        reachable: true,
        architecture: 'RetinalMultiTaskModel(efficientnet_b0) [Demo]',
        backbone: 'efficientnet_b0',
        input_size: 288,
      },
      llm: {
        reachable: true,
        provider: 'demo-simulated',
        configuredModel: 'Qwen2.5-3B-Instruct (Demo)',
      },
      rag: {
        enabled: false,
        available: false,
        status: 'disabled',
      },
    });
  }
  if (method === 'get' && path === '/system/dashboard-summary') {
    const statusBreakdown = {};
    const trendMap = new Map();
    let pendingScreenings = 0;
    let awaitingReviewScreenings = 0;
    let completedScreenings = 0;
    let failedScreenings = 0;

    for (const s of store.screenings) {
      statusBreakdown[s.status] = (statusBreakdown[s.status] || 0) + 1;
      if (['created', 'images_uploaded', 'analyzing'].includes(s.status)) pendingScreenings += 1;
      else if (['predicted', 'under_review'].includes(s.status)) {
        awaitingReviewScreenings += 1;
        completedScreenings += 1;
      } else if (['reviewed', 'completed'].includes(s.status)) completedScreenings += 1;
      else if (s.status === 'failed') failedScreenings += 1;

      const day = (s.screening_date || '').slice(0, 10);
      if (day) trendMap.set(day, (trendMap.get(day) || 0) + 1);
    }

    return okResponse(config, {
      counts: {
        totalPatients: store.patients.length,
        totalScreenings: store.screenings.length,
        totalImages: store.images.length,
        pendingScreenings,
        awaitingReviewScreenings,
        completedScreenings,
        failedScreenings,
      },
      statusBreakdown,
      screeningTrend: Array.from(trendMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, screenings]) => ({ date, screenings })),
      recentScreenings: store.screenings.slice(0, 10),
      recentBatches: store.batches.slice(0, 5),
      latestPredictions: store.predictions.slice(0, 8).map((pr) => ({
        ...pr,
        patients: store.patients.find((p) => p.id === pr.patient_id) || null,
        retinal_images: store.images.find((i) => i.id === pr.image_id) || null,
      })),
      aiStatus: {
        retinalModel: {
          ready: true,
          reachable: true,
          architecture: 'RetinalMultiTaskModel(efficientnet_b0) [Demo]',
          backbone: 'efficientnet_b0',
          input_size: 288,
        },
        llm: { reachable: true, provider: 'demo-simulated', configuredModel: 'Qwen2.5-3B-Instruct (Demo)' },
        rag: { enabled: false, available: false, status: 'disabled' },
      },
      generatedAt: new Date().toISOString(),
    });
  }
  if (method === 'get' && path === '/rag/status') {
    return okResponse(config, {
      enabled: false,
      available: false,
      status: 'disabled',
      message: 'RetinaRAG is disabled in demo mode.',
    });
  }

  // Profile & Consents
  if (method === 'get' && path === '/profile') {
    return okResponse(config, store.profile);
  }
  if (method === 'patch' && path === '/profile') {
    const body = parseBody(config.data);
    store.profile = {
      ...store.profile,
      ...(body.fullName !== undefined ? { full_name: body.fullName } : {}),
      ...(body.phone !== undefined ? { phone: body.phone } : {}),
      ...(body.organization !== undefined ? { organization: body.organization } : {}),
      ...(body.licenseNumber !== undefined ? { license_number: body.licenseNumber } : {}),
      ...(body.specialization !== undefined ? { specialization: body.specialization } : {}),
    };
    return okResponse(config, store.profile);
  }
  if (method === 'get' && path === '/profile/consents') {
    return okResponse(config, store.consents);
  }
  if (method === 'post' && path === '/profile/consents') {
    const body = parseBody(config.data);
    const entry = {
      id: makeUuid('consent'),
      consent_type: body.consentType,
      granted: Boolean(body.granted),
      created_at: new Date().toISOString(),
    };
    store.consents.unshift(entry);
    return okResponse(config, entry, 201);
  }

  // Patients
  if (method === 'get' && path === '/patients') {
    let items = [...store.patients];
    if (params.consentStatus) {
      items = items.filter((p) => p.consent_status === params.consentStatus);
    }
    if (params.search) {
      const q = String(params.search).toLowerCase();
      items = items.filter(
        (p) =>
          p.full_name.toLowerCase().includes(q) ||
          p.external_patient_code.toLowerCase().includes(q)
      );
    }
    return okResponse(config, items, 200, {
      pagination: {
        page: 1,
        limit: Number(params.limit || 20),
        total: items.length,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      },
    });
  }
  if (method === 'post' && path === '/patients') {
    const body = parseBody(config.data);
    const created = {
      id: makeUuid('pat'),
      external_patient_code: body.externalPatientCode,
      full_name: body.fullName,
      date_of_birth: body.dateOfBirth || null,
      sex_at_birth: body.sexAtBirth || 'unknown',
      demographic_group: body.demographicGroup || null,
      contact_phone: body.contactPhone || null,
      contact_email: body.contactEmail || null,
      consent_status: body.consentStatus || 'pending',
      created_at: new Date().toISOString(),
      latestMedicalInformation: null,
    };
    store.patients.unshift(created);
    return okResponse(config, created, 201);
  }
  const patMatch = path.match(/^\/patients\/([^/]+)$/);
  if (patMatch) {
    const pid = patMatch[1];
    const pat = store.patients.find((p) => p.id === pid);
    if (method === 'get') return okResponse(config, pat || store.patients[0]);
    if (method === 'patch') {
      const body = parseBody(config.data);
      if (pat) {
        Object.assign(pat, {
          ...(body.fullName !== undefined ? { full_name: body.fullName } : {}),
          ...(body.consentStatus !== undefined ? { consent_status: body.consentStatus } : {}),
        });
      }
      return okResponse(config, pat);
    }
    if (method === 'delete') {
      store.patients = store.patients.filter((p) => p.id !== pid);
      return okResponse(config, { id: pid, deleted_at: new Date().toISOString() });
    }
  }
  const patSubMatch = path.match(/^\/patients\/([^/]+)\/(medical-info|timeline|screenings|reports|images)$/);
  if (patSubMatch) {
    const [, pid, sub] = patSubMatch;
    const pat = store.patients.find((p) => p.id === pid) || store.patients[0];
    if (sub === 'medical-info' && method === 'put') {
      const body = parseBody(config.data);
      pat.latestMedicalInformation = {
        diabetes_status: body.diabetesStatus,
        diabetes_duration_years: body.diabetesDurationYears,
        hba1c_percent: body.hba1cPercent,
        hypertension: body.hypertension,
        family_history_glaucoma: body.familyHistoryGlaucoma,
        intraocular_pressure_left_mmhg: body.intraocularPressureLeftMmhg,
        intraocular_pressure_right_mmhg: body.intraocularPressureRightMmhg,
        clinical_notes: body.clinicalNotes,
      };
      return okResponse(config, pat.latestMedicalInformation);
    }
    if (sub === 'timeline') {
      const patScreenings = store.screenings.filter((s) => s.patient_id === pid);
      return okResponse(config, {
        patientId: pid,
        disclaimer: 'DEMO longitudinal comparison — sample data only.',
        timeline: patScreenings.map((scr) => {
          const preds = store.predictions.filter((pr) => pr.screening_session_id === scr.id);
          return {
            screeningId: scr.id,
            screeningDate: scr.screening_date,
            status: scr.status,
            leftEyePrediction: preds.find((p) => p.eye_side === 'left') || null,
            rightEyePrediction: preds.find((p) => p.eye_side === 'right') || null,
          };
        }),
      });
    }
    if (sub === 'screenings') {
      return okResponse(config, store.screenings.filter((s) => s.patient_id === pid));
    }
    if (sub === 'images') {
      return okResponse(
        config,
        store.images
          .filter((img) => img.patient_id === pid)
          .map((img) => ({
            ...img,
            predictions: store.predictions.filter((p) => p.image_id === img.id),
          }))
      );
    }
    if (sub === 'reports') {
      return okResponse(config, store.reports.filter((r) => r.patient_id === pid));
    }
  }

  // Images
  if (method === 'post' && path === '/images/upload') {
    const fd = config.data;
    const pid = fd?.get ? fd.get('patientId') : store.patients[0]?.id;
    const eyeSide = fd?.get ? fd.get('eyeSide') : 'left';
    const file = fd?.get ? fd.get('image') : null;
    const createdImg = {
      id: makeUuid('img'),
      patient_id: pid,
      eye_side: eyeSide || 'left',
      original_filename: file?.name || 'demo_upload.png',
      mime_type: file?.type || 'image/png',
      width_px: 1024,
      height_px: 1024,
      signedUrl: eyeSide === 'right' ? DEMO_FUNDUS_RIGHT : DEMO_FUNDUS_LEFT,
      qualityAssessment: {
        quality_grade: 'gradable',
        quality_score: 0.93,
        notes: 'Demo sample upload quality check passed.',
      },
    };
    store.images.unshift(createdImg);
    return okResponse(config, createdImg, 201);
  }
  const imgMatch = path.match(/^\/images\/([^/]+)$/);
  if (imgMatch && method === 'get') {
    const img = store.images.find((i) => i.id === imgMatch[1]) || store.images[0];
    return okResponse(config, img);
  }

  // Screenings & Batches
  if (method === 'get' && path === '/screenings') {
    let items = [...store.screenings];
    if (params.patientId) items = items.filter((s) => s.patient_id === params.patientId);
    if (params.status) items = items.filter((s) => s.status === params.status);
    return okResponse(config, items, 200, {
      pagination: {
        page: 1,
        limit: Number(params.limit || 20),
        total: items.length,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      },
    });
  }
  if (method === 'post' && path === '/screenings') {
    const body = parseBody(config.data);
    const pat = store.patients.find((p) => p.id === body.patientId) || store.patients[0];
    const scr = {
      id: makeUuid('scr'),
      patient_id: pat.id,
      patients: {
        id: pat.id,
        external_patient_code: pat.external_patient_code,
        full_name: pat.full_name,
        consent_status: pat.consent_status,
      },
      screening_date: new Date().toISOString(),
      screening_type: body.screeningType || 'routine',
      status: 'images_uploaded',
      left_eye_image_id: body.leftEyeImageId || null,
      right_eye_image_id: body.rightEyeImageId || null,
    };
    store.screenings.unshift(scr);
    return okResponse(config, scr, 201);
  }
  if (method === 'get' && path === '/screenings/batches') {
    return okResponse(config, store.batches, 200, {
      pagination: {
        page: 1,
        limit: Number(params.limit || 20),
        total: store.batches.length,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      },
    });
  }
  if (method === 'post' && path === '/screenings/batches/validate-mapping') {
    const body = parseBody(config.data);
    const resolvedRows = (body.rows || []).map((row, index) => {
      const q = String(row.patientIdentifier || '').trim().toLowerCase();
      const pat = store.patients.find(
        (p) => p.id.toLowerCase() === q || p.external_patient_code.toLowerCase() === q
      );
      return {
        rowIndex: index + 1,
        patientIdentifier: row.patientIdentifier,
        filename: row.filename,
        eyeSide: row.eyeSide || 'unknown',
        matched: Boolean(pat),
        patient: pat || null,
        error: pat ? null : `No demo patient matching "${row.patientIdentifier}"`,
      };
    });
    const unmatchedCount = resolvedRows.filter((r) => !r.matched).length;
    return okResponse(config, {
      totalRows: resolvedRows.length,
      matchedCount: resolvedRows.length - unmatchedCount,
      unmatchedCount,
      rows: resolvedRows,
    });
  }
  if (method === 'post' && path === '/screenings/batches') {
    const body = parseBody(config.data);
    const batchId = makeUuid('batch');
    const items = (body.items || []).map((it) => {
      const pat = store.patients.find((p) => p.id === it.patientId) || store.patients[0];
      const img = store.images.find((i) => i.id === it.imageId) || store.images[0];
      const scrId = it.screeningSessionId || store.screenings[0]?.id;
      const pred = {
        ...store.predictions[0],
        id: makeUuid('pred'),
        screening_session_id: scrId,
        image_id: img.id,
        patient_id: pat.id,
        eye_side: img.eye_side || 'left',
        predicted_at: new Date().toISOString(),
      };
      store.predictions.unshift(pred);
      return {
        id: makeUuid('bitem'),
        batch_id: batchId,
        patient_id: pat.id,
        image_id: img.id,
        screening_session_id: scrId,
        prediction_id: pred.id,
        status: 'completed',
        error_message: null,
        patients: pat,
        retinal_images: img,
        screening_sessions: { id: scrId, screening_date: new Date().toISOString(), status: 'predicted' },
        predictions: pred,
      };
    });
    const batch = {
      id: batchId,
      batch_name: body.batchName || 'Demo Batch',
      status: 'completed',
      total_images: items.length,
      processed_images: items.length,
      failed_images: 0,
      created_at: new Date().toISOString(),
      items,
    };
    store.batches.unshift(batch);
    return okResponse(config, batch, 201);
  }
  const batchRetryMatch = path.match(/^\/screenings\/batches\/([^/]+)\/retry$/);
  if (batchRetryMatch && method === 'post') {
    const batch = store.batches.find((b) => b.id === batchRetryMatch[1]) || store.batches[0];
    return okResponse(config, batch);
  }
  const batchDetailMatch = path.match(/^\/screenings\/batches\/([^/]+)$/);
  if (batchDetailMatch && method === 'get') {
    const batch = store.batches.find((b) => b.id === batchDetailMatch[1]) || store.batches[0];
    return okResponse(config, batch);
  }
  const scrDetailMatch = path.match(/^\/screenings\/([^/]+)$/);
  if (scrDetailMatch && method === 'get') {
    const scr = store.screenings.find((s) => s.id === scrDetailMatch[1]) || store.screenings[0];
    return okResponse(config, {
      ...scr,
      images: store.images.filter(
        (img) =>
          img.screening_session_id === scr.id ||
          img.id === scr.left_eye_image_id ||
          img.id === scr.right_eye_image_id
      ),
      predictions: store.predictions.filter((p) => p.screening_session_id === scr.id),
      doctorReviews: store.reviews.filter((r) => r.screening_session_id === scr.id),
      reports: store.reports.filter((r) => r.screening_session_id === scr.id),
    });
  }
  const scrPredMatch = path.match(/^\/screenings\/([^/]+)\/predictions$/);
  if (scrPredMatch && method === 'get') {
    return okResponse(
      config,
      store.predictions.filter((p) => p.screening_session_id === scrPredMatch[1])
    );
  }

  // Predictions
  if (method === 'post' && path === '/predictions/analyze') {
    const body = parseBody(config.data);
    const scr = store.screenings.find((s) => s.id === body.screeningSessionId) || store.screenings[0];
    const img = store.images.find((i) => i.id === body.imageId) || store.images[0];
    scr.status = 'predicted';
    const pred = {
      ...store.predictions[0],
      id: makeUuid('pred'),
      screening_session_id: scr.id,
      image_id: img.id,
      patient_id: scr.patient_id,
      eye_side: img.eye_side || 'left',
      predicted_at: new Date().toISOString(),
      explanations: body.includeGradcam ? store.predictions[0].prediction_explanations : [],
      referralRecommendation: store.predictions[0].referral_recommendations[0],
    };
    store.predictions.unshift(pred);
    return okResponse(config, pred, 201);
  }

  // AI Analysis
  if (method === 'post' && path === '/ai-analysis') {
    const body = parseBody(config.data);
    const session = {
      analysisSession: {
        id: makeUuid('ana'),
        prediction_id: body.predictionId,
        audience: body.audience || 'clinician',
        llm_provider: 'demo-simulated',
        llm_model_name: 'Qwen2.5-3B-Instruct (Demo)',
        rag_status: 'disabled',
        status: 'completed',
      },
      llmExplanation: {
        provider: 'demo-simulated',
        modelName: 'Qwen2.5-3B-Instruct (Demo)',
        status: 'completed',
        isAiGenerated: true,
        text: `Demo Screening Summary (${body.audience || 'clinician'} view):\nThe sample retinal model output indicates Diabetic Retinopathy Grade 2 (Moderate DR) with uncalibrated softmax confidence of 78.0% and a negative glaucoma screening result (14.0%). This demonstration summary illustrates how Qwen2.5-3B-Instruct explains structured model outputs without modifying predictions or ruling out glaucoma clinically.`,
      },
      retrievedEvidence: [],
      messages: [
        { id: 'm1', role: 'user', content: 'Initial summary request' },
        { id: 'm2', role: 'assistant', content: 'Initial demo summary' },
      ],
    };
    store.analyses.unshift(session);
    return okResponse(config, session, 201);
  }
  const msgMatch = path.match(/^\/ai-analysis\/([^/]+)\/messages$/);
  if (msgMatch && method === 'post') {
    const body = parseBody(config.data);
    return okResponse(
      config,
      {
        analysisSessionId: msgMatch[1],
        questionMessage: { id: makeUuid('q'), role: 'user', content: body.question },
        answerMessage: {
          id: makeUuid('a'),
          role: 'assistant',
          content: `Demo reply regarding "${body.question}": All findings remain subject to qualified ophthalmology review.`,
        },
        evidence: [],
        ragStatus: 'disabled',
      },
      201
    );
  }

  // Reviews
  if (method === 'post' && path === '/reviews') {
    const body = parseBody(config.data);
    const scr = store.screenings.find((s) => s.id === body.screeningSessionId);
    if (scr && body.reviewStatus === 'completed') scr.status = 'reviewed';
    const created = {
      id: makeUuid('rev'),
      screening_session_id: body.screeningSessionId,
      prediction_id: body.predictionId || null,
      review_status: body.reviewStatus || 'completed',
      clinician_dr_grade: body.clinicianDrGrade ?? null,
      clinician_glaucoma_assessment: body.clinicianGlaucomaAssessment || 'not_assessed',
      clinical_findings: body.clinicalFindings || null,
      clinical_notes: body.clinicalNotes || null,
      follow_up_plan: body.followUpPlan || null,
      referral_confirmed: body.referralConfirmed ?? null,
      reviewed_at: new Date().toISOString(),
      aiVsClinicalComparison: {
        agreesWithAiDr: body.clinicianDrGrade !== null ? body.clinicianDrGrade === 2 : null,
        agreesWithAiGlaucoma: true,
      },
    };
    store.reviews.unshift(created);
    return okResponse(config, created, 201);
  }
  const revMatch = path.match(/^\/reviews\/([^/]+)$/);
  if (revMatch && method === 'patch') {
    const body = parseBody(config.data);
    const rev = store.reviews.find((r) => r.id === revMatch[1]) || store.reviews[0];
    Object.assign(rev, {
      ...(body.reviewStatus !== undefined ? { review_status: body.reviewStatus } : {}),
      ...(body.clinicianDrGrade !== undefined ? { clinician_dr_grade: body.clinicianDrGrade } : {}),
      ...(body.clinicalFindings !== undefined ? { clinical_findings: body.clinicalFindings } : {}),
      ...(body.clinicalNotes !== undefined ? { clinical_notes: body.clinicalNotes } : {}),
    });
    return okResponse(config, rev);
  }

  // Reports
  if (method === 'get' && path === '/reports/batches') {
    return okResponse(
      config,
      store.reports.filter((r) => r.report_scope === 'batch')
    );
  }
  const batchReportGenMatch = path.match(/^\/reports\/batches\/([^/]+)\/generate$/);
  if (batchReportGenMatch && method === 'post') {
    const bid = batchReportGenMatch[1];
    const batch = store.batches.find((b) => b.id === bid) || store.batches[0];
    const rep = {
      id: makeUuid('brpt'),
      report_scope: 'batch',
      batch_id: batch?.id || bid,
      report_number: `DEMO-BATCH-RPT-${Date.now().toString().slice(-6)}`,
      report_format: 'json_and_pdf',
      status: 'generated',
      generated_at: new Date().toISOString(),
      report_payload: {
        reportNumber: `DEMO-BATCH-RPT-${Date.now().toString().slice(-6)}`,
        generatedAt: new Date().toISOString(),
        reportScope: 'batch',
        batchId: batch?.id || bid,
        batchName: batch?.batch_name || 'Demo Batch',
        batchStatus: batch?.status || 'completed',
        summary: {
          totalImages: batch?.total_images || 0,
          completed: batch?.processed_images || 0,
          failedOrIncomplete: batch?.failed_images || 0,
        },
        items: (batch?.items || []).map((it) => ({
          batchId: batch?.id || bid,
          patientId: it.patient_id,
          patientCode: it.patients?.external_patient_code,
          patientName: it.patients?.full_name,
          screeningId: it.screening_session_id,
          imageId: it.image_id,
          originalFilename: it.retinal_images?.original_filename,
          eyeSide: it.retinal_images?.eye_side || 'unknown',
          drGrade: it.predictions?.dr_grade ?? null,
          drLabel: it.predictions?.dr_label ?? null,
          glaucomaDetected: it.predictions?.glaucoma_detected ?? null,
          glaucomaProbability: it.predictions?.glaucoma_probability ?? null,
          processingStatus: it.status,
          screeningDate: it.screening_sessions?.screening_date,
        })),
      },
    };
    store.reports.unshift(rep);
    return okResponse(config, rep, 201);
  }
  const batchCsvMatch = path.match(/^\/reports\/batches\/([^/]+)\/csv$/);
  if (batchCsvMatch && method === 'get') {
    const csv = 'batch_id,patient_id,patient_code,screening_id,image_id,eye_side,dr_grade,glaucoma_detected,processing_status,screening_date\r\n';
    return {
      data: new Blob([csv], { type: 'text/csv' }),
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    };
  }
  const batchPdfMatch = path.match(/^\/reports\/batches\/([^/]+)\/pdf$/);
  if (batchPdfMatch && method === 'get') {
    return {
      data: new Blob(['%PDF-1.4\n% Demo batch PDF\n'], { type: 'application/pdf' }),
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    };
  }
  if (method === 'post' && path === '/reports/generate') {
    const body = parseBody(config.data);
    const scr = store.screenings.find((s) => s.id === body.screeningSessionId) || store.screenings[0];
    const pat = store.patients.find((p) => p.id === scr.patient_id) || store.patients[0];
    const rep = {
      ...store.reports[0],
      id: makeUuid('rpt'),
      screening_session_id: scr.id,
      patient_id: pat.id,
      report_number: `DEMO-RPT-${Date.now().toString().slice(-6)}`,
      generated_at: new Date().toISOString(),
      report_payload: {
        ...store.reports[0].report_payload,
        patient: {
          id: pat.id,
          externalPatientCode: pat.external_patient_code,
          fullName: pat.full_name,
        },
        screening: {
          id: scr.id,
          screeningDate: scr.screening_date,
          screeningType: scr.screening_type,
          status: scr.status,
        },
      },
    };
    store.reports.unshift(rep);
    return okResponse(config, rep, 201);
  }
  const repPdfMatch = path.match(/^\/reports\/([^/]+)\/pdf$/);
  if (repPdfMatch && method === 'get') {
    const demoPdfText = '%PDF-1.4\n% Demo isolated screening report placeholder\n';
    return {
      data: new Blob([demoPdfText], { type: 'application/pdf' }),
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    };
  }
  const repMatch = path.match(/^\/reports\/([^/]+)$/);
  if (repMatch && method === 'get') {
    const rep = store.reports.find((r) => r.id === repMatch[1]) || store.reports[0];
    return okResponse(config, rep);
  }

  // Research Analytics
  if (method === 'get' && path === '/research/models') {
    return okResponse(config, [
      {
        id: 'm-1',
        display_name: 'Retinal Multi-Task Model (EfficientNet-B0) [Demo]',
        architecture: 'RetinalMultiTaskModel(efficientnet_b0)',
        supports_dr: true,
        dr_num_classes: 5,
        supports_glaucoma: true,
        is_active: true,
        is_foundation_candidate: false,
        description: 'Demo sample entry mirroring the EfficientNet-B0 multi-task architecture.',
        model_versions: [{ id: 'mv-1', version_tag: 'demo-efficientnet_b0-288', input_size: 288 }],
      },
      {
        id: 'm-2',
        display_name: 'RETFound Foundation Model Candidate [Demo]',
        architecture: 'RETFound_MAE_ViT_Large',
        supports_dr: true,
        dr_num_classes: 5,
        supports_glaucoma: true,
        is_active: false,
        is_foundation_candidate: true,
        description: 'Inactive comparison candidate slot for research evaluation.',
        model_versions: [{ id: 'mv-2', version_tag: 'demo-retfound-candidate', input_size: 224 }],
      },
    ]);
  }
  if (method === 'get' && path === '/research/datasets') {
    return okResponse(config, [
      {
        id: 'ds-1',
        dataset_key: 'demo-odir-aptos-val',
        name: 'Demo Internal Validation Split',
        source_name: 'ODIR + APTOS (Sample)',
        split_role: 'validation',
        is_locked_external: false,
        total_samples: 1200,
        dr_labeled_samples: 1200,
        glaucoma_labeled_samples: 720,
      },
      {
        id: 'ds-2',
        dataset_key: 'demo-external-cohort',
        name: 'Demo Locked External Validation Cohort',
        source_name: 'External Clinic Sample',
        split_role: 'external_validation',
        is_locked_external: true,
        total_samples: 450,
        dr_labeled_samples: 450,
        glaucoma_labeled_samples: 450,
      },
    ]);
  }
  if (method === 'get' && path === '/research/evaluations') {
    let evals = [
      {
        id: 'ev-1',
        is_external_validation: false,
        sample_count: 1200,
        dr_accuracy: 0.81,
        dr_macro_f1: 0.72,
        dr_qwk: 0.84,
        glaucoma_sensitivity: 0.82,
        glaucoma_specificity: 0.88,
        glaucoma_roc_auc: 0.90,
        model_versions: { version_tag: 'demo-efficientnet_b0-288' },
        research_datasets: { dataset_key: 'demo-odir-aptos-val', name: 'Demo Validation Split' },
        confusion_matrix: [
          [420, 18, 8, 1, 0],
          [22, 130, 24, 3, 1],
          [9, 21, 275, 16, 4],
          [1, 3, 18, 98, 9],
          [0, 1, 4, 11, 103],
        ],
      },
      {
        id: 'ev-2',
        is_external_validation: true,
        sample_count: 450,
        dr_accuracy: 0.77,
        dr_macro_f1: 0.68,
        dr_qwk: 0.80,
        glaucoma_sensitivity: 0.79,
        glaucoma_specificity: 0.85,
        glaucoma_roc_auc: 0.87,
        model_versions: { version_tag: 'demo-efficientnet_b0-288' },
        research_datasets: { dataset_key: 'demo-external-cohort', name: 'Demo External Cohort' },
      },
    ];
    if (params.externalOnly === 'true') {
      evals = evals.filter((e) => e.is_external_validation);
    }
    return okResponse(config, evals);
  }
  if (method === 'get' && path === '/research/fairness') {
    return okResponse(config, [
      {
        id: 'f-1',
        grouping_attribute: 'dataset_source',
        group_value: 'ODIR (Demo)',
        sample_count: 720,
        missing_metadata_count: 0,
        dr_macro_f1: 0.71,
        glaucoma_sensitivity: 0.82,
        glaucoma_specificity: 0.88,
      },
      {
        id: 'f-2',
        grouping_attribute: 'dataset_source',
        group_value: 'APTOS (Demo)',
        sample_count: 480,
        missing_metadata_count: 480,
        dr_macro_f1: 0.74,
        glaucoma_sensitivity: null,
        glaucoma_specificity: null,
      },
    ]);
  }
  if (method === 'get' && path === '/research/comparisons') {
    return okResponse(config, [
      {
        id: 'cmp-1',
        comparison_name: 'Demo EfficientNet-B0 vs RETFound Slot',
        baseline: { version_tag: 'demo-efficientnet_b0-288' },
        candidate: { version_tag: 'demo-retfound-candidate' },
        metric_deltas: { note: 'Sample comparison placeholder in demo mode only' },
      },
    ]);
  }

  return okResponse(config, {});
}
