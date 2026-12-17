const mongoose = require('mongoose');

const ITEM_TYPES = ['issue', 'project'];

// A bookmark. One document per (user, item).
const savedItemSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    itemType: { type: String, enum: ITEM_TYPES, required: true },
    item: { type: mongoose.Schema.Types.ObjectId, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

savedItemSchema.index({ user: 1, itemType: 1, item: 1 }, { unique: true });
savedItemSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model('SavedItem', savedItemSchema);
module.exports.ITEM_TYPES = ITEM_TYPES;
