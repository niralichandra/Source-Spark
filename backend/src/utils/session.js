const jwt = require('jsonwebtoken');
const { env } = require('../config/env');

const SESSION_COOKIE = 'ss_session';
const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

// httpOnly: page scripts (and any injected script) can't read the session.
// SameSite=Lax: the cookie isn't sent on cross-site POST/PATCH/DELETE requests (CSRF protection),
// but is sent when GitHub redirects the browser back to us after sign-in.
const cookieOptions = () => ({
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
});

const createSessionToken = (userId) =>
  jwt.sign({}, env.JWT_SECRET, { subject: String(userId), expiresIn: env.JWT_EXPIRES_IN, algorithm: 'HS256' });

/** @returns {string|null} user id, or null when the token is missing, invalid or expired */
const readSessionToken = (token) => {
  if (!token) return null;
  try {
    return jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] }).sub;
  } catch {
    return null;
  }
};

const setSessionCookie = (res, userId) => {
  res.cookie(SESSION_COOKIE, createSessionToken(userId), { ...cookieOptions(), maxAge: SESSION_MAX_AGE_MS });
};

const clearSessionCookie = (res) => {
  res.clearCookie(SESSION_COOKIE, cookieOptions());
};

module.exports = { SESSION_COOKIE, cookieOptions, setSessionCookie, clearSessionCookie, readSessionToken };
