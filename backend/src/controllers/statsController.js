const Project = require('../models/Project');
const Issue = require('../models/Issue');
const { lastSuccess } = require('../jobs/runJob');

// Public, real numbers for the landing page and dashboard, plus data freshness.
const getStats = async (req, res) => {
  const [projects, languages, techStacks, openIssues, analyzedIssues, repoSync, issueSync] = await Promise.all([
    Project.countDocuments(),
    Project.distinct('language'),
    Project.distinct('techStack'),
    Issue.countDocuments({ state: 'open', availability: 'open', 'analysis.templated': { $ne: true }, 'repo.issueFarm': { $ne: true } }),
    Issue.countDocuments({ state: 'open', 'analysis.difficulty': { $exists: true } }),
    lastSuccess('sync-repos'),
    lastSuccess('sync-issues'),
  ]);

  res.json({
    projects,
    languages: languages.length,
    techStacks: techStacks.length,
    openIssues,
    analyzedIssues,
    lastSync: {
      repos: repoSync?.finishedAt ?? null,
      issues: issueSync?.finishedAt ?? null,
    },
  });
};

module.exports = { getStats };
