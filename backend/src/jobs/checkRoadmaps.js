const Roadmap = require('../models/Roadmap');
const User = require('../models/User');
const { fetchInBatches } = require('./batching');

const BATCH_SIZE = 10;

const buildQuery = (targets) => {
  const parts = targets.map((target, index) => {
    const [owner, name] = target.repoFullName.split('/');
    return `i${index}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) {
    issue(number: ${Number(target.number)}) {
      state
      closedByPullRequestsReferences(first: 10, includeClosedPrs: true) { nodes { merged url author { login } } }
    }
  }`;
  });
  return `query RoadmapCheck {\n  ${parts.join('\n  ')}\n}`;
};

/**
 * Ticks roadmap issue steps automatically when the user's own merged pull request closed the issue.
 * Only users who connected GitHub can be checked (their login identifies their PRs).
 */
const checkRoadmaps = async ({ github, now = new Date(), logger = console }) => {
  const roadmaps = await Roadmap.find({ active: true, 'stages.steps': { $elemMatch: { kind: 'issue', status: 'todo' } } });
  const users = await User.find({ _id: { $in: roadmaps.map((roadmap) => roadmap.user) }, githubLogin: { $exists: true } })
    .select('githubLogin')
    .lean();
  const loginByUser = new Map(users.map((user) => [String(user._id), user.githubLogin.toLowerCase()]));

  const targets = [];
  for (const roadmap of roadmaps) {
    const login = loginByUser.get(String(roadmap.user));
    if (!login) continue;
    for (const stage of roadmap.stages) {
      for (const step of stage.steps) {
        if (step.kind === 'issue' && step.status === 'todo' && step.snapshot?.repoFullName && step.snapshot?.number) {
          targets.push({ roadmap, step, login, repoFullName: step.snapshot.repoFullName, number: step.snapshot.number });
        }
      }
    }
  }

  let completed = 0;
  let failed = 0;
  const touched = new Set();

  await fetchInBatches({
    items: targets,
    batchSize: BATCH_SIZE,
    concurrency: 1,
    label: 'check-roadmaps',
    logger,
    fetchBatch: async (batch) => (await github.graphql(buildQuery(batch))).data,
    onItemFailure: (target, error) => {
      failed += 1;
      logger.warn(`[check-roadmaps] ${target.repoFullName}#${target.number}: ${error.message}`);
    },
    onBatch: (batch, data) => {
      batch.forEach((target, index) => {
        const pullRequests = data[`i${index}`]?.issue?.closedByPullRequestsReferences?.nodes ?? [];
        const mine = pullRequests.find((pr) => pr.merged && pr.author?.login?.toLowerCase() === target.login);
        touched.add(target.roadmap);
        if (!mine) return;
        target.step.set({ status: 'done', completedAt: now, completedBy: 'auto', pullRequestUrl: mine.url });
        completed += 1;
      });
    },
  });

  for (const roadmap of touched) {
    roadmap.checkedAt = now;
    await roadmap.save();
  }

  return { roadmaps: roadmaps.length, issuesChecked: targets.length, completed, failed };
};

module.exports = { checkRoadmaps, buildQuery };
