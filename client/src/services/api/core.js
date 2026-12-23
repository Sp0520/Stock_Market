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
    throw new Error(json.message || `API request failed with status ${res.status}`);
  }
  return json;
};

export const isNetworkError = (err) =>
  err instanceof TypeError || /Failed to fetch|NetworkError|Load failed/i.test(err?.message || '');
