import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import createApp from '../src/app.js';
import { useTestDatabase } from './helpers/db.js';
import { profileActivity } from './helpers/fakeGithubOAuth.js';
import { computeProfile } from '../src/services/profile/profileBuilder.js';

const require = createRequire(import.meta.url);
const mongoose = require('mongoose');
const Issue = require('../src/models/Issue.js');
const Project = require('../src/models/Project.js');
const Interaction = require('../src/models/Interaction.js');

useTestDatabase();
const app = createApp();

const NOW = new Date('2026-12-01T00:00:00Z');
const daysAgo = (days) => new Date(NOW.getTime() - days * 864e5).toISOString();
const repo = (name, pushedAt, languages, stars = 0, topics = []) => ({
  nameWithOwner: `me/${name}`,
  pushedAt,
  stargazerCount: stars,
  languages: { edges: languages.map(([language, size]) => ({ size, node: { name: language } })) },
  repositoryTopics: { nodes: topics.map((topic) => ({ topic: { name: topic } })) },
});

describe('computeProfile', () => {
  it('weights languages by code size and recency', () => {
    const raw = profileActivity({
      repos: [
        repo('new', daysAgo(20), [['Rust', 5000]]),
        repo('old', daysAgo(5 * 365), [['Java', 8000]]), // old code counts for a quarter
      ],
      createdAt: '2020-01-01T00:00:00Z',
    });
    const profile = computeProfile(raw, NOW);

    expect(profile.languages.map((language) => language.name)).toEqual(['Rust', 'Java']);
    expect(profile.languages[0].weight).toBeCloseTo(5000 / 7000, 2);
  });

  it('blends in the languages of projects the user contributed to', () => {
    const raw = profileActivity({
      repos: [repo('site', daysAgo(10), [['JavaScript', 1000]])],
      mergedPRs: Array.from({ length: 4 }, () => ({ nameWithOwner: 'big/go', stargazerCount: 9000, primaryLanguage: { name: 'Go' } })),
    });
    const profile = computeProfile(raw, NOW);

    expect(profile.languages).toEqual([
      { name: 'JavaScript', weight: 0.7 },
      { name: 'Go', weight: 0.3 },
    ]);
    expect(profile.contributedRepos).toEqual([{ fullName: 'big/go', prs: 4, stars: 9000, language: 'Go' }]);
  });

  it('derives experience with readable reasons', () => {
    const beginner = computeProfile(profileActivity({ repos: [], createdAt: daysAgo(30) }), NOW);
    expect(beginner.experience).toBe('beginner');
    expect(beginner.experienceReasons).toEqual(['No public activity found yet']);

    const intermediate = computeProfile(
      profileActivity({
        repos: [repo('a', daysAgo(5), [['Go', 10]])],
        mergedPRs: Array.from({ length: 3 }, () => ({ nameWithOwner: 'x/y', stargazerCount: 1, primaryLanguage: null })),
        createdAt: '2023-06-01T00:00:00Z',
      }),
      NOW
    );
    expect(intermediate.experience).toBe('intermediate');
    expect(intermediate.experienceReasons).toEqual([
      '3 merged pull requests to other projects',
      '1 public repository',
      '3 years on GitHub',
    ]);

    const advanced = computeProfile(profileActivity({ repos: [repo('famous', daysAgo(5), [['C', 10]], 2500)] }), NOW);
    expect(advanced.experience).toBe('advanced');
  });

  it('ignores markup languages and counts notebooks as a fraction of Python', () => {
    const raw = profileActivity({
      repos: [
        repo('ml', daysAgo(10), [['Jupyter Notebook', 900000], ['HTML', 50000]]),
        repo('api', daysAgo(10), [['Java', 60000], ['CSS', 20000]]),
      ],
    });
    const names = computeProfile(raw, NOW).languages.map((language) => language.name);

    // 900k of notebook counts as 90k of Python: more than Java's 60k, but not a 15x landslide.
    expect(names).toEqual(['Python', 'Java']);
  });

  it('pluralizes experience reasons correctly', () => {
    const raw = profileActivity({ repos: [repo('a', daysAgo(5), [['Go', 1]]), repo('b', daysAgo(5), [['Go', 1]])] });
    expect(computeProfile(raw, NOW).experienceReasons).toContain('2 public repositories');
  });

  it('maps repository topics to a tech stack', () => {
    const raw = profileActivity({ repos: [repo('app', daysAgo(5), [['TypeScript', 10]], 0, ['nextjs', 'tailwindcss', 'misc'])] });
    expect(computeProfile(raw, NOW).techStack).toEqual(['Next.js', 'Tailwind CSS']);
  });
});

const signUp = async () => {
  const agent = request.agent(app);
  await agent.post('/api/auth/register').send({ name: 'Ada', email: 'ada@example.com', password: 'password123' });
  return agent;
};

