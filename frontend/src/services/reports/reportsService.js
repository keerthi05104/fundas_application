import { httpClient } from '../api/httpClient.js';

export const reportsService = {
  async generateReport({ screeningSessionId, format = 'json_and_pdf' }) {
    const res = await httpClient.post('/reports/generate', {
      screeningSessionId,
      format,
    });
    return res.data.data;
  },

  async getReport(reportId, signal) {
    const res = await httpClient.get(`/reports/${reportId}`, { signal });
    return res.data.data;
  },

  async downloadReportPdf(reportId) {
    const res = await httpClient.get(`/reports/${reportId}/pdf`, {
      responseType: 'blob',
    });
    return res.data;
  },

  async listBatchReports(signal) {
    const res = await httpClient.get('/reports/batches', { signal });
    return res.data.data || [];
  },

  async generateBatchReport(batchId, format = 'json_and_pdf') {
    const res = await httpClient.post(`/reports/batches/${batchId}/generate`, { format });
    return res.data.data;
  },

  async downloadBatchCsv(batchId) {
    const res = await httpClient.get(`/reports/batches/${batchId}/csv`, {
      responseType: 'blob',
    });
    return res.data;
  },

  async downloadBatchPdf(batchId) {
    const res = await httpClient.get(`/reports/batches/${batchId}/pdf`, {
      responseType: 'blob',
    });
    return res.data;
  },
};
