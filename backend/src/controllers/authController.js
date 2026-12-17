const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { env } = require('../config/env');
const User = require('../models/User');
const { conflict, unauthorized, notFound } = require('../utils/httpError');
const { setSessionCookie, clearSessionCookie, cookieOptions, readSessionToken, SESSION_COOKIE } = require('../utils/session');
const { buildAuthorizeUrl, exchangeCodeForToken, fetchIdentity } = require('../services/github/oauth');
const { GitHubClient } = require('../services/github/client');
const { fetchGithubActivity, computeProfile, applyDetectedProfile } = require('../services/profile/profileBuilder');

const BCRYPT_ROUNDS = 12;
// Compared against when the email does not exist (or the account has no password), so every failure
// path takes the same time and response timing does not reveal which emails are registered.
const DUMMY_HASH = bcrypt.hashSync('timing-safe-placeholder', BCRYPT_ROUNDS);
const OAUTH_COOKIE = 'ss_oauth';
const OAUTH_COOKIE_MAX_AGE_MS = 10 * 60 * 1000;

const email = z
  .string({ error: 'Email is required' })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'A valid email is required' }));

const registerSchema = z.object({
  name: z.string({ error: 'Name is required' }).trim().min(1, 'Name is required').max(80, 'Name is too long'),
  email,
  password: z
    .string({ error: 'Password is required' })
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be at most 128 characters'),
});

const loginSchema = z.object({
  email,
  password: z.string({ error: 'Password is required' }).min(1, 'Password is required').max(128),
});

// Only same-site relative paths, so the redirect can't be abused to send users to another site.
const safeReturnTo = (value) =>
  typeof value === 'string' && /^\/(?!\/)[\w\-/?=&%.]*$/.test(value) && !value.includes('\\') ? value : undefined;

const githubStartSchema = z.object({
  returnTo: z.string().max(200).optional(),
  link: z.enum(['1']).optional(),
});

/** Admins are configured by email or GitHub login (ADMIN_EMAILS / ADMIN_GITHUB_LOGINS). */
const isAdmin = (user) =>
  Boolean(user) &&
  (env.ADMIN_EMAILS.map((value) => value.toLowerCase()).includes(user.email) ||
    (Boolean(user.githubLogin) &&
      env.ADMIN_GITHUB_LOGINS.map((value) => value.toLowerCase()).includes(user.githubLogin.toLowerCase())));

const avatarFor = (name) => `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(name)}`;

const toPublicUser = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  avatar: user.avatar || avatarFor(user.name),
  githubLogin: user.githubLogin || null,
  hasPassword: Boolean(user.password) || undefined,
  profile: user.profile || {},
  onboarded: Boolean(user.onboardedAt),
  roadmapProgress: user.roadmapProgress ?? [],
  publicProfile: Boolean(user.publicProfile),
  isAdmin: isAdmin(user),
  createdAt: user.createdAt,
});

const register = async (req, res) => {
  const { name, email: userEmail, password } = req.validated.body;

  if (await User.exists({ email: userEmail })) {
    throw conflict('An account with this email already exists');
  }

  let user;
  try {
    const hashed = await bcrypt.hash(password, BCRYPT_ROUNDS);
    user = await User.create({ name, email: userEmail, password: hashed, avatar: avatarFor(name), lastLoginAt: new Date() });
  } catch (error) {
    // Two simultaneous sign-ups with the same email: the unique index rejects the second.
    if (error.code === 11000) throw conflict('An account with this email already exists');
    throw error;
  }

  setSessionCookie(res, user._id);
  res.status(201).json({ user: toPublicUser(user) });
};

const login = async (req, res) => {
  const { email: userEmail, password } = req.validated.body;

  const user = await User.findOne({ email: userEmail }).select('+password');
  const isMatch = await bcrypt.compare(password, user?.password || DUMMY_HASH);

  // Accounts created with GitHub have no password and can only sign in with GitHub.
  if (!user || !user.password || !isMatch) {
    throw unauthorized('Invalid email or password');
  }

  user.lastLoginAt = new Date();
  await user.save();
  setSessionCookie(res, user._id);
  res.json({ user: toPublicUser(user) });
};

const logout = async (req, res) => {
  clearSessionCookie(res);
  res.status(204).end();
};

const me = async (req, res) => {
  const user = await User.findById(req.user._id).select('+password');
  res.json({ user: toPublicUser(user) });
};

const providers = async (req, res) => {
  res.json({ github: env.GITHUB_OAUTH_ENABLED });
};

// ---- GitHub sign-in ------------------------------------------------------------------------------

