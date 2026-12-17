/**
 * Small GitHub API client (REST + GraphQL) built on fetch.
 *
 * Handles what matters for background syncing:
 *  - primary rate limit: waits for the reset when the quota is used up (if the wait is reasonable)
 *  - secondary rate limits: honours Retry-After
 *  - the separate, much stricter search quota (30 requests/minute)
 *  - transient failures (5xx, network errors): retries with exponential backoff
 *  - partial GraphQL results (e.g. one repository in a batch was deleted)
 */

const API_URL = 'https://api.github.com';
const SEARCH_MIN_INTERVAL_MS = 2100; // stays under 30 search requests per minute

class GitHubError extends Error {
  constructor(message, { status, type } = {}) {
    super(message);
    this.name = 'GitHubError';
    this.status = status;
    this.type = type;
  }
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class GitHubClient {
  /**
   * @param {object} options
   * @param {string} options.token
   * @param {typeof fetch} [options.fetchImpl]
   * @param {(ms: number) => Promise<void>} [options.sleep]
   * @param {number} [options.maxRetries]
   * @param {number} [options.maxRateLimitWaitMs]  give up instead of waiting longer than this for a reset
   * @param {{ info: Function, warn: Function }} [options.logger]
   */
  constructor({
    token,
    fetchImpl = fetch,
    sleep = defaultSleep,
    maxRetries = 3,
    maxRateLimitWaitMs = 15 * 60 * 1000,
    logger = console,
  }) {
    if (!token) throw new Error('A GitHub token is required');
    this.token = token;
    this.fetch = fetchImpl;
    this.sleep = sleep;
    this.maxRetries = maxRetries;
    this.maxRateLimitWaitMs = maxRateLimitWaitMs;
    this.logger = logger;
    this.lastSearchAt = 0;
    this.stats = { requests: 0, retries: 0, rateLimitWaits: 0 };
  }

  headers(extra = {}) {
    return {
      Authorization: `Bearer ${this.token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'source-spark',
      ...extra,
    };
  }

  async throttleSearch() {
    const wait = this.lastSearchAt + SEARCH_MIN_INTERVAL_MS - Date.now();
    if (wait > 0) await this.sleep(wait);
    this.lastSearchAt = Date.now();
  }

  /** How long to wait before retrying a rate-limited response, or null if it isn't one. */
  rateLimitDelay(response) {
    const retryAfter = response.headers.get('retry-after');
    if (retryAfter) return Number(retryAfter) * 1000;

    if (response.headers.get('x-ratelimit-remaining') === '0') {
      const reset = Number(response.headers.get('x-ratelimit-reset')) * 1000;
      return Math.max(0, reset - Date.now()) + 1000;
    }
    return null;
  }

  async send(url, init) {
    for (let attempt = 0; ; attempt += 1) {
      let response;
      try {
        this.stats.requests += 1;
        response = await this.fetch(url, init);
      } catch (error) {
        if (attempt >= this.maxRetries) throw new GitHubError(`Network error: ${error.message}`, { type: 'network' });
        this.stats.retries += 1;
        await this.sleep(1000 * 2 ** attempt);
        continue;
      }

      if (response.status === 403 || response.status === 429) {
        const delay = this.rateLimitDelay(response);
        if (delay !== null) {
          if (delay > this.maxRateLimitWaitMs || attempt >= this.maxRetries) {
            throw new GitHubError(`Rate limited by GitHub (retry in ${Math.ceil(delay / 1000)}s)`, {
              status: response.status,
              type: 'rate_limited',
            });
          }
          this.stats.rateLimitWaits += 1;
          this.logger.warn(`[github] rate limited, waiting ${Math.ceil(delay / 1000)}s`);
          await this.sleep(delay);
          continue;
        }
      }

      if (response.status >= 500 && attempt < this.maxRetries) {
        this.stats.retries += 1;
        await this.sleep(1000 * 2 ** attempt);
        continue;
      }

      return response;
    }
  }

  async parseError(response) {
    let message = `${response.status} ${response.statusText}`;
    try {
      const body = await response.json();
      if (body.message) message = `${message}: ${body.message}`;
    } catch {
      // Body is not JSON; keep the status text.
    }
    return new GitHubError(message, { status: response.status });
  }

  /** REST GET. `path` is relative to https://api.github.com, e.g. '/search/repositories'. */
  async get(path, params = {}) {
    if (path.startsWith('/search/')) await this.throttleSearch();

    const url = new URL(API_URL + path);
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }

    const response = await this.send(url, { headers: this.headers() });
    if (!response.ok) throw await this.parseError(response);
    return response.json();
  }

  /**
   * GraphQL query. Resolves with { data, errors } so callers can use partial results;
   * rejects only when there is no data at all.
   */
  async graphql(query, variables = {}) {
    for (let attempt = 0; ; attempt += 1) {
      const response = await this.send(`${API_URL}/graphql`, {
        method: 'POST',
        headers: this.headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ query, variables }),
      });
      if (!response.ok) throw await this.parseError(response);

      const body = await response.json();
      const errors = body.errors || [];

      // GraphQL reports its own rate limit inside a 200 response.
      if (errors.some((error) => error.type === 'RATE_LIMITED') && attempt < this.maxRetries) {
        const delay = this.rateLimitDelay(response) ?? 60 * 1000;
        if (delay > this.maxRateLimitWaitMs) {
          throw new GitHubError('GraphQL rate limit exceeded', { type: 'rate_limited' });
        }
        this.stats.rateLimitWaits += 1;
        this.logger.warn(`[github] GraphQL rate limited, waiting ${Math.ceil(delay / 1000)}s`);
        await this.sleep(delay);
        continue;
      }

      if (!body.data) {
        throw new GitHubError(`GraphQL error: ${errors.map((error) => error.message).join('; ') || 'no data'}`, {
          type: errors[0]?.type,
        });
      }

      return { data: body.data, errors };
    }
  }
}

module.exports = { GitHubClient, GitHubError };
