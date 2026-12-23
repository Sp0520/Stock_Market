const express = require('express');
const { authenticateToken, requireAdmin } = require('../middleware/authMiddleware');
const { computeTaxReport } = require('../services/taxReportService');
const { getAuditLogs } = require('../services/auditService');

function createAnalyticsRouter({ getUserSessionData, stocksDatabase }) {
  const router = express.Router();

  router.get('/portfolio/tax-report', authenticateToken, (req, res) => {
    const user = getUserSessionData(req.user.id);
    const report = computeTaxReport(user?.holdings || [], stocksDatabase);
    res.json({ success: true, ...report });
  });

  router.get('/admin/audit-logs', authenticateToken, requireAdmin, async (req, res) => {
    const { limit, action } = req.query;
    const result = await getAuditLogs({ limit, action });
    res.json({ success: true, ...result });
  });

  return router;
}

module.exports = createAnalyticsRouter;
