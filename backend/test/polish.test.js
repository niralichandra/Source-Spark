import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import createApp from '../src/app.js';
import { useTestDatabase } from './helpers/db.js';

const require = createRequire(import.meta.url);
const Issue = require('../src/models/Issue.js');
const Project = require('../src/models/Project.js');
const JobRun = require('../src/models/JobRun.js');
const LlmUsage = require('../src/models/LlmUsage.js');

useTestDatabase();
const app = createApp();

const signUp = async (email = 'ada@example.com') => {
  const agent = request.agent(app);
  await agent.post('/api/auth/register').send({ name: 'Ada', email, password: 'password123' });
  return agent;
};

let seq = 1;
const seedIssue = (project, overrides = {}) =>
  Issue.create({
    githubId: seq++,
    project: project._id,
    repo: { fullName: project.fullName, language: ['Go'] },
    number: seq,
    url: `https://github.com/${project.fullName}/issues/${seq}`,
    title: `Issue ${seq}`,
    lastActivityAt: new Date(),
    ...overrides,
  });

describe('GET /api/issues/:id (detail)', () => {
  it('includes the project and related open issues from the same repository', async () => {
    const project = await Project.create({
      githubId: 1,
      fullName: 'acme/tool',
      name: 'tool',
      description: 'A tool',
      repoUrl: 'https://github.com/acme/tool',
      metrics: { healthScore: 0.8, medianFirstResponseHours: 5 },
    });
    const main = await seedIssue(project, { title: 'Main issue', bodyExcerpt: 'Full text' });
    await seedIssue(project, { title: 'Related easy', analysis: { difficulty: 1 } });
    await seedIssue(project, { title: 'Related claimed', availability: 'claimed' });
    await seedIssue(project, { title: 'Related templated', analysis: { difficulty: 1, templated: true } });

    const res = await request(app).get(`/api/issues/${main._id}`);

    expect(res.status).toBe(200);
    expect(res.body.issue).toMatchObject({ title: 'Main issue', bodyExcerpt: 'Full text' });
    expect(res.body.issue.contentHash).toBeUndefined();
    expect(res.body.project).toMatchObject({ fullName: 'acme/tool', metrics: { medianFirstResponseHours: 5 } });
    expect(res.body.related.map((issue) => issue.title)).toEqual(['Related easy']);
  });
});

describe('PUT /api/me/roadmap', () => {
  it('stores completed modules on the account', async () => {
    const agent = await signUp();
    const res = await agent.put('/api/me/roadmap').send({ completed: ['git-basics', 'open-pr', 'git-basics'] });

    expect(res.status).toBe(200);
    expect(res.body.user.roadmapProgress).toEqual(['git-basics', 'open-pr']);
    expect((await agent.get('/api/auth/me')).body.user.roadmapProgress).toEqual(['git-basics', 'open-pr']);
  });

  it('validates module ids and requires a session', async () => {
    const agent = await signUp();
    expect((await agent.put('/api/me/roadmap').send({ completed: ['<script>'] })).status).toBe(400);
    expect((await agent.put('/api/me/roadmap').send({ completed: 'git-basics' })).status).toBe(400);
    expect((await request(app).put('/api/me/roadmap').send({ completed: [] })).status).toBe(401);
  });
});

describe('admin status', () => {
  it('is only available to configured admins', async () => {
    const regular = await signUp('someone@example.com');
    expect((await regular.get('/api/auth/me')).body.user.isAdmin).toBe(false);
    expect((await regular.get('/api/admin/status')).status).toBe(403);
    expect((await request(app).get('/api/admin/status')).status).toBe(401);
  });

  it('reports jobs, AI spend and data volumes', async () => {
    await JobRun.create({ name: 'sync-repos', status: 'success', startedAt: new Date(), durationMs: 1000 });
    await JobRun.create({ name: 'sync-issues', status: 'failed', startedAt: new Date(), error: 'boom' });
    await LlmUsage.create({ day: new Date().toISOString().slice(0, 10), model: 'claude-haiku-5-5', costUsd: 0.25, requests: 10 });
    await Project.create({ githubId: 9, fullName: 'spam/farm', name: 'farm', description: 'x', repoUrl: 'https://github.com/spam/farm', issueFarm: true, templatedShare: 0.9 });

    const admin = await signUp('admin@example.com');
    expect((await admin.get('/api/auth/me')).body.user.isAdmin).toBe(true);

    const res = await admin.get('/api/admin/status');
    expect(res.status).toBe(200);

    const byName = Object.fromEntries(res.body.jobs.map((job) => [job.name, job]));
    expect(byName['sync-repos'].lastSuccess.durationMs).toBe(1000);
    expect(byName['sync-issues'].failuresLast7d).toBe(1);
    expect(byName['sync-issues'].recent[0].error).toBe('boom');
    expect(res.body.ai.spentTodayUsd).toBeCloseTo(0.25, 6);
    expect(res.body.data.issueFarms).toEqual([expect.objectContaining({ fullName: 'spam/farm' })]);
    expect(res.body.users).toMatchObject({ total: 1, withGitHub: 0 });
    expect(res.body.config).toMatchObject({ analysisModel: 'claude-haiku-5-5' });
  });
});
