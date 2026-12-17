/**
 * Ranks issues for one developer and explains each recommendation.
 *
 * v1 is a transparent weighted score over signals we already have: profile languages, AI-estimated
 * difficulty vs. experience, interests vs. the AI's type/skills, repository health, competition,
 * freshness and expected effort vs. available time. Every recommendation carries the human-readable
 * reasons behind it. Pure functions: easy to test and tune.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

// Weights sum to 1 (affinity is a small bonus on top).
const WEIGHTS = {
  language: 0.25,
  difficulty: 0.25,
  interest: 0.15,
  health: 0.1,
  competition: 0.1,
  freshness: 0.07,
  effort: 0.05,
  quality: 0.03,
};
const AFFINITY_BONUS = 0.08;

// The difficulty (1-5) each experience level is most comfortable with.
const TARGET_DIFFICULTY = { beginner: 1.5, intermediate: 2.5, advanced: 3.5 };
const DIFFICULTY_NAMES = { 1: 'trivial', 2: 'easy', 3: 'medium', 4: 'hard', 5: 'expert' };

// Profile interests mapped to the AI analysis (type) and to skills/technologies that indicate them.
const INTEREST_RULES = {
  documentation: { types: ['docs'], categories: ['documentation'], label: 'documentation' },
  'bug-fixes': { types: ['bug'], label: 'bug fixing' },
  features: { types: ['feature'], label: 'building features' },
  testing: { types: ['test'], skills: /test|jest|pytest|junit|vitest|cypress|playwright/i, label: 'testing' },
  frontend: { skills: /react|vue|angular|svelte|css|html|frontend|ui\b|tailwind|next\.?js|javascript|typescript/i, label: 'frontend work' },
  backend: { skills: /node|express|django|flask|fastapi|rails|spring|api|sql|postgres|mysql|database|go\b|golang|java\b|backend|server/i, label: 'backend work' },
  devops: { types: ['chore'], skills: /docker|kubernetes|ci\b|ci\/cd|github actions|terraform|ansible|helm|devops|build|deploy/i, label: 'DevOps and tooling' },
  'data-ml': { skills: /python|pandas|numpy|machine learning|\bml\b|pytorch|tensorflow|data|sql|jupyter|llm/i, label: 'data and ML' },
  mobile: { skills: /android|ios|kotlin|swift|flutter|react native|mobile|dart/i, label: 'mobile development' },
  design: { skills: /css|ui\b|ux|design|figma|accessibility|a11y/i, label: 'design and UX' },
};

const clamp01 = (value) => Math.min(1, Math.max(0, value));

const languageScore = (issue, languages) => {
  if (!languages.length) return { score: 0.5 };
  const repoLanguages = issue.repo?.language ?? [];
  const wanted = new Set(languages.map((name) => name.toLowerCase()));
  const primary = repoLanguages[0];
  if (primary && wanted.has(primary.toLowerCase())) return { score: 1, matched: primary };
  const secondary = repoLanguages.find((name) => wanted.has(name.toLowerCase()));
  return secondary ? { score: 0.6, matched: secondary } : { score: 0 };
};

const difficultyScore = (analysis, experience) => {
  if (!analysis?.difficulty) return { score: 0.4 };
  const target = TARGET_DIFFICULTY[experience] ?? TARGET_DIFFICULTY.beginner;
  let score = clamp01(1 - Math.abs(analysis.difficulty - target) / 2.5);
  if (experience === 'beginner' && analysis.beginnerFriendly) score = clamp01(score + 0.15);
  return { score, difficulty: analysis.difficulty };
};

const interestScore = (issue, interests) => {
  if (!interests.length) return { score: 0.5 };
  const analysis = issue.analysis ?? {};
  const skills = (analysis.skills ?? []).join(' ');
  for (const interest of interests) {
    const rule = INTEREST_RULES[interest];
    if (!rule) continue;
    const typeMatch = rule.types?.includes(analysis.type);
    const categoryMatch = rule.categories?.some((category) => issue.categories?.includes(category));
    const skillMatch = rule.skills && skills && rule.skills.test(skills);
    if (typeMatch || categoryMatch || skillMatch) return { score: 1, interest: rule.label };
  }
  return { score: 0 };
};

// How well the expected effort fits the hours per week the user has.
const EFFORT_FIT = {
  hours: { 2: 1, 5: 1, 10: 1, 20: 1 },
  day: { 2: 0.4, 5: 1, 10: 1, 20: 1 },
  days: { 2: 0.2, 5: 0.5, 10: 1, 20: 1 },
  'week+': { 2: 0.1, 5: 0.2, 10: 0.6, 20: 1 },
};

const effortScore = (analysis, hoursPerWeek) => {
  if (!analysis?.effort || !hoursPerWeek) return { score: 0.5 };
  const bucket = hoursPerWeek <= 2 ? 2 : hoursPerWeek <= 5 ? 5 : hoursPerWeek <= 10 ? 10 : 20;
  return { score: EFFORT_FIT[analysis.effort]?.[bucket] ?? 0.5, effort: analysis.effort };
};

const freshnessScore = (issue, now) => {
  const days = (now - new Date(issue.lastActivityAt)) / DAY_MS;
  return { score: clamp01(1 - Math.max(0, days - 7) / 173), days };
};

const qualityScore = (analysis) => {
  if (!analysis) return { score: 0.5 };
  const base = analysis.actionable === false ? 0.4 : 1;
  return { score: analysis.confidence === 'low' ? base * 0.7 : base };
};

const EFFORT_PHRASES = { hours: 'a few hours', day: 'about a day', days: 'a few days', 'week+': 'a week or more' };

/** Human-readable reasons, strongest first (only factors that genuinely support the recommendation). */
const buildReasons = (parts, { experience, project }) => {
  const reasons = [];
  if (parts.language.matched) reasons.push({ weight: WEIGHTS.language * parts.language.score, text: `Uses ${parts.language.matched}, one of your languages` });
  if (parts.difficulty.difficulty && parts.difficulty.score >= 0.6) {
    reasons.push({
      weight: WEIGHTS.difficulty * parts.difficulty.score,
      text: `${DIFFICULTY_NAMES[parts.difficulty.difficulty][0].toUpperCase()}${DIFFICULTY_NAMES[parts.difficulty.difficulty].slice(1)}: a good fit for your ${experience ?? 'beginner'} level`,
    });
  }
  if (parts.interest.interest) reasons.push({ weight: WEIGHTS.interest, text: `Involves ${parts.interest.interest}, which you're interested in` });

  const responseHours = project?.metrics?.medianFirstResponseHours;
  const mergeRate = project?.metrics?.newcomerPRMergeRate;
  if (responseHours != null && responseHours <= 48) {
    reasons.push({ weight: WEIGHTS.health, text: responseHours <= 24 ? 'Maintainers usually reply within a day' : 'Maintainers usually reply within two days' });
  } else if (mergeRate != null && mergeRate >= 0.5) {
    reasons.push({ weight: WEIGHTS.health, text: `${Math.round(mergeRate * 100)}% of first-time contributors' PRs get merged` });
  }
  if (parts.competition.score >= 0.7) reasons.push({ weight: WEIGHTS.competition * parts.competition.score, text: 'Less crowded than most projects' });
  if (parts.effort.effort && parts.effort.score >= 1) reasons.push({ weight: WEIGHTS.effort, text: `Takes ${EFFORT_PHRASES[parts.effort.effort]}, which fits your available time` });
  if (parts.freshness.days <= 7) reasons.push({ weight: WEIGHTS.freshness, text: 'Active this week' });
  if (parts.affinity) reasons.push({ weight: AFFINITY_BONUS, text: 'From a project you saved or opened before' });

  return reasons.sort((a, b) => b.weight - a.weight).slice(0, 3).map((reason) => reason.text);
};

