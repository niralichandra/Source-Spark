const { rateLimit } = require('express-rate-limit');
const { env } = require('../config/env');

const handler = (req, res) => {
  res.status(429).json({ error: { code: 'rate_limited', message: 'Too many requests, please try again later' } });
};

const common = {
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler,
  skip: () => env.NODE_ENV === 'test',
};

// Applied to the whole API.
const apiLimiter = rateLimit({ ...common, windowMs: 15 * 60 * 1000, limit: 300 });

// Stricter limit for login/register to slow down password guessing.
const authLimiter = rateLimit({ ...common, windowMs: 15 * 60 * 1000, limit: 20 });

module.exports = { apiLimiter, authLimiter };
