const logger = require('../utils/logger');
const { IS_PRODUCTION } = require('../config/env');

const errorHandler = (err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }
  logger.error('Unhandled API Error', {
    method: req.method,
    path: req.originalUrl,
    message: err.message,
    stack: IS_PRODUCTION ? undefined : err.stack
  });
  const statusCode = err.statusCode || (res.statusCode >= 400 ? res.statusCode : 500);
  res.status(statusCode).json({
    success: false,
    message: IS_PRODUCTION && statusCode >= 500 ? 'Internal Server Error' : (err.message || 'Internal Server Error'),
    ...(IS_PRODUCTION ? {} : { stack: err.stack })
  });
};

module.exports = errorHandler;
