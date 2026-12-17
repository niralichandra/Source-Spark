const { z } = require('zod');
const Anthropic = require('@anthropic-ai/sdk').default;
const { env } = require('../config/env');
const Roadmap = require('../models/Roadmap');
const Issue = require('../models/Issue');
const User = require('../models/User');
const { recordUsage } = require('../models/LlmUsage');
const { GOALS, GOAL_IDS } = require('../services/roadmap/goals');
const { buildRoadmap, findReplacement, scoreCandidates } = require('../services/roadmap/builder');
const { personalizeRoadmap } = require('../services/roadmap/personalize');
const { loadCandidates } = require('../services/recommend/candidates');
const { costOf } = require('../services/llm/issueAnalysis');
const { HttpError, badRequest, notFound } = require('../utils/httpError');

const MAX_PER_DAY = 10;

const createSchema = z
  .object({
    goal: z.enum(GOAL_IDS),
    language: z.string().trim().min(1).max(40).optional(),
  })
  .strict();

const stepParamsSchema = z.object({ key: z.string().min(1).max(80) });
const stepUpdateSchema = z.object({ status: z.enum(['todo', 'done', 'skipped']) }).strict();

const templateIntro = (goal, plan) =>
  `${goal.description}${plan.homeProject ? ` Your home project is ${plan.homeProject.fullName}, a welcoming project with several issues that fit you.` : ''} Work through the stages in order; issue steps are real, currently available issues.`;

/** Roadmap as the client sees it: live issue status, learn-step progress from the account, totals. */
const present = async (roadmap, user) => {
  const completed = new Set(user.roadmapProgress ?? []);
  const issueIds = roadmap.stages.flatMap((stage) => stage.steps.filter((step) => step.issue).map((step) => step.issue));
  const issues = await Issue.find({ _id: { $in: issueIds } })
    .select('title url number state availability commentCount lastActivityAt repo analysis')
    .lean();
  const issueById = new Map(issues.map((issue) => [String(issue._id), issue]));

  let done = 0;
  let total = 0;
  const stages = roadmap.stages.map((stage) => ({
    key: stage.key,
    title: stage.title,
    description: stage.description,
    steps: stage.steps.map((step) => {
      const plain = typeof step.toObject === 'function' ? step.toObject() : step;
      const status = plain.kind === 'learn' ? (completed.has(plain.resourceId) ? 'done' : 'todo') : plain.status;
      const issue = plain.issue ? issueById.get(String(plain.issue)) : undefined;
      // An issue someone else took (or that was closed) while this step was still open.
      const taken = plain.kind === 'issue' && status === 'todo' && (!issue || issue.state !== 'open' || issue.availability !== 'open');
      if (status !== 'skipped') total += 1;
      if (status === 'done') done += 1;
      // The selection criteria are internal; the client doesn't need them.
      const rest = { ...plain };
      delete rest.slot;
      return { ...rest, status, taken, issue: issue ?? null };
    }),
  }));

  return {
    _id: roadmap._id,
    goal: roadmap.goal,
    language: roadmap.language,
    title: roadmap.title,
    intro: roadmap.intro,
    homeProject: roadmap.homeProject?.fullName ? roadmap.homeProject : null,
    warnings: roadmap.warnings,
    generatedBy: roadmap.generatedBy,
    createdAt: roadmap.createdAt,
    checkedAt: roadmap.checkedAt,
    progress: { done, total },
    stages,
  };
};

const listGoals = async (req, res) => {
  res.json({
    goals: GOAL_IDS.map((id) => ({
      id,
      title: GOALS[id].title,
      description: GOALS[id].description,
      needsLanguage: Boolean(GOALS[id].needsLanguage),
    })),
  });
};

