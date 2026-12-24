import { getApiBaseUrl, getAuthHeaders, handleApiResponse } from './core.js';

export const logoutUserApi = async () => {
  const token = localStorage.getItem('authToken');
  if (!token) return { success: true };
  const res = await fetch(`${getApiBaseUrl()}/auth/logout`, {
    method: 'POST',
    headers: getAuthHeaders()
  });
  return handleApiResponse(res);
};

export const requestPasswordResetApi = async (identifier) => {
  const res = await fetch(`${getApiBaseUrl()}/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: identifier })
  });
  return handleApiResponse(res);
};

export const resetPasswordApi = async ({ identifier, otp, newPassword, confirmPassword }) => {
  const res = await fetch(`${getApiBaseUrl()}/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: identifier,
      otp,
      newPassword,
      confirmPassword
    })
  });
  return handleApiResponse(res);
};

export const resetPaperPortfolioApi = async () => {
  const res = await fetch(`${getApiBaseUrl()}/portfolio/reset`, {
    method: 'POST',
    headers: getAuthHeaders()
  });
  return handleApiResponse(res);
};

export const createSseTicketApi = async () => {
  const token = localStorage.getItem('authToken');
  if (!token) return null;
  const res = await fetch(`${getApiBaseUrl()}/stream/ticket`, {
    method: 'POST',
    headers: getAuthHeaders()
  });
  if (!res.ok) return null;
  const json = await res.json();
  return json?.ticket || null;
};
