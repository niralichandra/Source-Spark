/**
 * Turns raw GitHub signals into 0..1 scores and the activity/competition levels shown in the UI.
 * Pure functions: no I/O, easy to test and tune.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

const MAINTAINER_ASSOCIATIONS = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);
const NEWCOMER_ASSOCIATIONS = new Set(['FIRST_TIME_CONTRIBUTOR', 'FIRST_TIMER', 'NONE']);

const clamp01 = (value) => Math.min(1, Math.max(0, value));
const round = (value, digits = 3) => (value === null ? null : Number(value.toFixed(digits)));

// log-scaled 0..1, reaching 1 at `saturation`
const logScale = (value, saturation) => clamp01(Math.log10(1 + Math.max(0, value)) / Math.log10(1 + saturation));

const median = (values) => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/**
 * Hours until a maintainer first replied, per recent issue (issues without a maintainer reply are skipped).
 * @param {Array<{createdAt: string, comments: Array<{createdAt: string, authorAssociation: string}>}>} issues
 */
const maintainerResponseHours = (issues = []) =>
  issues
    .map((issue) => {
      const reply = issue.comments.find((comment) => MAINTAINER_ASSOCIATIONS.has(comment.authorAssociation));
      return reply ? (new Date(reply.createdAt) - new Date(issue.createdAt)) / HOUR_MS : null;
    })
    .filter((hours) => hours !== null && hours >= 0);

/**
 * @param {object} signals
 * @param {number} signals.stars
 * @param {number} signals.commitsLast90d
 * @param {Array<{merged: boolean, closedAt: string, authorAssociation: string}>} signals.recentClosedPRs
 * @param {Array} signals.recentIssues   issues with their first comments (see maintainerResponseHours)
 * @param {number} signals.newcomerIssueCount
 * @param {string|Date} signals.pushedAt
 * @param {boolean} signals.hasContributingGuide
 * @param {boolean} signals.hasLicense
 * @param {boolean} signals.hasCodeOfConduct
 * @param {Date} [now]
 */
const computeRepoMetrics = (signals, now = new Date()) => {
  const since90d = now.getTime() - 90 * DAY_MS;
  const prs = signals.recentClosedPRs || [];

  const mergedPRsLast90d = prs.filter((pr) => pr.merged && new Date(pr.closedAt).getTime() >= since90d).length;

  const newcomerPRs = prs.filter((pr) => NEWCOMER_ASSOCIATIONS.has(pr.authorAssociation));
  // Need a few samples before the rate means anything.
  const newcomerPRMergeRate =
    newcomerPRs.length >= 3 ? newcomerPRs.filter((pr) => pr.merged).length / newcomerPRs.length : null;

  const responseSamples = maintainerResponseHours(signals.recentIssues);
  const medianFirstResponseHours = responseSamples.length >= 3 ? median(responseSamples) : null;

  const daysSincePush = signals.pushedAt ? (now - new Date(signals.pushedAt)) / DAY_MS : Infinity;

  // Activity: is work actually happening?
  const activityScore = clamp01(
    0.4 * logScale(signals.commitsLast90d || 0, 300) +
      0.35 * logScale(mergedPRsLast90d, 50) +
      0.25 * clamp01(1 - daysSincePush / 90)
  );

  // Competition: how many people are likely chasing the same beginner issues?
  const popularity = logScale(signals.stars || 0, 100000);
  const scarcity = 1 - clamp01((signals.newcomerIssueCount || 0) / 25);
  const competitionScore = clamp01(0.65 * popularity + 0.35 * scarcity);

  // Health: how welcoming is it to a newcomer?
  const responsiveness =
    medianFirstResponseHours === null ? 0.5 : clamp01(1 - Math.log10(1 + medianFirstResponseHours) / Math.log10(1 + 336));
  const mergeFriendliness = newcomerPRMergeRate === null ? 0.5 : newcomerPRMergeRate;
  const docs = (signals.hasContributingGuide ? 0.5 : 0) + (signals.hasLicense ? 0.3 : 0) + (signals.hasCodeOfConduct ? 0.2 : 0);
  const healthScore = clamp01(0.4 * responsiveness + 0.35 * mergeFriendliness + 0.25 * docs);

  return {
    commitsLast90d: signals.commitsLast90d || 0,
    mergedPRsLast90d,
    medianFirstResponseHours: round(medianFirstResponseHours, 1),
    newcomerPRMergeRate: round(newcomerPRMergeRate),
    activityScore: round(activityScore),
    competitionScore: round(competitionScore),
    healthScore: round(healthScore),
  };
};

const activityLevelFor = (score) => {
  if (score >= 0.75) return 'Highest';
  if (score >= 0.5) return 'High';
  if (score >= 0.25) return 'Moderate';
  return 'Low';
};

const competitionLevelFor = (score) => {
  if (score >= 0.8) return 'Very High';
  if (score >= 0.6) return 'High';
  if (score >= 0.4) return 'Moderate';
  if (score >= 0.2) return 'Low';
  return 'Very Low';
};

/**
 * Assigns levels by rank instead of fixed thresholds: discovery already selects active repositories,
 * so absolute thresholds put nearly all of them in the top bucket. Ranking keeps filters meaningful.
 * @param {number[]} scores
 * @param {Array<{ level: string, share: number }>} buckets  highest first; shares sum to 1
 * @returns {string[]} level for each score, in input order
 */
const rankLevels = (scores, buckets) => {
  const order = scores.map((score, index) => [score ?? 0, index]).sort((a, b) => b[0] - a[0]);
  const levels = new Array(scores.length);
  let bucket = 0;
  let boundary = Math.ceil(buckets[0].share * scores.length);
  let cumulative = buckets[0].share;

  order.forEach(([, index], rank) => {
    while (rank >= boundary && bucket < buckets.length - 1) {
      bucket += 1;
      cumulative += buckets[bucket].share;
      boundary = Math.ceil(cumulative * scores.length - 1e-9);
    }
    levels[index] = buckets[bucket].level;
  });
  return levels;
};

const ACTIVITY_BUCKETS = [
  { level: 'Highest', share: 0.15 },
  { level: 'High', share: 0.35 },
  { level: 'Moderate', share: 0.35 },
  { level: 'Low', share: 0.15 },
];

const COMPETITION_BUCKETS = [
  { level: 'Very High', share: 0.1 },
  { level: 'High', share: 0.25 },
  { level: 'Moderate', share: 0.3 },
  { level: 'Low', share: 0.25 },
  { level: 'Very Low', share: 0.1 },
];

module.exports = {
  rankLevels,
  ACTIVITY_BUCKETS,
  COMPETITION_BUCKETS,
  computeRepoMetrics,
  activityLevelFor,
  competitionLevelFor,
  maintainerResponseHours,
  median,
};
