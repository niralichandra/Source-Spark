/**
 * Helpers for fetching many repositories from GitHub's GraphQL API efficiently.
 *
 * GitHub cancels GraphQL requests that take longer than ~10 seconds, and server time grows with the
 * number of repositories in a query. So we use small batches, run a few in parallel, and when a batch
 * still fails we split it in half and retry, so one slow repository can't sink its neighbours.
 */

const chunk = (items, size) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));

/** Runs `worker` over `items` with at most `limit` running at the same time. */
const runConcurrently = async (items, limit, worker) => {
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      await worker(items[index], index);
    }
  });
  await Promise.all(runners);
};

/**
 * Fetches a batch; on failure splits it in half recursively down to single items.
 * @returns {Promise<Array<{ batch: any[], data: any }>>} successful sub-batches
 */
const fetchWithSplit = async (batch, fetchBatch, onItemFailure) => {
  try {
    return [{ batch, data: await fetchBatch(batch) }];
  } catch (error) {
    if (batch.length === 1) {
      onItemFailure(batch[0], error);
      return [];
    }
    const middle = Math.ceil(batch.length / 2);
    const first = await fetchWithSplit(batch.slice(0, middle), fetchBatch, onItemFailure);
    const second = await fetchWithSplit(batch.slice(middle), fetchBatch, onItemFailure);
    return [...first, ...second];
  }
};

/**
 * Splits items into batches, fetches them concurrently (splitting failed batches), and calls
 * `onBatch(batch, data)` for each successful sub-batch. Logs progress periodically.
 */
const fetchInBatches = async ({ items, batchSize, concurrency, fetchBatch, onBatch, onItemFailure, logger, label }) => {
  const batches = chunk(items, batchSize);
  let done = 0;
  let lastLogged = 0;

  await runConcurrently(batches, concurrency, async (batch) => {
    const results = await fetchWithSplit(batch, fetchBatch, onItemFailure);
    for (const result of results) {
      await onBatch(result.batch, result.data);
    }
    done += batch.length;
    if (done - lastLogged >= 50 || done === items.length) {
      lastLogged = done;
      logger.info(`[${label}] ${done}/${items.length}`);
    }
  });
};

module.exports = { chunk, runConcurrently, fetchWithSplit, fetchInBatches };
