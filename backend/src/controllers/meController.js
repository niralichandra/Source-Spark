const { z } = require('zod');
const { env } = require('../config/env');
const User = require('../models/User');
const { EXPERIENCE_LEVELS, INTERESTS, GOALS } = require('../models/User');
const SavedItem = require('../models/SavedItem');
const { ITEM_TYPES } = require('../models/SavedItem');
const Interaction = require('../models/Interaction');
const Issue = require('../models/Issue');
const Project = require('../models/Project');
const { HttpError, badRequest, notFound } = require('../utils/httpError');
const { toPublicUser, refreshDetectedProfile } = require('./authController');

const REFRESH_COOLDOWN_MS = 10 * 60 * 1000;
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

const profileUpdateSchema = z
  .object({
    languages: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
    experience: z.enum(EXPERIENCE_LEVELS).optional(),
    interests: z.array(z.enum(INTERESTS)).max(INTERESTS.length).optional(),
    hoursPerWeek: z.number().int().min(1).max(40).nullable().optional(),
    goal: z.enum(GOALS).nullable().optional(),
  })
  .strict();

/** Saves profile preferences. Saving (even with no changes) also completes onboarding. */
const updateProfile = async (req, res) => {
  const updates = req.validated.body;
  const user = await User.findById(req.user._id).select('+password');

  for (const [key, value] of Object.entries(updates)) {
    user.profile[key] = key === 'languages' ? [...new Set(value)] : value ?? undefined;
  }
  if (Object.keys(updates).length > 0) user.profile.customized = true;
  user.onboardedAt = user.onboardedAt || new Date();
  await user.save();

  res.json({ user: toPublicUser(user) });
};

/** Re-reads public GitHub activity. Needs a linked GitHub account and the server's GitHub token. */
const refreshProfile = async (req, res) => {
  const user = await User.findById(req.user._id).select('+password');
  if (!user.githubLogin) throw badRequest('Connect your GitHub account first');
  if (!env.GITHUB_TOKEN) throw new HttpError(503, 'unavailable', 'GitHub sync is not configured on this server');

  const last = user.profile?.detected?.refreshedAt;
  if (last && Date.now() - new Date(last).getTime() < REFRESH_COOLDOWN_MS) {
    throw new HttpError(429, 'rate_limited', 'Your profile was refreshed recently. Try again in a few minutes.');
  }

  await refreshDetectedProfile(user);
  await user.save();
  res.json({ user: toPublicUser(user) });
};

// ---- Settings ------------------------------------------------------------------------------------

const settingsSchema = z.object({ publicProfile: z.boolean() }).strict();

const updateSettings = async (req, res) => {
  const { publicProfile } = req.validated.body;
  const user = await User.findById(req.user._id).select('+password');
  // The public URL is /u/<githubLogin>, so a public profile needs a connected GitHub account.
  if (publicProfile && !user.githubLogin) throw badRequest('Connect your GitHub account to get a public profile');
  user.publicProfile = publicProfile;
  await user.save();
  res.json({ user: toPublicUser(user) });
};

// ---- Contributor roadmap progress -----------------------------------------------------------------

const roadmapSchema = z
  .object({
    completed: z.array(z.string().regex(/^[a-z0-9-]{1,40}$/, 'Invalid module id')).max(100),
  })
  .strict();

/** Replaces the list of completed roadmap modules (the client sends the full list). */
const updateRoadmapProgress = async (req, res) => {
  const user = await User.findById(req.user._id).select('+password');
  user.roadmapProgress = [...new Set(req.validated.body.completed)];
  await user.save();
  res.json({ user: toPublicUser(user) });
};

// ---- Saved items ---------------------------------------------------------------------------------

const savedBodySchema = z.object({ itemType: z.enum(ITEM_TYPES), itemId: objectId });
const savedParamsSchema = z.object({ itemType: z.enum(ITEM_TYPES), itemId: objectId });

const MODELS = { issue: Issue, project: Project };

const saveItem = async (req, res) => {
  const { itemType, itemId } = req.validated.body;
  if (!(await MODELS[itemType].exists({ _id: itemId }))) throw notFound(`${itemType} not found`);

  await SavedItem.updateOne(
    { user: req.user._id, itemType, item: itemId },
    { $setOnInsert: { user: req.user._id, itemType, item: itemId } },
    { upsert: true }
  );
  await Interaction.create({ user: req.user._id, itemType, item: itemId, action: 'save' });
  res.status(201).json({ saved: true });
};

const unsaveItem = async (req, res) => {
  const { itemType, itemId } = req.validated.params;
  const result = await SavedItem.deleteOne({ user: req.user._id, itemType, item: itemId });
  if (result.deletedCount) {
    await Interaction.create({ user: req.user._id, itemType, item: itemId, action: 'unsave' });
  }
  res.status(204).end();
};

/** Saved item ids by type: lets lists show bookmark state without extra requests. */
const savedIds = async (req, res) => {
  const items = await SavedItem.find({ user: req.user._id }).select('itemType item').lean();
  const ids = { issue: [], project: [] };
  for (const entry of items) ids[entry.itemType].push(String(entry.item));
  res.json(ids);
};

/** Saved items with their current data, newest first. Items that no longer exist are dropped. */
const listSaved = async (req, res) => {
  const saved = await SavedItem.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(200).lean();
  const idsOf = (type) => saved.filter((entry) => entry.itemType === type).map((entry) => entry.item);

  const [issues, projects] = await Promise.all([
    Issue.find({ _id: { $in: idsOf('issue') } }).select('-bodyExcerpt -contentHash -project'),
    Project.find({ _id: { $in: idsOf('project') } }),
  ]);
  const byId = new Map([...issues, ...projects].map((doc) => [String(doc._id), doc]));

  const items = saved
    .map((entry) => ({ itemType: entry.itemType, savedAt: entry.createdAt, item: byId.get(String(entry.item)) }))
    .filter((entry) => entry.item);

  res.json({ items });
};

// ---- Interactions --------------------------------------------------------------------------------

const interactionSchema = z.object({
  itemType: z.enum(ITEM_TYPES),
  itemId: objectId,
  action: z.enum(['open', 'dismiss', 'start']), // save/unsave are recorded by the saved-items endpoints
  context: z.string().trim().max(40).optional(),
});

const recordInteraction = async (req, res) => {
  const { itemType, itemId, action, context } = req.validated.body;
  await Interaction.create({ user: req.user._id, itemType, item: itemId, action, context });
  res.status(202).json({ recorded: true });
};

module.exports = {
  updateProfile,
  refreshProfile,
  updateRoadmapProgress,
  roadmapSchema,
  updateSettings,
  settingsSchema,
  saveItem,
  unsaveItem,
  savedIds,
  listSaved,
  recordInteraction,
  profileUpdateSchema,
  savedBodySchema,
  savedParamsSchema,
  interactionSchema,
};
