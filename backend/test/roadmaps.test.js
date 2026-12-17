import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import createApp from '../src/app.js';
import { useTestDatabase } from './helpers/db.js';

const require = createRequire(import.meta.url);
const mongoose = require('mongoose');
const Issue = require('../src/models/Issue.js');
const Project = require('../src/models/Project.js');
const Roadmap = require('../src/models/Roadmap.js');
const User = require('../src/models/User.js');
const { buildRoadmap, findReplacement, scoreCandidates } = require('../src/services/roadmap/builder.js');
const { personalizeRoadmap } = require('../src/services/roadmap/personalize.js');
const { checkRoadmaps } = require('../src/jobs/checkRoadmaps.js');

useTestDatabase();
const app = createApp();
const quiet = { info() {}, warn() {}, error() {} };

// ---- Builder (pure) -------------------------------------------------------------------------------

let seq = 1;
const projectStub = (overrides = {}) => ({ _id: new mongoose.Types.ObjectId(), fullName: `org/p${seq++}`, stars: 500, metrics: { healthScore: 0.6 }, ...overrides });
const candidate = (project, { difficulty, type = 'bug', language = 'Go', ...rest } = {}) => ({
  project,
  issue: {
    _id: new mongoose.Types.ObjectId(),
    project: project._id,
    title: `Issue ${seq++}`,
    url: `https://github.com/${project.fullName}/issues/${seq}`,
    number: seq,
    repo: { fullName: project.fullName, language: [language], stars: project.stars },
    lastActivityAt: new Date(),
    analysis: difficulty ? { difficulty, type, skills: [language], effort: 'hours', beginnerFriendly: difficulty <= 2, actionable: true, confidence: 'high' } : undefined,
    ...rest,
  },
});

const issueSteps = (plan) => plan.stages.flatMap((stage) => stage.steps.filter((step) => step.kind === 'issue'));
const profile = { languages: ['Go'], experience: 'beginner', interests: ['documentation'] };

