import { describe, expect, it } from 'vitest';
import request from 'supertest';
import createApp from '../src/app.js';
import { useTestDatabase } from './helpers/db.js';

useTestDatabase();
const app = createApp();

const credentials = { name: 'Ada Lovelace', email: 'Ada@Example.com', password: 'correct-horse' };
const register = (agent = request(app), body = credentials) => agent.post('/api/auth/register').send(body);

const sessionCookie = (res) => (res.headers['set-cookie'] || []).find((cookie) => cookie.startsWith('ss_session='));

describe('POST /api/auth/register', () => {
  it('creates a user, starts a session in an httpOnly cookie, and never exposes a token or password', async () => {
    const res = await register();

    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ name: 'Ada Lovelace', email: 'ada@example.com', onboarded: false });
    expect(res.body.token).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain('correct-horse');

    const cookie = sessionCookie(res);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });

  it('rejects a duplicate email with 409', async () => {
    await register();
    const res = await register(request(app), { ...credentials, email: 'ada@example.com' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('conflict');
  });

  it('rejects short passwords and invalid emails with a readable message', async () => {
    const shortPassword = await register(request(app), { ...credentials, password: 'short' });
    expect(shortPassword.status).toBe(400);
    expect(shortPassword.body.error.message).toMatch(/at least 8 characters/);

    const badEmail = await register(request(app), { ...credentials, email: 'not-an-email' });
    expect(badEmail.status).toBe(400);
    expect(badEmail.body.error.message).toMatch(/valid email/);
  });

  it('returns 400 for malformed JSON instead of crashing', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .set('Content-Type', 'application/json')
      .send('{"name": ');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('invalid_json');
  });
});

describe('POST /api/auth/login', () => {
  it('logs in with correct credentials (email is case-insensitive) and sets the session cookie', async () => {
    await register();
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ADA@example.com', password: credentials.password });

    expect(res.status).toBe(200);
    expect(sessionCookie(res)).toBeDefined();
  });

  it('returns the same 401 for a wrong password and an unknown email', async () => {
    await register();
    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: credentials.email, password: 'wrong-password' });
    const unknownEmail = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'whatever123' });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
  });

  it('rejects requests from a page on another site', async () => {
    await register();
    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'https://evil.example')
      .send({ email: credentials.email, password: credentials.password });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('forbidden_origin');
  });
});

describe('session', () => {
  it('requires a session for /me', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
  });

  it('rejects a forged session cookie', async () => {
    const res = await request(app).get('/api/auth/me').set('Cookie', 'ss_session=not-a-real-token');
    expect(res.status).toBe(401);
  });

  it('returns the current user for a valid session, and logout ends it', async () => {
    const agent = request.agent(app);
    await register(agent);

    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user).toMatchObject({ email: 'ada@example.com', hasPassword: true, githubLogin: null });
    expect(me.body.user.password).toBeUndefined();

    const logout = await agent.post('/api/auth/logout');
    expect(logout.status).toBe(204);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('reports which sign-in providers are available', async () => {
    const res = await request(app).get('/api/auth/providers');
    expect(res.body).toEqual({ github: true });
  });
});
