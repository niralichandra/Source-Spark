import { vi } from 'vitest';

// Fixture for the profile GraphQL query (see services/profile/profileBuilder.js).
export const profileActivity = ({ repos, mergedPRs = [], createdAt = '2022-01-01T00:00:00Z' } = {}) => ({
  user: {
    createdAt,
    repositories: {
      totalCount: (repos ?? defaultRepos).length,
      nodes: repos ?? defaultRepos,
    },
  },
  mergedPRs: { issueCount: mergedPRs.length, nodes: mergedPRs.map((repository) => ({ repository })) },
});

const recent = new Date(Date.now() - 30 * 864e5).toISOString();

const defaultRepos = [
  {
    nameWithOwner: 'octo/api',
    pushedAt: recent,
    stargazerCount: 40,
    languages: { edges: [{ size: 9000, node: { name: 'Go' } }, { size: 1000, node: { name: 'Shell' } }] },
    repositoryTopics: { nodes: [{ topic: { name: 'docker' } }, { topic: { name: 'cli' } }] },
  },
  {
    nameWithOwner: 'octo/site',
    pushedAt: recent,
    stargazerCount: 5,
    languages: { edges: [{ size: 4000, node: { name: 'TypeScript' } }] },
    repositoryTopics: { nodes: [{ topic: { name: 'react' } }] },
  },
];

/**
 * Stubs global fetch with fake GitHub OAuth + API endpoints.
 * @returns the mock, so tests can inspect calls
 */
export const stubGithubOAuth = ({
  githubId = 42,
  login = 'octo',
  email = 'octo@example.com',
  activity = profileActivity({ mergedPRs: [{ nameWithOwner: 'big/project', stargazerCount: 5000, primaryLanguage: { name: 'Go' } }] }),
  tokenError = null,
} = {}) => {
  const json = (body, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  const mock = vi.fn(async (input) => {
    const url = String(input);
    if (url === 'https://github.com/login/oauth/access_token') {
      return tokenError ? json({ error: tokenError, error_description: 'The code is invalid' }) : json({ access_token: 'gho_test' });
    }
    if (url === 'https://api.github.com/user') {
      return json({ id: githubId, login, name: 'Octo Cat', avatar_url: `https://avatars.example/${githubId}` });
    }
    if (url === 'https://api.github.com/user/emails') {
      return json(email ? [{ email, primary: true, verified: true }] : []);
    }
    if (url === 'https://api.github.com/graphql') {
      return json({ data: activity });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  });

  vi.stubGlobal('fetch', mock);
  return mock;
};
