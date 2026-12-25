const logger = require('../utils/logger');
const { IS_PRODUCTION } = require('../config/env');

const errorHandler = (err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  const requestId = req.requestId || req.headers?.['x-request-id'] || null;

  // Normalize Express body-parser errors instead of returning 500
  let statusCode = err.statusCode || err.status || (res.statusCode >= 400 ? res.statusCode : 500);
  let publicMessage = err.message || 'Internal Server Error';
  let errorCode = err.code || undefined;

  if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    publicMessage = 'Invalid JSON request payload.';
    errorCode = 'INVALID_JSON';
  } else if (err.type === 'entity.too.large') {
    statusCode = 413;
    publicMessage = 'Request payload exceeds the maximum allowed size.';
    errorCode = 'PAYLOAD_TOO_LARGE';
  } else if (IS_PRODUCTION && statusCode >= 500) {
    publicMessage = 'Internal Server Error';
  }

  logger.error('Unhandled API Error', {
    requestId,
    method: req.method,
    path: req.originalUrl,
    statusCode,
    code: errorCode,
    message: err.message,
    stack: IS_PRODUCTION ? undefined : err.stack
  });

  if (requestId && !res.getHeader('X-Request-Id')) {
    res.setHeader('X-Request-Id', String(requestId));
  }

  res.status(statusCode).json({
    success: false,
    message: publicMessage,
    ...(errorCode ? { code: errorCode } : {}),
    ...(requestId ? { requestId } : {}),
    ...(IS_PRODUCTION ? {} : { stack: err.stack })
  });
};

module.exports = errorHandler;
