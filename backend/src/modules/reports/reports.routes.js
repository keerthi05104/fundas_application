import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { recordAuditLog } from '../../middleware/audit-log.js';
import { CLINICAL_STAFF_ROLES, USER_ROLES } from '../../constants/clinical.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { sendCreated, sendSuccess } from '../../utils/api-response.js';
import { singleUuidParamSchema } from '../../validators/common.js';
import { generateReportSchema } from './reports.validator.js';
import {
  exportBatchCsv,
  exportBatchPdfBuffer,
  generateConsolidatedBatchReport,
  generateScreeningReport,
  getConsolidatedBatchReports,
  getReportDetail,
  getReportPdfBuffer,
} from './reports.service.js';

const router = Router();
const reportIdParams = singleUuidParamSchema('reportId');
const batchIdParams = singleUuidParamSchema('batchId');

router.use(authenticate);

router.post(
  '/generate',
  authorize(...CLINICAL_STAFF_ROLES),
  validateBody(generateReportSchema),
  asyncHandler(async (req, res) => {
    const report = await generateScreeningReport(req.supabase, {
      userId: req.user.id,
      screeningSessionId: req.validatedBody.screeningSessionId,
      format: req.validatedBody.format,
    });
    await recordAuditLog({
      req,
      action: 'report.generated',
      resourceType: 'screening_reports',
      resourceId: report.id,
      statusCode: 201,
      metadata: {
        reportNumber: report.report_number,
        format: report.report_format,
      },
    });
    return sendCreated(res, report, 'Screening report generated');
  })
);

router.get(
  '/batches',
  authorize(...CLINICAL_STAFF_ROLES),
  asyncHandler(async (req, res) => {
    const reports = await getConsolidatedBatchReports(req.supabase);
    return sendSuccess(res, reports);
  })
);

router.post(
  '/batches/:batchId/generate',
  authorize(...CLINICAL_STAFF_ROLES),
  validateParams(batchIdParams),
  asyncHandler(async (req, res) => {
    const report = await generateConsolidatedBatchReport(req.supabase, {
      userId: req.user.id,
      batchId: req.validatedParams.batchId,
      format: req.body?.format || 'json_and_pdf',
    });
    await recordAuditLog({
      req,
      action: 'batch_report.generated',
      resourceType: 'screening_reports',
      resourceId: report.id,
      statusCode: 201,
      metadata: {
        batchId: req.validatedParams.batchId,
        reportNumber: report.report_number,
      },
    });
    return sendCreated(res, report, 'Consolidated batch report generated');
  })
);

router.get(
  '/batches/:batchId/csv',
  authorize(...CLINICAL_STAFF_ROLES),
  validateParams(batchIdParams),
  asyncHandler(async (req, res) => {
    const { csv, filename } = await exportBatchCsv(
      req.supabase,
      req.validatedParams.batchId
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(csv);
  })
);

router.get(
  '/batches/:batchId/pdf',
  authorize(...CLINICAL_STAFF_ROLES),
  validateParams(batchIdParams),
  asyncHandler(async (req, res) => {
    const { buffer, filename } = await exportBatchPdfBuffer(
      req.supabase,
      req.validatedParams.batchId
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    return res.send(buffer);
  })
);

router.get(
  '/:reportId',
  authorize(...CLINICAL_STAFF_ROLES, USER_ROLES.PATIENT),
  validateParams(reportIdParams),
  asyncHandler(async (req, res) => {
    const report = await getReportDetail(
      req.supabase,
      req.validatedParams.reportId,
      req.user
    );
    return sendSuccess(res, report);
  })
);

router.get(
  '/:reportId/pdf',
  authorize(...CLINICAL_STAFF_ROLES, USER_ROLES.PATIENT),
  validateParams(reportIdParams),
  asyncHandler(async (req, res) => {
    const { buffer, filename } = await getReportPdfBuffer(
      req.supabase,
      req.validatedParams.reportId
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    return res.send(buffer);
  })
);

export default router;
