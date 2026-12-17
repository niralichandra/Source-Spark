const Project = require('../models/Project');
const Issue = require('../models/Issue');
const { buildRepoBatchQuery } = require('../services/github/queries');
const {
  computeRepoMetrics,
  activityLevelFor,
  competitionLevelFor,
  rankLevels,
  ACTIVITY_BUCKETS,
  COMPETITION_BUCKETS,
} = require('../services/scoring/repoMetrics');
const { deriveTechStack, significantLanguages } = require('../services/scoring/techStack');
const curatedRepos = require('./curatedRepos');
const { fetchInBatches } = require('./batching');

const DAY_MS = 24 * 60 * 60 * 1000;
// GitHub spends ~1s of server time per repository and cancels queries after ~10s:
// small batches, a few in parallel.
const BATCH_SIZE = 3;
const CONCURRENCY = 3;
const DISCOVERED_TTL_DAYS = 14; // drop discovered repos that stop showing up in search for this long

const DISCOVERY_LANGUAGES = [
  'JavaScript', 'TypeScript', 'Python', 'Go', 'Rust', 'Java', 'C++',
  'C#', 'Ruby', 'PHP', 'Kotlin', 'Swift', 'Dart', 'C',
];

const isoDay = (date) => date.toISOString().slice(0, 10);

/**
 * Finds active repositories that label beginner issues, per language.
 * Two sort orders per language: most popular, and most "help wanted" issues (often smaller, less crowded projects).
 */
const discoverRepos = async (github, { perQuery, minStars, now, logger }) => {
  const found = new Map();
  let failedQueries = 0;
  const pushedSince = isoDay(new Date(now.getTime() - 30 * DAY_MS));

  for (const language of DISCOVERY_LANGUAGES) {
    for (const sort of ['stars', 'help-wanted-issues']) {
      const q = `language:"${language}" good-first-issues:>=3 stars:>=${minStars} pushed:>=${pushedSince} archived:false fork:false`;
      try {
        const result = await github.get('/search/repositories', { q, sort, order: 'desc', per_page: perQuery });
        for (const item of result.items) found.set(item.full_name.toLowerCase(), item.full_name);
      } catch (error) {
        failedQueries += 1;
        logger.warn(`[sync-repos] search failed for ${language}/${sort}: ${error.message}`);
      }
    }
  }

  return { fullNames: [...found.values()], failedQueries };
};

/** Maps a GraphQL repository node to the Project document fields. */
const mapRepository = (node, { curated, now }) => {
  const topics = node.repositoryTopics.nodes.map((item) => item.topic.name);
  const languages = node.languages.edges.map((edge) => ({ name: edge.node.name, size: edge.size }));
  const hasContributingGuide = Boolean(node.contributingRoot || node.contributingGithub || node.contributingDocs);
  const newcomerIssueCount = node.newcomerIssues.totalCount;

  const metrics = computeRepoMetrics(
    {
      stars: node.stargazerCount,
      commitsLast90d: node.defaultBranchRef?.target?.history?.totalCount ?? 0,
      recentClosedPRs: node.recentClosedPRs.nodes,
      recentIssues: node.recentIssues.nodes.map((issue) => ({ createdAt: issue.createdAt, comments: issue.comments.nodes })),
      newcomerIssueCount,
      pushedAt: node.pushedAt,
      hasContributingGuide,
      hasLicense: Boolean(node.licenseInfo),
      hasCodeOfConduct: Boolean(node.codeOfConduct),
    },
    now
  );

  return {
    githubId: node.databaseId,
    fullName: node.nameWithOwner,
    name: curated?.displayName || node.name,
    description: node.description || '',
    repoUrl: node.url,
    homepage: node.homepageUrl || undefined,
    language: significantLanguages(languages),
    techStack: deriveTechStack(topics, curated?.techStack),
    topics,
    license: node.licenseInfo?.spdxId && node.licenseInfo.spdxId !== 'NOASSERTION' ? node.licenseInfo.spdxId : undefined,
    stars: node.stargazerCount,
    forks: node.forkCount,
    openIssueCount: node.openIssues.totalCount,
    newcomerIssueCount,
    hasContributingGuide,
    hasCodeOfConduct: Boolean(node.codeOfConduct),
    metrics,
    activityLevel: activityLevelFor(metrics.activityScore),
    competitionLevel: competitionLevelFor(metrics.competitionScore),
    lastUpdated: node.pushedAt ? new Date(node.pushedAt) : now,
    source: curated ? 'curated' : 'discovered',
    lastDiscoveredAt: now,
    syncedAt: now,
  };
};

