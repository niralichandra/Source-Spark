/**
 * Roadmap templates, one per goal. Each stage mixes learning steps (catalog resource ids), program steps,
 * and issue slots. An issue slot describes what kind of issue fits that point in the journey; the builder
 * fills it with the best-matching real issue for the user.
 *
 * Issue slot fields:
 *   difficulty: [min, max]   AI-estimated difficulty (unanalyzed issues are allowed only in fallback)
 *   preferTypes: [...]       analysis types that score a bonus
 *   minStars: n              repository popularity
 *   count: n                 how many issues for this slot
 *   sameProject: true        use the roadmap's "home project" (regular-contributor goal)
 *   distinctProjects: true   prefer issues from different projects
 */

const GOALS = {
  'first-pr': {
    title: 'Get my first pull request merged',
    description: 'Learn the workflow, then make a small, safe first contribution and build from there.',
    stages: [
      {
        key: 'prepare',
        title: 'Get ready',
        description: 'The basics every contributor uses.',
        learn: ['why-open-source', 'git-basics', 'github-flow', 'practice-pr'],
      },
      {
        key: 'first',
        title: 'Your first contribution',
        description: 'A small, well-defined issue to get a pull request merged.',
        learn: ['contributing-guidelines', 'fork-clone'],
        issues: [{ difficulty: [1, 2], preferTypes: ['docs', 'bug'], count: 1 }],
        learnAfter: ['open-pr'],
      },
      {
        key: 'momentum',
        title: 'Build momentum',
        description: 'Slightly bigger issues to build confidence.',
        issues: [{ difficulty: [2, 3], count: 2, distinctProjects: true }],
        learnAfter: ['code-review', 'sync-fork'],
      },
    ],
  },
  'regular-contributor': {
    title: 'Become a regular contributor to a project',
    description: 'Pick one welcoming project and grow from small fixes to bigger work there.',
    homeProject: true,
    stages: [
      {
        key: 'meet',
        title: 'Get to know your project',
        description: 'Read how the project works and set it up locally.',
        learn: ['contributing-guidelines', 'fork-clone'],
      },
      {
        key: 'start',
        title: 'First contribution',
        description: 'Start with something small in your project.',
        issues: [{ difficulty: [1, 2], count: 1, sameProject: true }],
        learnAfter: ['open-pr'],
      },
      {
        key: 'grow',
        title: 'Grow your role',
        description: 'Take on more of the codebase.',
        issues: [{ difficulty: [2, 3], count: 2, sameProject: true }],
        learnAfter: ['code-review'],
      },
      {
        key: 'own',
        title: 'Own something bigger',
        description: 'A meatier issue that maintainers will remember.',
        issues: [{ difficulty: [3, 4], count: 1, sameProject: true }],
        learnAfter: ['sync-fork'],
      },
    ],
  },
  'mentorship-program': {
    title: 'Prepare for GSoC, Outreachy or another program',
    description: 'Build a track record of merged contributions, then apply with confidence.',
    stages: [
      {
        key: 'basics',
        title: 'Master the workflow',
        description: 'Programs expect you to be comfortable with Git and pull requests.',
        learn: ['git-basics', 'github-flow', 'open-pr'],
      },
      {
        key: 'track-record',
        title: 'Build a track record',
        description: 'A few merged contributions in different projects make a strong application.',
        issues: [{ difficulty: [1, 3], count: 3, distinctProjects: true }],
        learnAfter: ['code-review'],
      },
      {
        key: 'apply',
        title: 'Apply',
        description: 'Pick a program and an organization, and start talking to mentors early.',
        learn: ['programs'],
        programs: ['gsoc', 'outreachy', 'lfx'],
      },
    ],
  },
  'learn-language': {
    title: 'Learn a new language or stack',
    description: 'Real issues in the language you want to learn, from easy to more involved.',
    needsLanguage: true,
    stages: [
      {
        key: 'setup',
        title: 'Set up',
        description: 'Get a project in your new language running.',
        learn: ['fork-clone', 'branches'],
      },
      {
        key: 'first-steps',
        title: 'First steps',
        description: 'Easy issues to get used to the language and its tooling.',
        issues: [{ difficulty: [1, 2], count: 2, distinctProjects: true, languageOnly: true }],
      },
      {
        key: 'deeper',
        title: 'Go deeper',
        description: 'Issues that need a real understanding of the language.',
        issues: [{ difficulty: [2, 3], count: 2, languageOnly: true }],
        learnAfter: ['code-review'],
      },
    ],
  },
  portfolio: {
    title: 'Build my portfolio',
    description: 'Contributions to well-known projects that look great on a CV and GitHub profile.',
    stages: [
      {
        key: 'craft',
        title: 'Polish your craft',
        description: 'Make your contributions easy to read and review.',
        learn: ['commit-messages', 'open-pr'],
      },
      {
        key: 'notable',
        title: 'Contribute to notable projects',
        description: 'Issues in popular repositories that people recognize.',
        issues: [{ difficulty: [2, 3], count: 2, minStars: 5000, distinctProjects: true }],
      },
      {
        key: 'showcase',
        title: 'Showcase',
        description: 'One bigger contribution, then show off your work.',
        issues: [{ difficulty: [3, 4], count: 1, minStars: 1000 }],
        learnAfter: ['profile-readme'],
      },
    ],
  },
};

const GOAL_IDS = Object.keys(GOALS);

module.exports = { GOALS, GOAL_IDS };
