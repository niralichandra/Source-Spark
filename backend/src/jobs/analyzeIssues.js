const Issue = require('../models/Issue');
const Project = require('../models/Project');
const LlmBatch = require('../models/LlmBatch');
const { recordUsage, spentToday } = require('../models/LlmUsage');
const {
  PROMPT_VERSION,
  buildRequestParams,
  parseAnalysis,
  costOf,
  estimatedCostPerIssue,
} = require('../services/llm/issueAnalysis');

// A repository counts as an "issue farm" when most of its analyzed open issues are templated.
const FARM_MIN_ANALYZED = 8;
const FARM_MIN_SHARE = 0.6;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Open issues that were never analyzed, changed since, or were analyzed with an older prompt. */
const needsAnalysisFilter = () => ({
  state: 'open',
  $or: [
    { analysis: { $exists: false } },
    { 'analysis.promptVersion': { $ne: PROMPT_VERSION } },
    { $expr: { $ne: ['$analysis.contentHash', '$contentHash'] } },
  ],
});

/** Recomputes the templated share and issue-farm flag for the given projects. */
const updateIssueFarmFlags = async (projectIds) => {
  for (const projectId of projectIds) {
    const [row] = await Issue.aggregate([
      { $match: { project: projectId, state: 'open', 'analysis.templated': { $exists: true } } },
      { $group: { _id: null, analyzed: { $sum: 1 }, templated: { $sum: { $cond: ['$analysis.templated', 1, 0] } } } },
    ]);
    if (!row) continue;

    const share = row.templated / row.analyzed;
    const issueFarm = row.analyzed >= FARM_MIN_ANALYZED && share >= FARM_MIN_SHARE;
    await Project.updateOne({ _id: projectId }, { $set: { templatedShare: Number(share.toFixed(3)), issueFarm } });
    // Denormalized onto issues so lists can hide farm issues without a join.
    await Issue.updateMany({ project: projectId }, { $set: { 'repo.issueFarm': issueFarm } });
  }
};

/** Stores the results of a finished batch and records its cost. */
const processBatchResults = async (llm, batchDoc, logger) => {
  const stats = { succeeded: 0, failed: 0, errored: 0, expired: 0, costUsd: 0, inputTokens: 0, outputTokens: 0 };
  const updates = [];
  const touchedProjects = new Set();

  for await (const entry of await llm.messages.batches.results(batchDoc.batchId)) {
    const { result } = entry;
    if (result.type !== 'succeeded') {
      stats[result.type === 'expired' ? 'expired' : 'errored'] += 1;
      continue;
    }

    const message = result.message;
    stats.inputTokens += message.usage?.input_tokens || 0;
    stats.outputTokens += message.usage?.output_tokens || 0;
    stats.costUsd += costOf(message.usage, batchDoc.model, { batch: true });

    const parsed = parseAnalysis(message);
    if (!parsed.ok) {
      stats.failed += 1;
      logger.warn(`[analyze-issues] ${entry.custom_id}: ${parsed.error}`);
      continue;
    }

    // custom_id is the issue's _id. Store the hash the analysis was made from (read now, in case the
    // issue changed while the batch ran: then it is simply analyzed again next time).
    updates.push({ issueId: entry.custom_id, analysis: parsed.analysis });
    stats.succeeded += 1;
  }

  const issues = await Issue.find({ _id: { $in: updates.map((update) => update.issueId) } }).select('contentHash project');
  const byId = new Map(issues.map((issue) => [String(issue._id), issue]));
  const now = new Date();

  const ops = updates
    .filter((update) => byId.has(update.issueId))
    .map((update) => {
      const issue = byId.get(update.issueId);
      touchedProjects.add(String(issue.project));
      return {
        updateOne: {
          filter: { _id: issue._id },
          update: {
            $set: {
              analysis: {
                ...update.analysis,
                model: batchDoc.model,
                promptVersion: batchDoc.promptVersion,
                contentHash: issue.contentHash,
                analyzedAt: now,
              },
            },
          },
        },
      };
    });
  if (ops.length) await Issue.bulkWrite(ops, { ordered: false });

  const projectIds = new Map(
    issues.filter((issue) => touchedProjects.has(String(issue.project))).map((issue) => [String(issue.project), issue.project])
  );
  await updateIssueFarmFlags([...projectIds.values()]);

  // Haiku batches cost fractions of a cent: keep enough precision that rounding never skews the budget.
  stats.costUsd = Number(stats.costUsd.toFixed(8));
  await recordUsage(batchDoc.model, {
    requests: stats.succeeded + stats.failed,
    inputTokens: stats.inputTokens,
    outputTokens: stats.outputTokens,
    costUsd: stats.costUsd,
  });
  return stats;
};

