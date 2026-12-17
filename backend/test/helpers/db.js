import { afterAll, afterEach, beforeAll } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

// Gives each test file its own throwaway MongoDB instance.
export const useTestDatabase = ({ clearAfterEach = true } = {}) => {
  let server;

  beforeAll(async () => {
    server = await MongoMemoryServer.create();
    await mongoose.connect(server.getUri());
    await mongoose.connection.syncIndexes();
  });

  afterEach(async () => {
    if (!clearAfterEach) return;
    const collections = await mongoose.connection.db.collections();
    await Promise.all(collections.map((collection) => collection.deleteMany({})));
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await server?.stop();
  });
};
