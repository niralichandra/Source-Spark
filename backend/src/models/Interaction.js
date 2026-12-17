const mongoose = require('mongoose');

const ACTIONS = ['open', 'save', 'unsave', 'dismiss', 'start'];

// Append-only log of what users do with issues and projects.
// This is the feedback signal for recommendations (Phase 4) and the difficulty model (Phase 6).
const interactionSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  itemType: { type: String, enum: ['issue', 'project'], required: true },
  item: { type: mongoose.Schema.Types.ObjectId, required: true },
  action: { type: String, enum: ACTIONS, required: true },
  context: { type: String, maxlength: 40 }, // where it happened, e.g. "issues-page", "dashboard"
  at: { type: Date, default: Date.now },
});

interactionSchema.index({ user: 1, at: -1 });
interactionSchema.index({ item: 1, action: 1 });

module.exports = mongoose.model('Interaction', interactionSchema);
module.exports.ACTIONS = ACTIONS;