const callbackUrl = () => `${env.APP_URL}/api/auth/github/callback`;
const redirectToApp = (res, path) => res.redirect(`${env.APP_URL}${path}`);
const redirectWithError = (res, code, path = '/signin') => redirectToApp(res, `${path}?error=${code}`);

const githubStart = async (req, res) => {
  if (!env.GITHUB_OAUTH_ENABLED) throw notFound('GitHub sign-in is not configured');

  const { returnTo, link } = req.validated.query;
  const state = crypto.randomBytes(24).toString('hex');

  // The state ties GitHub's redirect back to this browser, preventing login CSRF.
  res.cookie(
    OAUTH_COOKIE,
    { state, returnTo: safeReturnTo(returnTo), link: link === '1' },
    { ...cookieOptions(), maxAge: OAUTH_COOKIE_MAX_AGE_MS }
  );
  res.redirect(buildAuthorizeUrl({ clientId: env.GITHUB_CLIENT_ID, redirectUri: callbackUrl(), state }));
};

/** Refreshes the detected profile; failures are logged, never fatal to sign-in. */
const refreshDetectedProfile = async (user, userToken, logger = console) => {
  try {
    // Public data: prefer the server token (higher limits), fall back to the user's one-time token.
    const github = new GitHubClient({ token: env.GITHUB_TOKEN || userToken, logger, maxRetries: 1 });
    const raw = await fetchGithubActivity(github, user.githubLogin);
    applyDetectedProfile(user, computeProfile(raw));
  } catch (error) {
    logger.warn(`[auth] could not build profile for ${user.githubLogin}: ${error.message}`);
  }
};

const githubCallback = async (req, res) => {
  if (!env.GITHUB_OAUTH_ENABLED) throw notFound('GitHub sign-in is not configured');

  const saved = req.cookies?.[OAUTH_COOKIE];
  res.clearCookie(OAUTH_COOKIE, cookieOptions());
  const linkMode = Boolean(saved?.link);
  const errorPath = linkMode ? '/dashboard/profile' : '/signin';

  if (req.query.error) return redirectWithError(res, 'github_denied', errorPath);
  if (!saved?.state || typeof req.query.state !== 'string' || req.query.state !== saved.state || !req.query.code) {
    return redirectWithError(res, 'github_state', errorPath);
  }

  let identity;
  let userToken;
  try {
    userToken = await exchangeCodeForToken({
      clientId: env.GITHUB_CLIENT_ID,
      clientSecret: env.GITHUB_CLIENT_SECRET,
      code: String(req.query.code),
      redirectUri: callbackUrl(),
    });
    identity = await fetchIdentity(userToken);
  } catch (error) {
    console.warn(`[auth] GitHub sign-in failed: ${error.message}`);
    return redirectWithError(res, 'github_failed', errorPath);
  }

  let user = await User.findOne({ githubId: identity.githubId });

  if (linkMode) {
    // Linking GitHub to the account that is currently signed in.
    const currentId = readSessionToken(req.cookies?.[SESSION_COOKIE]);
    const current = currentId ? await User.findById(currentId) : null;
    if (!current) return redirectWithError(res, 'session_expired');
    if (user && !user._id.equals(current._id)) return redirectWithError(res, 'github_in_use', errorPath);
    user = current;
  } else if (!user) {
    // New GitHub user. Never attach to an existing account by email: emails of password accounts are not
    // verified, so that would let someone pre-register a victim's email and later take over their account.
    if (await User.exists({ email: identity.email })) {
      return redirectWithError(res, 'account_exists');
    }
    user = new User({ name: identity.name, email: identity.email });
  }

  user.githubId = identity.githubId;
  user.githubLogin = identity.login;
  if (!user.avatar || user.avatar.includes('dicebear.com')) user.avatar = identity.avatarUrl;
  user.lastLoginAt = new Date();
  await refreshDetectedProfile(user, userToken);

  try {
    await user.save();
  } catch (error) {
    if (error.code === 11000) return redirectWithError(res, 'account_exists');
    throw error;
  }

  setSessionCookie(res, user._id);
  if (linkMode) return redirectToApp(res, '/dashboard/profile?linked=1');
  return redirectToApp(res, user.onboardedAt ? saved.returnTo || '/dashboard/home' : '/onboarding');
};

module.exports = {
  register,
  login,
  logout,
  me,
  providers,
  githubStart,
  githubCallback,
  refreshDetectedProfile,
  toPublicUser,
  isAdmin,
  registerSchema,
  loginSchema,
  githubStartSchema,
  safeReturnTo,
  BCRYPT_ROUNDS,
};
