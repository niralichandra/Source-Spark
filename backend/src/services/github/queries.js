/**
 * GraphQL documents used by the sync jobs. Repositories are fetched in batches using aliases
 * (r0, r1, ...) so one request covers many repositories.
 */

// Label spellings commonly used for issues that welcome newcomers (GitHub matches these exactly).
const NEWCOMER_LABELS = [
  'good first issue',
  'Good First Issue',
  'good-first-issue',
  'Good first issue',
  'first-timers-only',
  'beginner',
  'beginner-friendly',
  'Beginner Friendly',
  'easy',
  'E-easy',
  'starter',
  'help wanted',
  'Help Wanted',
  'help-wanted',
  'status: help wanted',
  'up-for-grabs',
];

const labelsLiteral = JSON.stringify(NEWCOMER_LABELS);

const REPO_FIELDS = `
  databaseId
  nameWithOwner
  name
  owner { login }
  description
  url
  homepageUrl
  stargazerCount
  forkCount
  isArchived
  isFork
  isPrivate
  pushedAt
  licenseInfo { spdxId }
  codeOfConduct { name }
  contributingRoot: object(expression: "HEAD:CONTRIBUTING.md") { id }
  contributingGithub: object(expression: "HEAD:.github/CONTRIBUTING.md") { id }
  contributingDocs: object(expression: "HEAD:docs/CONTRIBUTING.md") { id }
  languages(first: 6, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name } } }
  repositoryTopics(first: 20) { nodes { topic { name } } }
  newcomerIssues: issues(states: OPEN, labels: ${labelsLiteral}) { totalCount }
  openIssues: issues(states: OPEN) { totalCount }
  defaultBranchRef { target { ... on Commit { history(since: $since) { totalCount } } } }
  recentClosedPRs: pullRequests(first: 25, states: [MERGED, CLOSED], orderBy: { field: UPDATED_AT, direction: DESC }) {
    nodes { merged closedAt authorAssociation }
  }
  recentIssues: issues(first: 10, orderBy: { field: CREATED_AT, direction: DESC }) {
    nodes { createdAt comments(first: 3) { nodes { createdAt authorAssociation } } }
  }
`;

const ISSUE_FIELDS = `
  databaseId
  number
  title
  url
  body
  createdAt
  updatedAt
  assignees { totalCount }
  reactions { totalCount }
  labels(first: 15) { nodes { name color } }
  comments(last: 5) { totalCount nodes { createdAt body } }
  closedByPullRequestsReferences(first: 5, includeClosedPrs: false) { totalCount }
`;

/** Builds one query that fetches several repositories by owner/name. */
const buildRepoBatchQuery = (fullNames) => {
  const parts = fullNames.map((fullName, index) => {
    const [owner, name] = fullName.split('/');
    return `r${index}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) { ...RepoFields }`;
  });
  return `query RepoBatch($since: GitTimestamp!) {
  rateLimit { cost remaining resetAt }
  ${parts.join('\n  ')}
}
fragment RepoFields on Repository {${REPO_FIELDS}}`;
};

/** Builds one query that fetches open newcomer issues for several repositories. */
const buildIssueBatchQuery = (fullNames, issuesPerRepo) => {
  const parts = fullNames.map((fullName, index) => {
    const [owner, name] = fullName.split('/');
    return `r${index}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) {
    databaseId
    issues(first: ${issuesPerRepo}, states: OPEN, labels: ${labelsLiteral}, orderBy: { field: UPDATED_AT, direction: DESC }) {
      totalCount
      nodes { ...IssueFields }
    }
  }`;
  });
  return `query IssueBatch {
  rateLimit { cost remaining resetAt }
  ${parts.join('\n  ')}
}
fragment IssueFields on Issue {${ISSUE_FIELDS}}`;
};

module.exports = { NEWCOMER_LABELS, buildRepoBatchQuery, buildIssueBatchQuery };
