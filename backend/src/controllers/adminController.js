const Project = require('../models/Project');
const Issue = require('../models/Issue');
const User = require('../models/User');
const Interaction = require('../models/Interaction');
const JobRun = require('../models/JobRun');
const LlmBatch = require('../models/LlmBatch');
const LlmUsage = require('../models/LlmUsage');
const { env } = require('../config/env');

const DAY_MS = 24 * 60 * 60 * 1000;
const JOB_NAMES = ['sync-repos', 'sync-issues', 'analyze-issues', 'check-roadmaps'];

/** One overview of the system's health: background jobs, AI spend, and data volumes. */
const getStatus = async (req, res) => {
  const since7d = new Date(Date.now() - 7 * DAY_MS);
  const since14d = new Date(Date.now() - 14 * DAY_MS).toISOString().slice(0, 10);

  const [
    jobs,
    batches,
    usage,
    projects,
    issueAvailability,
    analyzedIssues,
    farms,
    users,
    onboardedUsers,
    githubUsers,
    interactions,
  ] = await Promise.all([
    Promise.all(
      JOB_NAMES.map(async (name) => ({
        name,
        lastSuccess: await JobRun.findOne({ name, status: 'success' }).sort({ startedAt: -1 }).select('-__v').lean(),
        recent: await JobRun.find({ name }).sort({ startedAt: -1 }).limit(5).select('status startedAt durationMs error').lean(),
        failuresLast7d: await JobRun.countDocuments({ name, status: 'failed', startedAt: { $gte: since7d } }),
      }))
    ),
    LlmBatch.find().sort({ submittedAt: -1 }).limit(10).select('-__v').lean(),
    LlmUsage.find({ day: { $gte: since14d } }).sort({ day: -1 }).select('-_id -__v').lean(),
    Project.countDocuments(),
    Issue.aggregate([
      { $match: { state: 'open' } },
      { $group: { _id: '$availability', count: { $sum: 1 } } },
      { $project: { _id: 0, availability: '$_id', count: 1 } },
    ]),
    Issue.countDocuments({ state: 'open', 'analysis.difficulty': { $exists: true } }),
    Project.find({ issueFarm: true }).select('fullName templatedShare').lean(),
    User.countDocuments(),
    User.countDocuments({ onboardedAt: { $exists: true } }),
    User.countDocuments({ githubId: { $exists: true } }),
    Interaction.aggregate([
      { $match: { at: { $gte: since7d } } },
      { $group: { _id: '$action', count: { $sum: 1 } } },
      { $project: { _id: 0, action: '$_id', count: 1 } },
    ]),
  ]);

  const today = new Date().toISOString().slice(0, 10);
  const spentToday = usage.filter((row) => row.day === today).reduce((sum, row) => sum + row.costUsd, 0);

  res.json({
    config: {
      githubSync: Boolean(env.GITHUB_TOKEN),
      githubLogin: env.GITHUB_OAUTH_ENABLED,
      analysis: Boolean(env.ANTHROPIC_API_KEY),
      analysisModel: env.ANALYSIS_MODEL,
      dailyBudgetUsd: env.ANALYSIS_DAILY_BUDGET_USD,
    },
    jobs,
    ai: { spentTodayUsd: Number(spentToday.toFixed(6)), usage, batches },
    data: { projects, issueAvailability, analyzedIssues, issueFarms: farms },
    users: { total: users, onboarded: onboardedUsers, withGitHub: githubUsers },
    interactionsLast7d: interactions,
  });
};

module.exports = { getStatus };
