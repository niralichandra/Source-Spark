/**
 * Decides whether a beginner issue is realistically still available to pick up.
 * This is what separates Source Spark from a plain "good first issue" label filter.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const STALE_AFTER_DAYS = 180;
const CLAIM_WINDOW_DAYS = 30;

// "can I work on this?", "I'd like to take this", "please assign me", "I'm working on it", ...
const CLAIM_PATTERN =
  /\b(can|could|may) i (work on|take|pick( up)?|try|tackle|grab)\b|\bi('d| would) (like|love) to (work on|take|pick( up)?|try|tackle|contribute)\b|\bi want to (work on|take|pick( up)?|try|tackle)\b|\b(assign|give) (it|this|this issue) to me\b|\bplease assign me\b|\bi('m| am) (currently )?working on (it|this)\b|\bi('ll| will) (take|work on|pick( up)?|tackle) (it|this)\b|\bi('d| would) like to be assigned\b/i;

const isClaimComment = (body = '') => CLAIM_PATTERN.test(body);

/**
 * @param {object} issue
 * @param {number} issue.assigneeCount
 * @param {number} issue.linkedOpenPRs         open PRs that will close this issue
 * @param {Array<{body: string, createdAt: string}>} issue.recentComments
 * @param {string|Date} issue.lastActivityAt
 * @param {Date} [now]
 * @returns {{ availability: 'open'|'claimed'|'in_progress'|'stale', claimDetected: boolean }}
 */
const evaluateAvailability = (issue, now = new Date()) => {
  const claimCutoff = now.getTime() - CLAIM_WINDOW_DAYS * DAY_MS;
  const claimDetected = (issue.recentComments || []).some(
    (comment) => new Date(comment.createdAt).getTime() >= claimCutoff && isClaimComment(comment.body)
  );

  if (issue.linkedOpenPRs > 0) return { availability: 'in_progress', claimDetected };
  if (issue.assigneeCount > 0 || claimDetected) return { availability: 'claimed', claimDetected };

  const idleDays = (now - new Date(issue.lastActivityAt)) / DAY_MS;
  if (idleDays > STALE_AFTER_DAYS) return { availability: 'stale', claimDetected };

  return { availability: 'open', claimDetected };
};

const CATEGORY_PATTERNS = {
  'good-first-issue': /good[\s_-]*first|first[\s_-]*timers?|beginner|newcomer|starter|\beasy\b|e-easy|low[\s_-]*hanging/i,
  'help-wanted': /help[\s_-]*wanted|up[\s_-]*for[\s_-]*grabs|contributions?[\s_-]*welcome|pr[\s_-]*welcome/i,
  documentation: /\bdocs?\b|documentation/i,
  bug: /\bbug\b|defect|regression/i,
  enhancement: /enhancement|feature|improvement/i,
};

/** Normalizes the many label spellings projects use into a few filterable categories. */
const categorizeLabels = (labelNames = []) =>
  Object.entries(CATEGORY_PATTERNS)
    .filter(([, pattern]) => labelNames.some((name) => pattern.test(name)))
    .map(([category]) => category);

module.exports = {
  evaluateAvailability,
  isClaimComment,
  categorizeLabels,
  STALE_AFTER_DAYS,
  ISSUE_CATEGORIES: Object.keys(CATEGORY_PATTERNS),
};
