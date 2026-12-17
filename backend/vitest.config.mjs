import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['./test/setup.js'],
    // The first run downloads a MongoDB binary for mongodb-memory-server.
    hookTimeout: 120000,
    testTimeout: 20000,
    fileParallelism: false,
  },
});
