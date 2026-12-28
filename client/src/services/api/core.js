/**
 * Core HTTP & Auth Helper Layer shared across modular frontend API services.
 */
export const getApiBaseUrl = () => {
  const configured = typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL;
  if (configured && String(configured).trim()) {
    return String(configured).trim().replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined') {
    if (window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
      return '/api';
    }
  }
  return 'http://localhost:5000/api';
};

export const getAuthHeaders = () => {
  const token = localStorage.getItem('authToken');
  const headers = {
    'Content-Type': 'application/json'
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
};

const AUTH_ERROR_RE = /invalid or expired token|session has been logged out|authorization token required/i;

const notifyAuthExpired = (message) => {
  if (typeof window === 'undefined') return;
  try {
    const hadToken = Boolean(localStorage.getItem('authToken'));
    if (!hadToken) return;
    localStorage.removeItem('authToken');
    localStorage.removeItem('currentUser');
    window.dispatchEvent(new CustomEvent('finnexa:auth-expired', { detail: { message } }));
  } catch {
    // ignore storage/event errors
  }
};

export const handleApiResponse = async (res) => {
  let json;
  try {
    json = await res.json();
  } catch {
    throw new Error(
      `Server returned invalid response (Status ${res.status}). The API server might be offline or restarting.`
    );
  }
  if (!res.ok || json.success === false) {
    const msg = json.message || `API request failed with status ${res.status}`;
    const isAuthFailure =
      json.code === 'TOKEN_INVALID' ||
      json.code === 'TOKEN_REVOKED' ||
      ((res.status === 401 || res.status === 403) && AUTH_ERROR_RE.test(msg));
    if (isAuthFailure) {
      notifyAuthExpired(msg);
      const err = new Error('Your session expired. Please sign in again.');
      err.code = 'TOKEN_INVALID';
      err.status = res.status;
      throw err;
    }
    throw new Error(msg);
  }
  return json;
};

export const apiFetch = async (path, options = {}) => {
  const baseUrl = getApiBaseUrl();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const res = await fetch(`${baseUrl}${normalizedPath}`, {
    credentials: 'same-origin',
    ...options,
    headers: {
      ...getAuthHeaders(),
      ...(options.headers || {})
    }
  });
  return handleApiResponse(res);
};

export const isNetworkError = (err) =>
  err instanceof TypeError || /Failed to fetch|NetworkError|Load failed/i.test(err?.message || '');
