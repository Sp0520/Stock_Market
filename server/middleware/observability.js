const crypto = require('crypto');

const metrics = {
  startedAt: new Date().toISOString(),
  totalRequests: 0,
  status2xx: 0,
  status4xx: 0,
  status5xx: 0,
  totalLatencyMs: 0,
  avgLatencyMs: 0,
  byMethod: {}
};

function requestObservability(req, res, next) {
  const incoming = String(req.headers['x-request-id'] || '').trim();
  const requestId = /^[a-zA-Z0-9._-]{4,64}$/.test(incoming) ? incoming : crypto.randomUUID();
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1_000_000;
    metrics.totalRequests += 1;
    metrics.totalLatencyMs += durationMs;
    metrics.avgLatencyMs = Number((metrics.totalLatencyMs / metrics.totalRequests).toFixed(2));
    metrics.byMethod[req.method] = (metrics.byMethod[req.method] || 0) + 1;

    if (res.statusCode >= 500) metrics.status5xx += 1;
    else if (res.statusCode >= 400) metrics.status4xx += 1;
    else if (res.statusCode >= 200) metrics.status2xx += 1;
  });

  next();
}

function getObservabilitySnapshot() {
  return {
    startedAt: metrics.startedAt,
    totalRequests: metrics.totalRequests,
    status2xx: metrics.status2xx,
    status4xx: metrics.status4xx,
    status5xx: metrics.status5xx,
    avgLatencyMs: metrics.avgLatencyMs,
    byMethod: { ...metrics.byMethod }
  };
}

function resetObservabilityForTests() {
  metrics.startedAt = new Date().toISOString();
  metrics.totalRequests = 0;
  metrics.status2xx = 0;
  metrics.status4xx = 0;
  metrics.status5xx = 0;
  metrics.totalLatencyMs = 0;
  metrics.avgLatencyMs = 0;
  metrics.byMethod = {};
}

module.exports = {
  requestObservability,
  getObservabilitySnapshot,
  resetObservabilityForTests
};
