const os = require('os');
const JobLock = require('../models/JobLock');
const JobRun = require('../models/JobRun');

const OWNER = `${os.hostname()}:${process.pid}`;

/** Takes the lock for `name` unless another process holds an unexpired one. */
const acquireLock = async (name, ttlMs) => {
  const now = new Date();
  try {
    const lock = await JobLock.findOneAndUpdate(
      { _id: name, $or: [{ lockedUntil: { $lt: now } }, { lockedUntil: null }] },
      { $set: { lockedUntil: new Date(now.getTime() + ttlMs), owner: OWNER } },
      { upsert: true, returnDocument: 'after' }
    );
    return Boolean(lock);
  } catch (error) {
    // The upsert collides with an existing (still locked) document: someone else holds the lock.
    if (error.code === 11000) return false;
    throw error;
  }
};

const releaseLock = (name) => JobLock.updateOne({ _id: name, owner: OWNER }, { $set: { lockedUntil: null } });

const renewLock = (name, ttlMs) =>
  JobLock.updateOne({ _id: name, owner: OWNER }, { $set: { lockedUntil: new Date(Date.now() + ttlMs) } });

/**
 * Runs `fn` under a lock and records the run in JobRun.
 * The lock is short-lived and renewed while the job runs, so a crashed worker only blocks the job
 * until its lock expires (minutes), not for the job's whole expected duration.
 * @returns {Promise<{ status: 'success'|'failed'|'skipped', stats?: object, error?: string }>}
 */
const runJob = async (name, fn, { lockTtlMs = 15 * 60 * 1000, logger = console } = {}) => {
  if (!(await acquireLock(name, lockTtlMs))) {
    logger.info(`[${name}] skipped: already running elsewhere`);
    return { status: 'skipped' };
  }

  const heartbeat = setInterval(() => {
    renewLock(name, lockTtlMs).catch((error) => logger.warn(`[${name}] could not renew lock: ${error.message}`));
  }, Math.max(1000, lockTtlMs / 3));

  const startedAt = new Date();
  const run = await JobRun.create({ name, status: 'running', startedAt });
  logger.info(`[${name}] started`);

  try {
    const stats = await fn();
    const durationMs = Date.now() - startedAt.getTime();
    await JobRun.updateOne({ _id: run._id }, { status: 'success', finishedAt: new Date(), durationMs, stats });
    logger.info(`[${name}] finished in ${Math.round(durationMs / 1000)}s ${JSON.stringify(stats)}`);
    return { status: 'success', stats };
  } catch (error) {
    const durationMs = Date.now() - startedAt.getTime();
    await JobRun.updateOne({ _id: run._id }, { status: 'failed', finishedAt: new Date(), durationMs, error: error.message });
    logger.error(`[${name}] failed after ${Math.round(durationMs / 1000)}s: ${error.message}`);
    return { status: 'failed', error: error.message };
  } finally {
    clearInterval(heartbeat);
    await releaseLock(name);
  }
};

const lastSuccess = (name) => JobRun.findOne({ name, status: 'success' }).sort({ startedAt: -1 }).lean();

module.exports = { runJob, acquireLock, releaseLock, lastSuccess };
