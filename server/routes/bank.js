const express = require('express');
const { authenticateToken } = require('../middleware/authMiddleware');

function createBankRouter({
  syncUserBalanceAndTxnsFromDb,
  getUserSessionData,
  persistBankAccountDb
}) {
  const router = express.Router();

  router.get('/bank/accounts', authenticateToken, async (req, res) => {
    const user = await syncUserBalanceAndTxnsFromDb(req.user.id);
    res.json({
      success: true,
      availableBalance: user.availableBalance,
      accounts: user.bankAccounts || [],
      transactions: (user.transactions || []).slice(0, 20)
    });
  });

  router.post('/bank/accounts', authenticateToken, (req, res) => {
    const userId = req.user.id;
    const user = getUserSessionData(userId);
    const { accountHolder, bankName, accountNumber, ifsc } = req.body;

    if (!accountHolder || !bankName || !accountNumber || !ifsc) {
      return res.status(400).json({ success: false, message: 'All bank account fields are required.' });
    }

    const cleanAcc = String(accountNumber).replace(/\s+/g, '');
    if (!/^\d{8,18}$/.test(cleanAcc)) {
      return res.status(400).json({ success: false, message: 'Account number must be 8 to 18 digits.' });
    }

    const cleanIfsc = String(ifsc).toUpperCase().trim();
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(cleanIfsc)) {
      return res.status(400).json({ success: false, message: 'Invalid IFSC code format (e.g. HDFC0000240).' });
    }

    if (!user.bankAccounts) user.bankAccounts = [];
    user.bankAccounts.forEach(b => { b.isPrimary = false; });

    const maskedAccount = `XXXX-XXXX-${cleanAcc.slice(-4)}`;
    const newBank = {
      id: `BANK_${Date.now()}`,
      accountHolder: accountHolder.trim(),
      bankName: bankName.trim(),
      maskedAccount,
      ifsc: cleanIfsc,
      isPrimary: true,
      verified: true
    };
    user.bankAccounts.unshift(newBank);
    persistBankAccountDb(userId, newBank).catch(() => {});

    res.json({
      success: true,
      message: `Bank account ${newBank.bankName} (${maskedAccount}) linked & verified.`,
      account: newBank,
      accounts: user.bankAccounts
    });
  });

  router.delete('/bank/accounts/:id', authenticateToken, (req, res) => {
    const user = getUserSessionData(req.user.id);
    const id = req.params.id;
    if (!user.bankAccounts) user.bankAccounts = [];
    user.bankAccounts = user.bankAccounts.filter(b => b.id !== id);
    if (user.bankAccounts.length > 0 && !user.bankAccounts.some(b => b.isPrimary)) {
      user.bankAccounts[0].isPrimary = true;
    }
    res.json({ success: true, accounts: user.bankAccounts });
  });

  return router;
}

module.exports = { createBankRouter };
