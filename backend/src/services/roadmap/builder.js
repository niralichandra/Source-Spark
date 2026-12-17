/**
 * Builds a personal roadmap: a goal template filled with real, available issues chosen by the recommender.
 * Pure functions: candidates in, plan out.
 */
const { GOALS } = require('./goals');
const { RESOURCES, PROGRAMS } = require('./catalog');
const { scoreIssue } = require('../recommend/issueRecommender');

const TYPE_BONUS = 0.08;

const learnStep = (stageKey, resourceId) => {
  const resource = RESOURCES[resourceId];
  return {
    key: `${stageKey}:learn:${resourceId}`,
    kind: 'learn',
    resourceId,
    title: resource.title,
    url: resource.url,
    source: resource.source,
    why: resource.why,
  };
};

const programStep = (stageKey, programId) => {
  const program = PROGRAMS[programId];
  return {
    key: `${stageKey}:program:${programId}`,
    kind: 'program',
    programId,
    title: program.title,
    url: program.url,
    why: program.why,
  };
};

const issueStep = (key, entry, slot) => ({
  key,
  kind: 'issue',
  issue: entry.issue._id,
  title: entry.issue.title,
  url: entry.issue.url,
  why: entry.reasons.slice(0, 2).join(' · ') || 'A good match for this stage of your roadmap.',
  slot,
  snapshot: {
    repoFullName: entry.issue.repo?.fullName,
    number: entry.issue.number,
    difficulty: entry.issue.analysis?.difficulty,
  },
});

const repoLanguages = (issue) => (issue.repo?.language ?? []).map((name) => name.toLowerCase());

/**
 * Whether an issue fits a slot. Relaxation levels, from strict to loose:
 *   0: exact difficulty range, the user's languages, popularity threshold
 *   1: same, but the same project may appear twice (variety is the first thing to give up)
 *   2: difficulty range widened by one, any language, no popularity threshold
 *   3: also unanalyzed issues
 */
const fitsSlot = (entry, slot, { relax, language, languages = [], homeProjectId }) => {
  const { issue, project } = entry;
  const difficulty = issue.analysis?.difficulty;
  const [min, max] = slot.difficulty ?? [1, 5];
  const widen = relax >= 2 ? 1 : 0;

  if (difficulty == null) {
    if (relax < 3) return false;
  } else if (difficulty < min - widen || difficulty > max + widen) {
    return false;
  }
  if (slot.minStars && relax < 2 && (project?.stars ?? issue.repo?.stars ?? 0) < slot.minStars) return false;
  if (relax < 2 && languages.length) {
    const wanted = new Set(languages.map((name) => name.toLowerCase()));
    if (!repoLanguages(issue).some((name) => wanted.has(name))) return false;
  }
  if (slot.sameProject && homeProjectId && String(issue.project) !== homeProjectId) return false;
  if (slot.languageOnly && language && !repoLanguages(issue).includes(language.toLowerCase())) return false;
  return true;
};

/**
 * Picks up to slot.count issues, trying strict matching first and relaxing only as needed.
 * @param {Set<string>} used  issue ids already in the roadmap (mutated)
 * @param {Set<string>} usedProjects  project ids already in the roadmap (mutated)
 */
const pickIssues = (slot, scored, { used, usedProjects, language, languages, homeProjectId }) => {
  const picked = [];
  const slotProjects = new Set();

  for (let relax = 0; relax <= 3 && picked.length < slot.count; relax += 1) {
    const ranked = scored
      .filter((entry) => !used.has(String(entry.issue._id)) && fitsSlot(entry, slot, { relax, language, languages, homeProjectId }))
      .map((entry) => ({ ...entry, slotScore: entry.score + (slot.preferTypes?.includes(entry.issue.analysis?.type) ? TYPE_BONUS : 0) }))
      .sort((a, b) => b.slotScore - a.slotScore);

    for (const entry of ranked) {
      if (picked.length >= slot.count) break;
      const projectId = String(entry.issue.project);
      if (slot.distinctProjects && relax === 0 && (slotProjects.has(projectId) || usedProjects.has(projectId))) continue;
      picked.push(entry);
      used.add(String(entry.issue._id));
      usedProjects.add(projectId);
      slotProjects.add(projectId);
    }
  }
  // Within a stage, easier issues first.
  return picked.sort((a, b) => (a.issue.analysis?.difficulty ?? 9) - (b.issue.analysis?.difficulty ?? 9));
};