/** Checks submitted batches and processes those that have ended. Returns how many are still running. */
const collectFinishedBatches = async (llm, logger) => {
  const submitted = await LlmBatch.find({ status: 'submitted' }).sort({ submittedAt: 1 });
  let stillRunning = 0;
  const processed = [];

  for (const batchDoc of submitted) {
    const batch = await llm.messages.batches.retrieve(batchDoc.batchId);
    if (batch.processing_status !== 'ended') {
      stillRunning += 1;
      continue;
    }
    try {
      const stats = await processBatchResults(llm, batchDoc, logger);
      batchDoc.set({ status: 'processed', processedAt: new Date(), stats });
      processed.push(stats);
      logger.info(`[analyze-issues] batch ${batchDoc.batchId}: ${JSON.stringify(stats)}`);
    } catch (error) {
      batchDoc.set({ status: 'failed', processedAt: new Date(), error: error.message });
      logger.error(`[analyze-issues] processing batch ${batchDoc.batchId} failed: ${error.message}`);
    }
    await batchDoc.save();
  }

  return { stillRunning, processed };
};

/**
 * Analyzes new and changed open issues with Claude, as Message Batches (50% cheaper), within a daily budget.
 * One batch is in flight at a time; each run first collects finished batches, then submits the next one.
 *
 * @param {object} deps
 * @param {import('@anthropic-ai/sdk').default} deps.llm   Anthropic client
 * @param {{ model: string, dailyBudgetUsd: number, maxPerBatch: number, waitForBatch?: boolean, pollMs?: number }} deps.config
 */
const analyzeIssues = async ({ llm, config, now = new Date(), logger = console }) => {
  const collected = await collectFinishedBatches(llm, logger);
  const stats = { processedBatches: collected.processed.length, analyzed: collected.processed.reduce((sum, s) => sum + s.succeeded, 0) };

  if (collected.stillRunning > 0) {
    return { ...stats, status: 'batch still running' };
  }

  const remainingBudget = config.dailyBudgetUsd - (await spentToday(now));
  const perIssue = estimatedCostPerIssue(config.model);
  const affordable = Math.floor(remainingBudget / perIssue);
  if (affordable <= 0) {
    return { ...stats, status: 'daily budget reached', spentTodayUsd: Number((config.dailyBudgetUsd - remainingBudget).toFixed(4)) };
  }

  const limit = Math.min(affordable, config.maxPerBatch);
  // Available issues first: they're the ones users will actually see.
  const candidates = await Issue.aggregate([
    { $match: needsAnalysisFilter() },
    { $addFields: { availableFirst: { $cond: [{ $eq: ['$availability', 'open'] }, 0, 1] } } },
    { $sort: { availableFirst: 1, lastActivityAt: -1 } },
    { $limit: limit },
    { $project: { title: 1, bodyExcerpt: 1, labels: 1, repo: 1, commentCount: 1 } },
  ]);
  const backlog = await Issue.countDocuments(needsAnalysisFilter());

  if (candidates.length === 0) {
    return { ...stats, status: 'nothing to analyze' };
  }

  const batch = await llm.messages.batches.create({
    requests: candidates.map((issue) => ({
      custom_id: String(issue._id),
      params: buildRequestParams(issue, config.model),
    })),
  });
  const batchDoc = await LlmBatch.create({
    batchId: batch.id,
    model: config.model,
    promptVersion: PROMPT_VERSION,
    requestCount: candidates.length,
  });
  logger.info(`[analyze-issues] submitted batch ${batch.id} with ${candidates.length} issues (backlog ${backlog})`);

  const result = {
    ...stats,
    status: 'batch submitted',
    submitted: candidates.length,
    backlog,
    estimatedCostUsd: Number((candidates.length * perIssue).toFixed(4)),
  };

  // For one-off runs (npm run analyze -- --wait): poll until the batch ends, then store the results.
  if (config.waitForBatch) {
    for (;;) {
      await sleep(config.pollMs ?? 30000);
      const current = await llm.messages.batches.retrieve(batch.id);
      logger.info(`[analyze-issues] batch ${batch.id}: ${current.processing_status} ${JSON.stringify(current.request_counts)}`);
      if (current.processing_status === 'ended') break;
    }
    const finished = await collectFinishedBatches(llm, logger);
    return { ...result, status: 'batch processed', results: finished.processed[0] ?? null };
  }

  return { ...result, batchDocId: String(batchDoc._id) };
};

module.exports = { analyzeIssues, needsAnalysisFilter, updateIssueFarmFlags, FARM_MIN_ANALYZED, FARM_MIN_SHARE };
