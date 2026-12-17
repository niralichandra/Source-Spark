import { createRequire } from 'node:module';
import { beforeEach, describe, expect, it } from 'vitest';
import { useTestDatabase } from './helpers/db.js';
import { createFakeGithub, daysAgo, issueNode, NOW, repoNode } from './helpers/fakeGithub.js';

// Load CommonJS modules through require() so they share model instances.
const require = createRequire(import.meta.url);
const Project = require('../src/models/Project.js');
const Issue = require('../src/models/Issue.js');
const JobRun = require('../src/models/JobRun.js');
const { syncRepos } = require('../src/jobs/syncRepos.js');
const { syncIssues } = require('../src/jobs/syncIssues.js');
const { runJob, acquireLock } = require('../src/jobs/runJob.js');
const curatedRepos = require('../src/jobs/curatedRepos.js');

useTestDatabase();

const quiet = { info() {}, warn() {}, error() {} };
const config = { perQuery: 5, minStars: 100, maxRepos: 50 };

// One curated repo exists on GitHub (others resolve to "not found"), plus two discovered repos.
const curatedName = curatedRepos.find((repo) => repo.fullName === 'vercel/swr').fullName;

const buildWorld = () => {
  const repos = {
    [curatedName]: repoNode(curatedName, { stargazerCount: 31000 }),
    'small/helpful': repoNode('small/helpful', { stargazerCount: 350, newcomerIssues: { totalCount: 25 } }),
    'old/archived': repoNode('old/archived', { isArchived: true }),
  };
  const issues = {
    'small/helpful': [
      issueNode({ title: 'Add dark mode toggle' }),
      issueNode({ title: 'Assigned already', assignees: { totalCount: 1 } }),
      issueNode({ title: 'PR open', closedByPullRequestsReferences: { totalCount: 1 } }),
      issueNode({ title: 'Claimed in comments', comments: { totalCount: 1, nodes: [{ createdAt: daysAgo(2), body: 'Can I work on this?' }] } }),
      issueNode({ title: 'Ancient', updatedAt: daysAgo(400) }),
    ],
    [curatedName]: [issueNode({ title: 'Docs: clarify cache option', labels: { nodes: [{ name: 'documentation', color: '0075ca' }, { name: 'help wanted', color: '008672' }] } })],
  };
  return { repos, issues, searchResults: ['small/helpful', 'old/archived'] };
};

describe('syncRepos', () => {
  beforeEach(async () => {
    // Offline sample data that real data should replace.
    await Project.create({ name: 'Sample', description: 'x', repoUrl: 'https://github.com/vercel/swr', source: 'sample' });
  });

  it('discovers, enriches and stores repositories, replacing sample data', async () => {
    const github = createFakeGithub(buildWorld());
    const stats = await syncRepos({ github, config, now: NOW, logger: quiet });

    expect(stats).toMatchObject({ fetched: 2, removedSamples: 1, inserted: 2, failed: 0 });
    expect(github.calls.search).toBe(28); // 14 languages x 2 sort orders

    const curated = await Project.findOne({ fullName: curatedName });
    expect(curated).toMatchObject({ name: 'SWR', source: 'curated', language: ['TypeScript'] });
    expect(curated.techStack).toEqual(expect.arrayContaining(['React', 'TypeScript']));
    expect(curated.metrics.activityScore).toBeGreaterThan(0);

    const discovered = await Project.findOne({ fullName: 'small/helpful' });
    expect(discovered).toMatchObject({ source: 'discovered', newcomerIssueCount: 25, hasContributingGuide: true });
    // Levels are relative: the small repo must rank as less competitive than the 31k-star one.
    expect(discovered.metrics.competitionScore).toBeLessThan(curated.metrics.competitionScore);
    expect(curated.competitionLevel).toBe('Very High');
    expect(discovered.competitionLevel).not.toBe('Very High');

    expect(await Project.exists({ fullName: 'old/archived' })).toBeNull();
    expect(await Project.countDocuments({ source: 'sample' })).toBe(0);
  });

  it('is idempotent: a second run updates instead of duplicating', async () => {
    const world = buildWorld();
    await syncRepos({ github: createFakeGithub(world), config, now: NOW, logger: quiet });
    world.repos['small/helpful'].stargazerCount = 999;
    await syncRepos({ github: createFakeGithub(world), config, now: NOW, logger: quiet });

    expect(await Project.countDocuments()).toBe(2);
    expect((await Project.findOne({ fullName: 'small/helpful' })).stars).toBe(999);
  });

  it('splits batches that time out so one slow repo does not sink the others', async () => {
    const world = buildWorld();
    world.repos['slow/giant'] = repoNode('slow/giant');
    world.repos['broken/repo'] = repoNode('broken/repo');
    world.searchResults = ['small/helpful', 'slow/giant', 'broken/repo'];

    const github = createFakeGithub({
      ...world,
      // "slow/giant" only times out when batched with others; "broken/repo" always fails.
      failWhen: (names) => names.includes('broken/repo') || (names.includes('slow/giant') && names.length > 1),
    });
    const stats = await syncRepos({ github, config, now: NOW, logger: quiet });

    expect(stats.failed).toBe(1);
    expect(await Project.exists({ fullName: 'slow/giant' })).not.toBeNull();
    expect(await Project.exists({ fullName: 'small/helpful' })).not.toBeNull();
    expect(await Project.exists({ fullName: 'broken/repo' })).toBeNull();
  });

  it('leaves existing data untouched when GitHub returns nothing', async () => {
    const github = createFakeGithub({ repos: {}, searchResults: [] });

    await expect(syncRepos({ github, config, now: NOW, logger: quiet })).rejects.toThrow(/left untouched/);
    expect(await Project.countDocuments({ source: 'sample' })).toBe(1);
  });
});

