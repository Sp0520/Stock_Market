import { getApiBaseUrl, handleApiResponse } from './core.js';
import { INDIAN_MARKET_NEWS, CORPORATE_ACTIONS } from '../../data/fallbackData.js';

export const fetchNewsApi = async () => {
  try {
    const res = await fetch(`${getApiBaseUrl()}/news`);
    const json = await handleApiResponse(res);
    if (json && (Array.isArray(json.news) || Array.isArray(json.data))) {
      return {
        news: Array.isArray(json.news) ? json.news : json.data,
        corporateActions: Array.isArray(json.corporateActions) ? json.corporateActions : CORPORATE_ACTIONS
      };
    }
  } catch (err) {
    console.warn('Backend news unavailable, using fallback:', err.message);
  }
  return { news: INDIAN_MARKET_NEWS, corporateActions: CORPORATE_ACTIONS };
};

export const fetchLiveNewsApi = async () => {
  try {
    const res = await fetch(`${getApiBaseUrl()}/news/live`);
    const json = await handleApiResponse(res);
    if (json && Array.isArray(json.data)) return json.data;
  } catch (err) {
    console.warn('Backend live news unavailable, using fallback:', err.message);
  }
  return INDIAN_MARKET_NEWS;
};
