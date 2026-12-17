const path = require('path');
const dotenv = require('dotenv');
const { z } = require('zod');

// Tests provide their own environment and must never pick up real credentials from .env.
if (!process.env.VITEST) {
  dotenv.config({ path: path.resolve(__dirname, '../../.env') });
}

const csvList = z
  .string()
  .transform((value) => value.split(',').map((item) => item.trim()).filter(Boolean));

const booleanFlag = z.enum(['true', 'false']).transform((value) => value === 'true');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGO_URI: z
    .string({ error: 'MONGO_URI is required' })
    .regex(/^mongodb(\+srv)?:\/\//, 'MONGO_URI must start with mongodb:// or mongodb+srv://'),
  JWT_SECRET: z
    .string({ error: 'JWT_SECRET is required' })
    .min(32, 'JWT_SECRET must be at least 32 characters (generate one with: npm run secret)'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  CLIENT_ORIGINS: csvList.default(['http://localhost:5173']),

  // GitHub sync (Phase 1). The token is only required by the worker.
  GITHUB_TOKEN: z.preprocess((value) => (value === '' ? undefined : value), z.string().trim().min(1).optional()),
  RUN_WORKER_IN_API: booleanFlag.default(false),
  SYNC_REPOS_EVERY_HOURS: z.coerce.number().positive().default(24),
  SYNC_ISSUES_EVERY_HOURS: z.coerce.number().positive().default(4),
  DISCOVERY_PER_QUERY: z.coerce.number().int().min(1).max(100).default(20),
  DISCOVERY_MIN_STARS: z.coerce.number().int().min(0).default(100),
  ISSUE_SYNC_MAX_REPOS: z.coerce.number().int().min(1).default(300),
});

const loadEnv = (source = process.env) => {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}\nSee backend/.env.example.`);
  }
  return Object.freeze(result.data);
};

const env = loadEnv();

module.exports = { env, loadEnv };
