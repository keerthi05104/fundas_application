import { httpClient } from '../api/httpClient.js';

export const screeningService = {
  async uploadImage(
    {
      file,
      patientId,
      screeningSessionId = '',
      eyeSide = 'unknown',
      cameraModel = '',
      fieldOfView = '',
      dilationStatus = 'unknown',
    },
    onProgress
  ) {
    const formData = new FormData();
    formData.append('image', file);
    formData.append('patientId', patientId);
    if (screeningSessionId) formData.append('screeningSessionId', screeningSessionId);
    formData.append('eyeSide', eyeSide);
    if (cameraModel) formData.append('cameraModel', cameraModel);
    if (fieldOfView) formData.append('fieldOfView', fieldOfView);
    if (dilationStatus) formData.append('dilationStatus', dilationStatus);

    const res = await httpClient.post('/images/upload', formData, {
      onUploadProgress: (evt) => {
        if (onProgress && evt.total) {
          onProgress(Math.round((evt.loaded * 100) / evt.total));
        }
      },
    });
    return res.data.data;
  },

  async getImage(imageId, signal) {
    const res = await httpClient.get(`/images/${imageId}`, { signal });
    return res.data.data;
  },

  async deleteImage(imageId) {
    const res = await httpClient.delete(`/images/${imageId}`);
    return res.data.data;
  },

  async recordImageQuality(imageId, payload) {
    const res = await httpClient.post(`/images/${imageId}/quality`, payload);
    return res.data.data;
  },

  async createScreening(payload) {
    const res = await httpClient.post('/screenings', payload);
    return res.data.data;
  },

  async listScreenings({ page = 1, limit = 20, patientId = '', status = '' } = {}, signal) {
    const params = { page, limit };
    if (patientId) params.patientId = patientId;
    if (status) params.status = status;

    const res = await httpClient.get('/screenings', { params, signal });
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

  async getScreeningDetail(screeningId, signal) {
    const res = await httpClient.get(`/screenings/${screeningId}`, { signal });
    return res.data.data;
  },

  async getScreeningPredictions(screeningId, signal) {
    const res = await httpClient.get(`/screenings/${screeningId}/predictions`, { signal });
    return res.data.data || [];
  },

  async listBatches({ page = 1, limit = 20 } = {}, signal) {
    const res = await httpClient.get('/screenings/batches', {
      params: { page, limit },
      signal,
    });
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

  async validateCsvMapping(rows) {
    const res = await httpClient.post('/screenings/batches/validate-mapping', { rows });
    return res.data.data;
  },

  async createBatchScreening(payload) {
    const res = await httpClient.post('/screenings/batches', payload, {
      timeout: 120000,
    });
    return res.data.data;
  },

  async retryBatch(batchId, payload = {}) {
    const res = await httpClient.post(`/screenings/batches/${batchId}/retry`, payload, {
      timeout: 120000,
    });
    return res.data.data;
  },

  async getBatchStatus(batchId, signal) {
    const res = await httpClient.get(`/screenings/batches/${batchId}`, { signal });
    return res.data.data;
  },

  async analyzePrediction(payload) {
    const res = await httpClient.post('/predictions/analyze', payload, {
      timeout: 90000,
    });
    return res.data.data;
  },

  async getPrediction(predictionId, signal) {
    const res = await httpClient.get(`/predictions/${predictionId}`, { signal });
    return res.data.data;
  },

  async createAiAnalysis(payload) {
    const res = await httpClient.post('/ai-analysis', payload, {
      timeout: 90000,
    });
    return res.data.data;
  },

  async getAiAnalysis(analysisId, signal) {
    const res = await httpClient.get(`/ai-analysis/${analysisId}`, { signal });
    return res.data.data;
  },

  async sendAiFollowUp(analysisId, payload) {
    const res = await httpClient.post(`/ai-analysis/${analysisId}/messages`, payload, {
      timeout: 90000,
    });
    return res.data.data;
  },

  async createReview(payload) {
    const res = await httpClient.post('/reviews', payload);
    return res.data.data;
  },

  async getReview(reviewId, signal) {
    const res = await httpClient.get(`/reviews/${reviewId}`, { signal });
    return res.data.data;
  },

  async updateReview(reviewId, payload) {
    const res = await httpClient.patch(`/reviews/${reviewId}`, payload);
    return res.data.data;
  },
};
