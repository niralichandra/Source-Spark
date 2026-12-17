/**
 * GitHub OAuth (web application flow): https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps
 *
 * Only the `user:email` scope is requested: public profile data needs no scope, and the email scope
 * lets us read a verified email even when it isn't public. The user's token is used once during
 * sign-in and never stored.
 */

const AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
const TOKEN_URL = 'https://github.com/login/oauth/access_token';
const API_URL = 'https://api.github.com';

class OAuthError extends Error {
  constructor(message, code = 'github_failed') {
    super(message);
    this.code = code;
  }
}

const buildAuthorizeUrl = ({ clientId, redirectUri, state }) => {
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: 'user:email',
    state,
    allow_signup: 'true',
  }).toString();
  return url.toString();
};

const exchangeCodeForToken = async ({ clientId, clientSecret, code, redirectUri }) => {
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'source-spark' },
    body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code, redirect_uri: redirectUri }),
  });
  const body = await response.json().catch(() => ({}));
  // GitHub reports errors (e.g. an expired code) in a 200 response.
  if (!response.ok || !body.access_token) {
    throw new OAuthError(`Token exchange failed: ${body.error_description || body.error || response.status}`);
  }
  return body.access_token;
};

const githubGet = async (token, path) => {
  const response = await fetch(API_URL + path, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'source-spark',
    },
  });
  if (!response.ok) throw new OAuthError(`GitHub ${path} returned ${response.status}`);
  return response.json();
};

/** The signed-in GitHub user, with their primary verified email when available. */
const fetchIdentity = async (token) => {
  const user = await githubGet(token, '/user');
  let email = null;
  try {
    const emails = await githubGet(token, '/user/emails');
    email = emails.find((entry) => entry.primary && entry.verified)?.email || null;
  } catch {
    // Email scope declined or unavailable: fall back below.
  }

  return {
    githubId: user.id,
    login: user.login,
    name: user.name || user.login,
    avatarUrl: user.avatar_url,
    // GitHub's no-reply address is unique per account, so it is a safe fallback.
    email: (email || `${user.id}+${user.login}@users.noreply.github.com`).toLowerCase(),
    emailVerified: Boolean(email),
  };
};

module.exports = { buildAuthorizeUrl, exchangeCodeForToken, fetchIdentity, OAuthError };