describe('buildRoadmap', () => {
  it('builds the first-PR roadmap: learning first, then an easy issue, then bigger ones from different projects', () => {
    const projects = [projectStub(), projectStub(), projectStub()];
    const candidates = [
      candidate(projects[0], { difficulty: 1, type: 'docs' }),
      candidate(projects[0], { difficulty: 4 }),
      candidate(projects[1], { difficulty: 2 }),
      candidate(projects[1], { difficulty: 3 }),
      candidate(projects[2], { difficulty: 3 }),
    ];
    const plan = buildRoadmap({ goalId: 'first-pr', profile, candidates });

    expect(plan.stages.map((stage) => stage.key)).toEqual(['prepare', 'first', 'momentum']);
    expect(plan.stages[0].steps.every((step) => step.kind === 'learn')).toBe(true);

    const [first, ...momentum] = issueSteps(plan);
    expect(first.snapshot.difficulty).toBeLessThanOrEqual(2);
    expect(momentum).toHaveLength(2);
    expect(momentum.every((step) => step.snapshot.difficulty >= 2 && step.snapshot.difficulty <= 3)).toBe(true);
    expect(new Set(momentum.map((step) => step.snapshot.repoFullName)).size).toBe(2);

    const ids = issueSteps(plan).map((step) => String(step.issue));
    expect(new Set(ids).size).toBe(ids.length); // no issue used twice
    expect(plan.warnings).toEqual([]);
    expect(first.why).toMatch(/Go/);
  });

  it('relaxes criteria before giving up, and warns when a stage cannot be filled', () => {
    const project = projectStub();
    const unanalyzedOnly = buildRoadmap({ goalId: 'first-pr', profile, candidates: [candidate(project, {})] });
    expect(issueSteps(unanalyzedOnly)).toHaveLength(1); // fell back to an unanalyzed issue

    const empty = buildRoadmap({ goalId: 'first-pr', profile, candidates: [] });
    expect(issueSteps(empty)).toHaveLength(0);
    expect(empty.warnings.length).toBeGreaterThan(0);
  });

  it('picks one welcoming home project for the regular-contributor goal', () => {
    const home = projectStub({ fullName: 'good/home', metrics: { healthScore: 0.95 } });
    const other = projectStub();
    const candidates = [
      ...[1, 2, 2, 3, 3, 4].map((difficulty) => candidate(home, { difficulty })),
      candidate(other, { difficulty: 1 }),
      candidate(other, { difficulty: 2 }),
    ];
    const plan = buildRoadmap({ goalId: 'regular-contributor', profile, candidates });

    expect(plan.homeProject.fullName).toBe('good/home');
    const steps = issueSteps(plan);
    expect(steps.length).toBeGreaterThanOrEqual(3);
    expect(steps.every((step) => step.snapshot.repoFullName === 'good/home')).toBe(true);
  });

  it('only uses issues in the target language for learn-language', () => {
    const project = projectStub();
    const candidates = [
      candidate(project, { difficulty: 1, language: 'Go' }),
      candidate(projectStub(), { difficulty: 1, language: 'Rust' }),
      candidate(projectStub(), { difficulty: 2, language: 'Rust' }),
    ];
    const plan = buildRoadmap({ goalId: 'learn-language', language: 'Rust', profile, candidates });

    expect(plan.title).toBe('Learn Rust');
    const repos = issueSteps(plan).map((step) => step.snapshot.repoFullName);
    expect(repos).not.toContain(project.fullName);
    expect(repos.length).toBeGreaterThan(0);
  });

  it('prefers popular repositories for the portfolio goal', () => {
    const famous = projectStub({ stars: 50000 });
    const famous2 = projectStub({ stars: 20000 });
    const small = projectStub({ stars: 50 });
    const plan = buildRoadmap({
      goalId: 'portfolio',
      profile,
      candidates: [candidate(small, { difficulty: 2 }), candidate(famous, { difficulty: 3 }), candidate(famous2, { difficulty: 2 })],
    });
    const notable = plan.stages.find((stage) => stage.key === 'notable').steps.filter((step) => step.kind === 'issue');
    expect(notable.map((step) => step.snapshot.repoFullName).sort()).toEqual([famous.fullName, famous2.fullName].sort());
  });

  it('finds a replacement that matches the original slot', () => {
    const project = projectStub();
    const candidates = [candidate(project, { difficulty: 1 }), candidate(project, { difficulty: 2 }), candidate(project, { difficulty: 5 })];
    const plan = buildRoadmap({ goalId: 'first-pr', profile, candidates });
    const step = issueSteps(plan)[0];

    const used = new Set(issueSteps(plan).map((item) => String(item.issue)));
    const replacement = findReplacement(step, scoreCandidates(candidates, profile), { used });
    // Only the difficulty-5 issue is unused, and it is out of range even when relaxed by one.
    expect(replacement).toBeNull();

    const extra = candidate(project, { difficulty: 2 });
    const withExtra = findReplacement(step, scoreCandidates([...candidates, extra], profile), { used });
    expect(String(withExtra.issue)).toBe(String(extra.issue._id));
    expect(withExtra.key).toBe(step.key);
  });
});

// ---- AI personalization ---------------------------------------------------------------------------

