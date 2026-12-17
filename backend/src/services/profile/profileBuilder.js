/**
 * Builds a developer profile from public GitHub activity:
 *   - languages, weighted by code size and recency of the user's own repositories,
 *     blended with the languages of projects they've had pull requests merged into
 *   - topics / tech stack from repository topics
 *   - an experience level from a transparent heuristic, with the reasons spelled out
 */
const { deriveTechStack } = require('../scoring/techStack');

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;
const MAX_LANGUAGES = 8;
const MIN_LANGUAGE_WEIGHT = 0.03;

// Markup and build files aren't languages people pick issues by.
const IGNORED_LANGUAGES = new Set([
  'HTML', 'CSS', 'SCSS', 'Sass', 'Less', 'Stylus',
  'Makefile', 'Dockerfile', 'CMake', 'Batchfile', 'Procfile', 'Roff',
]);

// Notebook files embed outputs (images, tables), so their size wildly overstates the code in them.
// Count them as the language they're written in, at a fraction of their size.
const LANGUAGE_ALIASES = { 'Jupyter Notebook': { name: 'Python', sizeFactor: 0.1 } };

const normalizeLanguage = (name, size) => {
  if (IGNORED_LANGUAGES.has(name)) return null;
  const alias = LANGUAGE_ALIASES[name];
  return alias ? { name: alias.name, size: size * alias.sizeFactor } : { name, size };
};

const PROFILE_QUERY = `query Profile($login: String!, $prQuery: String!) {
  user(login: $login) {
    createdAt
    contributionsCollection {
      contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
    }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC, orderBy: { field: PUSHED_AT, direction: DESC }) {
      totalCount
      nodes {
        nameWithOwner
        pushedAt
        stargazerCount
        languages(first: 5, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name } } }
        repositoryTopics(first: 10) { nodes { topic { name } } }
      }
    }
  }
  mergedPRs: search(query: $prQuery, type: ISSUE, first: 50) {
    issueCount
    nodes { ... on PullRequest { repository { nameWithOwner stargazerCount primaryLanguage { name } } } }
  }
}`;

/** Fetches the raw activity needed by computeProfile. */
const fetchGithubActivity = async (github, login) => {
  const { data } = await github.graphql(PROFILE_QUERY, {
    login,
    // Merged PRs to repositories the user doesn't own: contributions to other projects.
    prQuery: `author:${login} type:pr is:merged -user:${login}`,
  });
  if (!data.user) throw new Error(`GitHub user ${login} not found`);
  return data;
};

const recencyWeight = (pushedAt, now) => {
  const age = (now - new Date(pushedAt)) / YEAR_MS;
  if (age <= 1) return 1;
  if (age <= 3) return 0.5;
  return 0.25;
};

const normalize = (totals) => {
  const sum = Object.values(totals).reduce((a, b) => a + b, 0);
  return sum === 0 ? {} : Object.fromEntries(Object.entries(totals).map(([key, value]) => [key, value / sum]));
};

/**
 * GitHub's public contribution calendar, compacted: the first day plus one count per day (about 365 numbers).
 * Private contributions are included only if the user enabled that on GitHub; we never see their details.
 */
const compactCalendar = (calendar) => {
  const days = (calendar?.weeks ?? []).flatMap((week) => week.contributionDays);
  if (days.length === 0) return undefined;
  return {
    start: days[0].date,
    counts: days.map((day) => day.contributionCount),
    total: calendar.totalContributions,
  };
};

