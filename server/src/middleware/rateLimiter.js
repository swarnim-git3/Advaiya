const rateLimit = require('express-rate-limit');
const env = require('../config/env');

const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.nodeEnv === 'test' && process.env.TEST_RATE_LIMIT !== '1',
  handler: (_req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many login attempts. Please try again after 15 minutes.',
      },
    });
  },
});

module.exports = {
  loginRateLimiter,
};
