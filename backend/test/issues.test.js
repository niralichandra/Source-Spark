import { createRequire } from 'node:module';
import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import createApp from '../src/app.js';
import { useTestDatabase } from './helpers/db.js';

const require = createRequire(import.meta.url);
const Issue = require('../src/models/Issue.js');
const mongoose = require('mongoose');

useTestDatabase({ clearAfterEach: false });
const app = createApp();

let seq = 1;
const make = (overrides) => ({
  githubId: seq++,
  project: new mongoose.Types.ObjectId(),
  repo: { fullName: 'acme/web', url: 'https://github.com/acme/web', stars: 500, language: ['TypeScript'] },
  number: seq,
  url: `https://github.com/acme/web/issues/${seq}`,
  title: 'An issue',
  labels: [{ name: 'good first issue', color: '7057ff' }],
  categories: ['good-first-issue'],
  state: 'open',
  availability: 'open',
  commentCount: 1,
  githubCreatedAt: new Date('2026-11-01'),
  lastActivityAt: new Date('2026-11-20'),
  ...overrides,
});

beforeAll(async () => {
  await Issue.insertMany([
    make({ title: 'Fix (regex) parsing', commentCount: 0, lastActivityAt: new Date('2026-11-25') }),
    make({ title: 'Add Python docs', repo: { fullName: 'py/tool', stars: 90, language: ['Python'] }, categories: ['documentation'] }),
    make({ title: 'Claimed one', availability: 'claimed' }),
    make({ title: 'Closed one', state: 'closed' }),
    make({ title: 'Busy thread', commentCount: 30, repo: { fullName: 'big/repo', stars: 90000, language: ['Go'] } }),
  ]);
});

describe('GET /api/issues', () => {
  it('returns only open, available issues by default, most recently active first', async () => {
    const res = await request(app).get('/api/issues');

    expect(res.status).toBe(200);
    expect(res.body.issues.map((issue) => issue.title)).toEqual(['Fix (regex) parsing', 'Add Python docs', 'Busy thread']);
    expect(res.body.pagination.total).toBe(3);
    expect(res.body.issues[0].bodyExcerpt).toBeUndefined();
  });

  it('can include claimed issues with availability=all (never closed ones)', async () => {
    const res = await request(app).get('/api/issues?availability=all');
    expect(res.body.pagination.total).toBe(4);
  });

  it('filters by language and category', async () => {
    const python = await request(app).get('/api/issues?language=Python');
    expect(python.body.issues.map((issue) => issue.title)).toEqual(['Add Python docs']);

    const docs = await request(app).get('/api/issues?category=documentation');
    expect(docs.body.issues.map((issue) => issue.title)).toEqual(['Add Python docs']);
  });

  it('sorts by least discussed and by repo stars', async () => {
    const quiet = await request(app).get('/api/issues?sort=least_discussed');
    expect(quiet.body.issues[0].title).toBe('Fix (regex) parsing');

    const popular = await request(app).get('/api/issues?sort=stars');
    expect(popular.body.issues[0].title).toBe('Busy thread');
  });

  it('searches titles literally and filters by repo', async () => {
    const search = await request(app).get('/api/issues').query({ search: '(regex)' });
    expect(search.body.issues.map((issue) => issue.title)).toEqual(['Fix (regex) parsing']);

    const repo = await request(app).get('/api/issues?repo=BIG/repo');
    expect(repo.body.issues.map((issue) => issue.title)).toEqual(['Busy thread']);
  });

  it('limits issues per repository with maxPerRepo, keeping the best-ranked ones', async () => {
    const project = new mongoose.Types.ObjectId();
    const spam = Array.from({ length: 6 }, (_, index) =>
      make({
        project,
        title: `Template issue ${index}`,
        repo: { fullName: 'spam/repo', stars: 10, language: ['TypeScript'] },
        lastActivityAt: new Date(`2026-12-0${index + 1}`),
      })
    );
    await Issue.insertMany(spam);

    const capped = await request(app).get('/api/issues?maxPerRepo=2&limit=50');
    const fromSpam = capped.body.issues.filter((issue) => issue.repo.fullName === 'spam/repo');
    expect(fromSpam.map((issue) => issue.title)).toEqual(['Template issue 5', 'Template issue 4']);
    expect(capped.body.pagination.total).toBe(5); // 3 others + 2 from spam/repo
    expect(capped.body.issues[0].bodyExcerpt).toBeUndefined();

    // Filtering to one repository ignores the cap.
    const single = await request(app).get('/api/issues?maxPerRepo=2&repo=spam/repo');
    expect(single.body.pagination.total).toBe(6);

    await Issue.deleteMany({ project });
  });

  it('rejects unknown categories and availability values', async () => {
    expect((await request(app).get('/api/issues?category=nonsense')).status).toBe(400);
    expect((await request(app).get('/api/issues?availability=closed')).status).toBe(400);
  });
});

describe('GET /api/issues/meta', () => {
  it('returns filter counts over available issues', async () => {
    const res = await request(app).get('/api/issues/meta');

    expect(res.body.languages).toEqual([
      { value: 'Go', count: 1 },
      { value: 'Python', count: 1 },
      { value: 'TypeScript', count: 1 },
    ]);
    expect(res.body.availability).toEqual(expect.arrayContaining([{ value: 'claimed', count: 1 }]));
    expect(res.body.categoryOptions).toContain('good-first-issue');
  });
});

describe('GET /api/issues/:id', () => {
  it('returns 404 for malformed and unknown ids', async () => {
    expect((await request(app).get('/api/issues/nope')).status).toBe(404);
    expect((await request(app).get('/api/issues/507f1f77bcf86cd799439011')).status).toBe(404);
  });
});
