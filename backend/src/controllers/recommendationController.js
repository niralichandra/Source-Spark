const { z } = require('zod');
const { rankIssues, isProfileUsable } = require('../services/recommend/issueRecommender');
const { loadCandidates } = require('../services/recommend/candidates');

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const recommendIssues = async (req, res) => {
  const { limit } = req.validated.query;
  const profile = req.user.profile ?? {};

  const { candidates, affinityProjectIds } = await loadCandidates(req.user);
  const ranked = rankIssues(candidates, profile, { limit, perRepo: 2, affinityProjectIds });

  res.json({
    profileComplete: isProfileUsable(profile),
    issues: ranked.map(({ issue, score, reasons }) => ({ ...issue, recommendation: { score, reasons } })),
  });
};

module.exports = { recommendIssues, querySchema };
