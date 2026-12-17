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
