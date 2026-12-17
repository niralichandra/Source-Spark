/**
 * Measures the issue analyzer against hand-checked reference labels in ml/eval/issues.json.
 * Calls the model directly (not as a batch) so results come back in a minute; costs a few cents.
 *
 *   npm run eval:analysis                  uses ANALYSIS_MODEL (default claude-haiku-5-5)
 *   npm run eval:analysis -- claude-sonnet-5-5
 *
 * Writes the full per-issue results to ml/eval/results/<model>-<timestamp>.json.
 */
const fs = require('fs');
const path = require('path');
const Anthropic = require('@anthropic-ai/sdk').default;
const { analyzeIssueNow, costOf, PROMPT_VERSION } = require('../services/llm/issueAnalysis');

const EVAL_DIR = path.resolve(__dirname, '../../../ml/eval');
const CONCURRENCY = 4;

const pct = (part, whole) => (whole ? `${((part / whole) * 100).toFixed(0)}%` : 'n/a');

const runConcurrently = async (items, limit, worker) => {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const index = next;
        next += 1;
        results[index] = await worker(items[index]);
      }
    })
  );
  return results;
};

/** Agreement metrics between predictions and reference labels. Exported for testing. */
const score = (rows) => {
  const labeled = rows.filter((row) => row.reference && row.prediction);
  const diffs = labeled.map((row) => Math.abs(row.prediction.difficulty - row.reference.difficulty));
  const confusion = (field) => {
    let tp = 0;
    let fp = 0;
    let fn = 0;
    let agree = 0;
    for (const row of labeled) {
      const predicted = row.prediction[field];
      const actual = row.reference[field];
      if (predicted === actual) agree += 1;
      if (predicted && actual) tp += 1;
      if (predicted && !actual) fp += 1;
      if (!predicted && actual) fn += 1;
    }
    return { agree, tp, fp, fn };
  };

  return {
    labeled: labeled.length,
    difficultyExact: diffs.filter((diff) => diff === 0).length,
    difficultyWithin1: diffs.filter((diff) => diff <= 1).length,
    difficultyMeanAbsError: labeled.length ? diffs.reduce((a, b) => a + b, 0) / labeled.length : null,
    typeAgree: labeled.filter((row) => row.prediction.type === row.reference.type).length,
    beginnerFriendly: confusion('beginnerFriendly'),
    templated: confusion('templated'),
  };
};

const main = async () => {
  const { env } = require('../config/env');
  if (!env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set in backend/.env');

  const model = process.argv[2] || env.ANALYSIS_MODEL;
  const items = JSON.parse(fs.readFileSync(path.join(EVAL_DIR, 'issues.json'), 'utf8'));
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

  console.log(`Evaluating ${model} (${PROMPT_VERSION}) on ${items.length} issues...`);
  const started = Date.now();

  const rows = await runConcurrently(items, CONCURRENCY, async (item) => {
    try {
      const result = await analyzeIssueNow(client, item.issue, model);
      return {
        id: item.id,
        url: item.url,
        reference: item.reference,
        prediction: result.ok ? result.analysis : null,
        error: result.ok ? undefined : result.error,
        costUsd: costOf(result.usage, model),
      };
    } catch (error) {
      return { id: item.id, url: item.url, reference: item.reference, prediction: null, error: error.message, costUsd: 0 };
    }
  });

  const metrics = score(rows);
  const cost = rows.reduce((sum, row) => sum + row.costUsd, 0);
  const failures = rows.filter((row) => row.error);
  const n = metrics.labeled;

  console.log(`\nDone in ${((Date.now() - started) / 1000).toFixed(0)}s, cost $${cost.toFixed(4)} (direct calls; batches cost half)`);
  console.log(`Failures: ${failures.length}${failures.length ? ` (${failures.map((row) => row.error).join('; ')})` : ''}`);
  console.log(`\nAgainst ${n} reference labels:`);
  console.log(`  Difficulty exact      ${pct(metrics.difficultyExact, n)}`);
  console.log(`  Difficulty within ±1  ${pct(metrics.difficultyWithin1, n)}`);
  console.log(`  Difficulty mean error ${metrics.difficultyMeanAbsError?.toFixed(2) ?? 'n/a'}`);
  console.log(`  Type agreement        ${pct(metrics.typeAgree, n)}`);
  console.log(`  Beginner-friendly     ${pct(metrics.beginnerFriendly.agree, n)} agreement`);
  const t = metrics.templated;
  console.log(`  Templated             ${pct(t.agree, n)} agreement (caught ${t.tp}/${t.tp + t.fn}, false alarms ${t.fp})`);

  const disagreements = rows.filter(
    (row) => row.reference && row.prediction && Math.abs(row.prediction.difficulty - row.reference.difficulty) >= 2
  );
  if (disagreements.length) {
    console.log('\nBiggest difficulty disagreements (reference vs model):');
    for (const row of disagreements) {
      console.log(`  ${row.reference.difficulty} vs ${row.prediction.difficulty}  ${row.url}`);
    }
  }

  const outDir = path.join(EVAL_DIR, 'results');
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `${model}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(outFile, `${JSON.stringify({ model, promptVersion: PROMPT_VERSION, metrics, costUsd: cost, rows }, null, 2)}\n`);
  console.log(`\nFull results: ${path.relative(process.cwd(), outFile)}`);
};

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}

module.exports = { score };
