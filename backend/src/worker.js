/**
 * Background worker: keeps repositories and issues in sync with GitHub.
 *
 *   node src/worker.js                     run on a schedule (long-running process)
 *   node src/worker.js --once              run every job once, then exit
 *   node src/worker.js --once sync-issues  run specific jobs once, then exit
 */
const mongoose = require('mongoose');

const main = async () => {
  const { env } = require('./config/env');
  const { runNow, startScheduler } = require('./jobs');

  if (!env.GITHUB_TOKEN) {
    throw new Error('GITHUB_TOKEN is not set. Add a GitHub personal access token to backend/.env (see .env.example).');
  }

  await mongoose.connect(env.MONGO_URI);

  const args = process.argv.slice(2);
  if (args.includes('--once')) {
    const names = args.filter((arg) => !arg.startsWith('--'));
    const results = await runNow(env, names);
    await mongoose.disconnect();
    const failed = Object.values(results).some((result) => result.status === 'failed');
    process.exit(failed ? 1 : 0);
  }

  const stop = startScheduler(env);
  const shutdown = (signal) => {
    console.log(`${signal} received, stopping worker`);
    stop();
    mongoose.disconnect().finally(() => process.exit(0));
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
};

main().catch((error) => {
  console.error(error.message.startsWith('Invalid environment') ? error.message : error);
  process.exit(1);
});
