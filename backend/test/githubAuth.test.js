import { createRequire } from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import createApp from '../src/app.js';
import { useTestDatabase } from './helpers/db.js';
import { stubGithubOAuth } from './helpers/fakeGithubOAuth.js';

const require = createRequire(import.meta.url);
const User = require('../src/models/User.js');

useTestDatabase();
const app = createApp();

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Starts the OAuth flow with an agent and returns GitHub's redirect URL. */
const startFlow = async (agent, query = '') => {
  const res = await agent.get(`/api/auth/github${query}`);
  expect(res.status).toBe(302);
  return new URL(res.headers.location);
};

const completeFlow = async (agent, query = '') => {
  const authorizeUrl = await startFlow(agent, query);
  return agent.get(`/api/auth/github/callback?code=abc&state=${authorizeUrl.searchParams.get('state')}`);
};

describe('GitHub sign-in', () => {
  it('redirects to GitHub with the client id, callback URL, minimal scope and a state', async () => {
    const authorizeUrl = await startFlow(request.agent(app));

    expect(authorizeUrl.origin + authorizeUrl.pathname).toBe('https://github.com/login/oauth/authorize');
    expect(authorizeUrl.searchParams.get('client_id')).toBe('test-client-id');
    expect(authorizeUrl.searchParams.get('redirect_uri')).toBe('http://localhost:5173/api/auth/github/callback');
    expect(authorizeUrl.searchParams.get('scope')).toBe('user:email');
    expect(authorizeUrl.searchParams.get('state')).toMatch(/^[a-f0-9]{48}$/);
  });

  it('creates an account with a detected profile, signs in, and sends new users to onboarding', async () => {
    stubGithubOAuth();
    const agent = request.agent(app);

    const callback = await completeFlow(agent);
    expect(callback.status).toBe(302);
    expect(callback.headers.location).toBe('http://localhost:5173/onboarding');

    const me = await agent.get('/api/auth/me');
    expect(me.body.user).toMatchObject({
      name: 'Octo Cat',
      email: 'octo@example.com',
      githubLogin: 'octo',
      avatar: 'https://avatars.example/42',
      onboarded: false,
    });
    const { profile } = me.body.user;
    expect(profile.languages[0]).toBe('Go');
    expect(profile.detected.mergedExternalPRs).toBe(1);
    expect(profile.detected.contributedRepos[0].fullName).toBe('big/project');
    expect(profile.detected.techStack).toEqual(expect.arrayContaining(['Docker', 'React', 'CLI']));
  });

  it('signs returning users in and honours a safe returnTo path', async () => {
    stubGithubOAuth();
    await completeFlow(request.agent(app));
    await User.updateOne({ githubId: 42 }, { onboardedAt: new Date() });

    const callback = await completeFlow(request.agent(app), '?returnTo=/dashboard/issues');
    expect(callback.headers.location).toBe('http://localhost:5173/dashboard/issues');
    expect(await User.countDocuments({ githubId: 42 })).toBe(1);
  });

  it('ignores returnTo values that point to another site', async () => {
    stubGithubOAuth();
    await completeFlow(request.agent(app));
    await User.updateOne({ githubId: 42 }, { onboardedAt: new Date() });

    for (const returnTo of ['//evil.example', 'https://evil.example', '/\\evil.example']) {
      const callback = await completeFlow(request.agent(app), `?returnTo=${encodeURIComponent(returnTo)}`);
      expect(callback.headers.location).toBe('http://localhost:5173/dashboard/home');
    }
  });

  it('rejects a callback whose state does not match (login CSRF)', async () => {
    stubGithubOAuth();
    const agent = request.agent(app);
    await startFlow(agent);

    const callback = await agent.get('/api/auth/github/callback?code=abc&state=forged');
    expect(callback.headers.location).toBe('http://localhost:5173/signin?error=github_state');
    expect(await User.countDocuments()).toBe(0);
  });

  it('handles the user cancelling on GitHub', async () => {
    const agent = request.agent(app);
    const authorizeUrl = await startFlow(agent);

    const callback = await agent.get(
      `/api/auth/github/callback?error=access_denied&state=${authorizeUrl.searchParams.get('state')}`
    );
    expect(callback.headers.location).toBe('http://localhost:5173/signin?error=github_denied');
  });

  it('handles a failed code exchange', async () => {
    stubGithubOAuth({ tokenError: 'bad_verification_code' });
    const callback = await completeFlow(request.agent(app));
    expect(callback.headers.location).toBe('http://localhost:5173/signin?error=github_failed');
  });

  it('never takes over an existing password account that has the same email', async () => {
    await request(app).post('/api/auth/register').send({ name: 'Someone', email: 'octo@example.com', password: 'password123' });
    stubGithubOAuth();

    const callback = await completeFlow(request.agent(app));
    expect(callback.headers.location).toBe('http://localhost:5173/signin?error=account_exists');
    expect((await User.findOne({ email: 'octo@example.com' })).githubId).toBeUndefined();
  });

  it('lets a signed-in user link their GitHub account', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/register').send({ name: 'Ada', email: 'ada@example.com', password: 'password123' });
    stubGithubOAuth({ email: 'different@example.com' });

    const callback = await completeFlow(agent, '?link=1');
    expect(callback.headers.location).toBe('http://localhost:5173/dashboard/profile?linked=1');

    const user = await User.findOne({ email: 'ada@example.com' });
    expect(user).toMatchObject({ githubId: 42, githubLogin: 'octo' });
    expect(user.profile.detected.languages.length).toBeGreaterThan(0);
  });

  it('refuses to link a GitHub account that belongs to another user', async () => {
    stubGithubOAuth();
    await completeFlow(request.agent(app)); // GitHub user 42 now has its own account

    const agent = request.agent(app);
    await agent.post('/api/auth/register').send({ name: 'Ada', email: 'ada@example.com', password: 'password123' });
    const callback = await completeFlow(agent, '?link=1');

    expect(callback.headers.location).toBe('http://localhost:5173/dashboard/profile?error=github_in_use');
  });

  it('GitHub-only accounts cannot sign in with a password', async () => {
    stubGithubOAuth();
    await completeFlow(request.agent(app));

    const res = await request(app).post('/api/auth/login').send({ email: 'octo@example.com', password: 'anything123' });
    expect(res.status).toBe(401);
  });
});