/** The healthiest project with at least three good matches (for the regular-contributor goal). */
const chooseHomeProject = (scored) => {
  const byProject = new Map();
  for (const entry of scored) {
    const id = String(entry.issue.project);
    const group = byProject.get(id) ?? { id, project: entry.project, entries: [] };
    group.entries.push(entry);
    byProject.set(id, group);
  }

  const rank = (group) =>
    group.entries.slice(0, 3).reduce((sum, entry) => sum + entry.score, 0) + (group.project?.metrics?.healthScore ?? 0.5);
  const groups = [...byProject.values()];
  const eligible = groups.filter((group) => group.entries.length >= 3);
  const pool = eligible.length ? eligible : groups;
  return pool.sort((a, b) => rank(b) - rank(a))[0] ?? null;
};

/** Scores candidates for this user (and, for learn-language, the target language). */
const scoreCandidates = (candidates, profile, { language, affinityProjectIds, now } = {}) => {
  const effectiveProfile = language ? { ...profile, languages: [language] } : profile;
  return candidates
    .map(({ issue, project }) => ({ issue, project, ...scoreIssue(issue, project, effectiveProfile, { affinityProjectIds, now }) }))
    .sort((a, b) => b.score - a.score);
};

/**
 * @param {object} params
 * @param {string} params.goalId
 * @param {string} [params.language]  required for learn-language
 * @param {object} params.profile     user.profile
 * @param {Array<{ issue, project }>} params.candidates
 * @returns {{ goal, language, title, stages, homeProject, warnings }}
 */
const buildRoadmap = ({ goalId, language, profile = {}, candidates, affinityProjectIds, now = new Date() }) => {
  const goal = GOALS[goalId];
  if (!goal) throw new Error(`Unknown goal: ${goalId}`);

  const scored = scoreCandidates(candidates, profile, { language, affinityProjectIds, now });
  const home = goal.homeProject ? chooseHomeProject(scored) : null;
  const homeProjectId = home?.id;
  // Languages an issue should be in, before relaxing: the target language, or the profile's languages.
  const languages = language ? [language] : profile.languages ?? [];
  const used = new Set();
  const usedProjects = new Set();
  const warnings = [];

  const stages = goal.stages.map((stage) => {
    const steps = [
      ...(stage.learn ?? []).map((id) => learnStep(stage.key, id)),
      ...(stage.programs ?? []).map((id) => programStep(stage.key, id)),
    ];

    (stage.issues ?? []).forEach((slot, slotIndex) => {
      const picked = pickIssues(slot, scored, { used, usedProjects, language, languages, homeProjectId });
      picked.forEach((entry, index) => steps.push(issueStep(`${stage.key}:issue:${slotIndex}-${index}`, entry, slot)));
      if (picked.length < slot.count) {
        warnings.push(`"${stage.title}" has fewer issues than planned. More arrive with every GitHub sync.`);
      }
    });

    steps.push(...(stage.learnAfter ?? []).map((id) => learnStep(stage.key, id)));
    return { key: stage.key, title: stage.title, description: stage.description, steps };
  });

  const title = goalId === 'learn-language' && language ? `Learn ${language}` : goal.title;

  return {
    goal: goalId,
    language: language || undefined,
    title,
    stages,
    homeProject: home?.project ? { id: home.id, fullName: home.project.fullName, name: home.project.name } : undefined,
    warnings,
  };
};

/**
 * Finds a replacement issue for one step, matching the step's original slot.
 * @param {object} step         the roadmap step being replaced
 * @param {Set<string>} used    issue ids already in the roadmap
 */
const findReplacement = (step, scored, { used, language, languages = [], homeProjectId }) => {
  const slot = { ...(step.slot ?? {}), count: 1, distinctProjects: false };
  const [entry] = pickIssues(slot, scored, { used: new Set(used), usedProjects: new Set(), language, languages, homeProjectId });
  return entry ? issueStep(step.key, entry, step.slot) : null;
};

module.exports = { buildRoadmap, findReplacement, scoreCandidates, chooseHomeProject, pickIssues, fitsSlot };
