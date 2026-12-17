import { createRequire } from 'node:module';
import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import createApp from '../src/app.js';
import { useTestDatabase } from './helpers/db.js';

// Load the model through require() so it is the same instance the (CommonJS) app uses.
const require = createRequire(import.meta.url);
const Project = require('../src/models/Project.js');

useTestDatabase({ clearAfterEach: false });
const app = createApp();

const make = (overrides) => ({
  description: 'A project',
  language: ['JavaScript'],
  techStack: ['Node.js'],
  stars: 100,
  forks: 10,
  activityLevel: 'High',
  competitionLevel: 'Moderate',
  topics: [],
  ...overrides,
});

beforeAll(async () => {
  await Project.insertMany([
    make({ name: 'Alpha', repoUrl: 'https://github.com/a/alpha', stars: 300, language: ['Go'], techStack: ['Go'] }),
    make({ name: 'Beta (C++)', repoUrl: 'https://github.com/a/beta', stars: 200, language: ['C++'], topics: ['database'] }),
    make({ name: 'Gamma', repoUrl: 'https://github.com/a/gamma', stars: 100, activityLevel: 'Low', language: ['Go', 'TypeScript'] }),
    ...Array.from({ length: 60 }, (_, i) =>
      make({ name: `Filler ${i}`, repoUrl: `https://github.com/f/${i}`, stars: 1, language: ['Python'] })
    ),
  ]);
});

describe('GET /api/projects', () => {
  it('returns projects sorted by stars with pagination info', async () => {
    const res = await request(app).get('/api/projects');

    expect(res.status).toBe(200);
    expect(res.body.projects).toHaveLength(12);
    expect(res.body.projects[0].name).toBe('Alpha');
    expect(res.body.pagination).toEqual({ page: 1, limit: 12, total: 63, totalPages: 6 });
  });

  it('filters by language (comma-separated and repeated params)', async () => {
    const comma = await request(app).get('/api/projects?language=Go,C%2B%2B');
    const repeated = await request(app).get('/api/projects?language=Go&language=C%2B%2B');

    expect(comma.body.pagination.total).toBe(3);
    expect(repeated.body.pagination.total).toBe(3);
  });

  it('filters by activity level', async () => {
    const res = await request(app).get('/api/projects?activityLevel=Low');
    expect(res.body.projects.map((p) => p.name)).toEqual(['Gamma']);
  });

  it('treats regex characters in search literally instead of erroring', async () => {
    const res = await request(app).get('/api/projects').query({ search: '(C++)' });

    expect(res.status).toBe(200);
    expect(res.body.projects.map((p) => p.name)).toEqual(['Beta (C++)']);
  });

  it('searches topics', async () => {
    const res = await request(app).get('/api/projects?search=datab');
    expect(res.body.projects.map((p) => p.name)).toEqual(['Beta (C++)']);
  });

  it('caps the page size at 50', async () => {
    const res = await request(app).get('/api/projects?limit=100000');

    expect(res.status).toBe(200);
    expect(res.body.projects).toHaveLength(50);
    expect(res.body.pagination.limit).toBe(50);
  });

  it('rejects invalid page and filter values with 400', async () => {
    expect((await request(app).get('/api/projects?page=-1')).status).toBe(400);
    expect((await request(app).get('/api/projects?page=abc')).status).toBe(400);
    expect((await request(app).get('/api/projects?activityLevel=Extreme')).status).toBe(400);
  });
});

describe('GET /api/projects/meta', () => {
  it('returns filter options derived from the data', async () => {
    const res = await request(app).get('/api/projects/meta');

    expect(res.status).toBe(200);
    expect(res.body.languages[0]).toEqual({ value: 'Python', count: 60 });
    expect(res.body.languages).toContainEqual({ value: 'Go', count: 2 });
    expect(res.body.activityLevels).toContain('Highest');
  });
});

describe('GET /api/projects/:id', () => {
  it('returns a project by id', async () => {
    const project = await Project.findOne({ name: 'Alpha' });
    const res = await request(app).get(`/api/projects/${project._id}`);

    expect(res.status).toBe(200);
    expect(res.body.project.name).toBe('Alpha');
  });

  it('returns 404 for malformed and unknown ids (not 500)', async () => {
    expect((await request(app).get('/api/projects/not-an-id')).status).toBe(404);
    expect((await request(app).get('/api/projects/507f1f77bcf86cd799439011')).status).toBe(404);
  });
});

describe('GET /api/stats', () => {
  it('returns real counts', async () => {
    const res = await request(app).get('/api/stats');
    expect(res.body).toEqual({
      projects: 63,
      languages: 4,
      techStacks: 2,
      openIssues: 0,
      analyzedIssues: 0,
      lastSync: { repos: null, issues: null },
    });
  });
});
