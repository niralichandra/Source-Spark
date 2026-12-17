const mongoose = require('mongoose');

const start = async () => {
  // Loaded inside start() so a configuration error is reported cleanly instead of as a stack trace.
  const { env } = require('./config/env');
  const createApp = require('./app');

  await mongoose.connect(env.MONGO_URI);
  const server = createApp().listen(env.PORT, () => {
    console.log(`API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  });

  const shutdown = (signal) => {
    console.log(`${signal} received, shutting down`);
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
