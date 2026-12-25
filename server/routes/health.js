const express = require('express');
const db = require('../config/db');
const { getIndianMarketStatus } = require('../services/marketEngine');
const { getObservabilitySnapshot } = require('../middleware/observability');
const { NODE_ENV, APP_VERSION } = require('../config/env');

/**
 * Modular health check router (GET /api/health).
 */
function createHealthRouter() {
  const router = express.Router();

  router.get('/health', async (req, res) => {
    let dbStatus = 'disconnected';
    try {
      await db.query('SELECT 1');
      dbStatus = 'connected';
    } catch {
      dbStatus = 'fallback_in_memory';
    }
    const marketStatus = getIndianMarketStatus();
    const mem = process.memoryUsage();
    const toMb = (bytes) => Math.round((bytes / 1024 / 1024) * 10) / 10;
    res.json({
      success: true,
      status: 'ok',
      version: APP_VERSION,
      env: NODE_ENV,
      nodeVersion: process.version,
      uptimeSec: Math.round(process.uptime()),
      memory: {
        rssMb: toMb(mem.rss),
        heapUsedMb: toMb(mem.heapUsed),
        heapTotalMb: toMb(mem.heapTotal)
      },
      db: dbStatus,
      marketStatus,
      metrics: getObservabilitySnapshot(),
      timestamp: new Date().toISOString()
    });
  });

  return router;
}

module.exports = createHealthRouter;
