/**
 * Runs an async worker over items with bounded concurrency.
 */
async function mapWithConcurrency(items = [], concurrency = 4, worker) {
  const list = Array.isArray(items) ? items : [];
  const limit = Math.max(1, Math.min(concurrency, list.length || 1));
  const results = new Array(list.length);
  let cursor = 0;

  async function runWorker() {
    while (cursor < list.length) {
      const idx = cursor;
      cursor += 1;
      try {
        results[idx] = { status: 'fulfilled', value: await worker(list[idx], idx) };
      } catch (reason) {
        results[idx] = { status: 'rejected', reason };
      }
    }
  }

  await Promise.all(Array.from({ length: limit }, () => runWorker()));
  return results;
}

/**
 * Simple circuit breaker to pause upstream quote requests during repeated outages.
 */
function createCircuitBreaker({ failureThreshold = 5, cooldownMs = 60_000 } = {}) {
  let failures = 0;
  let openUntil = 0;

  return {
    canAttempt() {
      if (Date.now() < openUntil) return false;
      return true;
    },
    recordSuccess() {
      failures = 0;
      openUntil = 0;
    },
    recordFailure() {
      failures += 1;
      if (failures >= failureThreshold) {
        openUntil = Date.now() + cooldownMs;
      }
    },
    getState() {
      return {
        open: Date.now() < openUntil,
        failures,
        openUntil: openUntil || null
      };
    },
    reset() {
      failures = 0;
      openUntil = 0;
    }
  };
}

module.exports = {
  mapWithConcurrency,
  createCircuitBreaker
};
