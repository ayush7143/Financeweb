import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';

function normalizeApiOrigin(rawUrl?: string): string {
  if (!rawUrl) return '';
  return rawUrl
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/api(\/v1)?$/i, '');
}

const BASE_URL = normalizeApiOrigin(import.meta.env.VITE_API_URL);

export const apiClient = axios.create({
  baseURL: `${BASE_URL}/api/v1`,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

export const API_BASE_URL = BASE_URL;

let accessTokenMemory: string | null =
  sessionStorage.getItem('accessToken') || localStorage.getItem('accessToken');
let activeOrgMemory: string | null = localStorage.getItem('activeOrganizationId');

export function setAuthToken(token: string | null, persist = sessionStorage.getItem('rememberMe') === 'true' || Boolean(localStorage.getItem('accessToken'))) {
  accessTokenMemory = token;
  if (token) {
    sessionStorage.setItem('accessToken', token);
    if (persist) {
      localStorage.setItem('accessToken', token);
    }
  } else {
    sessionStorage.removeItem('accessToken');
    localStorage.removeItem('accessToken');
  }
}

export function setRefreshToken(token: string | null, persist = sessionStorage.getItem('rememberMe') === 'true' || Boolean(localStorage.getItem('refreshToken'))) {
  if (token) {
    sessionStorage.setItem('refreshToken', token);
    if (persist) {
      localStorage.setItem('refreshToken', token);
    }
  } else {
    sessionStorage.removeItem('refreshToken');
    localStorage.removeItem('refreshToken');
  }
}

export function getStoredRefreshToken(): string | null {
  return sessionStorage.getItem('refreshToken') || localStorage.getItem('refreshToken');
}

export function getAuthToken(): string | null {
  return accessTokenMemory;
}

export function setActiveOrganizationHeader(orgId: string | null) {
  activeOrgMemory = orgId;
  if (orgId) {
    localStorage.setItem('activeOrganizationId', orgId);
  } else {
    localStorage.removeItem('activeOrganizationId');
  }
}

export function getActiveOrganizationHeader(): string | null {
  return activeOrgMemory;
}

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (accessTokenMemory) {
    config.headers.Authorization = `Bearer ${accessTokenMemory}`;
  }
  if (activeOrgMemory) {
    config.headers['X-Organization-Id'] = activeOrgMemory;
  }
  return config;
});

let refreshPromise: Promise<string | null> | null = null;

async function attemptTokenRefresh(): Promise<string | null> {
  try {
    const refreshToken = getStoredRefreshToken();
    const resp = await axios.post(
      `${BASE_URL}/api/v1/auth/refresh`,
      refreshToken ? { refreshToken } : {},
      {
        withCredentials: true,
        headers: activeOrgMemory ? { 'X-Organization-Id': activeOrgMemory } : {},
      }
    );
    const data = resp.data?.data;
    if (data?.accessToken) {
      setAuthToken(data.accessToken);
      if (data.refreshToken) {
        setRefreshToken(data.refreshToken);
      }
      return data.accessToken as string;
    }
    return null;
  } catch {
    return null;
  }
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    if (
      error.response?.status === 401 &&
      original &&
      !original._retry &&
      !original.url?.includes('/auth/login') &&
      !original.url?.includes('/auth/refresh')
    ) {
      original._retry = true;
      if (!refreshPromise) {
        refreshPromise = attemptTokenRefresh().finally(() => {
          refreshPromise = null;
        });
      }
      const newToken = await refreshPromise;
      if (newToken) {
        original.headers.Authorization = `Bearer ${newToken}`;
        return apiClient(original);
      }
      setAuthToken(null);
      setRefreshToken(null);
      window.dispatchEvent(new Event('auth:unauthorized'));
    }
    return Promise.reject(error);
  }
);

export function extractErrorMessage(err: unknown, fallback = 'Request failed'): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as
      | {
          error?: {
            message?: string;
            details?: Record<string, string[] | string | unknown>;
          };
          message?: string;
        }
      | undefined;

    const details = data?.error?.details;
    if (details && typeof details === 'object' && !Array.isArray(details)) {
      const fieldMessages = Object.entries(details).flatMap(([field, msgs]) => {
        if (Array.isArray(msgs)) {
          return msgs
            .filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
            .map((m) => `${field}: ${m}`);
        }
        if (typeof msgs === 'string' && msgs.trim().length > 0) {
          return [`${field}: ${msgs}`];
        }
        return [];
      });
      if (fieldMessages.length > 0) {
        return fieldMessages.join(' • ');
      }
    }

    return data?.error?.message || data?.message || err.message || fallback;
  }
  if (err instanceof Error) return err.message;
  return fallback;
}
