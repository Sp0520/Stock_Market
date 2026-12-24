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
    res.json({
      success: true,
      status: 'ok',
      version: APP_VERSION,
      env: NODE_ENV,
      uptimeSec: Math.round(process.uptime()),
      db: dbStatus,
      marketStatus,
      metrics: getObservabilitySnapshot(),
      timestamp: new Date().toISOString()
    });
  });

  return router;
}

module.exports = createHealthRouter;
