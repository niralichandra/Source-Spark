const mongoose = require('mongoose');

// A Message Batch submitted for issue analysis. Batches can take up to 24 hours, so their state lives in
// the database: a worker restart picks up where it left off instead of losing (and paying for) the work.
const llmBatchSchema = new mongoose.Schema({
  batchId: { type: String, required: true, unique: true },
  purpose: { type: String, default: 'issue-analysis' },
  model: String,
  promptVersion: String,
  requestCount: Number,
  status: { type: String, enum: ['submitted', 'processed', 'failed'], default: 'submitted' },
  submittedAt: { type: Date, default: Date.now },
  processedAt: Date,
  stats: mongoose.Schema.Types.Mixed,
  error: String,
});

llmBatchSchema.index({ status: 1, submittedAt: 1 });

module.exports = mongoose.model('LlmBatch', llmBatchSchema);