describe('personalizeRoadmap', () => {
  const plan = buildRoadmap({ goalId: 'first-pr', profile, candidates: [] });
  const respond = (text, stop = 'end_turn') => ({
    messages: { create: vi.fn().mockResolvedValue({ stop_reason: stop, content: [{ type: 'text', text }], usage: { input_tokens: 10, output_tokens: 5 } }) },
  });

  it('keeps the template when there is no client', async () => {
    const result = await personalizeRoadmap(null, plan, profile, 'm');
    expect(result.generatedBy).toBe('template');
    expect(result.plan).toBe(plan);
  });

  it('uses AI text only for steps that exist', async () => {
    const realKey = plan.stages[0].steps[0].key;
    const client = respond(JSON.stringify({ intro: 'Here is your plan.', steps: [{ key: realKey, why: 'Because Git matters.' }, { key: 'invented:step', why: 'x' }] }));
    const result = await personalizeRoadmap(client, plan, profile, 'm', quiet);

    expect(result.generatedBy).toBe('ai');
    expect(result.plan.intro).toBe('Here is your plan.');
    expect(result.plan.stages[0].steps[0].why).toBe('Because Git matters.');
    const allKeys = result.plan.stages.flatMap((stage) => stage.steps.map((step) => step.key));
    expect(allKeys).not.toContain('invented:step');
    expect(allKeys).toEqual(plan.stages.flatMap((stage) => stage.steps.map((step) => step.key)));
  });

  it('falls back to the template on invalid output or a refusal', async () => {
    expect((await personalizeRoadmap(respond('not json'), plan, profile, 'm', quiet)).generatedBy).toBe('template');
    expect((await personalizeRoadmap(respond('{}', 'refusal'), plan, profile, 'm', quiet)).generatedBy).toBe('template');
  });
});

// ---- API ------------------------------------------------------------------------------------------

const seedLive = async () => {
  const project = await Project.create({ githubId: seq++, fullName: 'acme/go-tools', name: 'go-tools', description: 'x', repoUrl: 'https://github.com/acme/go-tools', language: ['Go'], stars: 900, metrics: { healthScore: 0.8 } });
  const make = (difficulty, title, extra = {}) =>
    Issue.create({
      githubId: seq++,
      project: project._id,
      repo: { fullName: project.fullName, language: ['Go'], stars: 900 },
      number: seq,
      url: `https://github.com/acme/go-tools/issues/${seq}`,
      title,
      lastActivityAt: new Date(),
      analysis: { difficulty, type: 'docs', skills: ['Go'], effort: 'hours', beginnerFriendly: true, actionable: true, confidence: 'high' },
      ...extra,
    });
  return { project, issues: [await make(1, 'Easy one'), await make(2, 'Easy two'), await make(3, 'Medium one'), await make(2, 'Spare')] };
};

const signUp = async (overrides = {}) => {
  const agent = request.agent(app);
  await agent.post('/api/auth/register').send({ name: 'Ada', email: `ada${seq++}@example.com`, password: 'password123' });
  await agent.patch('/api/me/profile').send({ languages: ['Go'], experience: 'beginner', ...overrides });
  return agent;
};

