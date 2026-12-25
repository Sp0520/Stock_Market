const express = require('express');
const { authenticateToken, requireAdmin } = require('../middleware/authMiddleware');
const { logAuditEvent, getClientIp } = require('../services/auditService');

function createAdminRouter({
  db,
  inMemoryUsers,
  inMemoryIpos,
  inMemoryMutualFunds,
  adminAccount,
  isAdminIdentifier,
  getUserSessionData,
  createDefaultSessionData,
  resolveIpoStatus,
  enrichIpoRecord,
  persistIpoDb,
  deleteIpoDb,
  fetchYahooPrice,
  fetchLiveIndianNews,
  allStocksDirectory,
  nseSymbolSet,
  bseSymbolSet,
  jwtSecretIsPersistent,
  encryptionKeyIsPersistent
}) {
  const router = express.Router();

  const getAllPlatformUsersForAdmin = async () => {
    const byKey = new Map();

    inMemoryUsers.forEach((u) => {
      if (u.id === adminAccount.id || isAdminIdentifier(u.email)) return;
      byKey.set(String(u.email || u.id).toLowerCase(), {
        id: u.id,
        name: `${u.firstname} ${u.lastname}`.trim(),
        email: u.email,
        mobile: u.mobile,
        pan: u.pan,
        role: 'user',
        availableBalance: parseFloat(u.availableBalance || 0),
        ordersCount: (u.orders || []).length,
        sipCount: (u.sipPlans || []).length,
        ipoCount: (u.ipoApplications || []).length,
        source: 'session'
      });
    });

    try {
      const [rows] = await db.query(
        'SELECT id, firstname, lastname, email, mobile_number, PANCARD_number, available_balance FROM users ORDER BY id DESC'
      );
      for (const row of rows) {
        if (isAdminIdentifier(row.email) || isAdminIdentifier(row.mobile_number)) continue;
        const key = String(row.email || row.id).toLowerCase();
        const existing = byKey.get(key);
        if (existing) {
          existing.id = row.id;
          existing.source = 'mysql+session';
        } else {
          byKey.set(key, {
            id: row.id,
            name: `${row.firstname} ${row.lastname}`.trim(),
            email: row.email,
            mobile: row.mobile_number,
            pan: row.PANCARD_number,
            role: 'user',
            availableBalance: parseFloat(row.available_balance || 0),
            ordersCount: 0,
            sipCount: 0,
            ipoCount: 0,
            source: 'mysql'
          });
        }
      }
    } catch {}

    return Array.from(byKey.values());
  };

  router.get('/admin/stats', authenticateToken, requireAdmin, async (req, res) => {
    const usersList = await getAllPlatformUsersForAdmin();
    let totalUsers = usersList.length;
    let totalOrders = 0;
    let totalSIPs = 0;
    let totalIPOs = 0;
    let totalTurnover = 0;

    inMemoryUsers.forEach((u) => {
      if (u.id === adminAccount.id) return;
      totalOrders += (u.orders || []).length;
      totalSIPs += (u.sipPlans || []).length;
      totalIPOs += (u.ipoApplications || []).length;
      (u.orders || []).forEach((o) => { totalTurnover += o.qty * (o.price || 0); });
    });

    res.json({
      success: true,
      stats: {
        totalUsers,
        totalOrders,
        totalSIPs,
        totalIPOs,
        totalTurnover: parseFloat(totalTurnover.toFixed(2)),
        activeIposCount: inMemoryIpos.filter((i) => resolveIpoStatus(i) === 'OPEN').length,
        upcomingIposCount: inMemoryIpos.filter((i) => resolveIpoStatus(i) === 'UPCOMING').length,
        closedIposCount: inMemoryIpos.filter((i) => resolveIpoStatus(i) === 'CLOSED').length,
        listedIposCount: inMemoryIpos.filter((i) => resolveIpoStatus(i) === 'LISTED').length,
        totalMutualFundsCount: inMemoryMutualFunds.length,
        systemHealth: '100% OPERATIONAL'
      }
    });
  });

  router.get('/admin/users', authenticateToken, requireAdmin, async (req, res) => {
    const usersList = await getAllPlatformUsersForAdmin();
    res.json({ success: true, data: usersList });
  });

  router.put('/admin/users/:id/balance', authenticateToken, requireAdmin, async (req, res) => {
    const { amount } = req.body;
    const parsedAmount = parseFloat(amount);
    if (isNaN(parsedAmount) || parsedAmount < 0) {
      return res.status(400).json({ success: false, message: 'Valid non-negative amount is required' });
    }
    const user = getUserSessionData(req.params.id);
    user.availableBalance = parsedAmount;

    try {
      await db.query('UPDATE users SET available_balance=? WHERE id=?', [parsedAmount, req.params.id]);
    } catch {}

    res.json({
      success: true,
      message: `Updated balance for ${user.firstname} to ₹${user.availableBalance.toLocaleString('en-IN')}`,
      balance: user.availableBalance
    });
  });

  router.post('/admin/ipos', authenticateToken, requireAdmin, async (req, res) => {
    const newIpo = {
      id: `ipo-${Date.now().toString().slice(-6)}`,
      ...req.body,
      status: req.body.status || 'UPCOMING',
      manualStatusOverride: Boolean(req.body.status)
    };
    inMemoryIpos.unshift(newIpo);
    await persistIpoDb(newIpo);
    await logAuditEvent({
      userId: req.user.id,
      action: 'IPO_CREATED',
      entityType: 'IPO',
      entityId: newIpo.id,
      ipAddress: getClientIp(req),
      metadata: { symbol: newIpo.symbol, status: newIpo.status }
    });
    res.json({ success: true, message: 'New IPO added successfully', ipo: enrichIpoRecord(newIpo) });
  });

  router.put('/admin/ipos/:id', authenticateToken, requireAdmin, async (req, res) => {
    const index = inMemoryIpos.findIndex((i) => i.id === req.params.id);
    if (index === -1) return res.status(404).json({ success: false, message: 'IPO not found' });
    inMemoryIpos[index] = {
      ...inMemoryIpos[index],
      ...req.body,
      manualStatusOverride: req.body.status ? true : inMemoryIpos[index].manualStatusOverride
    };
    await persistIpoDb(inMemoryIpos[index]);
    await logAuditEvent({
      userId: req.user.id,
      action: 'IPO_UPDATED',
      entityType: 'IPO',
      entityId: inMemoryIpos[index].id,
      ipAddress: getClientIp(req),
      metadata: { status: inMemoryIpos[index].status }
    });
    res.json({ success: true, message: 'IPO updated successfully', ipo: enrichIpoRecord(inMemoryIpos[index]) });
  });

  router.delete('/admin/ipos/:id', authenticateToken, requireAdmin, async (req, res) => {
    const index = inMemoryIpos.findIndex((i) => i.id === req.params.id);
    if (index === -1) return res.status(404).json({ success: false, message: 'IPO not found' });
    const [removed] = inMemoryIpos.splice(index, 1);
    await deleteIpoDb(req.params.id);
    await logAuditEvent({
      userId: req.user.id,
      action: 'IPO_DELETED',
      entityType: 'IPO',
      entityId: req.params.id,
      ipAddress: getClientIp(req),
      metadata: { company: removed.company }
    });
    res.json({ success: true, message: `Removed IPO: ${removed.company}` });
  });

  router.get('/admin/ipo-applications', authenticateToken, requireAdmin, (req, res) => {
    const apps = [];
    inMemoryUsers.forEach((u) => {
      (u.ipoApplications || []).forEach((a) => {
        apps.push({
          ...a,
          userId: u.id,
          userName: `${u.firstname} ${u.lastname}`.trim(),
          userEmail: u.email
        });
      });
    });
    res.json({ success: true, data: apps });
  });

  router.put('/admin/ipo-applications/:applicationNo', authenticateToken, requireAdmin, (req, res) => {
    const { status } = req.body;
    const targetNo = req.params.applicationNo;
    const nextStatus = String(status || '').toUpperCase();
    if (!['APPLIED', 'ALLOTTED', 'NOT_ALLOTTED'].includes(nextStatus)) {
      return res.status(400).json({ success: false, message: 'Status must be APPLIED, ALLOTTED, or NOT_ALLOTTED' });
    }

    for (const u of inMemoryUsers) {
      const appItem = (u.ipoApplications || []).find((a) => a.applicationNo === targetNo);
      if (appItem) {
        const prevStatus = appItem.status;
        appItem.status = nextStatus;
        if (nextStatus === 'ALLOTTED') {
          appItem.allottedShares = appItem.shares || 0;
          appItem.refundAmount = 0;
        } else if (nextStatus === 'NOT_ALLOTTED') {
          appItem.allottedShares = 0;
          appItem.refundAmount = appItem.totalAmount || 0;
          if (prevStatus !== 'NOT_ALLOTTED') {
            u.availableBalance = (u.availableBalance || 0) + (appItem.totalAmount || 0);
          }
        }
        return res.json({ success: true, message: `Application ${targetNo} marked ${nextStatus}`, application: appItem });
      }
    }
    return res.status(404).json({ success: false, message: 'IPO application not found' });
  });

  router.get('/admin/orders', authenticateToken, requireAdmin, (req, res) => {
    const allOrders = [];
    inMemoryUsers.forEach((u) => {
      if (u.id === adminAccount.id) return;
      (u.orders || []).forEach((o) => {
        allOrders.push({ ...o, userName: `${u.firstname} ${u.lastname}`, userEmail: u.email });
      });
    });
    res.json({ success: true, data: allOrders });
  });

  router.post('/admin/personal/reset', authenticateToken, requireAdmin, (req, res) => {
    const requestedBalance = parseFloat(req.body?.initialBalance);
    const nextBalance =
      !isNaN(requestedBalance) && requestedBalance >= 0
        ? requestedBalance
        : adminAccount.availableBalance;

    const freshAdminSession = createDefaultSessionData(adminAccount.id, nextBalance);
    const existingIdx = inMemoryUsers.findIndex((u) => u.id === adminAccount.id);
    if (existingIdx !== -1) {
      inMemoryUsers[existingIdx] = freshAdminSession;
    } else {
      inMemoryUsers.push(freshAdminSession);
    }

    return res.json({
      success: true,
      message: `Admin personal sandbox reset with ₹${nextBalance.toLocaleString('en-IN')} balance.`,
      availableBalance: freshAdminSession.availableBalance,
      holdingsCount: freshAdminSession.holdings.length,
      ordersCount: freshAdminSession.orders.length
    });
  });

  router.get('/admin/health-check', authenticateToken, requireAdmin, async (req, res) => {
    const checks = [];

    const dbStart = Date.now();
    try {
      await db.query('SELECT 1 AS ok');
      const [countRows] = await db.query('SELECT COUNT(*) AS total FROM users');
      const dbUsersCount = countRows?.[0]?.total ?? 0;
      checks.push({
        id: 'database',
        name: 'MySQL Database',
        status: 'OK',
        latencyMs: Date.now() - dbStart,
        detail: `Connected (${dbUsersCount} registered user rows in MySQL)`
      });
    } catch (err) {
      checks.push({
        id: 'database',
        name: 'MySQL Database',
        status: 'WARN',
        latencyMs: Date.now() - dbStart,
        detail: `Using In-Memory Sandbox (${err.message})`
      });
    }

    const quoteStart = Date.now();
    try {
      const quote = await fetchYahooPrice('RELIANCE');
      checks.push({
        id: 'market_quotes',
        name: 'Live NSE/BSE Quote Feed',
        status: quote && quote.price > 0 ? 'OK' : 'WARN',
        latencyMs: Date.now() - quoteStart,
        detail: quote && quote.price > 0
          ? `RELIANCE live quote: ₹${quote.price.toLocaleString('en-IN')} (${quote.exchange || 'NSE'})`
          : 'Fallback prices active (live feed unavailable)'
      });
    } catch (err) {
      checks.push({
        id: 'market_quotes',
        name: 'Live NSE/BSE Quote Feed',
        status: 'WARN',
        latencyMs: Date.now() - quoteStart,
        detail: `Fallback active (${err.message})`
      });
    }

    checks.push({
      id: 'jwt_secret',
      name: 'Session Secret (JWT_SECRET)',
      status: jwtSecretIsPersistent ? 'OK' : 'WARN',
      latencyMs: 0,
      detail: jwtSecretIsPersistent
        ? 'Configured via environment variable (sessions persist across redeploys)'
        : 'Not set in environment — ephemeral secret active (users are logged out on every redeploy!)'
    });
    checks.push({
      id: 'encryption_key',
      name: 'Broker Encryption (ENCRYPTION_KEY)',
      status: encryptionKeyIsPersistent ? 'OK' : 'WARN',
      latencyMs: 0,
      detail: encryptionKeyIsPersistent
        ? 'Configured via environment variable (AES-256-GCM persistent)'
        : 'Not set in environment — set ENCRYPTION_KEY for persistent broker sessions'
    });

    checks.push({
      id: 'equity_directory',
      name: 'NSE & BSE Equity Master',
      status: allStocksDirectory.length > 0 ? 'OK' : 'FAIL',
      latencyMs: 0,
      detail: `${allStocksDirectory.length.toLocaleString('en-IN')} equities loaded (${nseSymbolSet.size} NSE, ${bseSymbolSet.size} BSE)`
    });

    const newsStart = Date.now();
    try {
      const newsItems = await fetchLiveIndianNews();
      checks.push({
        id: 'news_feed',
        name: 'Financial News RSS',
        status: Array.isArray(newsItems) && newsItems.length > 0 ? 'OK' : 'WARN',
        latencyMs: Date.now() - newsStart,
        detail: `${Array.isArray(newsItems) ? newsItems.length : 0} news stories available`
      });
    } catch (err) {
      checks.push({
        id: 'news_feed',
        name: 'Financial News RSS',
        status: 'WARN',
        latencyMs: Date.now() - newsStart,
        detail: `Using fallback headlines (${err.message})`
      });
    }

    checks.push({
      id: 'catalogs',
      name: 'IPO & Mutual Fund Catalogs',
      status: inMemoryIpos.length > 0 && inMemoryMutualFunds.length > 0 ? 'OK' : 'WARN',
      latencyMs: 0,
      detail: `${inMemoryIpos.length} IPOs & ${inMemoryMutualFunds.length} Mutual Funds active`
    });

    const hasRazorpay = Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
    const hasSmtp = Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
    const hasSms = Boolean((process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) || process.env.FAST2SMS_API_KEY);
    checks.push({
      id: 'integrations',
      name: 'Payments & OTP Delivery',
      status: hasRazorpay ? 'OK' : 'WARN',
      latencyMs: 0,
      detail: `Razorpay: ${hasRazorpay ? 'Configured' : 'Simulated'} | Email OTP: ${hasSmtp ? 'SMTP Active' : 'Console/Test Mode'} | SMS OTP: ${hasSms ? 'Active' : 'Console/Test Mode'}`
    });

    const adminSession = getUserSessionData(adminAccount.id);
    checks.push({
      id: 'admin_sandbox',
      name: 'Admin Personal Sandbox',
      status: 'OK',
      latencyMs: 0,
      detail: `Balance: ₹${Number(adminSession.availableBalance || 0).toLocaleString('en-IN')} | Holdings: ${(adminSession.holdings || []).length} | Orders: ${(adminSession.orders || []).length} | F&O: ${(adminSession.fnoPositions || []).length}`
    });

    return res.json({
      success: true,
      checkedAt: new Date().toISOString(),
      overallStatus: checks.some((c) => c.status === 'FAIL') ? 'DEGRADED' : 'HEALTHY',
      checks
    });
  });

  return router;
}

module.exports = { createAdminRouter };
