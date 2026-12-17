const { env } = require('../config/env');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Defense in depth against CSRF, on top of SameSite cookies: browsers always send an Origin header
 * with cross-site POST/PATCH/DELETE requests, so reject those that come from an unknown site.
 * Requests without an Origin header (curl, server-to-server) are not from a browser page and are allowed.
 */
const originCheck = (req, res, next) => {
  const origin = req.headers.origin;
  if (SAFE_METHODS.has(req.method) || !origin || env.CLIENT_ORIGINS.includes(origin)) {
    return next();
  }
  return res.status(403).json({ error: { code: 'forbidden_origin', message: 'Request origin not allowed' } });
};

module.exports = originCheck;
