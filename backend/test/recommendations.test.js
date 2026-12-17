import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import createApp from '../src/app.js';
import { useTestDatabase } from './helpers/db.js';

const require = createRequire(import.meta.url);
const mongoose = require('mongoose');
const Issue = require('../src/models/Issue.js');
const Project = require('../src/models/Project.js');
const { scoreIssue, rankIssues, isProfileUsable, WEIGHTS } = require('../src/services/recommend/issueRecommender.js');

useTestDatabase();
const app = createApp();

const NOW = new Date('2026-12-01T00:00:00Z');
const daysAgo = (days) => new Date(NOW.getTime() - days * 864e5);

const analysis = (overrides = {}) => ({
  difficulty: 2,
  type: 'bug',
  skills: ['Go'],
  effort: 'hours',
  summary: 's',
  beginnerFriendly: true,
  actionable: true,
  templated: false,
  confidence: 'high',
  ...overrides,
});

const issue = (overrides = {}) => ({
  project: new mongoose.Types.ObjectId(),
  repo: { fullName: 'a/b', language: ['Go'] },
  categories: [],
  lastActivityAt: daysAgo(2),
  analysis: analysis(),
  ...overrides,
});

const beginnerGo = { languages: ['Go'], experience: 'beginner', interests: ['bug-fixes'], hoursPerWeek: 5 };

