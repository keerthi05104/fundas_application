import PDFDocument from 'pdfkit';
import { SAFETY_DISCLAIMERS } from '../constants/clinical.js';

/**
 * Generates a structured PDF screening report buffer containing patient metadata,
 * screening date, eye identification, model predictions & probabilities, uncertainty,
 * image quality, AI-generated explanation, evidence references (if available),
 * referral-support guidance, doctor review status, and mandatory clinical disclaimers.
 */
export function generateScreeningReportPdf(reportPayload) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 45, size: 'A4' });
    const chunks = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const addSectionHeader = (title) => {
      doc.moveDown(0.7);
      doc.fontSize(12).font('Helvetica-Bold').fillColor('#0f172a').text(title);
      doc.moveTo(45, doc.y + 2).lineTo(550, doc.y + 2).strokeColor('#cbd5e1').stroke();
      doc.moveDown(0.4);
      doc.font('Helvetica').fontSize(9.5).fillColor('#1e293b');
    };

    const addKeyValue = (label, value) => {
      doc.font('Helvetica-Bold').text(`${label}: `, { continued: true });
      doc.font('Helvetica').text(value ?? 'N/A');
    };

    // Header
    doc.fontSize(16).font('Helvetica-Bold').fillColor('#0f172a').text('Retinal Disease Screening Support Report');
    doc.fontSize(9).font('Helvetica').fillColor('#475569').text(
      `Report #: ${reportPayload.reportNumber}   |   Generated: ${reportPayload.generatedAt}`
    );
    doc.moveDown(0.5);
    doc.rect(45, doc.y, 505, 34).fillAndStroke('#fef3c7', '#f59e0b');
    doc.fillColor('#92400e').fontSize(8.5).font('Helvetica-Bold').text(
      'CLINICAL SAFETY NOTICE: ',
      53,
      doc.y + 7,
      { continued: true, width: 490 }
    );
    doc.font('Helvetica').text(SAFETY_DISCLAIMERS.MODEL_PREDICTION, { width: 490 });
    doc.moveDown(1.2);

    // Patient & Screening Summary
    addSectionHeader('1. Patient & Screening Information');
    addKeyValue('Patient Code', reportPayload.patient?.externalPatientCode);
    addKeyValue('Patient Name', reportPayload.patient?.fullName);
    addKeyValue('Screening ID', reportPayload.screening?.id);
    addKeyValue('Screening Date', reportPayload.screening?.screeningDate);
    addKeyValue('Screening Type', reportPayload.screening?.screeningType);

    // Eye & Image Quality
    addSectionHeader('2. Retinal Image & Quality Status');
    const images = reportPayload.images || [];
    if (images.length === 0) {
      doc.text('No retinal images linked to this screening.');
    } else {
      for (const img of images) {
        addKeyValue(
          `Eye (${img.eyeSide})`,
          `File: ${img.originalFilename} | Resolution: ${img.widthPx || '?'}x${img.heightPx || '?'} | Quality: ${img.qualityGrade || 'pending'}`
        );
      }
    }

    // Original Model Predictions
    addSectionHeader('3. AI Model Predictions (Model-Generated)');
    const preds = reportPayload.predictions || [];
    if (preds.length === 0) {
      doc.text('No completed model predictions recorded.');
    } else {
      for (const pred of preds) {
        doc.font('Helvetica-Bold').text(
          `Eye: ${pred.eyeSide} | Model: ${pred.modelVersionTag || 'unknown'} (${pred.backboneName || 'unknown'})`
        );
        doc.font('Helvetica');
        if (pred.drSupported) {
          addKeyValue('  Diabetic Retinopathy (DR)', `Grade ${pred.drGrade} - ${pred.drLabel} (Confidence: ${pred.drConfidence ?? 'N/A'})`);
        }
        if (pred.glaucomaSupported) {
          addKeyValue(
            '  Glaucoma Screening',
            `Detected=${pred.glaucomaDetected} (Prob: ${pred.glaucomaProbability ?? 'N/A'}, Threshold: ${pred.glaucomaThreshold ?? 0.5})`
          );
        }
        addKeyValue('  Uncertain Prediction Flag', pred.uncertainPrediction ? `YES (${pred.uncertaintyReason || 'threshold triggered'})` : 'No');
        if (Array.isArray(pred.probabilities) && pred.probabilities.length > 0) {
          const probStr = pred.probabilities
            .map((p) => `${p.diseaseTask}:${p.classLabel}=${Number(p.probability).toFixed(4)}`)
            .join(' | ');
          doc.fontSize(8.5).fillColor('#475569').text(`  Probabilities: ${probStr}`);
          doc.fontSize(9.5).fillColor('#1e293b');
        }
        doc.moveDown(0.3);
      }
      doc.fontSize(8.5).fillColor('#475569').text(SAFETY_DISCLAIMERS.CALIBRATION_NOTE);
      doc.text(SAFETY_DISCLAIMERS.GLAUCOMA_SCREENING);
      doc.fontSize(9.5).fillColor('#1e293b');
    }

    // Referral Support
    addSectionHeader('4. Referral-Support Guidance (Non-Diagnostic)');
    const referrals = reportPayload.referralRecommendations || [];
    if (referrals.length === 0) {
      doc.text('No referral-support recommendations generated.');
    } else {
      for (const ref of referrals) {
        addKeyValue('Level', `${ref.recommendationLevel} (Urgency: ${ref.urgency})`);
        if (Array.isArray(ref.reasons) && ref.reasons.length > 0) {
          doc.text(`Reasons: ${ref.reasons.join('; ')}`);
        }
      }
    }
    doc.fontSize(8.5).fillColor('#475569').text(SAFETY_DISCLAIMERS.REFERRAL_SUPPORT);
    doc.fontSize(9.5).fillColor('#1e293b');

    // AI Explanation & Evidence
    addSectionHeader('5. AI-Generated Screening Explanation');
    if (reportPayload.aiAnalysis) {
      addKeyValue('LLM Model', `${reportPayload.aiAnalysis.llmModelName} (${reportPayload.aiAnalysis.llmProvider})`);
      addKeyValue('RAG Status', reportPayload.aiAnalysis.ragStatus);
      doc.moveDown(0.2);
      doc.text(reportPayload.aiAnalysis.summaryText || 'No summary text.');
      const evidence = reportPayload.aiAnalysis.evidence || [];
      if (evidence.length > 0) {
        doc.moveDown(0.3);
        doc.font('Helvetica-Bold').text('Evidence References:');
        doc.font('Helvetica');
        for (const ev of evidence) {
          doc.text(`- ${ev.sourceTitle}${ev.sourceUrl ? ` (${ev.sourceUrl})` : ''}`);
        }
      }
    } else {
      doc.text('No AI explanation session recorded for this screening.');
    }

    // Doctor Review
    addSectionHeader('6. Qualified Clinician / Doctor Review (Separate from AI Outputs)');
    const reviews = reportPayload.doctorReviews || [];
    if (reviews.length === 0) {
      doc.text('Pending qualified clinician review.');
    } else {
      for (const rev of reviews) {
        addKeyValue('Review Status', rev.reviewStatus);
        addKeyValue('Clinician DR Grade', rev.clinicianDrGrade !== null && rev.clinicianDrGrade !== undefined ? String(rev.clinicianDrGrade) : 'Not recorded');
        addKeyValue('Clinician Glaucoma Assessment', rev.clinicianGlaucomaAssessment || 'Not recorded');
        addKeyValue('Clinical Findings', rev.clinicalFindings || 'None recorded');
        addKeyValue('Clinical Notes', rev.clinicalNotes || 'None recorded');
        addKeyValue('Reviewed At', rev.reviewedAt || 'Pending');
      }
    }

    doc.end();
  });
}

