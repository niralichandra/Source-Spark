const Anthropic = require('@anthropic-ai/sdk').default;
const { GitHubClient } = require('../services/github/client');
const { syncRepos } = require('./syncRepos');
const { syncIssues } = require('./syncIssues');
const { analyzeIssues } = require('./analyzeIssues');
const { checkRoadmaps } = require('./checkRoadmaps');
const { runJob, lastSuccess } = require('./runJob');

const HOUR_MS = 60 * 60 * 1000;
const TICK_MS = 5 * 60 * 1000;

/** Job definitions, in dependency order (issues need repos; analysis needs issues). */
const buildJobs = (env, logger, options = {}) => {
  // One retry is enough here: a batch that keeps failing is split into smaller batches instead.
  const makeClient = () => new GitHubClient({ token: env.GITHUB_TOKEN, logger, maxRetries: 1 });

  const jobs = [];

  if (env.GITHUB_TOKEN) {
    jobs.push({
      name: 'sync-repos',
      intervalMs: env.SYNC_REPOS_EVERY_HOURS * HOUR_MS,
      run: () =>
        syncRepos({
          github: makeClient(),
          config: { perQuery: env.DISCOVERY_PER_QUERY, minStars: env.DISCOVERY_MIN_STARS },
          logger,
        }),
    });
    jobs.push({
      name: 'sync-issues',
      intervalMs: env.SYNC_ISSUES_EVERY_HOURS * HOUR_MS,
      run: () => syncIssues({ github: makeClient(), config: { maxRepos: env.ISSUE_SYNC_MAX_REPOS }, logger }),
    });
    jobs.push({
      name: 'check-roadmaps',
      intervalMs: env.ROADMAP_CHECK_EVERY_HOURS * HOUR_MS,
      run: () => checkRoadmaps({ github: makeClient(), logger }),
    });
  }

  if (env.ANTHROPIC_API_KEY) {
    jobs.push({
      name: 'analyze-issues',
      // Runs often: each run is cheap when there is nothing to do, and collects finished batches promptly.
      intervalMs: env.ANALYSIS_EVERY_MINUTES * 60 * 1000,
      run: () => {
        const llm = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
        return analyzeIssues({
          llm,
          config: {
            model: env.ANALYSIS_MODEL,
            dailyBudgetUsd: env.ANALYSIS_DAILY_BUDGET_USD,
            maxPerBatch: env.ANALYSIS_MAX_PER_BATCH,
            waitForBatch: Boolean(options.waitForBatch),
          },
          logger,
        });
      },
    });
  }

  return jobs;
};

/** Runs the named jobs (or all) right now, one after another. */
const runNow = async (env, names, logger = console, options = {}) => {
  const jobs = buildJobs(env, logger, options).filter((job) => !names?.length || names.includes(job.name));
  const results = {};
  for (const job of jobs) {
    results[job.name] = await runJob(job.name, job.run, { logger });
  }
  return results;
};

/**
 * Starts the scheduler: every few minutes, runs each job whose last successful run is older than its interval.
 * The schedule survives restarts because it is based on JobRun history, not timers.
 * @returns {() => void} stop function
 */
const startScheduler = (env, logger = console) => {
  const jobs = buildJobs(env, logger);
  let running = false;
  let stopped = false;

  const tick = async () => {
    if (running || stopped) return;
    running = true;
    try {
      for (const job of jobs) {
        if (stopped) break;
        const last = await lastSuccess(job.name);
        if (!last || Date.now() - new Date(last.startedAt).getTime() >= job.intervalMs) {
          await runJob(job.name, job.run, { logger });
        }
      }
    } catch (error) {
      logger.error(`[scheduler] ${error.message}`);
    } finally {
      running = false;
    }
  };

  const timer = setInterval(tick, TICK_MS);
  tick();
  logger.info(`[scheduler] started: ${jobs.map((job) => `${job.name} every ${Math.round(job.intervalMs / 60000)}min`).join(', ')}`);

  return () => {
    stopped = true;
    clearInterval(timer);
  };
};

module.exports = { buildJobs, runNow, startScheduler };
