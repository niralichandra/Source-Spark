import { describe, expect, it } from 'vitest';
import {
  computeRepoMetrics,
  activityLevelFor,
  competitionLevelFor,
  rankLevels,
  ACTIVITY_BUCKETS,
  COMPETITION_BUCKETS,
} from '../src/services/scoring/repoMetrics.js';
import { evaluateAvailability, isClaimComment, categorizeLabels } from '../src/services/scoring/issueAvailability.js';
import { deriveTechStack, significantLanguages } from '../src/services/scoring/techStack.js';

const NOW = new Date('2026-12-01T00:00:00Z');
const daysAgo = (days) => new Date(NOW.getTime() - days * 864e5).toISOString();
const hoursAfter = (iso, hours) => new Date(new Date(iso).getTime() + hours * 36e5).toISOString();

describe('computeRepoMetrics', () => {
  const base = {
    stars: 500,
    commitsLast90d: 120,
    recentClosedPRs: [],
    recentIssues: [],
    newcomerIssueCount: 10,
    pushedAt: daysAgo(1),
    hasContributingGuide: true,
    hasLicense: true,
    hasCodeOfConduct: false,
  };

  it('rates a busy, recently pushed repo as more active than an idle one', () => {
    const busy = computeRepoMetrics(base, NOW);
    const idle = computeRepoMetrics({ ...base, commitsLast90d: 0, pushedAt: daysAgo(200) }, NOW);

    expect(busy.activityScore).toBeGreaterThan(0.4);
    expect(idle.activityScore).toBe(0);
    expect(activityLevelFor(idle.activityScore)).toBe('Low');
  });

  it('rates huge repos with few beginner issues as more competitive', () => {
    const giant = computeRepoMetrics({ ...base, stars: 200000, newcomerIssueCount: 1 }, NOW);
    const small = computeRepoMetrics({ ...base, stars: 300, newcomerIssueCount: 30 }, NOW);

    expect(competitionLevelFor(giant.competitionScore)).toBe('Very High');
    expect(small.competitionScore).toBeLessThan(giant.competitionScore);
    expect(['Low', 'Very Low']).toContain(competitionLevelFor(small.competitionScore));
  });

  it('counts merged PRs in the last 90 days and the newcomer merge rate', () => {
    const prs = [
      { merged: true, closedAt: daysAgo(5), authorAssociation: 'FIRST_TIME_CONTRIBUTOR' },
      { merged: true, closedAt: daysAgo(10), authorAssociation: 'NONE' },
      { merged: false, closedAt: daysAgo(12), authorAssociation: 'NONE' },
      { merged: true, closedAt: daysAgo(120), authorAssociation: 'MEMBER' },
    ];
    const metrics = computeRepoMetrics({ ...base, recentClosedPRs: prs }, NOW);

    expect(metrics.mergedPRsLast90d).toBe(2);
    expect(metrics.newcomerPRMergeRate).toBeCloseTo(2 / 3, 3);
  });

  it('measures maintainer response time, ignoring non-maintainer comments', () => {
    const issue = (createdAt, comments) => ({ createdAt, comments });
    const created = daysAgo(10);
    const recentIssues = [
      issue(created, [{ createdAt: hoursAfter(created, 1), authorAssociation: 'NONE' }, { createdAt: hoursAfter(created, 4), authorAssociation: 'MEMBER' }]),
      issue(created, [{ createdAt: hoursAfter(created, 2), authorAssociation: 'OWNER' }]),
      issue(created, [{ createdAt: hoursAfter(created, 10), authorAssociation: 'COLLABORATOR' }]),
      issue(created, []),
    ];
    const metrics = computeRepoMetrics({ ...base, recentIssues }, NOW);

    expect(metrics.medianFirstResponseHours).toBe(4);
  });

  it('leaves rates null when there is too little data', () => {
    const metrics = computeRepoMetrics(base, NOW);
    expect(metrics.newcomerPRMergeRate).toBeNull();
    expect(metrics.medianFirstResponseHours).toBeNull();
  });
});

