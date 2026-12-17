const { z } = require('zod');
const User = require('../models/User');
const Roadmap = require('../models/Roadmap');
const escapeRegex = require('../utils/escapeRegex');
const { notFound } = require('../utils/httpError');
const { GOALS } = require('../services/roadmap/goals');

// GitHub logins: letters, digits and single hyphens, up to 39 characters.
const paramsSchema = z.object({ login: z.string().regex(/^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i, 'Invalid login') });

/**
 * A developer's public profile. Only users who opted in are visible, and the response is built from an
 * explicit allow-list of fields: no email, no internal ids, no saved items or interactions.
 */
const getPublicProfile = async (req, res) => {
  const { login } = req.validated.params;
  const user = await User.findOne({
    githubLogin: new RegExp(`^${escapeRegex(login)}$`, 'i'),
    publicProfile: true,
  }).lean();
  // Same response for "no such user" and "not public", so private accounts can't be discovered.
  if (!user) throw notFound('Profile not found');

  const detected = user.profile?.detected ?? {};
  const roadmap = await Roadmap.findOne({ user: user._id, active: true }).lean();

  let roadmapSummary = null;
  if (roadmap) {
    const completed = new Set(user.roadmapProgress ?? []);
    const steps = roadmap.stages.flatMap((stage) => stage.steps);
    const isDone = (step) => (step.kind === 'learn' ? completed.has(step.resourceId) : step.status === 'done');
    roadmapSummary = {
      title: roadmap.title || GOALS[roadmap.goal]?.title,
      done: steps.filter(isDone).length,
      total: steps.filter((step) => step.status !== 'skipped').length,
      mergedViaRoadmap: steps
        .filter((step) => step.kind === 'issue' && step.completedBy === 'auto' && step.pullRequestUrl)
        .map((step) => ({ title: step.title, repo: step.snapshot?.repoFullName, pullRequestUrl: step.pullRequestUrl })),
    };
  }

  res.json({
    profile: {
      name: user.name,
      githubLogin: user.githubLogin,
      avatar: user.avatar,
      memberSince: user.createdAt,
      experience: user.profile?.experience ?? null,
      languages: user.profile?.languages ?? [],
      detected: {
        languages: detected.languages ?? [],
        techStack: detected.techStack ?? [],
        mergedExternalPRs: detected.mergedExternalPRs ?? 0,
        contributedRepos: detected.contributedRepos ?? [],
        publicRepos: detected.publicRepos ?? 0,
        calendar: detected.calendar ?? null,
        refreshedAt: detected.refreshedAt ?? null,
      },
      roadmap: roadmapSummary,
    },
  });
};

module.exports = { getPublicProfile, paramsSchema };
