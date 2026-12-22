import { httpClient } from '../api/httpClient.js';

export const analyticsService = {
  async listModels(signal) {
    const res = await httpClient.get('/research/models', { signal });
    return res.data.data || [];
  },

  async listDatasets(signal) {
    const res = await httpClient.get('/research/datasets', { signal });
    return res.data.data || [];
  },

  async listEvaluations({ modelVersionId = '', externalOnly = false } = {}, signal) {
    const params = {};
    if (modelVersionId) params.modelVersionId = modelVersionId;
    if (externalOnly) params.externalOnly = 'true';
    const res = await httpClient.get('/research/evaluations', { params, signal });
    return res.data.data || [];
  },

  async listComparisons(signal) {
    const res = await httpClient.get('/research/comparisons', { signal });
    return res.data.data || [];
  },

  async listFairnessEvaluations({ modelVersionId = '' } = {}, signal) {
    const params = {};
    if (modelVersionId) params.modelVersionId = modelVersionId;
    const res = await httpClient.get('/research/fairness', { params, signal });
    return res.data.data || [];
  },
};