describe('rankLevels', () => {
  it('splits repositories into levels by rank', () => {
    const scores = Array.from({ length: 20 }, (_, index) => index / 20);
    const levels = rankLevels(scores, ACTIVITY_BUCKETS);
    const count = (level) => levels.filter((value) => value === level).length;

    expect([count('Highest'), count('High'), count('Moderate'), count('Low')]).toEqual([3, 7, 7, 3]);
    expect(levels[19]).toBe('Highest'); // highest score
    expect(levels[0]).toBe('Low'); // lowest score
  });

  it('handles tiny inputs and missing scores', () => {
    expect(rankLevels([0.5], COMPETITION_BUCKETS)).toHaveLength(1);
    expect(rankLevels([undefined, 0.9], ACTIVITY_BUCKETS)[1]).toBe('Highest');
    expect(rankLevels([], ACTIVITY_BUCKETS)).toEqual([]);
  });
});

describe('evaluateAvailability', () => {
  const issue = { assigneeCount: 0, linkedOpenPRs: 0, recentComments: [], lastActivityAt: daysAgo(3) };

  it('marks a fresh unclaimed issue as open', () => {
    expect(evaluateAvailability(issue, NOW).availability).toBe('open');
  });

  it('marks issues with an open linked PR as in progress', () => {
    expect(evaluateAvailability({ ...issue, linkedOpenPRs: 1, assigneeCount: 1 }, NOW).availability).toBe('in_progress');
  });

  it('marks assigned issues and recent claim comments as claimed', () => {
    expect(evaluateAvailability({ ...issue, assigneeCount: 1 }, NOW).availability).toBe('claimed');

    const claimed = evaluateAvailability(
      { ...issue, recentComments: [{ body: 'Hi! Can I work on this?', createdAt: daysAgo(2) }] },
      NOW
    );
    expect(claimed).toEqual({ availability: 'claimed', claimDetected: true });
  });

  it('ignores claim comments older than 30 days', () => {
    const result = evaluateAvailability(
      { ...issue, recentComments: [{ body: 'I would like to work on this', createdAt: daysAgo(60) }] },
      NOW
    );
    expect(result.availability).toBe('open');
  });

  it('marks issues without activity for 180+ days as stale', () => {
    expect(evaluateAvailability({ ...issue, lastActivityAt: daysAgo(200) }, NOW).availability).toBe('stale');
  });
});

describe('isClaimComment', () => {
  it.each([
    'Can I work on this?',
    "I'd like to take this one",
    'Please assign me',
    'could i pick up this issue',
    "I'm working on it",
    'assign this to me please',
  ])('detects "%s"', (text) => {
    expect(isClaimComment(text)).toBe(true);
  });

  it.each(['This bug also happens on Windows', 'Thanks for the report!', 'Can I ask why this happens?'])(
    'ignores "%s"',
    (text) => {
      expect(isClaimComment(text)).toBe(false);
    }
  );
});

describe('categorizeLabels', () => {
  it('normalizes common label spellings', () => {
    expect(categorizeLabels(['good first issue', 'type: bug'])).toEqual(['good-first-issue', 'bug']);
    expect(categorizeLabels(['Help Wanted', 'docs'])).toEqual(['help-wanted', 'documentation']);
    expect(categorizeLabels(['E-easy', 'enhancement'])).toEqual(['good-first-issue', 'enhancement']);
    expect(categorizeLabels(['wontfix'])).toEqual([]);
  });
});

describe('tech stack helpers', () => {
  it('maps topics to stack names and keeps curated entries', () => {
    expect(deriveTechStack(['react', 'nextjs', 'unrelated', 'reactjs'], ['TypeScript'])).toEqual([
      'TypeScript',
      'React',
      'Next.js',
    ]);
  });

  it('keeps languages with a meaningful share of the code', () => {
    const languages = [
      { name: 'TypeScript', size: 800 },
      { name: 'Rust', size: 150 },
      { name: 'CSS', size: 50 },
    ];
    expect(significantLanguages(languages)).toEqual(['TypeScript', 'Rust']);
    expect(significantLanguages([])).toEqual([]);
  });
});