/**
 * Scores one issue for one user.
 * @param {object} issue    issue document (with analysis, repo, availability, lastActivityAt)
 * @param {object} project  its project (metrics), may be null
 * @param {object} profile  user.profile
 * @param {{ affinityProjectIds?: Set<string>, now?: Date }} [context]
 * @returns {{ score: number, reasons: string[] }}
 */
const scoreIssue = (issue, project, profile = {}, { affinityProjectIds = new Set(), now = new Date() } = {}) => {
  const parts = {
    language: languageScore(issue, profile.languages ?? []),
    difficulty: difficultyScore(issue.analysis, profile.experience),
    interest: interestScore(issue, profile.interests ?? []),
    health: { score: project?.metrics?.healthScore ?? 0.5 },
    competition: { score: 1 - (project?.metrics?.competitionScore ?? 0.5) },
    freshness: freshnessScore(issue, now),
    effort: effortScore(issue.analysis, profile.hoursPerWeek),
    quality: qualityScore(issue.analysis),
    affinity: affinityProjectIds.has(String(issue.project)),
  };

  const base = Object.entries(WEIGHTS).reduce((sum, [key, weight]) => sum + weight * parts[key].score, 0);
  const score = Number((base + (parts.affinity ? AFFINITY_BONUS : 0)).toFixed(4));

  return { score, reasons: buildReasons(parts, { experience: profile.experience, project }) };
};

/**
 * Ranks candidates, keeping at most `perRepo` per repository so the list stays varied.
 * @param {Array<{ issue: object, project: object }>} candidates
 */
const rankIssues = (candidates, profile, { limit = 20, perRepo = 2, affinityProjectIds, now } = {}) => {
  const scored = candidates
    .map(({ issue, project }) => ({ issue, ...scoreIssue(issue, project, profile, { affinityProjectIds, now }) }))
    .sort((a, b) => b.score - a.score);

  const perRepoCount = new Map();
  const ranked = [];
  for (const entry of scored) {
    const key = String(entry.issue.project);
    const count = perRepoCount.get(key) ?? 0;
    if (count >= perRepo) continue;
    perRepoCount.set(key, count + 1);
    ranked.push(entry);
    if (ranked.length >= limit) break;
  }
  return ranked;
};

/** Whether the profile has enough to personalize on. */
const isProfileUsable = (profile = {}) => Boolean(profile.languages?.length || profile.interests?.length || profile.experience);

module.exports = { scoreIssue, rankIssues, isProfileUsable, WEIGHTS, TARGET_DIFFICULTY, INTEREST_RULES };
