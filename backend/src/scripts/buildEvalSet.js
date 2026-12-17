/**
 * Samples real synced issues into ml/eval/issues.json for evaluating the issue analyzer.
 * Reference labels are added by hand (or reviewed by hand) afterwards; existing labels are kept
 * when the script is re-run.
 *
 *   node src/scripts/buildEvalSet.js [size=60]
 */
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

const OUT = path.resolve(__dirname, '../../../ml/eval/issues.json');

const main = async () => {
  const { env } = require('../config/env');
  const Issue = require('../models/Issue');
  const size = Number(process.argv[2]) || 60;

  await mongoose.connect(env.MONGO_URI);

  // At most 2 issues per repository, spread across languages; include unavailable ones too, since the
  // analyzer must handle every kind of issue it will see.
  const sample = await Issue.aggregate([
    { $match: { state: 'open', bodyExcerpt: { $ne: '' } } },
    { $sample: { size: size * 6 } },
    { $group: { _id: '$project', issues: { $push: '$$ROOT' } } },
    { $project: { issues: { $slice: ['$issues', 2] } } },
    { $unwind: '$issues' },
    { $replaceRoot: { newRoot: '$issues' } },
    { $sample: { size } },
  ]);

  const existing = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : [];
  const referenceById = new Map(existing.map((item) => [item.id, item.reference]));

  const items = sample.map((issue) => ({
    id: String(issue.githubId),
    url: issue.url,
    issue: {
      title: issue.title,
      bodyExcerpt: issue.bodyExcerpt,
      labels: issue.labels.map(({ name }) => ({ name })),
      commentCount: issue.commentCount,
      repo: { fullName: issue.repo.fullName, language: issue.repo.language },
    },
    reference: referenceById.get(String(issue.githubId)) ?? null,
  }));

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, `${JSON.stringify(items, null, 2)}\n`);
  console.log(`Wrote ${items.length} issues to ${path.relative(process.cwd(), OUT)}`);
  await mongoose.disconnect();
};

main().catch(async (error) => {
  console.error(error.message);
  await mongoose.disconnect();
  process.exit(1);
});
