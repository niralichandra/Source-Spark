const jwt = require('jsonwebtoken');
const { env } = require('../config/env');
const User = require('../models/User');
const { unauthorized } = require('../utils/httpError');
const asyncHandler = require('../utils/asyncHandler');

const requireAuth = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    throw unauthorized('No token provided');
  }

  let payload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    throw unauthorized('Token is invalid or expired');
  }

  const user = await User.findById(payload.sub);
  if (!user) {
    throw unauthorized('Token is invalid or expired');
  }

  req.user = user;
  next();
});

module.exports = requireAuth;
