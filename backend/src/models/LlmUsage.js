const mongoose = require('mongoose');

// Actual LLM spend per UTC day and model, recorded from API usage. Enforces the daily budget.
const llmUsageSchema = new mongoose.Schema({
  day: { type: String, required: true }, // YYYY-MM-DD (UTC)
  model: { type: String, required: true },
  requests: { type: Number, default: 0 },
  inputTokens: { type: Number, default: 0 },
  outputTokens: { type: Number, default: 0 },
  costUsd: { type: Number, default: 0 },
});

llmUsageSchema.index({ day: 1, model: 1 }, { unique: true });

const utcDay = (date = new Date()) => date.toISOString().slice(0, 10);

/** Adds usage to today's (or the given day's) totals. */
const recordUsage = (model, { requests = 0, inputTokens = 0, outputTokens = 0, costUsd = 0 }, now = new Date()) =>
  LlmUsage.updateOne(
    { day: utcDay(now), model },
    { $inc: { requests, inputTokens, outputTokens, costUsd } },
    { upsert: true }
  );

const spentToday = async (now = new Date()) => {
  const [row] = await LlmUsage.aggregate([
    { $match: { day: utcDay(now) } },
    { $group: { _id: null, cost: { $sum: '$costUsd' } } },
  ]);
  return row?.cost ?? 0;
};

const LlmUsage = mongoose.model('LlmUsage', llmUsageSchema);

module.exports = LlmUsage;
module.exports.recordUsage = recordUsage;
module.exports.spentToday = spentToday;
module.exports.utcDay = utcDay;
