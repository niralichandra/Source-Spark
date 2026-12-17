const mongoose = require('mongoose');

// Prevents the same job from running twice at once (e.g. two worker instances, or the API and a worker).
const jobLockSchema = new mongoose.Schema({
  _id: String, // job name
  lockedUntil: Date,
  owner: String,
});

module.exports = mongoose.model('JobLock', jobLockSchema);
