const express = require('express');
const { authenticateToken } = require('../middleware/authMiddleware');

function createBrokerRouter({
  getUserSessionData,
  orderRateLimiter,
  supportedBrokers,
  fetchBrokerFunds,
  fetchBrokerHoldings,
  placeBrokerOrder,
  encryptObject,
  decryptObject,
  getBrokerFeedStatus
}) {
  const router = express.Router();

  router.get('/broker/supported', (req, res) => {
    res.json({ success: true, data: supportedBrokers });
  });

  router.get('/broker/feed/status', (req, res) => {
    res.json({ success: true, ...getBrokerFeedStatus() });
  });

  router.get('/broker/status', authenticateToken, (req, res) => {
    const user = getUserSessionData(req.user.id);
    const session = user.brokerSession;
    res.json({
      success: true,
      tradingMode: user.tradingMode || 'PAPER',
      connected: Boolean(session),
      broker: session ? {
        brokerId: session.brokerId,
        brokerName: session.brokerName,
        clientId: session.clientId || '',
        connectedAt: session.connectedAt,
        funds: session.lastFunds || null
      } : null
    });
  });

  router.post('/broker/connect', authenticateToken, async (req, res) => {
    const user = getUserSessionData(req.user.id);
    const { brokerId, clientId = '', apiKey = '', accessToken = '' } = req.body;
    const upperBroker = String(brokerId || '').toUpperCase().trim();
    const brokerMeta = supportedBrokers.find(b => b.id === upperBroker);

    if (!brokerMeta) {
      return res.status(400).json({ success: false, message: 'Unsupported broker selected.' });
    }
    if (!String(accessToken).trim()) {
      return res.status(400).json({ success: false, message: 'Broker Access Token is required.' });
    }

    const creds = {
      clientId: String(clientId).trim(),
      apiKey: String(apiKey).trim(),
      accessToken: String(accessToken).trim()
    };

    try {
      const funds = await fetchBrokerFunds(upperBroker, creds);
      user.brokerSession = {
        brokerId: upperBroker,
        brokerName: brokerMeta.name,
        clientId: creds.clientId,
        encryptedCreds: encryptObject(creds),
        lastFunds: funds,
        connectedAt: new Date().toISOString()
      };

      res.json({
        success: true,
        message: `Connected to ${brokerMeta.name} successfully! Live Available Margin: ₹${funds.availableBalance.toLocaleString('en-IN')}`,
        tradingMode: user.tradingMode || 'PAPER',
        broker: {
          brokerId: upperBroker,
          brokerName: brokerMeta.name,
          clientId: creds.clientId,
          connectedAt: user.brokerSession.connectedAt,
          funds
        }
      });
    } catch (err) {
      res.status(400).json({
        success: false,
        message: `${brokerMeta.name} verification failed: ${err.message}`
      });
    }
  });

  router.post('/broker/mode', authenticateToken, (req, res) => {
    const user = getUserSessionData(req.user.id);
    const mode = String(req.body.mode || 'PAPER').toUpperCase();
    if (mode === 'LIVE' && !user.brokerSession) {
      return res.status(400).json({
        success: false,
        message: 'Connect a verified Indian Broker API first before enabling Live Real-Money mode.'
      });
    }
    user.tradingMode = mode === 'LIVE' ? 'LIVE' : 'PAPER';
    res.json({
      success: true,
      tradingMode: user.tradingMode,
      message: user.tradingMode === 'LIVE'
        ? `LIVE BROKER MODE ACTIVE (${user.brokerSession.brokerName}) — Orders route to your real Demat account.`
        : 'Switched back to Paper Sandbox mode.'
    });
  });

  router.post('/broker/disconnect', authenticateToken, (req, res) => {
    const user = getUserSessionData(req.user.id);
    user.brokerSession = null;
    user.tradingMode = 'PAPER';
    res.json({ success: true, tradingMode: 'PAPER', message: 'Broker disconnected. Paper mode restored.' });
  });

  router.get('/broker/funds', authenticateToken, async (req, res) => {
    const user = getUserSessionData(req.user.id);
    if (!user.brokerSession) {
      return res.status(400).json({ success: false, message: 'No broker connected.' });
    }
    try {
      const creds = user.brokerSession.encryptedCreds
        ? decryptObject(user.brokerSession.encryptedCreds)
        : user.brokerSession.creds;
      const funds = await fetchBrokerFunds(user.brokerSession.brokerId, creds);
      user.brokerSession.lastFunds = funds;
      res.json({ success: true, data: funds });
    } catch (err) {
      res.status(400).json({ success: false, message: err.message });
    }
  });

  router.get('/broker/holdings', authenticateToken, async (req, res) => {
    const user = getUserSessionData(req.user.id);
    if (!user.brokerSession) {
      return res.status(400).json({ success: false, message: 'No broker connected.' });
    }
    try {
      const creds = user.brokerSession.encryptedCreds
        ? decryptObject(user.brokerSession.encryptedCreds)
        : user.brokerSession.creds;
      const holdings = await fetchBrokerHoldings(user.brokerSession.brokerId, creds);
      res.json({ success: true, data: holdings });
    } catch (err) {
      res.status(400).json({ success: false, message: err.message });
    }
  });

  router.post('/broker/order', authenticateToken, orderRateLimiter, async (req, res) => {
    const user = getUserSessionData(req.user.id);
    if (!user.brokerSession || user.tradingMode !== 'LIVE') {
      return res.status(400).json({
        success: false,
        message: 'Live Broker mode is not active. Connect a broker and enable LIVE mode first.'
      });
    }
    if (!req.body.confirmLive) {
      return res.status(400).json({
        success: false,
        message: 'Explicit confirmation (confirmLive: true) is required for real-money broker orders.'
      });
    }

    try {
      const creds = user.brokerSession.encryptedCreds
        ? decryptObject(user.brokerSession.encryptedCreds)
        : user.brokerSession.creds;
      const result = await placeBrokerOrder(user.brokerSession.brokerId, creds, req.body);
      res.json({
        success: true,
        message: `LIVE order sent to ${user.brokerSession.brokerName}! Broker Order ID: ${result.brokerOrderId || 'SUBMITTED'}`,
        ...result
      });
    } catch (err) {
      res.status(400).json({
        success: false,
        message: `${user.brokerSession.brokerName} order failed: ${err.message}`
      });
    }
  });

  return router;
}

module.exports = createBrokerRouter;
