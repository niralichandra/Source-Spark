// Builders for GitHub GraphQL nodes and a fake client that answers batch queries from an in-memory map.

const NOW = new Date('2026-12-01T00:00:00Z');
export const daysAgo = (days) => new Date(NOW.getTime() - days * 864e5).toISOString();
export { NOW };

let nextId = 1000;

export const repoNode = (fullName, overrides = {}) => {
  const [owner, name] = fullName.split('/');
  return {
    databaseId: nextId++,
    nameWithOwner: fullName,
    name,
    owner: { login: owner },
    description: `${name} description`,
    url: `https://github.com/${fullName}`,
    homepageUrl: null,
    stargazerCount: 1200,
    forkCount: 100,
    isArchived: false,
    isFork: false,
    isPrivate: false,
    pushedAt: daysAgo(1),
    licenseInfo: { spdxId: 'MIT' },
    codeOfConduct: null,
    contributingRoot: { id: 'x' },
    contributingGithub: null,
    contributingDocs: null,
    languages: { edges: [{ size: 950, node: { name: 'TypeScript' } }, { size: 50, node: { name: 'CSS' } }] },
    repositoryTopics: { nodes: [{ topic: { name: 'react' } }] },
    newcomerIssues: { totalCount: 2 },
    openIssues: { totalCount: 40 },
    defaultBranchRef: { target: { history: { totalCount: 80 } } },
    recentClosedPRs: { nodes: [] },
    recentIssues: { nodes: [] },
    ...overrides,
  };
};

export const issueNode = (overrides = {}) => ({
  databaseId: nextId++,
  number: nextId,
  title: 'Fix typo in README',
  url: `https://github.com/x/y/issues/${nextId}`,
  body: '<!-- template --> The word **teh** should be **the**.',
  createdAt: daysAgo(5),
  updatedAt: daysAgo(1),
  assignees: { totalCount: 0 },
  reactions: { totalCount: 2 },
  labels: { nodes: [{ name: 'good first issue', color: '7057ff' }] },
  comments: { totalCount: 0, nodes: [] },
  closedByPullRequestsReferences: { totalCount: 0 },
  ...overrides,
});

/**
 * @param {object} options
 * @param {string[]} options.searchResults   full names returned by every search query
 * @param {Record<string, object|null>} options.repos   fullName -> repository node (null = not found)
 * @param {Record<string, object[]>} options.issues     fullName -> issue nodes
 * @param {(names: string[]) => boolean} [options.failWhen]  simulate a timeout for some batches
 */
export const createFakeGithub = ({ searchResults = [], repos = {}, issues = {}, failWhen = () => false }) => {
  const lookup = (map, fullName) => {
    const key = Object.keys(map).find((name) => name.toLowerCase() === fullName.toLowerCase());
    return key === undefined ? undefined : map[key];
  };

  return {
    stats: { requests: 0 },
    calls: { search: 0, graphql: 0 },
    async get(path) {
      this.stats.requests += 1;
      if (path !== '/search/repositories') throw new Error(`unexpected GET ${path}`);
      this.calls.search += 1;
      return { items: searchResults.map((full_name) => ({ full_name })) };
    },
    async graphql(query) {
      this.stats.requests += 1;
      this.calls.graphql += 1;
      const names = [...query.matchAll(/repository\(owner: "([^"]+)", name: "([^"]+)"\)/g)].map((m) => `${m[1]}/${m[2]}`);
      if (failWhen(names)) throw new Error('502 Bad Gateway: query timed out');
      const isIssueQuery = query.includes('IssueBatch');
      const data = { rateLimit: { cost: 1, remaining: 4999 } };

      names.forEach((fullName, index) => {
        const repo = lookup(repos, fullName);
        if (!repo) {
          data[`r${index}`] = null;
          return;
        }
        data[`r${index}`] = isIssueQuery
          ? { databaseId: repo.databaseId, issues: { totalCount: (lookup(issues, fullName) || []).length, nodes: lookup(issues, fullName) || [] } }
          : repo;
      });
      return { data, errors: [] };
    },
  };
};