describe('roadmap API', () => {
  it('lists goals and requires a session', async () => {
    expect((await request(app).get('/api/roadmaps/goals')).status).toBe(401);
    const agent = await signUp();
    const res = await agent.get('/api/roadmaps/goals');
    expect(res.body.goals.map((goal) => goal.id)).toEqual(['first-pr', 'regular-contributor', 'mentorship-program', 'learn-language', 'portfolio']);
    expect(res.body.goals.find((goal) => goal.id === 'learn-language').needsLanguage).toBe(true);
  });

  it('creates a roadmap from real issues and returns it as current', async () => {
    await seedLive();
    const agent = await signUp();

    expect((await agent.get('/api/roadmaps/current')).body.roadmap).toBeNull();
    const created = await agent.post('/api/roadmaps').send({ goal: 'first-pr' });
    expect(created.status).toBe(201);

    const { roadmap } = created.body;
    expect(roadmap.generatedBy).toBe('template');
    expect(roadmap.intro).toMatch(/small, safe first contribution/);
    expect(roadmap.progress).toEqual({ done: 0, total: expect.any(Number) });
    const issueStep = roadmap.stages[1].steps.find((step) => step.kind === 'issue');
    expect(issueStep.issue.analysis.difficulty).toBeLessThanOrEqual(2); // first-contribution slot: difficulty 1-2
    expect(issueStep.slot).toBeUndefined();

    expect((await agent.get('/api/roadmaps/current')).body.roadmap._id).toBe(roadmap._id);
  });

  it('validates goals and the language for learn-language', async () => {
    const agent = await signUp();
    expect((await agent.post('/api/roadmaps').send({ goal: 'world-domination' })).status).toBe(400);
    expect((await agent.post('/api/roadmaps').send({ goal: 'learn-language' })).status).toBe(400);
  });

  it('shares learning progress with the contributor roadmap', async () => {
    await seedLive();
    const agent = await signUp();
    await agent.post('/api/roadmaps').send({ goal: 'first-pr' });

    const res = await agent.patch(`/api/roadmaps/current/steps/${encodeURIComponent('prepare:learn:git-basics')}`).send({ status: 'done' });
    expect(res.status).toBe(200);
    expect(res.body.roadmap.stages[0].steps.find((step) => step.resourceId === 'git-basics').status).toBe('done');
    expect((await agent.get('/api/auth/me')).body.user.roadmapProgress).toContain('git-basics');

    // Ticked in the OSS Sheet, it shows as done in the roadmap.
    await agent.put('/api/me/roadmap').send({ completed: ['git-basics', 'github-flow'] });
    const current = await agent.get('/api/roadmaps/current');
    expect(current.body.roadmap.stages[0].steps.find((step) => step.resourceId === 'github-flow').status).toBe('done');
  });

  it('marks taken issues and replaces them with another matching issue', async () => {
    const { issues } = await seedLive();
    const agent = await signUp();
    const { body } = await agent.post('/api/roadmaps').send({ goal: 'first-pr' });
    const step = body.roadmap.stages[1].steps.find((item) => item.kind === 'issue');

    await Issue.updateOne({ _id: step.issue._id }, { availability: 'claimed' });
    const current = await agent.get('/api/roadmaps/current');
    expect(current.body.roadmap.stages[1].steps.find((item) => item.key === step.key).taken).toBe(true);

    const replaced = await agent.post(`/api/roadmaps/current/steps/${encodeURIComponent(step.key)}/replace`);
    expect(replaced.status).toBe(200);
    const newStep = replaced.body.roadmap.stages[1].steps.find((item) => item.key === step.key);
    expect(newStep.issue._id).not.toBe(step.issue._id);
    expect(newStep.taken).toBe(false);
    expect(issues.map((issue) => String(issue._id))).toContain(newStep.issue._id);
  });

  it('lets users mark issue steps done themselves and rejects replacing done steps', async () => {
    await seedLive();
    const agent = await signUp();
    const { body } = await agent.post('/api/roadmaps').send({ goal: 'first-pr' });
    const step = body.roadmap.stages[1].steps.find((item) => item.kind === 'issue');

    const done = await agent.patch(`/api/roadmaps/current/steps/${encodeURIComponent(step.key)}`).send({ status: 'done' });
    expect(done.body.roadmap.progress.done).toBe(1);
    expect((await agent.post(`/api/roadmaps/current/steps/${encodeURIComponent(step.key)}/replace`)).status).toBe(400);
    expect((await agent.patch('/api/roadmaps/current/steps/nope').send({ status: 'done' })).status).toBe(404);
  });

  it('replaces the previous roadmap and limits how many can be created per day', async () => {
    const agent = await signUp();
    for (let i = 0; i < 10; i += 1) {
      expect((await agent.post('/api/roadmaps').send({ goal: 'portfolio' })).status).toBe(201);
    }
    expect((await agent.post('/api/roadmaps').send({ goal: 'portfolio' })).status).toBe(429);
    expect(await Roadmap.countDocuments({ active: true })).toBe(1);
  });
});

// ---- Automatic progress ---------------------------------------------------------------------------

