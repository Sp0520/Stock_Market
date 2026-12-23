const jwt = require('jsonwebtoken');
const { JWT_SECRET, ADMIN_EMAIL } = require('../config/env');

const extractBearerToken = (req) => {
  const authHeader = req.headers['authorization'];
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  return authHeader.slice(7).trim() || null;
};

const authenticateToken = (req, res, next) => {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ success: false, message: 'Authorization token required' });
  }
  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) {
      return res.status(403).json({ success: false, message: 'Invalid or expired token' });
    }
    req.user = decoded;
    next();
  });
};

const optionalAuthenticateToken = (req, res, next) => {
  const token = extractBearerToken(req);
  if (!token) return next();
  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (!err) req.user = decoded;
    next();
  });
};

const requireAuth = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Authentication required' });
  }
  next();
};

const requireAdmin = (req, res, next) => {
  if (
    !req.user ||
    String(req.user.role || '').toLowerCase() !== 'admin' ||
    String(req.user.email || '').trim().toLowerCase() !== ADMIN_EMAIL
  ) {
    return res.status(403).json({
      success: false,
      message: 'Forbidden: Admin access is restricted to the platform administrator only.'
    });
  }
  next();
};

module.exports = {
  authenticateToken,
  optionalAuthenticateToken,
  requireAuth,
  requireAdmin,
  extractBearerToken
};
