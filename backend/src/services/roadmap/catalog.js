/**
 * Learning resources and programs used as roadmap steps.
 * Resource ids are the same as the contributor-roadmap modules in the frontend (OSS Sheet), so completing a
 * learning step in a roadmap and ticking the module in the sheet are the same thing (user.roadmapProgress).
 */

const RESOURCES = {
  'why-open-source': {
    title: 'Learn how open-source contribution works',
    url: 'https://opensource.guide/how-to-contribute/',
    source: 'Open Source Guides',
    why: 'A short overview of how projects work and what maintainers expect from contributors.',
  },
  'git-basics': {
    title: 'Learn Git fundamentals',
    url: 'https://git-scm.com/book/en/v2',
    source: 'Pro Git book',
    why: 'Every contribution goes through Git: branches, commits and rebases are the everyday tools.',
  },
  'github-flow': {
    title: 'Understand the GitHub flow',
    url: 'https://docs.github.com/en/get-started/using-github/github-flow',
    source: 'GitHub Docs',
    why: 'The fork, branch, pull request and review cycle that almost every project uses.',
  },
  'practice-pr': {
    title: 'Practice a pull request in a sandbox repository',
    url: 'https://github.com/firstcontributions/first-contributions',
    source: 'first-contributions',
    why: 'A safe place to make your first pull request before working on a real project.',
  },
  'contributing-guidelines': {
    title: "Read the project's README, CONTRIBUTING guide and code of conduct",
    url: 'https://docs.github.com/en/communities/setting-up-your-project-for-healthy-contributions/setting-guidelines-for-repository-contributors',
    source: 'GitHub Docs',
    why: 'Each project has its own rules for setup, tests and pull requests. Reading them first saves review rounds.',
  },
  'fork-clone': {
    title: 'Fork, clone and run a project locally',
    url: 'https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/working-with-forks/fork-a-repo',
    source: 'GitHub Docs',
    why: 'You need the project running on your machine before you can change it.',
  },
  branches: {
    title: 'Work on a branch',
    url: 'https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/about-branches',
    source: 'GitHub Docs',
    why: 'Keeping each change on its own branch makes pull requests clean and easy to update.',
  },
  'commit-messages': {
    title: 'Write clear commit messages',
    url: 'https://www.conventionalcommits.org/en/v1.0.0/',
    source: 'Conventional Commits',
    why: 'Clear history makes your work easy to review, and it shows on your profile.',
  },
  'open-pr': {
    title: 'Open a pull request',
    url: 'https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/creating-a-pull-request',
    source: 'GitHub Docs',
    why: 'How to describe your change so maintainers can review and merge it quickly.',
  },
  'code-review': {
    title: 'Respond to code review',
    url: 'https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/reviewing-changes-in-pull-requests/about-pull-request-reviews',
    source: 'GitHub Docs',
    why: 'Most pull requests need a round or two of changes. Handling review well is what gets them merged.',
  },
  'sync-fork': {
    title: 'Keep your fork in sync',
    url: 'https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/working-with-forks/syncing-a-fork',
    source: 'GitHub Docs',
    why: 'Longer-running work needs updating as the project moves on.',
  },
  programs: {
    title: 'Explore mentorship programs',
    url: '/dashboard/oss-programs',
    source: 'Source Spark',
    why: 'Paid, mentored programs are a great next step once you have a few contributions.',
  },
  'profile-readme': {
    title: 'Showcase your contributions on your GitHub profile',
    url: 'https://docs.github.com/en/account-and-profile/setting-up-and-managing-your-github-profile/customizing-your-profile/managing-your-profile-readme',
    source: 'GitHub Docs',
    why: 'A profile README tells visitors what you have worked on and what you are looking for.',
  },
};

const PROGRAMS = {
  gsoc: {
    title: 'Google Summer of Code',
    url: 'https://summerofcode.withgoogle.com/',
    why: 'Paid summer projects with mentors. Organizations look for applicants who already contributed.',
  },
  outreachy: {
    title: 'Outreachy',
    url: 'https://www.outreachy.org/',
    why: 'Paid remote internships for people underrepresented in tech, with two cohorts a year.',
  },
  lfx: {
    title: 'LFX Mentorship',
    url: 'https://lfx.linuxfoundation.org/tools/mentorship/',
    why: 'Mentored projects across the Linux Foundation ecosystem, several rounds a year.',
  },
};

module.exports = { RESOURCES, PROGRAMS };