describe('checkRoadmaps job', () => {
  const fakeGithub = (responses) => ({
    graphql: vi.fn(async (query) => {
      const data = {};
      [...query.matchAll(/(i\d+): repository\(owner: "([^"]+)", name: "([^"]+)"\) \{\s*issue\(number: (\d+)\)/g)].forEach(([, alias, owner, name, number]) => {
        data[alias] = { issue: responses[`${owner}/${name}#${number}`] ?? { state: 'OPEN', closedByPullRequestsReferences: { nodes: [] } } };
      });
      return { data, errors: [] };
    }),
  });

  const createRoadmapFor = async (user, steps) =>
    Roadmap.create({
      user: user._id,
      goal: 'first-pr',
      active: true,
      stages: [{ key: 's', title: 'S', steps: steps.map((step, index) => ({ key: `s:issue:${index}`, kind: 'issue', status: 'todo', ...step })) }],
    });

  it("ticks steps closed by the user's own merged PR, and nothing else", async () => {
    const user = await User.create({ name: 'Octo', email: 'octo@example.com', githubId: 1, githubLogin: 'Octo' });
    const roadmap = await createRoadmapFor(user, [
      { snapshot: { repoFullName: 'a/b', number: 1 } },
      { snapshot: { repoFullName: 'a/b', number: 2 } },
      { snapshot: { repoFullName: 'a/b', number: 3 } },
    ]);
    const github = fakeGithub({
      'a/b#1': { state: 'CLOSED', closedByPullRequestsReferences: { nodes: [{ merged: true, url: 'https://github.com/a/b/pull/10', author: { login: 'octo' } }] } },
      'a/b#2': { state: 'CLOSED', closedByPullRequestsReferences: { nodes: [{ merged: true, url: 'https://github.com/a/b/pull/11', author: { login: 'someone-else' } }] } },
      'a/b#3': { state: 'OPEN', closedByPullRequestsReferences: { nodes: [{ merged: false, url: 'https://github.com/a/b/pull/12', author: { login: 'octo' } }] } },
    });

    const stats = await checkRoadmaps({ github, logger: quiet });
    expect(stats).toMatchObject({ issuesChecked: 3, completed: 1 });

    const steps = (await Roadmap.findById(roadmap._id)).stages[0].steps;
    expect(steps[0]).toMatchObject({ status: 'done', completedBy: 'auto', pullRequestUrl: 'https://github.com/a/b/pull/10' });
    expect(steps[1].status).toBe('todo');
    expect(steps[2].status).toBe('todo');
  });

  it('skips users without a connected GitHub account', async () => {
    const user = await User.create({ name: 'Ada', email: 'ada-nogh@example.com' });
    await createRoadmapFor(user, [{ snapshot: { repoFullName: 'a/b', number: 1 } }]);
    const github = fakeGithub({});

    const stats = await checkRoadmaps({ github, logger: quiet });
    expect(stats.issuesChecked).toBe(0);
    expect(github.graphql).not.toHaveBeenCalled();
  });
});

describe('roadmap selection priorities', () => {
  it('keeps issues in the user\'s languages before insisting on different projects', () => {
    const goProject = projectStub();
    const otherGo = projectStub();
    const pythonProject = projectStub();
    const candidates = [
      candidate(goProject, { difficulty: 1 }),
      candidate(goProject, { difficulty: 2 }),
      candidate(goProject, { difficulty: 3 }),
      candidate(otherGo, { difficulty: 2 }),
      candidate(pythonProject, { difficulty: 2, language: 'Python' }),
    ];
    const plan = buildRoadmap({ goalId: 'first-pr', profile, candidates });
    const momentum = plan.stages.find((stage) => stage.key === 'momentum').steps.filter((step) => step.kind === 'issue');

    expect(momentum).toHaveLength(2);
    expect(momentum.map((step) => step.snapshot.repoFullName)).not.toContain(pythonProject.fullName);
  });

  it('fills a stage from one project rather than leaving it short, easiest first', () => {
    const only = projectStub();
    const candidates = [candidate(only, { difficulty: 2, language: 'Rust' }), candidate(only, { difficulty: 1, language: 'Rust' })];
    const plan = buildRoadmap({ goalId: 'learn-language', language: 'Rust', profile, candidates });
    const firstSteps = plan.stages.find((stage) => stage.key === 'first-steps').steps.filter((step) => step.kind === 'issue');

    expect(firstSteps.map((step) => step.snapshot.difficulty)).toEqual([1, 2]);
  });
});
