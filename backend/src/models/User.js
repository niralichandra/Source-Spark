const mongoose = require('mongoose');

const EXPERIENCE_LEVELS = ['beginner', 'intermediate', 'advanced'];
const INTERESTS = [
  'documentation',
  'bug-fixes',
  'features',
  'testing',
  'frontend',
  'backend',
  'devops',
  'data-ml',
  'mobile',
  'design',
];
const GOALS = ['first-pr', 'regular-contributor', 'mentorship-program', 'learn-language', 'portfolio'];

// What was derived from GitHub activity. Refreshed on sign-in; never edited by the user.
const detectedSchema = new mongoose.Schema(
  {
    languages: [{ _id: false, name: String, weight: Number }],
    topics: [String],
    techStack: [String],
    experience: { type: String, enum: EXPERIENCE_LEVELS },
    experienceReasons: [String],
    mergedExternalPRs: Number,
    contributedRepos: [{ _id: false, fullName: String, prs: Number, stars: Number, language: String }],
    publicRepos: Number,
    ownStars: Number,
    githubCreatedAt: Date,
    calendar: { start: String, counts: [Number], total: Number }, // public contribution calendar
    refreshedAt: Date,
  },
  { _id: false }
);

// What the user chose (pre-filled from `detected`, then editable).
const profileSchema = new mongoose.Schema(
  {
    languages: [String],
    experience: { type: String, enum: EXPERIENCE_LEVELS },
    interests: [{ type: String, enum: INTERESTS }],
    hoursPerWeek: { type: Number, min: 1, max: 40 },
    goal: { type: String, enum: GOALS },
    customized: { type: Boolean, default: false }, // user edited it; refreshes then only update `detected`
    detected: detectedSchema,
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // Absent for accounts created with GitHub sign-in.
    password: { type: String, select: false },
    avatar: String,
    githubId: { type: Number, unique: true, sparse: true },
    githubLogin: String,
    profile: { type: profileSchema, default: () => ({}) },
    onboardedAt: Date,
    // Completed contributor-roadmap modules (ids from the frontend's roadmap list).
    roadmapProgress: { type: [String], default: [] },
    // Opt-in public profile at /u/<githubLogin> (requires a connected GitHub account).
    publicProfile: { type: Boolean, default: false },
    lastLoginAt: Date,
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

userSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.password;
    delete ret.__v;
    return ret;
  },
});

const User = mongoose.model('User', userSchema);

module.exports = User;
module.exports.EXPERIENCE_LEVELS = EXPERIENCE_LEVELS;
module.exports.INTERESTS = INTERESTS;
module.exports.GOALS = GOALS;
