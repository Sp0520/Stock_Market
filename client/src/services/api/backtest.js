import { getApiBaseUrl, getAuthHeaders, handleApiResponse } from './core.js';

export const runStrategyBacktestApi = async ({
  symbol = 'RELIANCE',
  strategy = 'SMA_CROSS',
  initialCapital = 100000,
  days = 180,
  candles = null
}) => {
  const res = await fetch(`${getApiBaseUrl()}/backtest`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ symbol, strategy, initialCapital, days, candles })
  });
  const json = await handleApiResponse(res);
  return json.data;
};
