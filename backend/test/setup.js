// Runs before each test file, before the app (and its env validation) is imported.
// The real MONGO_URI is replaced per file by an in-memory database in helpers/db.js.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-that-is-definitely-longer-than-32-chars';
process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/placeholder';
process.env.CLIENT_ORIGINS = 'http://localhost:5173';
// Enables "Sign in with GitHub" in tests; GitHub itself is faked by stubbing fetch.
process.env.GITHUB_CLIENT_ID = 'test-client-id';
process.env.GITHUB_CLIENT_SECRET = 'test-client-secret';
// Admin access for tests (see test/polish.test.js).
process.env.ADMIN_EMAILS = 'admin@example.com';