/** Re-ranks all synced repositories into activity/competition levels relative to each other. */
const assignRelativeLevels = async () => {
  const projects = await Project.find({ githubId: { $exists: true } })
    .select('metrics.activityScore metrics.competitionScore')
    .lean();
  if (projects.length === 0) return;

  const activity = rankLevels(projects.map((project) => project.metrics?.activityScore), ACTIVITY_BUCKETS);
  const competition = rankLevels(projects.map((project) => project.metrics?.competitionScore), COMPETITION_BUCKETS);

  await Project.bulkWrite(
    projects.map((project, index) => ({
      updateOne: {
        filter: { _id: project._id },
        update: { $set: { activityLevel: activity[index], competitionLevel: competition[index] } },
      },
    })),
    { ordered: false }
  );
};

/**
 * Discovers and refreshes repositories from GitHub.
 * @param {object} deps
 * @param {import('../services/github/client').GitHubClient} deps.github
 * @param {{ perQuery: number, minStars: number }} deps.config
 */
const syncRepos = async ({ github, config, now = new Date(), logger = console }) => {
  const curatedByName = new Map(curatedRepos.map((repo) => [repo.fullName.toLowerCase(), repo]));

  const discovery = await discoverRepos(github, { perQuery: config.perQuery, minStars: config.minStars, now, logger });
  const names = new Map(curatedRepos.map((repo) => [repo.fullName.toLowerCase(), repo.fullName]));
  for (const fullName of discovery.fullNames) {
    if (!names.has(fullName.toLowerCase())) names.set(fullName.toLowerCase(), fullName);
  }

  const since = new Date(now.getTime() - 90 * DAY_MS).toISOString();
  const docs = [];
  const archivedIds = [];
  let notFound = 0;
  let failed = 0;
  let rateLimitRemaining;

  logger.info(`[sync-repos] fetching details for ${names.size} repositories`);
  await fetchInBatches({
    items: [...names.values()],
    batchSize: BATCH_SIZE,
    concurrency: CONCURRENCY,
    label: 'sync-repos',
    logger,
    fetchBatch: async (batch) => (await github.graphql(buildRepoBatchQuery(batch), { since })).data,
    onItemFailure: (fullName, error) => {
      failed += 1;
      logger.warn(`[sync-repos] could not fetch ${fullName}: ${error.message}`);
    },
    onBatch: (batch, data) => {
      rateLimitRemaining = data.rateLimit?.remaining ?? rateLimitRemaining;
      batch.forEach((requestedName, index) => {
        const node = data[`r${index}`];
        if (!node) {
          notFound += 1;
          return;
        }
        if (node.isArchived || node.isPrivate) {
          archivedIds.push(node.databaseId);
          return;
        }
        // Renamed repos resolve to their new name; match curated entries by either name.
        const curated =
          curatedByName.get(requestedName.toLowerCase()) || curatedByName.get(node.nameWithOwner.toLowerCase());
        docs.push(mapRepository(node, { curated, now }));
      });
    },
  });

  // A renamed repo can be reached under two names in one run; keep one document per GitHub id.
  const uniqueDocs = [...new Map(docs.map((doc) => [doc.githubId, doc])).values()];

  if (uniqueDocs.length === 0) {
    throw new Error('No repositories could be fetched from GitHub; existing data left untouched');
  }

  // Real data is available: replace the offline sample dataset (sample projects have no githubId).
  const samples = await Project.deleteMany({ githubId: { $exists: false } });

  const result = await Project.bulkWrite(
    uniqueDocs.map((doc) => ({ updateOne: { filter: { githubId: doc.githubId }, update: { $set: doc }, upsert: true } })),
    { ordered: false }
  );

  // Remove archived repos and discovered repos that have dropped out of search results.
  const cutoff = new Date(now.getTime() - DISCOVERED_TTL_DAYS * DAY_MS);
  const toRemove = await Project.find({
    $or: [{ githubId: { $in: archivedIds } }, { source: 'discovered', lastDiscoveredAt: { $lt: cutoff } }],
  }).distinct('_id');
  if (toRemove.length) {
    await Issue.deleteMany({ project: { $in: toRemove } });
    await Project.deleteMany({ _id: { $in: toRemove } });
  }

  await assignRelativeLevels();

  return {
    curated: curatedRepos.length,
    discovered: discovery.fullNames.length,
    fetched: uniqueDocs.length,
    inserted: result.upsertedCount,
    updated: result.modifiedCount,
    removed: toRemove.length,
    removedSamples: samples.deletedCount,
    notFound,
    failed,
    failedSearches: discovery.failedQueries,
    githubRequests: github.stats.requests,
    rateLimitRemaining,
  };
};

module.exports = { syncRepos, mapRepository, discoverRepos, DISCOVERY_LANGUAGES };
