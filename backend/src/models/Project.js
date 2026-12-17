const mongoose = require('mongoose');

const ACTIVITY_LEVELS = ['Highest', 'High', 'Moderate', 'Low'];
const COMPETITION_LEVELS = ['Very High', 'High', 'Moderate', 'Low', 'Very Low'];

const projectSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
  },
  description: {
    type: String,
    required: true,
  },
  repoUrl: {
    type: String,
    required: true,
    unique: true,
  },
  language: [String],
  techStack: [String],
  stars: {
    type: Number,
    default: 0,
  },
  forks: {
    type: Number,
    default: 0,
  },
  activityLevel: {
    type: String,
    enum: ACTIVITY_LEVELS,
    default: 'Moderate',
  },
  competitionLevel: {
    type: String,
    enum: COMPETITION_LEVELS,
    default: 'Moderate',
  },
  topics: [String],
  lastUpdated: {
    type: Date,
    default: Date.now,
  },
});

projectSchema.index({ stars: -1, lastUpdated: -1 });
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
