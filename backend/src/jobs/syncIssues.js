const crypto = require('crypto');
const Project = require('../models/Project');
const Issue = require('../models/Issue');
const { buildIssueBatchQuery } = require('../services/github/queries');
const { evaluateAvailability, categorizeLabels } = require('../services/scoring/issueAvailability');
const { fetchInBatches } = require('./batching');

// Issue queries are heavier than repo queries; running them in parallel tripped GitHub's
// per-minute secondary rate limit in the first live run, so they go one batch at a time.
const BATCH_SIZE = 3;
const CONCURRENCY = 1;
const ISSUES_PER_REPO = 50;
const EXCERPT_LENGTH = 1000;

/** Plain-text preview of an issue body: drops template comments, images and extra whitespace. */
const toExcerpt = (body = '') =>
  body
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, EXCERPT_LENGTH);

const contentHash = (title, body, labelNames) =>
  crypto
    .createHash('sha1')
    .update([title, body || '', [...labelNames].sort().join(',')].join('\n'))
    .digest('hex');

/** Maps a GraphQL issue node to the Issue document fields. */
const mapIssue = (node, project, now) => {
  const labelNames = node.labels.nodes.map((label) => label.name);
  const lastActivityAt = new Date(node.updatedAt);
  const linkedOpenPRs = node.closedByPullRequestsReferences.totalCount;
  const { availability, claimDetected } = evaluateAvailability(
    {
      assigneeCount: node.assignees.totalCount,
      linkedOpenPRs,
      recentComments: node.comments.nodes,
      lastActivityAt,
    },
    now
  );

  return {
    githubId: node.databaseId,
    project: project._id,
    repo: {
      fullName: project.fullName,
      url: project.repoUrl,
      stars: project.stars,
      language: project.language,
      issueFarm: Boolean(project.issueFarm), // set by issue analysis; kept so the sync doesn't reset it
    },
    number: node.number,
    url: node.url,
    title: node.title,
    bodyExcerpt: toExcerpt(node.body),
    labels: node.labels.nodes.map((label) => ({ name: label.name, color: label.color })),
    categories: categorizeLabels(labelNames),
    state: 'open',
    assigneeCount: node.assignees.totalCount,
    commentCount: node.comments.totalCount,
    reactionCount: node.reactions.totalCount,
    linkedOpenPRs,
    claimDetected,
    availability,
    contentHash: contentHash(node.title, node.body, labelNames),
    githubCreatedAt: new Date(node.createdAt),
    lastActivityAt,
    syncedAt: now,
  };
};

/**
 * Fetches open beginner issues for tracked repositories and decides which are still available.
 * @param {object} deps
 * @param {import('../services/github/client').GitHubClient} deps.github
 * @param {{ maxRepos: number }} deps.config
 */
const syncIssues = async ({ github, config, now = new Date(), logger = console }) => {
  const projects = await Project.find({ githubId: { $exists: true }, newcomerIssueCount: { $gt: 0 } })
    .sort({ stars: -1 })
    .limit(config.maxRepos)
    .select('fullName repoUrl stars language issueFarm')
    .lean();

  const syncedProjectIds = [];
  let upserted = 0;
  let closed = 0;
  let failed = 0;
  let rateLimitRemaining;
  const availabilityCounts = { open: 0, claimed: 0, in_progress: 0, stale: 0 };

  const storeRepoIssues = async (project, repoNode) => {
    const docs = repoNode.issues.nodes.map((node) => mapIssue(node, project, now));
    docs.forEach((doc) => {
      availabilityCounts[doc.availability] += 1;
    });

    if (docs.length) {
      const result = await Issue.bulkWrite(
        docs.map((doc) => ({ updateOne: { filter: { githubId: doc.githubId }, update: { $set: doc }, upsert: true } })),
        { ordered: false }
      );
      upserted += result.upsertedCount + result.modifiedCount;
    }

    syncedProjectIds.push(project._id);

    // Only when we saw every open beginner issue can a missing one be treated as closed.
    if (repoNode.issues.totalCount <= docs.length) {
      const gone = await Issue.updateMany(
        { project: project._id, state: 'open', githubId: { $nin: docs.map((doc) => doc.githubId) } },
        { $set: { state: 'closed', closedAt: now } }
      );
      closed += gone.modifiedCount;
    }
  };

  logger.info(`[sync-issues] fetching issues for ${projects.length} repositories`);
  await fetchInBatches({
    items: projects,
    batchSize: BATCH_SIZE,
    concurrency: CONCURRENCY,
    label: 'sync-issues',
    logger,
    fetchBatch: async (batch) =>
      (await github.graphql(buildIssueBatchQuery(batch.map((project) => project.fullName), ISSUES_PER_REPO))).data,
    onItemFailure: (project, error) => {
      failed += 1;
      logger.warn(`[sync-issues] could not fetch ${project.fullName}: ${error.message}`);
    },
    onBatch: async (batch, data) => {
      rateLimitRemaining = data.rateLimit?.remaining ?? rateLimitRemaining;
      for (const [index, project] of batch.entries()) {
        const repoNode = data[`r${index}`];
        if (repoNode) await storeRepoIssues(project, repoNode);
      }
    },
  });

  if (syncedProjectIds.length === 0 && projects.length > 0) {
    throw new Error('No issues could be fetched from GitHub; existing data left untouched');
  }

  // Issues of repos that are no longer tracked (no beginner issues left, or outside the limit).
  const untracked = await Issue.updateMany(
    { state: 'open', project: { $nin: projects.map((project) => project._id) } },
    { $set: { state: 'closed', closedAt: now } }
  );

  return {
    repos: projects.length,
    reposSynced: syncedProjectIds.length,
    issuesUpserted: upserted,
    issuesClosed: closed + untracked.modifiedCount,
    availability: availabilityCounts,
    failed,
    githubRequests: github.stats.requests,
    rateLimitRemaining,
  };
};

module.exports = { syncIssues, mapIssue, toExcerpt };
