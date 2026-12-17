const mongoose = require('mongoose');

const start = async () => {
  // Loaded inside start() so a configuration error is reported cleanly instead of as a stack trace.
  const { env } = require('./config/env');
  const createApp = require('./app');

  await mongoose.connect(env.MONGO_URI);
  const server = createApp().listen(env.PORT, () => {
    console.log(`API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  });

  // Single-process mode for hosts without background workers (e.g. free tiers).
  let stopScheduler = () => {};
  if (env.RUN_WORKER_IN_API) {
    if (env.GITHUB_TOKEN || env.ANTHROPIC_API_KEY) {
      stopScheduler = require('./jobs').startScheduler(env);
    } else {
      console.warn('RUN_WORKER_IN_API is true but neither GITHUB_TOKEN nor ANTHROPIC_API_KEY is set; background jobs are disabled');
    }
  }

  const shutdown = (signal) => {
    console.log(`${signal} received, shutting down`);
    stopScheduler();
    server.close(() => {
      mongoose.disconnect().finally(() => process.exit(0));
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
};

start().catch((error) => {
  console.error(error.message.startsWith('Invalid environment') ? error.message : error);
  process.exit(1);
});
