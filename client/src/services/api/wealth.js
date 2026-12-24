import { getApiBaseUrl, getAuthHeaders, handleApiResponse } from './core.js';

export const redeemMutualFund = async ({ fundId, amount = null, redeemAll = false }) => {
  const res = await fetch(`${getApiBaseUrl()}/mutual-funds/redeem`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({
      fundId,
      ...(redeemAll ? { redeemAll: true } : { amount: Number(amount) })
    })
  });
  return handleApiResponse(res);
};

export const redeemSipPlan = async (planId) => {
  const res = await fetch(`${getApiBaseUrl()}/sip/${encodeURIComponent(planId)}/redeem`, {
    method: 'POST',
    headers: getAuthHeaders()
  });
  return handleApiResponse(res);
};

export const importPortfolioCsvApi = async ({ csv, holdings, dryRun = false }) => {
  const res = await fetch(`${getApiBaseUrl()}/portfolio/import`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ csv, holdings, dryRun })
  });
  return handleApiResponse(res);
};
