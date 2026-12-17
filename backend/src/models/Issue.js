const mongoose = require('mongoose');

const AVAILABILITY = ['open', 'claimed', 'in_progress', 'stale'];
const ISSUE_TYPES = ['bug', 'feature', 'docs', 'test', 'refactor', 'chore', 'question'];
const EFFORTS = ['hours', 'day', 'days', 'week+'];

// AI analysis of the issue (Phase 3). Stored with the model, prompt version and content hash it was
// produced from, so results can be compared, re-run after prompt changes, and skipped when unchanged.
const analysisSchema = new mongoose.Schema(
  {
    difficulty: { type: Number, min: 1, max: 5 },
    type: { type: String, enum: ISSUE_TYPES },
    skills: [String],
    effort: { type: String, enum: EFFORTS },
    summary: String,
    beginnerFriendly: Boolean,
    actionable: Boolean,
    templated: Boolean,
    confidence: { type: String, enum: ['low', 'medium', 'high'] },
    model: String,
    promptVersion: String,
    contentHash: String,
    analyzedAt: Date,
  },
  { _id: false }
);

const issueSchema = new mongoose.Schema({
  githubId: { type: Number, required: true, unique: true },
  project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
  // Denormalized from the project so issue lists can be filtered and shown without joins.
  repo: {
    fullName: String,
    url: String,
    stars: Number,
    language: [String],
    issueFarm: Boolean, // the repository mass-produces templated issues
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
  contentHash: String, // changes when title, body or labels change: triggers re-analysis
  analysis: analysisSchema,
  githubCreatedAt: Date,
  lastActivityAt: Date,
  closedAt: Date,
  syncedAt: Date,
});

issueSchema.index({ state: 1, availability: 1, lastActivityAt: -1 });
issueSchema.index({ project: 1, state: 1 });
issueSchema.index({ 'repo.language': 1 });
issueSchema.index({ categories: 1 });
issueSchema.index({ 'analysis.difficulty': 1 });

issueSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

const Issue = mongoose.model('Issue', issueSchema);

module.exports = Issue;
module.exports.AVAILABILITY = AVAILABILITY;
module.exports.ISSUE_TYPES = ISSUE_TYPES;
module.exports.EFFORTS = EFFORTS;
