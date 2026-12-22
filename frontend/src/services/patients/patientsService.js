import { httpClient } from '../api/httpClient.js';

export const patientsService = {
  async listPatients({ page = 1, limit = 20, search = '', consentStatus = '' } = {}, signal) {
    const params = { page, limit };
    if (search.trim()) params.search = search.trim();
    if (consentStatus) params.consentStatus = consentStatus;

    const res = await httpClient.get('/patients', { params, signal });
    return {
      items: res.data.data || [],
      pagination: res.data.meta?.pagination || {
        page,
        limit,
        total: 0,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      },
    };
  },

  async createPatient(payload) {
    const res = await httpClient.post('/patients', payload);
    return res.data.data;
  },

  async getPatient(patientId, signal) {
    const res = await httpClient.get(`/patients/${patientId}`, { signal });
    return res.data.data;
  },

  async updatePatient(patientId, payload) {
    const res = await httpClient.patch(`/patients/${patientId}`, payload);
    return res.data.data;
  },

  async deletePatient(patientId) {
    const res = await httpClient.delete(`/patients/${patientId}`);
    return res.data.data;
  },

  async upsertMedicalInfo(patientId, payload) {
    const res = await httpClient.put(`/patients/${patientId}/medical-info`, payload);
    return res.data.data;
  },

  async getTimeline(patientId, signal) {
    const res = await httpClient.get(`/patients/${patientId}/timeline`, { signal });
    return res.data.data;
  },

  async getPatientScreenings(patientId, signal) {
    const res = await httpClient.get(`/patients/${patientId}/screenings`, { signal });
    return res.data.data || [];
  },

  async getPatientImages(patientId, signal) {
    const res = await httpClient.get(`/patients/${patientId}/images`, { signal });
    return res.data.data || [];
  },

  async getPatientReports(patientId, signal) {
    const res = await httpClient.get(`/patients/${patientId}/reports`, { signal });
    return res.data.data || [];
  },
};
