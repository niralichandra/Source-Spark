const mongoose = require('mongoose');

const ACTIVITY_LEVELS = ['Highest', 'High', 'Moderate', 'Low'];
const COMPETITION_LEVELS = ['Very High', 'High', 'Moderate', 'Low', 'Very Low'];
const SOURCES = ['sample', 'curated', 'discovered'];

const metricsSchema = new mongoose.Schema(
  {
    commitsLast90d: Number,
    mergedPRsLast90d: Number,
    medianFirstResponseHours: Number,
    newcomerPRMergeRate: Number,
    activityScore: Number,
    competitionScore: Number,
    healthScore: Number,
  },
  { _id: false }
);

// A project is a GitHub repository. Sample projects (from the seed script) have no githubId.
const projectSchema = new mongoose.Schema({
  githubId: { type: Number, unique: true, sparse: true },
  fullName: { type: String, trim: true },
  name: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  repoUrl: { type: String, required: true, unique: true },
  homepage: String,
  language: [String],
  techStack: [String],
  topics: [String],
  license: String,
  stars: { type: Number, default: 0 },
  forks: { type: Number, default: 0 },
  openIssueCount: { type: Number, default: 0 },
  newcomerIssueCount: { type: Number, default: 0 },
  hasContributingGuide: { type: Boolean, default: false },
  hasCodeOfConduct: { type: Boolean, default: false },
  metrics: metricsSchema,
  // Share of analyzed open issues the AI judged templated / mass-produced (Phase 3).
  templatedShare: Number,
  issueFarm: { type: Boolean, default: false },
  activityLevel: { type: String, enum: ACTIVITY_LEVELS, default: 'Moderate' },
  competitionLevel: { type: String, enum: COMPETITION_LEVELS, default: 'Moderate' },
  lastUpdated: { type: Date, default: Date.now }, // last push to the repository
  source: { type: String, enum: SOURCES, default: 'sample' },
  lastDiscoveredAt: Date,
  syncedAt: Date,
});

projectSchema.index({ stars: -1, lastUpdated: -1 });
projectSchema.index({ newcomerIssueCount: -1, stars: -1 });
projectSchema.index({ language: 1 });
projectSchema.index({ techStack: 1 });

projectSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

const Project = mongoose.model('Project', projectSchema);

module.exports = Project;
module.exports.ACTIVITY_LEVELS = ACTIVITY_LEVELS;
module.exports.COMPETITION_LEVELS = COMPETITION_LEVELS;
