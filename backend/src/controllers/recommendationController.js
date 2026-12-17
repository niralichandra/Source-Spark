const { z } = require('zod');
const Issue = require('../models/Issue');
const Project = require('../models/Project');
const Interaction = require('../models/Interaction');
const { rankIssues, isProfileUsable } = require('../services/recommend/issueRecommender');

const POOL_MATCHING = 500; // candidates in the user's languages
const POOL_GENERAL = 200; // plus some from everywhere, so the feed isn't empty for niche languages
const AFFINITY_WINDOW_DAYS = 90;

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const LIST_FIELDS = '-bodyExcerpt -contentHash';

/** Projects the user recently saved or opened something from: a light "more like this" signal. */
const affinityProjects = async (userId) => {
  const since = new Date(Date.now() - AFFINITY_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const interactions = await Interaction.find({ user: userId, action: { $in: ['save', 'open'] }, at: { $gte: since } })
    .select('itemType item')
    .lean();

  const projectIds = new Set(interactions.filter((entry) => entry.itemType === 'project').map((entry) => String(entry.item)));
  const issueIds = interactions.filter((entry) => entry.itemType === 'issue').map((entry) => entry.item);
  if (issueIds.length) {
    const issues = await Issue.find({ _id: { $in: issueIds } }).select('project').lean();
    issues.forEach((issue) => projectIds.add(String(issue.project)));
  }
  return projectIds;
};

const recommendIssues = async (req, res) => {
  const { limit } = req.validated.query;
  const profile = req.user.profile ?? {};

  const dismissed = await Interaction.find({ user: req.user._id, itemType: 'issue', action: 'dismiss' }).distinct('item');

  const base = {
    state: 'open',
    availability: 'open',
    'analysis.templated': { $ne: true },
    'repo.issueFarm': { $ne: true },
    _id: { $nin: dismissed },
  };

  const languages = profile.languages ?? [];
  const [matching, general] = await Promise.all([
    languages.length
      ? Issue.find({ ...base, 'repo.language': { $in: languages } }).sort({ lastActivityAt: -1 }).limit(POOL_MATCHING).select(LIST_FIELDS).lean()
      : [],
    Issue.find(base).sort({ lastActivityAt: -1 }).limit(POOL_GENERAL).select(LIST_FIELDS).lean(),
  ]);

  const pool = [...new Map([...matching, ...general].map((issue) => [String(issue._id), issue])).values()];
  const projects = await Project.find({ _id: { $in: [...new Set(pool.map((issue) => String(issue.project)))] } })
    .select('metrics')
    .lean();
  const projectById = new Map(projects.map((project) => [String(project._id), project]));

  const ranked = rankIssues(
    pool.map((issue) => ({ issue, project: projectById.get(String(issue.project)) })),
    profile,
    { limit, perRepo: 2, affinityProjectIds: await affinityProjects(req.user._id) }
  );

  res.json({
    profileComplete: isProfileUsable(profile),
    issues: ranked.map(({ issue, score, reasons }) => ({ ...issue, recommendation: { score, reasons } })),
  });
};

module.exports = { recommendIssues, querySchema };
