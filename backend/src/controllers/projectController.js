const { z } = require('zod');
const Project = require('../models/Project');
const { ACTIVITY_LEVELS, COMPETITION_LEVELS } = require('../models/Project');
const escapeRegex = require('../utils/escapeRegex');
const { notFound } = require('../utils/httpError');

const MAX_LIMIT = 50;

const emptyToUndefined = (value) => (value === '' ? undefined : value);

// Accepts ?language=Go,Rust as well as ?language=Go&language=Rust
const listParam = z.preprocess(
  (value) => {
    if (value === undefined || value === '') return undefined;
    const parts = Array.isArray(value) ? value : String(value).split(',');
    return parts.map((item) => String(item).trim()).filter(Boolean);
  },
  z.array(z.string().max(50)).max(20).optional()
);

const listQuerySchema = z.object({
  search: z.preprocess(emptyToUndefined, z.string().trim().max(100, 'Search is too long').optional()),
  language: listParam,
  techStack: listParam,
  activityLevel: z.preprocess(emptyToUndefined, z.enum(ACTIVITY_LEVELS).optional()),
  competitionLevel: z.preprocess(emptyToUndefined, z.enum(COMPETITION_LEVELS).optional()),
  sort: z.preprocess(emptyToUndefined, z.enum(['stars', 'updated', 'name', 'issues', 'activity']).default('stars')),
  page: z.coerce.number().int().min(1, 'page must be 1 or greater').max(10000).default(1),
  limit: z.coerce
    .number()
    .int()
    .min(1, 'limit must be 1 or greater')
    .default(12)
    .transform((value) => Math.min(value, MAX_LIMIT)),
});

const idParamsSchema = z.object({ id: z.string() });

const SORTS = {
  stars: { stars: -1, lastUpdated: -1 },
  updated: { lastUpdated: -1 },
  name: { name: 1 },
  issues: { newcomerIssueCount: -1, stars: -1 },
  activity: { 'metrics.activityScore': -1, stars: -1 },
};

const buildFilter = ({ search, language, techStack, activityLevel, competitionLevel }) => {
  const filter = {};

  if (language?.length) filter.language = { $in: language };
  if (techStack?.length) filter.techStack = { $in: techStack };
  if (activityLevel) filter.activityLevel = activityLevel;
  if (competitionLevel) filter.competitionLevel = competitionLevel;

  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i');
    filter.$or = [
      { name: pattern },
      { description: pattern },
      { topics: pattern },
      { techStack: pattern },
      { language: pattern },
    ];
  }

  return filter;
};

const listProjects = async (req, res) => {
  const query = req.validated.query;
  const filter = buildFilter(query);
  const skip = (query.page - 1) * query.limit;

  const [projects, total] = await Promise.all([
    Project.find(filter).sort(SORTS[query.sort]).skip(skip).limit(query.limit),
    Project.countDocuments(filter),
  ]);

  res.json({
    projects,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  });
};

// Values for the filter UI, derived from the data instead of hardcoded in the frontend.
const getProjectMeta = async (req, res) => {
  const countValues = (field) =>
    Project.aggregate([
      { $unwind: `$${field}` },
      { $group: { _id: `$${field}`, count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
      { $project: { _id: 0, value: '$_id', count: 1 } },
    ]);

  const [languages, techStacks] = await Promise.all([countValues('language'), countValues('techStack')]);

  res.json({
    languages,
    techStacks,
    activityLevels: ACTIVITY_LEVELS,
    competitionLevels: COMPETITION_LEVELS,
  });
};

const getProject = async (req, res) => {
  const { id } = req.validated.params;

  // A malformed ID can't match anything, so treat it as "not found" instead of a server error.
  if (!/^[a-f\d]{24}$/i.test(id)) {
    throw notFound('Project not found');
  }

  const project = await Project.findById(id);
  if (!project) {
    throw notFound('Project not found');
  }

  res.json({ project });
};

module.exports = { listProjects, getProjectMeta, getProject, listQuerySchema, idParamsSchema, MAX_LIMIT };