const createRoadmap = async (req, res) => {
  const { goal: goalId, language } = req.validated.body;
  const goal = GOALS[goalId];
  if (goal.needsLanguage && !language) throw badRequest('Choose the language you want to learn');

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  if ((await Roadmap.countDocuments({ user: req.user._id, createdAt: { $gte: since } })) >= MAX_PER_DAY) {
    throw new HttpError(429, 'rate_limited', `You can create up to ${MAX_PER_DAY} roadmaps a day`);
  }

  const { candidates, affinityProjectIds } = await loadCandidates(req.user, language ? { languages: [language] } : {});
  const plan = buildRoadmap({
    goalId,
    language: goal.needsLanguage ? language : undefined,
    profile: req.user.profile,
    candidates,
    affinityProjectIds,
  });
  plan.intro = templateIntro(goal, plan);

  const client = env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }) : null;
  const personalized = await personalizeRoadmap(client, plan, req.user.profile, env.ANALYSIS_MODEL);
  if (personalized.usage) {
    await recordUsage(env.ANALYSIS_MODEL, {
      requests: 1,
      inputTokens: personalized.usage.input_tokens,
      outputTokens: personalized.usage.output_tokens,
      costUsd: costOf(personalized.usage, env.ANALYSIS_MODEL),
    });
  }

  await Roadmap.updateMany({ user: req.user._id, active: true }, { $set: { active: false } });
  const roadmap = await Roadmap.create({
    ...personalized.plan,
    user: req.user._id,
    generatedBy: personalized.generatedBy,
    model: personalized.generatedBy === 'ai' ? env.ANALYSIS_MODEL : undefined,
  });

  res.status(201).json({ roadmap: await present(roadmap, req.user) });
};

const loadActive = async (userId) => {
  const roadmap = await Roadmap.findOne({ user: userId, active: true });
  if (!roadmap) throw notFound('No active roadmap');
  return roadmap;
};

const findStep = (roadmap, key) => {
  for (const stage of roadmap.stages) {
    const step = stage.steps.find((item) => item.key === key);
    if (step) return step;
  }
  throw notFound('Step not found');
};

const getCurrent = async (req, res) => {
  const roadmap = await Roadmap.findOne({ user: req.user._id, active: true });
  res.json({ roadmap: roadmap ? await present(roadmap, req.user) : null });
};

const updateStep = async (req, res) => {
  const { key } = req.validated.params;
  const { status } = req.validated.body;
  const roadmap = await loadActive(req.user._id);
  const step = findStep(roadmap, key);
  let user = req.user;

  if (step.kind === 'learn') {
    // Learning progress is shared with the contributor roadmap (OSS Sheet).
    const progress = new Set(req.user.roadmapProgress ?? []);
    if (status === 'done') progress.add(step.resourceId);
    else progress.delete(step.resourceId);
    user = await User.findByIdAndUpdate(req.user._id, { roadmapProgress: [...progress] }, { returnDocument: 'after' });
  } else {
    step.status = status;
    step.completedAt = status === 'done' ? new Date() : undefined;
    step.completedBy = status === 'done' ? 'user' : undefined;
    await roadmap.save();
  }

  res.json({ roadmap: await present(roadmap, user) });
};

const replaceStep = async (req, res) => {
  const { key } = req.validated.params;
  const roadmap = await loadActive(req.user._id);
  const step = findStep(roadmap, key);
  if (step.kind !== 'issue') throw badRequest('Only issue steps can be replaced');
  if (step.status === 'done') throw badRequest('This step is already done');

  const used = new Set(roadmap.stages.flatMap((stage) => stage.steps.filter((item) => item.issue).map((item) => String(item.issue))));
  const { candidates, affinityProjectIds } = await loadCandidates(req.user, roadmap.language ? { languages: [roadmap.language] } : {});
  const scored = scoreCandidates(candidates, req.user.profile, { language: roadmap.language, affinityProjectIds });
  const replacement = findReplacement(step.toObject(), scored, {
    used,
    language: roadmap.language,
    languages: roadmap.language ? [roadmap.language] : req.user.profile?.languages ?? [],
    homeProjectId: roadmap.homeProject?.id,
  });
  if (!replacement) throw notFound('No other matching issue is available right now');

  step.set({ ...replacement, status: 'todo', completedAt: undefined, completedBy: undefined, pullRequestUrl: undefined });
  await roadmap.save();
  res.json({ roadmap: await present(roadmap, req.user) });
};

module.exports = {
  listGoals,
  createRoadmap,
  getCurrent,
  updateStep,
  replaceStep,
  present,
  createSchema,
  stepParamsSchema,
  stepUpdateSchema,
};