describe('PATCH /api/me/profile', () => {
  it('saves preferences and completes onboarding', async () => {
    const agent = await signUp();
    const res = await agent
      .patch('/api/me/profile')
      .send({ languages: ['Go', 'Rust', 'Go'], experience: 'beginner', interests: ['documentation', 'backend'], hoursPerWeek: 5, goal: 'first-pr' });

    expect(res.status).toBe(200);
    expect(res.body.user.onboarded).toBe(true);
    expect(res.body.user.profile).toMatchObject({
      languages: ['Go', 'Rust'],
      experience: 'beginner',
      interests: ['documentation', 'backend'],
      hoursPerWeek: 5,
      goal: 'first-pr',
      customized: true,
    });
  });

  it('completes onboarding when skipped with an empty update', async () => {
    const agent = await signUp();
    const res = await agent.patch('/api/me/profile').send({});
    expect(res.body.user.onboarded).toBe(true);
    expect(res.body.user.profile.customized).toBe(false);
  });

  it('rejects unknown fields and invalid values', async () => {
    const agent = await signUp();
    expect((await agent.patch('/api/me/profile').send({ experience: 'wizard' })).status).toBe(400);
    expect((await agent.patch('/api/me/profile').send({ hoursPerWeek: 500 })).status).toBe(400);
    expect((await agent.patch('/api/me/profile').send({ isAdmin: true })).status).toBe(400);
  });

  it('requires a session', async () => {
    expect((await request(app).patch('/api/me/profile').send({})).status).toBe(401);
  });

  it('refuses to refresh from GitHub without a linked account', async () => {
    const agent = await signUp();
    const res = await agent.post('/api/me/profile/refresh');
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/Connect your GitHub/);
  });
});

describe('saved items and interactions', () => {
  const createItems = async () => {
    const project = await Project.create({ name: 'Proj', description: 'x', repoUrl: 'https://github.com/a/proj', githubId: 1 });
    const issue = await Issue.create({
      githubId: 10,
      project: project._id,
      repo: { fullName: 'a/proj', stars: 5, language: ['Go'] },
      number: 1,
      url: 'https://github.com/a/proj/issues/1',
      title: 'Fix it',
    });
    return { project, issue };
  };

  it('saves, lists and removes bookmarks, logging each action', async () => {
    const agent = await signUp();
    const { project, issue } = await createItems();

    expect((await agent.post('/api/me/saved').send({ itemType: 'issue', itemId: String(issue._id) })).status).toBe(201);
    expect((await agent.post('/api/me/saved').send({ itemType: 'issue', itemId: String(issue._id) })).status).toBe(201); // idempotent
    await agent.post('/api/me/saved').send({ itemType: 'project', itemId: String(project._id) });

    const ids = await agent.get('/api/me/saved/ids');
    expect(ids.body).toEqual({ issue: [String(issue._id)], project: [String(project._id)] });

    const list = await agent.get('/api/me/saved');
    expect(list.body.items.map((entry) => entry.itemType)).toEqual(['project', 'issue']);
    expect(list.body.items[1].item.title).toBe('Fix it');

    expect((await agent.delete(`/api/me/saved/issue/${issue._id}`)).status).toBe(204);
    expect((await agent.get('/api/me/saved/ids')).body.issue).toEqual([]);

    const actions = (await Interaction.find().sort({ at: 1 })).map((entry) => entry.action);
    expect(actions).toEqual(['save', 'save', 'save', 'unsave']);
  });

  it('validates saved items', async () => {
    const agent = await signUp();
    expect((await agent.post('/api/me/saved').send({ itemType: 'issue', itemId: 'nope' })).status).toBe(400);
    expect((await agent.post('/api/me/saved').send({ itemType: 'user', itemId: String(new mongoose.Types.ObjectId()) })).status).toBe(400);
    expect((await agent.post('/api/me/saved').send({ itemType: 'issue', itemId: String(new mongoose.Types.ObjectId()) })).status).toBe(404);
    expect((await request(app).get('/api/me/saved')).status).toBe(401);
  });

  it('records interactions', async () => {
    const agent = await signUp();
    const { issue } = await createItems();

    const res = await agent
      .post('/api/me/interactions')
      .send({ itemType: 'issue', itemId: String(issue._id), action: 'open', context: 'issues-page' });
    expect(res.status).toBe(202);
    expect(await Interaction.findOne({ action: 'open' })).toMatchObject({ context: 'issues-page' });

    expect((await agent.post('/api/me/interactions').send({ itemType: 'issue', itemId: String(issue._id), action: 'save' })).status).toBe(400);
  });

  it("does not show one user's bookmarks to another", async () => {
    const ada = await signUp();
    const { issue } = await createItems();
    await ada.post('/api/me/saved').send({ itemType: 'issue', itemId: String(issue._id) });

    const bob = request.agent(app);
    await bob.post('/api/auth/register').send({ name: 'Bob', email: 'bob@example.com', password: 'password123' });
    expect((await bob.get('/api/me/saved/ids')).body).toEqual({ issue: [], project: [] });
  });
});
