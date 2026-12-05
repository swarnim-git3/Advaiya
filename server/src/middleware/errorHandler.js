const multer = require('multer');
const AppError = require('../utils/AppError');
const env = require('../config/env');

function notFoundHandler(req, _res, next) {
  next(
    new AppError(404, 'ROUTE_NOT_FOUND', `Cannot ${req.method} ${req.originalUrl}`)
  );
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, _req, res, _next) {
  // Handle Multer upload errors cleanly
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        error: {
          code: 'FILE_TOO_LARGE',
          message: 'Receipt file must be 5 MB or smaller',
        },
      });
    }
    return res.status(400).json({
      error: {
        code: 'FILE_UPLOAD_ERROR',
        message: err.message,
      },
    });
  }

  // Handle malformed JSON request bodies
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body',
      },
    });
  }

  const statusCode = err.statusCode || 500;
  const code = err.code || 'INTERNAL_SERVER_ERROR';
  const message =
    statusCode >= 500 && env.nodeEnv === 'production' && !err.code
      ? 'An unexpected error occurred'
      : err.message || 'An unexpected error occurred';

  const errorPayload = {
    code,
    message,
  };

  if (err.details !== undefined && !(statusCode >= 500 && env.nodeEnv === 'production')) {
    errorPayload.details = err.details;
  }

  if (statusCode >= 500 && env.nodeEnv !== 'test') {
    console.error(`[Error ${statusCode}] ${code}:`, err.message);
  }

  return res.status(statusCode).json({ error: errorPayload });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