describe('syncIssues', () => {
  it('stores open beginner issues with their availability', async () => {
    const world = buildWorld();
    await syncRepos({ github: createFakeGithub(world), config, now: NOW, logger: quiet });
    const stats = await syncIssues({ github: createFakeGithub(world), config, now: NOW, logger: quiet });

    expect(stats).toMatchObject({ reposSynced: 2, availability: { open: 2, claimed: 2, in_progress: 1, stale: 1 } });

    const byTitle = Object.fromEntries((await Issue.find()).map((issue) => [issue.title, issue]));
    expect(byTitle['Add dark mode toggle'].availability).toBe('open');
    expect(byTitle['Assigned already'].availability).toBe('claimed');
    expect(byTitle['PR open'].availability).toBe('in_progress');
    expect(byTitle['Claimed in comments'].claimDetected).toBe(true);
    expect(byTitle.Ancient.availability).toBe('stale');

    const docs = byTitle['Docs: clarify cache option'];
    expect(docs.categories).toEqual(['help-wanted', 'documentation']);
    expect(docs.repo).toMatchObject({ fullName: curatedName, stars: 31000 });
    expect(byTitle['Add dark mode toggle'].bodyExcerpt).toBe('The word **teh** should be **the**.');
  });

  it('marks issues that disappeared from GitHub as closed', async () => {
    const world = buildWorld();
    await syncRepos({ github: createFakeGithub(world), config, now: NOW, logger: quiet });
    await syncIssues({ github: createFakeGithub(world), config, now: NOW, logger: quiet });

    world.issues['small/helpful'] = world.issues['small/helpful'].slice(1); // first issue was closed
    const stats = await syncIssues({ github: createFakeGithub(world), config, now: NOW, logger: quiet });

    expect(stats.issuesClosed).toBe(1);
    expect((await Issue.findOne({ title: 'Add dark mode toggle' })).state).toBe('closed');
    expect(await Issue.countDocuments({ state: 'open' })).toBe(5);
  });
});

describe('runJob', () => {
  it('records successful and failed runs', async () => {
    const ok = await runJob('demo', async () => ({ items: 3 }), { logger: quiet });
    const failed = await runJob('demo', async () => {
      throw new Error('boom');
    }, { logger: quiet });

    expect(ok).toEqual({ status: 'success', stats: { items: 3 } });
    expect(failed).toEqual({ status: 'failed', error: 'boom' });
    const runs = await JobRun.find({ name: 'demo' }).sort({ startedAt: 1 });
    expect(runs.map((run) => run.status)).toEqual(['success', 'failed']);
  });

  it('renews its lock while running and releases it afterwards', async () => {
    const JobLock = require('../src/models/JobLock.js');
    let lockedUntilDuringRun;
    await runJob(
      'long',
      async () => {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        lockedUntilDuringRun = (await JobLock.findById('long')).lockedUntil;
      },
      { lockTtlMs: 1200, logger: quiet }
    );

    // Without renewal the 1.2s lock would have expired before the 1.5s job finished.
    expect(lockedUntilDuringRun.getTime()).toBeGreaterThan(Date.now() - 200);
    expect((await JobLock.findById('long')).lockedUntil).toBeNull();
  });

  it('skips a job that is already running elsewhere', async () => {
    expect(await acquireLock('busy', 60000)).toBe(true);
    const result = await runJob('busy', async () => ({}), { logger: quiet });
    expect(result.status).toBe('skipped');
  });
});
