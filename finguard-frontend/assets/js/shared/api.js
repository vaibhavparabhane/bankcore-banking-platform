/**
 * @file api.js
 * @description BankCore Core API Client.
 * Handles base URL configuration, JWT Authorization header injection,
 * automatic single refresh on 401, AbortController support, timeout, and consistent error normalization.
 */

import { CONFIG } from './config.js';
import { Auth } from './auth.js';

let refreshPromise = null;

async function refreshAccessToken(baseUrl) {
  if (!refreshPromise) {
    const refreshToken = Auth.getRefreshToken();
    refreshPromise = (async () => {
      if (!refreshToken) throw new Error('Session expired. Please sign in again.');
      const response = await fetch(`${baseUrl}/auth/refresh`, {
        method: 'POST', headers: { 'Content-Type':'application/json' },
        body: JSON.stringify({refresh_token:refreshToken}), signal:AbortSignal.timeout(10000)
      });
      if (!response.ok) throw new Error('Session expired. Please sign in again.');
      const data=await response.json();
      if(!data.access_token || Auth.getRefreshToken() !== refreshToken) throw new Error('Session changed. Please sign in again.');
      Auth.setTokens(data.access_token,data.refresh_token);
      return data.access_token;
    })().catch(err=>{ if(Auth.getRefreshToken()===refreshToken) Auth.clearSession(); err.status=401; throw err; })
        .finally(()=>{refreshPromise=null;});
  }
  return refreshPromise;
}

/**
 * Execute an authenticated HTTP request against BankCore API.
 * @param {string} endpoint - Path relative to base URL (e.g., '/dashboard/summary')
 * @param {Object} [options={}] - Standard RequestInit options + timeout
 * @param {number} [options.timeout=10000] - Request timeout in milliseconds
 * @returns {Promise<any>} Parsed JSON response or null
 * @throws {{ status: number, message: string, data: any }}
 */
export async function apiRequest(endpoint, options = {}) {
  const baseUrl = (CONFIG && CONFIG.API_BASE_URL) ? CONFIG.API_BASE_URL : 'http://127.0.0.1:8000';
  const url = endpoint.startsWith('http') ? endpoint : `${baseUrl}${endpoint}`;

  const timeoutMs = options.timeout || 10000;
  const controller = new AbortController();
  const callerSignal = options.signal;

  // Propagate caller abortion if provided
  if (callerSignal) {
    if (callerSignal.aborted) {
      const err = new Error('Request aborted');
      err.name = 'AbortError';
      throw err;
    }
    callerSignal.addEventListener('abort', () => controller.abort());
  }

  const timeoutTimer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  const token = Auth.getAccessToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const fetchOptions = {
    ...options,
    headers,
    signal: controller.signal
  };

  let response;
  try {
    response = await fetch(url, fetchOptions);
  } catch (err) {
    clearTimeout(timeoutTimer);
    if (err.name === 'AbortError') {
      if (callerSignal?.aborted) throw err;
      const timeoutErr = new Error('Request timed out. Please try again.'); timeoutErr.status=0; throw timeoutErr;
    }
    const netErr = new Error(`BankCore server is unreachable at ${baseUrl}. Ensure backend is running.`);
    netErr.status = 0;
    throw netErr;
  } finally {
    clearTimeout(timeoutTimer);
  }

  // A shared refresh promise settles all waiting requests, including failures.
  if (response.status === 401 && !options._retried && !endpoint.includes('/auth/')) {
    const current = Auth.getAccessToken();
    const newToken = current && current !== token ? current : await refreshAccessToken(baseUrl);
    headers.set('Authorization', `Bearer ${newToken}`);
    return apiRequest(endpoint, { ...options, headers, _retried:true });
  }

  // Parse response
  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await response.json().catch(() => null);
  } else {
    data = await response.text().catch(() => null);
  }

  if (!response.ok) {
    let message = 'An error occurred while processing your request.';
    if (data && typeof data === 'object') {
      if (typeof data.error === 'string') {
        message = data.error;
      } else if (typeof data.detail === 'string') {
        message = data.detail;
      } else if (Array.isArray(data.detail) && data.detail[0]) {
        message = data.detail[0].msg || data.detail[0].message || message;
      }
    }
    const apiError = new Error(message);
    apiError.status = response.status;
    apiError.data = data;
    throw apiError;
  }

  return data;
}

// Backward-compatible apiFetch wrapper returning Response-like interface where needed
export async function apiFetch(endpoint, options = {}) {
  const baseUrl = (CONFIG && CONFIG.API_BASE_URL) ? CONFIG.API_BASE_URL : 'http://127.0.0.1:8000';
  const url = endpoint.startsWith('http') ? endpoint : `${baseUrl}${endpoint}`;
  const token = Auth.getAccessToken();

  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  return fetch(url, { ...options, headers });
}

export const Api = {
  request: apiRequest,
  fetch: apiFetch
};
