/**
 * Computes a realistic annualized return (CAGR/XIRR approximation) from
 * portfolio total invested, current value, and earliest purchase date.
 * Returns null if invested <= 0.
 */
function computePortfolioXirr({ totalInvested = 0, currentValue = 0, earliestDate = null, now = new Date() } = {}) {
  const invested = Number(totalInvested);
  const current = Number(currentValue);
  if (!Number.isFinite(invested) || invested <= 0 || !Number.isFinite(current) || current < 0) {
    return null;
  }
  const simpleReturn = (current - invested) / invested;
  if (!earliestDate) {
    return parseFloat((simpleReturn * 100).toFixed(2));
  }
  const startMs = new Date(earliestDate).getTime();
  const nowMs = new Date(now).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(nowMs) || nowMs <= startMs) {
    return parseFloat((simpleReturn * 100).toFixed(2));
  }
  const days = Math.max(1, (nowMs - startMs) / 86_400_000);
  // Avoid wildly inflated annualized projections for positions held under 30 days
  if (days < 30) {
    return parseFloat((simpleReturn * 100).toFixed(2));
  }
  const years = days / 365;
  const ratio = current / invested;
  const annualized = ratio <= 0 ? -1 : Math.pow(ratio, 1 / years) - 1;
  const clamped = Math.max(-99.99, Math.min(999.99, annualized * 100));
  return parseFloat(clamped.toFixed(2));
}

module.exports = { computePortfolioXirr };
