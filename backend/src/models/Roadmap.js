const mongoose = require('mongoose');

const stepSchema = new mongoose.Schema(
  {
    key: { type: String, required: true }, // stable within the roadmap, e.g. "first:issue:0-0"
    kind: { type: String, enum: ['learn', 'issue', 'program'], required: true },
    resourceId: String, // learn steps: catalog id, shared with user.roadmapProgress
    programId: String,
    issue: { type: mongoose.Schema.Types.ObjectId, ref: 'Issue' },
    title: String,
    url: String,
    source: String,
    why: String,
    slot: mongoose.Schema.Types.Mixed, // the criteria an issue step was chosen with (used for replacements)
    snapshot: mongoose.Schema.Types.Mixed, // issue details at the time it was added
    // Issue and program steps track their own status; learn steps use user.roadmapProgress.
    status: { type: String, enum: ['todo', 'done', 'skipped'], default: 'todo' },
    completedAt: Date,
    completedBy: { type: String, enum: ['user', 'auto'] },
    pullRequestUrl: String, // set when a merged PR by the user closed the issue
  },
  { _id: false }
);

const roadmapSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    goal: { type: String, required: true },
    language: String,
    title: String,
    intro: String,
    stages: [
      {
        _id: false,
        key: String,
        title: String,
        description: String,
        steps: [stepSchema],
      },
    ],
    homeProject: { id: String, fullName: String, name: String },
    warnings: [String],
    generatedBy: { type: String, enum: ['template', 'ai'], default: 'template' },
    model: String,
    active: { type: Boolean, default: true },
    checkedAt: Date, // last automatic progress check against GitHub
  },
  { timestamps: true }
);

roadmapSchema.index({ user: 1, active: 1 });
roadmapSchema.index({ active: 1, checkedAt: 1 });

module.exports = mongoose.model('Roadmap', roadmapSchema);
