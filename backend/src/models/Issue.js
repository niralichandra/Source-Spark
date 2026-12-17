const mongoose = require('mongoose');

const AVAILABILITY = ['open', 'claimed', 'in_progress', 'stale'];

const issueSchema = new mongoose.Schema({
  githubId: { type: Number, required: true, unique: true },
  project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
  // Denormalized from the project so issue lists can be filtered and shown without joins.
  repo: {
    fullName: String,
    url: String,
    stars: Number,
    language: [String],
  },
  number: { type: Number, required: true },
  url: { type: String, required: true },
  title: { type: String, required: true },
  bodyExcerpt: { type: String, default: '' },
  labels: [{ _id: false, name: String, color: String }],
  categories: [String],
  state: { type: String, enum: ['open', 'closed'], default: 'open' },
  assigneeCount: { type: Number, default: 0 },
  commentCount: { type: Number, default: 0 },
  reactionCount: { type: Number, default: 0 },
  linkedOpenPRs: { type: Number, default: 0 },
  claimDetected: { type: Boolean, default: false },
  availability: { type: String, enum: AVAILABILITY, default: 'open' },
  contentHash: String, // used later to skip re-analysis of unchanged issues
  githubCreatedAt: Date,
  lastActivityAt: Date,
  closedAt: Date,
  syncedAt: Date,
});

issueSchema.index({ state: 1, availability: 1, lastActivityAt: -1 });
issueSchema.index({ project: 1, state: 1 });
issueSchema.index({ 'repo.language': 1 });
issueSchema.index({ categories: 1 });

issueSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

const Issue = mongoose.model('Issue', issueSchema);

module.exports = Issue;
module.exports.AVAILABILITY = AVAILABILITY;