/**
 * Generates a consolidated batch screening summary PDF containing batch metadata
 * and per-image screening/prediction rows.
 */
export function generateBatchReportPdf(batchReportPayload) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4', layout: 'landscape' });
    const chunks = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(15).font('Helvetica-Bold').fillColor('#0f172a').text(
      'Consolidated Batch Retinal Screening Report'
    );
    doc.fontSize(9).font('Helvetica').fillColor('#475569').text(
      `Report #: ${batchReportPayload.reportNumber}  |  Batch ID: ${batchReportPayload.batchId}  |  Batch Name: ${batchReportPayload.batchName}  |  Generated: ${batchReportPayload.generatedAt}`
    );
    doc.moveDown(0.5);

    doc.rect(40, doc.y, 760, 26).fillAndStroke('#fef3c7', '#f59e0b');
    doc.fillColor('#92400e').fontSize(8).font('Helvetica-Bold').text(
      'NOTICE: ',
      48,
      doc.y + 8,
      { continued: true, width: 740 }
    );
    doc.font('Helvetica').text(SAFETY_DISCLAIMERS.MODEL_PREDICTION, { width: 740 });
    doc.moveDown(1.2);

    const summary = batchReportPayload.summary || {};
    doc.fontSize(9.5).fillColor('#0f172a').font('Helvetica-Bold').text(
      `Batch Status: ${batchReportPayload.batchStatus}   |   Total Images: ${summary.totalImages ?? 0}   |   Completed: ${summary.completed ?? 0}   |   Failed / Incomplete: ${summary.failedOrIncomplete ?? 0}`
    );
    doc.moveDown(0.6);

    const cols = [
      { label: 'Patient Code', x: 40, w: 85 },
      { label: 'Eye', x: 128, w: 45 },
      { label: 'Image / File', x: 176, w: 125 },
      { label: 'DR Grade', x: 304, w: 95 },
      { label: 'Glaucoma', x: 402, w: 95 },
      { label: 'Status', x: 500, w: 70 },
      { label: 'Screening Date', x: 573, w: 105 },
      { label: 'Notes / Error', x: 681, w: 120 },
    ];

    const drawHeader = () => {
      const y = doc.y;
      doc.rect(40, y, 761, 18).fill('#0f2942');
      doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8);
      for (const c of cols) {
        doc.text(c.label, c.x + 2, y + 5, { width: c.w - 4, ellipsis: true });
      }
      doc.y = y + 22;
      doc.fillColor('#1e293b').font('Helvetica').fontSize(7.5);
    };

    drawHeader();

    for (const row of batchReportPayload.items || []) {
      if (doc.y > 520) {
        doc.addPage({ margin: 40, size: 'A4', layout: 'landscape' });
        drawHeader();
      }
      const rowY = doc.y;
      const values = [
        row.patientCode || row.patientId?.slice(0, 8) || '—',
        row.eyeSide || 'unknown',
        row.originalFilename || row.imageId?.slice(0, 8) || '—',
        row.drGrade !== null && row.drGrade !== undefined
          ? `${row.drGrade} (${row.drLabel || ''})`
          : '—',
        row.glaucomaDetected !== null && row.glaucomaDetected !== undefined
          ? `${row.glaucomaDetected ? 'Pos' : 'Neg'} (${row.glaucomaProbability !== null ? (Number(row.glaucomaProbability) * 100).toFixed(1) + '%' : '—'})`
          : '—',
        row.processingStatus || '—',
        row.screeningDate ? String(row.screeningDate).slice(0, 16).replace('T', ' ') : '—',
        row.errorMessage || (row.processingStatus !== 'completed' ? 'Incomplete' : 'OK'),
      ];
      cols.forEach((c, idx) => {
        doc.text(values[idx], c.x + 2, rowY, { width: c.w - 4, ellipsis: true });
      });
      doc.y = rowY + 18;
      doc.moveTo(40, doc.y - 3).lineTo(801, doc.y - 3).strokeColor('#e2e8f0').stroke();
    }

    doc.end();
  });
}
