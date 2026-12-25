const crypto = require('crypto');

const MAX_LATENCY_SAMPLES = 200;
const SLOW_REQUEST_MS = 1000;

const metrics = {
  startedAt: new Date().toISOString(),
  totalRequests: 0,
  activeRequests: 0,
  slowRequests: 0,
  status2xx: 0,
  status4xx: 0,
  status5xx: 0,
  totalLatencyMs: 0,
  avgLatencyMs: 0,
  p95LatencyMs: 0,
  p99LatencyMs: 0,
  byMethod: {}
};

let latencySamples = [];

function computePercentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

function recordLatencySample(durationMs) {
  latencySamples.push(durationMs);
  if (latencySamples.length > MAX_LATENCY_SAMPLES) {
    latencySamples.shift();
  }
  const sorted = [...latencySamples].sort((a, b) => a - b);
  metrics.p95LatencyMs = computePercentile(sorted, 95);
  metrics.p99LatencyMs = computePercentile(sorted, 99);
}

function requestObservability(req, res, next) {
  const incoming = String(req.headers['x-request-id'] || '').trim();
  const requestId = /^[a-zA-Z0-9._-]{4,64}$/.test(incoming) ? incoming : crypto.randomUUID();
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  metrics.activeRequests += 1;
  let completed = false;
  const start = process.hrtime.bigint();

  const finalize = () => {
    if (completed) return;
    completed = true;
    metrics.activeRequests = Math.max(0, metrics.activeRequests - 1);

    const durationMs = Number(process.hrtime.bigint() - start) / 1_000_000;
    metrics.totalRequests += 1;
    metrics.totalLatencyMs += durationMs;
    metrics.avgLatencyMs = Number((metrics.totalLatencyMs / metrics.totalRequests).toFixed(2));
    if (durationMs >= SLOW_REQUEST_MS) metrics.slowRequests += 1;
    recordLatencySample(durationMs);
    metrics.byMethod[req.method] = (metrics.byMethod[req.method] || 0) + 1;

    if (res.statusCode >= 500) metrics.status5xx += 1;
    else if (res.statusCode >= 400) metrics.status4xx += 1;
    else if (res.statusCode >= 200) metrics.status2xx += 1;
  };

  res.on('finish', finalize);
  res.on('close', finalize);

  next();
}

function getObservabilitySnapshot() {
  return {
    startedAt: metrics.startedAt,
    totalRequests: metrics.totalRequests,
    activeRequests: metrics.activeRequests,
    slowRequests: metrics.slowRequests,
    status2xx: metrics.status2xx,
    status4xx: metrics.status4xx,
    status5xx: metrics.status5xx,
    avgLatencyMs: metrics.avgLatencyMs,
    p95LatencyMs: metrics.p95LatencyMs,
    p99LatencyMs: metrics.p99LatencyMs,
    byMethod: { ...metrics.byMethod }
  };
}

function resetObservabilityForTests() {
  metrics.startedAt = new Date().toISOString();
  metrics.totalRequests = 0;
  metrics.activeRequests = 0;
  metrics.slowRequests = 0;
  metrics.status2xx = 0;
  metrics.status4xx = 0;
  metrics.status5xx = 0;
  metrics.totalLatencyMs = 0;
  metrics.avgLatencyMs = 0;
  metrics.p95LatencyMs = 0;
  metrics.p99LatencyMs = 0;
  metrics.byMethod = {};
  latencySamples = [];
}

module.exports = {
  requestObservability,
  getObservabilitySnapshot,
  resetObservabilityForTests
};
