const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let envLoaded = false;

function loadEnvFile() {
  if (envLoaded) return;
  envLoaded = true;
  const envPath = path.join(__dirname, '../../.env');
  if (!fs.existsSync(envPath)) return;
  try {
    const content = fs.readFileSync(envPath, 'utf8');
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
      const eqIdx = trimmed.indexOf('=');
      const key = trimmed.substring(0, eqIdx).trim();
      const val = trimmed.substring(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
      if (key && process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch (err) {
    console.warn('Failed to parse .env file:', err.message);
  }
}

loadEnvFile();

const NODE_ENV = (process.env.NODE_ENV || 'development').trim().toLowerCase();
const IS_PRODUCTION = NODE_ENV === 'production';
const STRICT_ENV = String(process.env.STRICT_ENV || '').trim().toLowerCase() === 'true';

const INSECURE_DEFAULTS = new Set([
  'indian_stock_market_jwt_secret_key_2026',
  'indian_stock_market_master_jwt_secret_key_2026',
  'admin123',
  'change_this_admin_password',
  'change_this_strong_random_secret'
]);

function resolveSecret(envName, devFallback, { strict = STRICT_ENV, isProduction = IS_PRODUCTION } = {}) {
  const value = (process.env[envName] || '').trim();
  if (value && !(isProduction && INSECURE_DEFAULTS.has(value))) {
    return value;
  }
  if (isProduction) {
    if (strict) {
      throw new Error(`[SECURITY] ${envName} must be set to a strong non-default value when STRICT_ENV=true in production.`);
    }
    if (!value) {
      console.warn(`[SECURITY] ${envName} is not set in production! Generating an ephemeral secret — set ${envName} in your environment for persistent sessions.`);
      return crypto.randomBytes(32).toString('hex');
    }
    console.warn(`[SECURITY] ${envName} is using a known default value in production. Rotate it immediately.`);
  }
  return value || devFallback;
}

function getCorsOrigins() {
  const raw = (process.env.CORS_ORIGIN || '').trim();
  if (!raw || raw === '*') return null; // null handled explicitly by env mode
  return raw.split(',').map((o) => o.trim()).filter(Boolean);
}

const JWT_SECRET = resolveSecret('JWT_SECRET', 'finnexa_dev_only_jwt_secret_do_not_use_in_prod');
const ADMIN_PASSWORD = resolveSecret('ADMIN_PASSWORD', 'admin123');
const ENCRYPTION_KEY = resolveSecret('ENCRYPTION_KEY', 'finnexa_dev_only_encryption_key_32bytes');

const JWT_SECRET_IS_PERSISTENT = Boolean((process.env.JWT_SECRET || '').trim()) &&
  !(IS_PRODUCTION && INSECURE_DEFAULTS.has((process.env.JWT_SECRET || '').trim()));
const ENCRYPTION_KEY_IS_PERSISTENT = Boolean((process.env.ENCRYPTION_KEY || '').trim()) &&
  !(IS_PRODUCTION && INSECURE_DEFAULTS.has((process.env.ENCRYPTION_KEY || '').trim()));

module.exports = {
  NODE_ENV,
  IS_PRODUCTION,
  STRICT_ENV,
  PORT: parseInt(process.env.PORT || '5000', 10),
  JWT_SECRET,
  JWT_SECRET_IS_PERSISTENT,
  ENCRYPTION_KEY_IS_PERSISTENT,
  ADMIN_EMAIL: (process.env.ADMIN_EMAIL || 'admin@finnexa.in').trim().toLowerCase(),
  ADMIN_MOBILE: (process.env.ADMIN_MOBILE || '9000000001').trim(),
  ADMIN_PASSWORD,
  ENCRYPTION_KEY,
  CORS_ORIGINS: getCorsOrigins(),
  RAZORPAY_KEY_ID: (process.env.RAZORPAY_KEY_ID || '').trim(),
  RAZORPAY_KEY_SECRET: (process.env.RAZORPAY_KEY_SECRET || '').trim(),
  APP_VERSION: '2.1.0',
  resolveSecret
};
