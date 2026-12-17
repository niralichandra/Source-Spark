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

// Blank values (as in .env.example) count as "not set".
const optionalString = z.preprocess((value) => (value === '' ? undefined : value), z.string().trim().min(1).optional());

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
  GITHUB_TOKEN: optionalString,
  RUN_WORKER_IN_API: booleanFlag.default(false),
  SYNC_REPOS_EVERY_HOURS: z.coerce.number().positive().default(24),
  SYNC_ISSUES_EVERY_HOURS: z.coerce.number().positive().default(4),
  DISCOVERY_PER_QUERY: z.coerce.number().int().min(1).max(100).default(20),
  DISCOVERY_MIN_STARS: z.coerce.number().int().min(0).default(100),
  ISSUE_SYNC_MAX_REPOS: z.coerce.number().int().min(1).default(300),

  // "Sign in with GitHub" (Phase 2). Leave empty to disable GitHub login.
  GITHUB_CLIENT_ID: optionalString,
  GITHUB_CLIENT_SECRET: optionalString,
  // AI issue analysis (Phase 3). Leave ANTHROPIC_API_KEY empty to disable.
  ANTHROPIC_API_KEY: optionalString,
  ANALYSIS_MODEL: z.string().default('claude-haiku-5-5'),
  ANALYSIS_DAILY_BUDGET_USD: z.coerce.number().min(0).default(1),
  ANALYSIS_MAX_PER_BATCH: z.coerce.number().int().min(1).max(100000).default(5000),
  ANALYSIS_EVERY_MINUTES: z.coerce.number().positive().default(15),

  // How often roadmap issue steps are checked for the user's merged pull requests (needs GITHUB_TOKEN).
  ROADMAP_CHECK_EVERY_HOURS: z.coerce.number().positive().default(6),

  // Accounts that can see the admin status page: comma-separated emails and/or GitHub logins.
  ADMIN_EMAILS: csvList.default([]),
  ADMIN_GITHUB_LOGINS: csvList.default([]),

  // Public URL of the web app: OAuth redirects land here (defaults to the first CLIENT_ORIGINS entry).
  APP_URL: z.preprocess((value) => (value === '' ? undefined : value), z.url().optional()),
});

const loadEnv = (source = process.env) => {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}\nSee backend/.env.example.`);
  }
  const data = result.data;
  return Object.freeze({
    ...data,
    APP_URL: (data.APP_URL || data.CLIENT_ORIGINS[0]).replace(/\/$/, ''),
    GITHUB_OAUTH_ENABLED: Boolean(data.GITHUB_CLIENT_ID && data.GITHUB_CLIENT_SECRET),
  });
};

const env = loadEnv();

module.exports = { env, loadEnv };
