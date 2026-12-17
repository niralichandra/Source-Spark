const User = require('../models/User');
const { unauthorized } = require('../utils/httpError');
const asyncHandler = require('../utils/asyncHandler');
const { SESSION_COOKIE, readSessionToken } = require('../utils/session');

const loadUser = async (req) => {
  const userId = readSessionToken(req.cookies?.[SESSION_COOKIE]);
  return userId ? User.findById(userId) : null;
};

/** Requires a valid session; sets req.user. */
const requireAuth = asyncHandler(async (req, res, next) => {
  const user = await loadUser(req);
  if (!user) throw unauthorized('Please sign in');
  req.user = user;
  next();
});

/** Sets req.user when a valid session exists, but never rejects the request. */
const optionalAuth = asyncHandler(async (req, res, next) => {
  req.user = await loadUser(req);
  next();
});

/** Requires a signed-in admin (see ADMIN_EMAILS / ADMIN_GITHUB_LOGINS). Use after requireAuth. */
const requireAdmin = (req, res, next) => {
  // Loaded lazily to avoid a require cycle (authController -> middleware).
  const { isAdmin } = require('../controllers/authController');
  if (!isAdmin(req.user)) {
    return res.status(403).json({ error: { code: 'forbidden', message: 'Admins only' } });
  }
  return next();
};

module.exports = requireAuth;
module.exports.requireAdmin = requireAdmin;
module.exports.requireAuth = requireAuth;
module.exports.optionalAuth = optionalAuth;
