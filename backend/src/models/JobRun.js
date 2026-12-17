const mongoose = require('mongoose');

// One document per background job execution: scheduling ("when did this last succeed?") and observability.
const jobRunSchema = new mongoose.Schema({
  name: { type: String, required: true },
  status: { type: String, enum: ['running', 'success', 'failed'], required: true },
  startedAt: { type: Date, required: true },
  finishedAt: Date,
  durationMs: Number,
  stats: mongoose.Schema.Types.Mixed,
  error: String,
});

jobRunSchema.index({ name: 1, status: 1, startedAt: -1 });
// Keep 90 days of history.
jobRunSchema.index({ startedAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

module.exports = mongoose.model('JobRun', jobRunSchema);
