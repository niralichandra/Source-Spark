import { describe, expect, it } from 'vitest';
import request from 'supertest';
import createApp from '../src/app.js';
import { loadEnv } from '../src/config/env.js';

const app = createApp();

describe('app', () => {
  it('responds to the health check', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('returns JSON 404 for unknown routes', async () => {
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('not_found');
  });

  it('sets security headers and hides the framework', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('only allows configured CORS origins', async () => {
    const allowed = await request(app).get('/api/health').set('Origin', 'http://localhost:5173');
    const blocked = await request(app).get('/api/health').set('Origin', 'https://evil.example');

    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('environment validation', () => {
  const valid = { MONGO_URI: 'mongodb://localhost/x', JWT_SECRET: 'x'.repeat(32) };

  it('accepts a valid configuration and applies defaults', () => {
    const env = loadEnv(valid);
    expect(env.PORT).toBe(5000);
    expect(env.CLIENT_ORIGINS).toEqual(['http://localhost:5173']);
  });

  it('refuses to start without a JWT secret or with a weak one', () => {
    expect(() => loadEnv({ MONGO_URI: valid.MONGO_URI })).toThrow(/JWT_SECRET/);
    expect(() => loadEnv({ ...valid, JWT_SECRET: 'short' })).toThrow(/at least 32/);
  });

  it('treats a blank GITHUB_TOKEN as not set and parses boolean flags', () => {
    const env = loadEnv({ ...valid, GITHUB_TOKEN: '', RUN_WORKER_IN_API: 'true' });
    expect(env.GITHUB_TOKEN).toBeUndefined();
    expect(env.RUN_WORKER_IN_API).toBe(true);
    expect(() => loadEnv({ ...valid, RUN_WORKER_IN_API: 'yes' })).toThrow(/RUN_WORKER_IN_API/);
  });

  it('parses a comma-separated origin list', () => {
    const env = loadEnv({ ...valid, CLIENT_ORIGINS: 'https://a.dev, https://b.dev' });
    expect(env.CLIENT_ORIGINS).toEqual(['https://a.dev', 'https://b.dev']);
  });
});
