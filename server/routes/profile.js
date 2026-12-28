const express = require('express');
const { authenticateToken } = require('../middleware/authMiddleware');
const { revokeToken } = require('../utils/tokenRevocation');
const { clearAuthCookie } = require('../utils/authCookies');
const { logAuditEvent, getClientIp } = require('../services/auditService');

function createProfileRouter({
  adminAccount,
  getUserSessionData,
  getInvestorProfileDb,
  upsertInvestorProfileDb
}) {
  const router = express.Router();

  router.get('/auth/me', authenticateToken, (req, res) => {
    const isAdmin =
      String(req.user?.role || '').toLowerCase() === 'admin' &&
      String(req.user?.email || '').trim().toLowerCase() === adminAccount.email;
    const sessionUser = getUserSessionData(req.user.id);
    res.json({
      success: true,
      user: {
        id: req.user.id,
        email: req.user.email,
        name: req.user.name,
        role: isAdmin ? 'admin' : 'user',
        investorProfile: sessionUser?.investorProfile || null
      }
    });
  });

  router.get('/user/profile', authenticateToken, async (req, res) => {
    const sessionUser = getUserSessionData(req.user.id);
    let profile = sessionUser?.investorProfile || null;
    if (!profile) {
      profile = await getInvestorProfileDb(req.user.id);
      if (profile && sessionUser) sessionUser.investorProfile = profile;
    }
    res.json({ success: true, investorProfile: profile || null });
  });

  router.put('/user/profile', authenticateToken, async (req, res) => {
    const sessionUser = getUserSessionData(req.user.id);
    const incoming = req.body?.investorProfile || req.body || {};
    const pincode = String(incoming.pincode || '').trim();
    if (pincode && !/^\d{6}$/.test(pincode)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid 6-digit Indian pincode.' });
    }
    const prev = sessionUser?.investorProfile || {};
    const merged = {
      ...prev,
      dob: String(incoming.dob ?? prev.dob ?? '').trim(),
      gender: String(incoming.gender ?? prev.gender ?? '').trim(),
      maritalStatus: String(incoming.maritalStatus ?? prev.maritalStatus ?? '').trim(),
      city: String(incoming.city ?? prev.city ?? '').trim(),
      pincode,
      occupation: String(incoming.occupation ?? prev.occupation ?? '').trim(),
      annualIncome: String(incoming.annualIncome ?? prev.annualIncome ?? '').trim(),
      tradingExperience: String(incoming.tradingExperience ?? prev.tradingExperience ?? '').trim(),
      investorType: String(incoming.investorType ?? prev.investorType ?? '').trim(),
      riskAppetite: String(incoming.riskAppetite ?? prev.riskAppetite ?? '').trim(),
      investmentGoal: String(incoming.investmentGoal ?? prev.investmentGoal ?? '').trim(),
      nomineeName: String(incoming.nomineeName ?? prev.nomineeName ?? '').trim(),
      nomineeRelation: String(incoming.nomineeRelation ?? prev.nomineeRelation ?? '').trim(),
      isPep: Boolean(incoming.isPep ?? prev.isPep),
      indianTaxResident: incoming.indianTaxResident === undefined ? prev.indianTaxResident !== false : Boolean(incoming.indianTaxResident),
      kraConsent: Boolean(incoming.kraConsent ?? prev.kraConsent),
      onboardingCompleted: true
    };
    if (sessionUser) sessionUser.investorProfile = merged;
    await upsertInvestorProfileDb(req.user.id, merged);
    res.json({ success: true, message: 'Investor profile saved.', investorProfile: merged });
  });

  router.post('/auth/logout', authenticateToken, (req, res) => {
    revokeToken(req.token, req.user?.exp);
    clearAuthCookie(res);
    logAuditEvent({
      userId: req.user?.id,
      action: 'USER_LOGOUT',
      entityType: 'AUTH',
      entityId: String(req.user?.id || ''),
      ipAddress: getClientIp(req)
    }).catch(() => {});
    res.json({ success: true, message: 'Logged out and session token revoked.' });
  });

  return router;
}

module.exports = { createProfileRouter };
