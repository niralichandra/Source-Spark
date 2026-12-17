import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import createApp from '../src/app.js';
import { useTestDatabase } from './helpers/db.js';
import { profileActivity } from './helpers/fakeGithubOAuth.js';

const require = createRequire(import.meta.url);
const User = require('../src/models/User.js');
const Roadmap = require('../src/models/Roadmap.js');
const { computeProfile, compactCalendar } = require('../src/services/profile/profileBuilder.js');

useTestDatabase();
const app = createApp();

const calendar = {
  totalContributions: 6,
  weeks: [
    { contributionDays: [{ date: '2026-01-04', contributionCount: 1 }, { date: '2026-01-05', contributionCount: 0 }] },
    { contributionDays: [{ date: '2026-01-11', contributionCount: 5 }] },
  ],
};

describe('contribution calendar', () => {
  it('is compacted to a start date and daily counts', () => {
    expect(compactCalendar(calendar)).toEqual({ start: '2026-01-04', counts: [1, 0, 5], total: 6 });
    expect(compactCalendar(undefined)).toBeUndefined();
  });

  it('is part of the detected profile', () => {
    const raw = profileActivity();
    raw.user.contributionsCollection = { contributionCalendar: calendar };
    expect(computeProfile(raw).calendar.total).toBe(6);
  });
});

const signUp = async () => {
  const agent = request.agent(app);
  await agent.post('/api/auth/register').send({ name: 'Ada', email: 'ada@example.com', password: 'password123' });
  return agent;
};

describe('public profiles', () => {
  it('cannot be enabled without a connected GitHub account', async () => {
    const agent = await signUp();
    const res = await agent.patch('/api/me/settings').send({ publicProfile: true });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/Connect your GitHub/);
  });

  it('is only visible after opting in, and never exposes private fields', async () => {
    const agent = await signUp();
    const user = await User.findOneAndUpdate(
      { email: 'ada@example.com' },
      {
        githubId: 7,
        githubLogin: 'AdaDev',
        'profile.languages': ['Go'],
        'profile.detected': { languages: [{ name: 'Go', weight: 1 }], mergedExternalPRs: 3, calendar: { start: '2026-01-04', counts: [1, 2], total: 3 } },
        roadmapProgress: ['git-basics'],
      },
      { returnDocument: 'after' }
    );
    await Roadmap.create({
      user: user._id,
      goal: 'first-pr',
      title: 'Get my first pull request merged',
      active: true,
      stages: [{ key: 's', title: 'S', steps: [
        { key: 's:learn:git-basics', kind: 'learn', resourceId: 'git-basics' },
        { key: 's:issue:0', kind: 'issue', status: 'done', completedBy: 'auto', title: 'Fix typo', snapshot: { repoFullName: 'a/b' }, pullRequestUrl: 'https://github.com/a/b/pull/1' },
        { key: 's:issue:1', kind: 'issue', status: 'todo', title: 'Next' },
      ] }],
    });

    // Private by default: indistinguishable from a missing user.
    const hidden = await request(app).get('/api/u/adadev');
    const missing = await request(app).get('/api/u/nobody-here');
    expect(hidden.status).toBe(404);
    expect(hidden.body).toEqual(missing.body);

    const enabled = await agent.patch('/api/me/settings').send({ publicProfile: true });
    expect(enabled.body.user.publicProfile).toBe(true);

    const res = await request(app).get('/api/u/adadev'); // case-insensitive
    expect(res.status).toBe(200);
    expect(res.body.profile).toMatchObject({
      name: 'Ada',
      githubLogin: 'AdaDev',
      languages: ['Go'],
      detected: { mergedExternalPRs: 3, calendar: { total: 3 } },
      roadmap: { title: 'Get my first pull request merged', done: 2, total: 3 },
    });
    expect(res.body.profile.roadmap.mergedViaRoadmap).toEqual([{ title: 'Fix typo', repo: 'a/b', pullRequestUrl: 'https://github.com/a/b/pull/1' }]);

    const json = JSON.stringify(res.body);
    expect(json).not.toContain('ada@example.com');
    expect(json).not.toContain(String(user._id));
    expect(json).not.toContain('password');

    // Turning it off hides it again.
    await agent.patch('/api/me/settings').send({ publicProfile: false });
    expect((await request(app).get('/api/u/adadev')).status).toBe(404);
  });

  it('rejects malformed logins', async () => {
    expect((await request(app).get('/api/u/not_valid!')).status).toBe(400);
    expect((await request(app).get(`/api/u/${'a'.repeat(50)}`)).status).toBe(400);
  });
});
