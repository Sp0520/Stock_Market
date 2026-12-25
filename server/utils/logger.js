const { IS_PRODUCTION } = require('../config/env');

const SENSITIVE_KEY_RE = /^(password|pass|otp|token|accessToken|refreshToken|authorization|secret|apiKey|api_key|razorpay_signature|pan|pancard_number)$/i;

function redactMeta(value, depth = 0) {
  if (value === null || value === undefined || typeof value !== 'object' || depth > 4) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactMeta(item, depth + 1));
  }
  const out = {};
  for (const [key, val] of Object.entries(value)) {
    out[key] = SENSITIVE_KEY_RE.test(key) ? '[REDACTED]' : redactMeta(val, depth + 1);
  }
  return out;
}

function writeLog(level, message, meta = {}) {
  const safeMeta = redactMeta(meta);
  const entry = {
    ts: new Date().toISOString(),
    level,
    msg: message,
    ...(Object.keys(safeMeta).length ? safeMeta : {})
  };
  if (IS_PRODUCTION) {
    const stream = level === 'error' ? process.stderr : process.stdout;
    stream.write(`${JSON.stringify(entry)}\n`);
    return;
  }
  const prefix = `[${level.toUpperCase()}]`;
  const hasMeta = Object.keys(safeMeta).length > 0;
  if (level === 'error') {
    hasMeta ? console.error(prefix, message, safeMeta) : console.error(prefix, message);
  } else if (level === 'warn') {
    hasMeta ? console.warn(prefix, message, safeMeta) : console.warn(prefix, message);
  } else {
    hasMeta ? console.log(prefix, message, safeMeta) : console.log(prefix, message);
  }
}

module.exports = {
  info: (msg, meta) => writeLog('info', msg, meta),
  warn: (msg, meta) => writeLog('warn', msg, meta),
  error: (msg, meta) => writeLog('error', msg, meta),
  debug: (msg, meta) => {
    if (!IS_PRODUCTION) writeLog('debug', msg, meta);
  },
  redactMeta
};