describe('scoreIssue', () => {
  it('weights sum to 1', () => {
    expect(Object.values(WEIGHTS).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
  });

  it('prefers issues in the user\'s languages', () => {
    const go = scoreIssue(issue(), null, beginnerGo, { now: NOW });
    const rust = scoreIssue(issue({ repo: { fullName: 'a/b', language: ['Rust'] } }), null, beginnerGo, { now: NOW });
    expect(go.score).toBeGreaterThan(rust.score);
    expect(go.reasons).toContain('Uses Go, one of your languages');
  });

  it('matches difficulty to experience', () => {
    const easy = issue({ analysis: analysis({ difficulty: 2 }) });
    const hard = issue({ analysis: analysis({ difficulty: 5, beginnerFriendly: false }) });

    expect(scoreIssue(easy, null, beginnerGo, { now: NOW }).score).toBeGreaterThan(scoreIssue(hard, null, beginnerGo, { now: NOW }).score);

    const advanced = { ...beginnerGo, experience: 'advanced' };
    const medium = issue({ analysis: analysis({ difficulty: 4, beginnerFriendly: false }) });
    const trivial = issue({ analysis: analysis({ difficulty: 1 }) });
    expect(scoreIssue(medium, null, advanced, { now: NOW }).score).toBeGreaterThan(scoreIssue(trivial, null, advanced, { now: NOW }).score);
  });

  it('matches interests through the AI type and skills', () => {
    const docsLover = { ...beginnerGo, interests: ['documentation'] };
    const docs = issue({ analysis: analysis({ type: 'docs', skills: ['technical writing'] }) });
    const frontend = issue({ analysis: analysis({ type: 'feature', skills: ['React', 'CSS'] }) });

    expect(scoreIssue(docs, null, docsLover, { now: NOW }).reasons).toContain("Involves documentation, which you're interested in");
    expect(scoreIssue(frontend, null, { ...beginnerGo, interests: ['frontend'] }, { now: NOW }).reasons).toContain(
      "Involves frontend work, which you're interested in"
    );
    expect(scoreIssue(frontend, null, docsLover, { now: NOW }).score).toBeLessThan(scoreIssue(docs, null, docsLover, { now: NOW }).score);
  });

  it('prefers welcoming, less crowded, fresh repositories, and explains why', () => {
    const welcoming = { metrics: { healthScore: 0.9, competitionScore: 0.1, medianFirstResponseHours: 6 } };
    const crowded = { metrics: { healthScore: 0.3, competitionScore: 0.95, medianFirstResponseHours: 400 } };

    const good = scoreIssue(issue(), welcoming, {}, { now: NOW });
    const bad = scoreIssue(issue({ lastActivityAt: daysAgo(170) }), crowded, {}, { now: NOW });

    expect(good.score).toBeGreaterThan(bad.score);
    expect(good.reasons.join(' | ')).toMatch(/reply within a day|Less crowded|Active this week/);
  });

  it('penalizes effort that does not fit the available time', () => {
    const busy = { ...beginnerGo, hoursPerWeek: 2 };
    const quick = scoreIssue(issue({ analysis: analysis({ effort: 'hours' }) }), null, busy, { now: NOW });
    const long = scoreIssue(issue({ analysis: analysis({ effort: 'week+' }) }), null, busy, { now: NOW });
    expect(quick.score).toBeGreaterThan(long.score);
  });

  it('gives a small bonus to projects the user engaged with before', () => {
    const target = issue();
    const plain = scoreIssue(target, null, beginnerGo, { now: NOW });
    const liked = scoreIssue(target, null, beginnerGo, { now: NOW, affinityProjectIds: new Set([String(target.project)]) });
    expect(liked.score).toBeGreaterThan(plain.score);
  });

  it('still produces a neutral score for unanalyzed issues and empty profiles', () => {
    const result = scoreIssue(issue({ analysis: undefined }), null, {}, { now: NOW });
    expect(result.score).toBeGreaterThan(0);
    expect(result.score).toBeLessThan(1);
    expect(isProfileUsable({})).toBe(false);
    expect(isProfileUsable({ languages: ['Go'] })).toBe(true);
  });

  it('returns at most three reasons', () => {
    const result = scoreIssue(issue(), { metrics: { healthScore: 1, competitionScore: 0, medianFirstResponseHours: 1 } }, beginnerGo, { now: NOW });
    expect(result.reasons.length).toBeLessThanOrEqual(3);
    expect(result.reasons.length).toBeGreaterThan(0);
  });
});

describe('rankIssues', () => {
  it('keeps at most N issues per repository', () => {
    const project = new mongoose.Types.ObjectId();
    const candidates = [
      ...Array.from({ length: 5 }, () => ({ issue: issue({ project }), project: null })),
      { issue: issue({ repo: { fullName: 'x/y', language: ['Rust'] } }), project: null },
    ];
    const ranked = rankIssues(candidates, beginnerGo, { perRepo: 2, now: NOW });
    expect(ranked.filter((entry) => String(entry.issue.project) === String(project))).toHaveLength(2);
    expect(ranked).toHaveLength(3);
  });
});

describe('GET /api/recommendations/issues', () => {
  const signUp = async (profile) => {
    const agent = request.agent(app);
    await agent.post('/api/auth/register').send({ name: 'Ada', email: `ada${Math.random()}@example.com`, password: 'password123' });
    if (profile) await agent.patch('/api/me/profile').send(profile);
    return agent;
  };

  let seq = 1;
  const seedIssue = async (project, overrides = {}) =>
    Issue.create({
      githubId: seq++,
      project: project._id,
      repo: { fullName: project.fullName, url: project.repoUrl, stars: 100, language: project.language },
      number: seq,
      url: `https://github.com/${project.fullName}/issues/${seq}`,
      title: `Issue ${seq}`,
      lastActivityAt: new Date(),
      analysis: analysis(),
      ...overrides,
    });
  const seedProject = (fullName, language, metrics = {}) =>
    Project.create({ githubId: seq++, fullName, name: fullName, description: 'x', repoUrl: `https://github.com/${fullName}`, language, metrics });

  it('requires a session', async () => {
    expect((await request(app).get('/api/recommendations/issues')).status).toBe(401);
  });

  it('ranks the best fit first and explains it', async () => {
    const goRepo = await seedProject('go/tool', ['Go'], { healthScore: 0.8, competitionScore: 0.2, medianFirstResponseHours: 10 });
    const rustRepo = await seedProject('rust/engine', ['Rust'], { healthScore: 0.5, competitionScore: 0.9 });
    await seedIssue(goRepo, { title: 'Easy Go bug', analysis: analysis({ difficulty: 2 }) });
    await seedIssue(goRepo, { title: 'Hard Go refactor', analysis: analysis({ difficulty: 5, type: 'refactor', beginnerFriendly: false }) });
    await seedIssue(rustRepo, { title: 'Rust bug', analysis: analysis({ difficulty: 2, skills: ['Rust'] }) });

    const agent = await signUp({ languages: ['Go'], experience: 'beginner', interests: ['bug-fixes'], hoursPerWeek: 5 });
    const res = await agent.get('/api/recommendations/issues');

    expect(res.status).toBe(200);
    expect(res.body.profileComplete).toBe(true);
    expect(res.body.issues[0].title).toBe('Easy Go bug');
    expect(res.body.issues[0].recommendation.reasons[0]).toBe('Uses Go, one of your languages');
    expect(res.body.issues.at(-1).title).not.toBe('Easy Go bug');
    expect(res.body.issues[0].bodyExcerpt).toBeUndefined();
  });

  it('never recommends unavailable, templated, farm or dismissed issues', async () => {
    const repo = await seedProject('go/tool', ['Go']);
    const keep = await seedIssue(repo, { title: 'Keep me' });
    await seedIssue(repo, { title: 'Claimed', availability: 'claimed' });
    await seedIssue(repo, { title: 'Template', analysis: analysis({ templated: true }) });
    const farm = await seedProject('spam/farm', ['Go']);
    await seedIssue(farm, { title: 'Farm issue', repo: { fullName: 'spam/farm', language: ['Go'], issueFarm: true } });
    const dismissMe = await seedIssue(repo, { title: 'Dismiss me' });

    const agent = await signUp({ languages: ['Go'] });
    await agent.post('/api/me/interactions').send({ itemType: 'issue', itemId: String(dismissMe._id), action: 'dismiss' });

    const res = await agent.get('/api/recommendations/issues');
    expect(res.body.issues.map((entry) => entry.title)).toEqual(['Keep me']);
    expect(String(res.body.issues[0]._id)).toBe(String(keep._id));
  });

  it('still recommends something when the profile is empty', async () => {
    const repo = await seedProject('any/repo', ['Python']);
    await seedIssue(repo, { title: 'Something' });

    const agent = await signUp();
    const res = await agent.get('/api/recommendations/issues');
    expect(res.body.profileComplete).toBe(false);
    expect(res.body.issues).toHaveLength(1);
  });

  it('validates the limit', async () => {
    const agent = await signUp();
    expect((await agent.get('/api/recommendations/issues?limit=500')).status).toBe(400);
  });
});
