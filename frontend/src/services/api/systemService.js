import { httpClient } from './httpClient.js';

export const systemService = {
  async getHealth(signal) {
    const res = await httpClient.get('/health', { signal });
    return res.data.data;
  },

  async getModelStatus(signal) {
    const res = await httpClient.get('/system/model-status', { signal });
    return res.data.data;
  },

  async getAiStatus(signal) {
    const res = await httpClient.get('/system/ai-status', { signal });
    return res.data.data;
  },

  async getDashboardSummary(signal) {
    const res = await httpClient.get('/system/dashboard-summary', { signal });
    return res.data.data;
  },

  async getProfile(signal) {
    const res = await httpClient.get('/profile', { signal });
    return res.data.data;
  },

  async updateProfile(payload) {
    const res = await httpClient.patch('/profile', payload);
    return res.data.data;
  },

  async getConsents(signal) {
    const res = await httpClient.get('/profile/consents', { signal });
    return res.data.data;
  },

  async recordConsent(payload) {
    const res = await httpClient.post('/profile/consents', payload);
    return res.data.data;
  },

  async getRagStatus(signal) {
    const res = await httpClient.get('/rag/status', { signal });
    return res.data.data;
  },
};
