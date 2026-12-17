import { describe, expect, it, vi } from 'vitest';
import { GitHubClient } from '../src/services/github/client.js';

const jsonResponse = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

const makeClient = (responses) => {
  const fetchImpl = vi.fn();
  responses.forEach((response) => fetchImpl.mockResolvedValueOnce(response));
  const sleep = vi.fn().mockResolvedValue();
  const logger = { info: vi.fn(), warn: vi.fn() };
  return { client: new GitHubClient({ token: 't', fetchImpl, sleep, logger }), fetchImpl, sleep };
};

describe('GitHubClient', () => {
  it('sends the token and returns JSON', async () => {
    const { client, fetchImpl } = makeClient([jsonResponse(200, { ok: 1 })]);

    await expect(client.get('/rate_limit')).resolves.toEqual({ ok: 1 });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe('https://api.github.com/rate_limit');
    expect(init.headers.Authorization).toBe('Bearer t');
  });

  it('waits for the reset when the rate limit is exhausted, then retries', async () => {
    const reset = Math.floor(Date.now() / 1000) + 30;
    const { client, fetchImpl, sleep } = makeClient([
      jsonResponse(403, { message: 'API rate limit exceeded' }, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) }),
      jsonResponse(200, { ok: 1 }),
    ]);

    await expect(client.get('/repos/a/b')).resolves.toEqual({ ok: 1 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(sleep.mock.calls[0][0]).toBeGreaterThan(25000);
    expect(client.stats.rateLimitWaits).toBe(1);
  });

  it('gives up instead of waiting too long for a reset', async () => {
    const reset = Math.floor(Date.now() / 1000) + 3600;
    const { client } = makeClient([
      jsonResponse(403, {}, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) }),
    ]);

    await expect(client.get('/repos/a/b')).rejects.toMatchObject({ type: 'rate_limited' });
  });

  it('honours Retry-After for secondary rate limits', async () => {
    const { client, sleep } = makeClient([
      jsonResponse(429, { message: 'secondary rate limit' }, { 'retry-after': '7' }),
      jsonResponse(200, { ok: 1 }),
    ]);

    await client.get('/repos/a/b');
    expect(sleep).toHaveBeenCalledWith(7000);
  });

  it('retries server errors with backoff', async () => {
    const { client, fetchImpl } = makeClient([jsonResponse(502, {}), jsonResponse(500, {}), jsonResponse(200, { ok: 1 })]);

    await expect(client.get('/x')).resolves.toEqual({ ok: 1 });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('throws a readable error for other failures', async () => {
    const { client } = makeClient([jsonResponse(404, { message: 'Not Found' })]);
    await expect(client.get('/repos/missing/repo')).rejects.toThrow('404');
  });

  it('returns partial GraphQL data together with errors', async () => {
    const { client } = makeClient([
      jsonResponse(200, { data: { r0: { name: 'a' }, r1: null }, errors: [{ type: 'NOT_FOUND', message: 'gone' }] }),
    ]);

    const result = await client.graphql('query { x }');
    expect(result.data.r0.name).toBe('a');
    expect(result.errors[0].type).toBe('NOT_FOUND');
  });

  it('throws when GraphQL returns no data', async () => {
    const { client } = makeClient([jsonResponse(200, { errors: [{ message: 'Bad query' }] })]);
    await expect(client.graphql('query { x }')).rejects.toThrow('Bad query');
  });

  it('spaces out search requests to respect the search quota', async () => {
    const { client, sleep } = makeClient([jsonResponse(200, { items: [] }), jsonResponse(200, { items: [] })]);

    await client.get('/search/repositories', { q: 'a' });
    await client.get('/search/repositories', { q: 'b' });
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(sleep.mock.calls[0][0]).toBeGreaterThan(1500);
  });
});
