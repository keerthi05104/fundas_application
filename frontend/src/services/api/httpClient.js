import axios from 'axios';

const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1').replace(/\/+$/, '');

export class ApiClientError extends Error {
  constructor(message, { status = 0, code = 'REQUEST_ERROR', details = null } = {}) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let accessTokenGetter = () => null;
let unauthorizedHandler = () => {};
let devDemoHandler = null;

export function registerAuthHooks({ getAccessToken, onUnauthorized }) {
  if (typeof getAccessToken === 'function') {
    accessTokenGetter = getAccessToken;
  }
  if (typeof onUnauthorized === 'function') {
    unauthorizedHandler = onUnauthorized;
  }
}

/**
 * Registers an isolated in-memory handler for development demo mode only.
 * Ignored completely outside Vite dev mode (import.meta.env.DEV === false).
 */
export function registerDevDemoHandler(handler) {
  if (import.meta.env.DEV) {
    devDemoHandler = typeof handler === 'function' ? handler : null;
  }
}

export const httpClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 45000,
  headers: {
    Accept: 'application/json',
  },
});

const defaultAdapter = axios.getAdapter(axios.defaults.adapter);

httpClient.defaults.adapter = async (config) => {
  const hasLiveToken = Boolean(accessTokenGetter());
  if (import.meta.env.DEV && devDemoHandler && !hasLiveToken) {
    return devDemoHandler(config);
  }
  return defaultAdapter(config);
};

httpClient.interceptors.request.use((config) => {
  const token = accessTokenGetter();
  if (import.meta.env.DEV && devDemoHandler && !token) {
    return config;
  }
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

httpClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (axios.isCancel(error)) {
      return Promise.reject(
        new ApiClientError('Request was cancelled', { status: 0, code: 'REQUEST_CANCELLED' })
      );
    }

    const status = error?.response?.status ?? 0;
    const payload = error?.response?.data;
    const code =
      payload?.error?.code ||
      (status === 0 ? 'NETWORK_ERROR' : `HTTP_${status}`);
    const message =
      payload?.error?.message ||
      (status === 0
        ? `Unable to reach backend API at ${API_BASE_URL}`
        : error?.message || 'Request failed');
    const details = payload?.error?.details || null;

    if (status === 401) {
      unauthorizedHandler();
    }

    return Promise.reject(new ApiClientError(message, { status, code, details }));
  }
);

export function getApiBaseUrl() {
  return API_BASE_URL;
}

export function getAccessToken() {
  return accessTokenGetter();
}
