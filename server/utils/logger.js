const { IS_PRODUCTION } = require('../config/env');

function writeLog(level, message, meta = {}) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    msg: message,
    ...(Object.keys(meta).length ? meta : {})
  };
  if (IS_PRODUCTION) {
    const stream = level === 'error' ? process.stderr : process.stdout;
    stream.write(`${JSON.stringify(entry)}\n`);
    return;
  }
  const prefix = `[${level.toUpperCase()}]`;
  const hasMeta = Object.keys(meta).length > 0;
  if (level === 'error') {
    hasMeta ? console.error(prefix, message, meta) : console.error(prefix, message);
  } else if (level === 'warn') {
    hasMeta ? console.warn(prefix, message, meta) : console.warn(prefix, message);
  } else {
    hasMeta ? console.log(prefix, message, meta) : console.log(prefix, message);
  }
}

module.exports = {
  info: (msg, meta) => writeLog('info', msg, meta),
  warn: (msg, meta) => writeLog('warn', msg, meta),
  error: (msg, meta) => writeLog('error', msg, meta),
  debug: (msg, meta) => {
    if (!IS_PRODUCTION) writeLog('debug', msg, meta);
  }
};