const plural = (count, word) => {
  if (count === 1) return `${count} ${word}`;
  return `${count} ${/[^aeiou]y$/.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`}`;
};

const experienceFor = ({ mergedExternalPRs, publicRepos, ownStars, accountAgeYears }) => {
  const reasons = [];
  if (mergedExternalPRs > 0) reasons.push(`${plural(mergedExternalPRs, 'merged pull request')} to other projects`);
  if (publicRepos > 0) reasons.push(`${plural(publicRepos, 'public repository')}`);
  if (ownStars > 0) reasons.push(`${plural(ownStars, 'star')} on your own projects`);
  if (accountAgeYears >= 1) reasons.push(`${plural(Math.floor(accountAgeYears), 'year')} on GitHub`);
  if (reasons.length === 0) reasons.push('No public activity found yet');

  let level = 'beginner';
  if (mergedExternalPRs >= 25 || ownStars >= 1000) level = 'advanced';
  else if (mergedExternalPRs >= 3 || ownStars >= 100 || (publicRepos >= 10 && accountAgeYears >= 2)) level = 'intermediate';

  return { level, reasons };
};

/**
 * Pure: turns raw GitHub activity into the profile's `detected` section.
 * @param {object} raw  result of fetchGithubActivity
 */
const computeProfile = (raw, now = new Date()) => {
  const repos = raw.user.repositories.nodes;

  const ownBytes = {};
  const topicCounts = {};
  for (const repo of repos) {
    const weight = recencyWeight(repo.pushedAt, now);
    for (const edge of repo.languages.edges) {
      const language = normalizeLanguage(edge.node.name, edge.size);
      if (language) ownBytes[language.name] = (ownBytes[language.name] || 0) + language.size * weight;
    }
    for (const node of repo.repositoryTopics.nodes) {
      topicCounts[node.topic.name] = (topicCounts[node.topic.name] || 0) + 1;
    }
  }

  const prNodes = raw.mergedPRs.nodes.filter((node) => node.repository);
  const prLanguages = {};
  const contributed = {};
  for (const { repository } of prNodes) {
    const primary = repository.primaryLanguage?.name;
    const language = primary ? normalizeLanguage(primary, 1)?.name : undefined;
    if (language) prLanguages[language] = (prLanguages[language] || 0) + 1;
    const entry = contributed[repository.nameWithOwner] || {
      fullName: repository.nameWithOwner,
      prs: 0,
      stars: repository.stargazerCount,
      language,
    };
    entry.prs += 1;
    contributed[repository.nameWithOwner] = entry;
  }

  // Own code says what you write; merged PRs say what you can contribute to. Blend both when available.
  const ownShare = normalize(ownBytes);
  const prShare = normalize(prLanguages);
  const hasOwn = Object.keys(ownShare).length > 0;
  const hasPRs = Object.keys(prShare).length > 0;
  const blended = {};
  for (const name of new Set([...Object.keys(ownShare), ...Object.keys(prShare)])) {
    const own = ownShare[name] || 0;
    const pr = prShare[name] || 0;
    blended[name] = hasOwn && hasPRs ? 0.7 * own + 0.3 * pr : own + pr;
  }

  const languages = Object.entries(blended)
    .filter(([, weight]) => weight >= MIN_LANGUAGE_WEIGHT)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_LANGUAGES)
    .map(([name, weight]) => ({ name, weight: Number(weight.toFixed(3)) }));

  const topics = Object.entries(topicCounts)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 15)
    .map(([name]) => name);

  const publicRepos = raw.user.repositories.totalCount;
  const ownStars = repos.reduce((sum, repo) => sum + repo.stargazerCount, 0);
  const mergedExternalPRs = raw.mergedPRs.issueCount;
  const accountAgeYears = (now - new Date(raw.user.createdAt)) / YEAR_MS;
  const experience = experienceFor({ mergedExternalPRs, publicRepos, ownStars, accountAgeYears });

  return {
    languages,
    topics,
    techStack: deriveTechStack(topics),
    experience: experience.level,
    experienceReasons: experience.reasons,
    mergedExternalPRs,
    contributedRepos: Object.values(contributed)
      .sort((a, b) => b.prs - a.prs || b.stars - a.stars)
      .slice(0, 10),
    publicRepos,
    ownStars,
    githubCreatedAt: new Date(raw.user.createdAt),
    calendar: compactCalendar(raw.user.contributionsCollection?.contributionCalendar),
    refreshedAt: now,
  };
};

/**
 * Stores freshly detected data on the user. Preferences the user hasn't customized follow the detection;
 * customized ones are left alone.
 */
const applyDetectedProfile = (user, detected) => {
  user.profile = user.profile || {};
  user.profile.detected = detected;
  if (!user.profile.customized) {
    user.profile.languages = detected.languages.slice(0, 5).map((language) => language.name);
    user.profile.experience = detected.experience;
  }
};

module.exports = { fetchGithubActivity, computeProfile, applyDetectedProfile, experienceFor, compactCalendar, PROFILE_QUERY };
