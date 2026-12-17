const { z } = require('zod');
const Issue = require('../models/Issue');
const Project = require('../models/Project');
const { AVAILABILITY } = require('../models/Issue');
const { ISSUE_CATEGORIES } = require('../services/scoring/issueAvailability');
const escapeRegex = require('../utils/escapeRegex');
const { notFound } = require('../utils/httpError');

const MAX_LIMIT = 50;

const emptyToUndefined = (value) => (value === '' ? undefined : value);

const listParam = (itemSchema) =>
  z.preprocess(
    (value) => {
      if (value === undefined || value === '') return undefined;
      const parts = Array.isArray(value) ? value : String(value).split(',');
      return parts.map((item) => String(item).trim()).filter(Boolean);
    },
    z.array(itemSchema).max(20).optional()
  );

const listQuerySchema = z.object({
  search: z.preprocess(emptyToUndefined, z.string().trim().max(100, 'Search is too long').optional()),
  language: listParam(z.string().max(50)),
  category: listParam(z.enum(ISSUE_CATEGORIES)),
  // Defaults to issues that are actually available; pass availability=all to see everything.
  availability: z.preprocess(
    emptyToUndefined,
    z.enum([...AVAILABILITY, 'all']).default('open')
  ),
  repo: z.preprocess(emptyToUndefined, z.string().trim().max(140).optional()),
  // AI-assessed difficulty (1-5). Only analyzed issues match when this is set.
  difficulty: listParam(z.coerce.number().int().min(1).max(5)),
  // Hide issues the AI judged templated, and repositories that mass-produce them (default on).
  hideTemplated: z.preprocess(emptyToUndefined, z.enum(['true', 'false']).default('true')).transform((value) => value === 'true'),
  sort: z.preprocess(
    emptyToUndefined,
    z.enum(['updated', 'newest', 'least_discussed', 'stars', 'easiest']).default('updated')
  ),
  // Keep at most N issues per repository, so a few repos that mass-produce issues can't flood the list.
  maxPerRepo: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(20).optional()),
  page: z.coerce.number().int().min(1, 'page must be 1 or greater').max(10000).default(1),
  limit: z.coerce
    .number()
    .int()
    .min(1, 'limit must be 1 or greater')
    .default(20)
    .transform((value) => Math.min(value, MAX_LIMIT)),
});

const SORTS = {
  updated: { lastActivityAt: -1 },
  newest: { githubCreatedAt: -1 },
  least_discussed: { commentCount: 1, lastActivityAt: -1 },
  stars: { 'repo.stars': -1, lastActivityAt: -1 },
  easiest: { 'analysis.difficulty': 1, lastActivityAt: -1 },
};

const buildFilter = ({ search, language, category, availability, repo, difficulty, hideTemplated, sort }) => {
  const filter = { state: 'open' };

  if (availability !== 'all') filter.availability = availability;
  if (language?.length) filter['repo.language'] = { $in: language };
  if (category?.length) filter.categories = { $in: category };
  if (difficulty?.length) filter['analysis.difficulty'] = { $in: difficulty };
  // Sorting by difficulty only makes sense for analyzed issues (MongoDB would put missing values first).
  if (sort === 'easiest' && !filter['analysis.difficulty']) filter['analysis.difficulty'] = { $exists: true };
  if (repo) {
    filter['repo.fullName'] = new RegExp(`^${escapeRegex(repo)}$`, 'i');
  } else if (hideTemplated) {
    // Not applied when looking at one repository on purpose.
    filter['analysis.templated'] = { $ne: true };
    filter['repo.issueFarm'] = { $ne: true };
  }

  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ title: pattern }, { 'repo.fullName': pattern }, { 'labels.name': pattern }];
  }

  return filter;
};

const LIST_FIELDS = '-bodyExcerpt -contentHash -project';
const EXCLUDED_FIELDS = { bodyExcerpt: 0, contentHash: 0, project: 0, __v: 0 };

/** Sorted, paginated issues with at most `maxPerRepo` per repository (the best-ranked ones). */
const findDiverse = async (filter, sort, maxPerRepo, skip, limit) => {
  const [result] = await Issue.aggregate([
    { $match: filter },
    { $sort: sort },
    { $group: { _id: '$project', issues: { $push: '$$ROOT' } } },
    { $project: { issues: { $slice: ['$issues', maxPerRepo] } } },
    { $unwind: '$issues' },
    { $replaceRoot: { newRoot: '$issues' } },
    { $sort: { ...sort, _id: 1 } },
    {
      $facet: {
        items: [{ $skip: skip }, { $limit: limit }, { $project: EXCLUDED_FIELDS }],
        total: [{ $count: 'count' }],
      },
    },
  ]).option({ allowDiskUse: true });

  return { issues: result.items, total: result.total[0]?.count ?? 0 };
};

const listIssues = async (req, res) => {
  const query = req.validated.query;
  const filter = buildFilter(query);
  const sort = SORTS[query.sort];
  const skip = (query.page - 1) * query.limit;

  // The cap makes no sense when looking at a single repository.
  const { issues, total } =
    query.maxPerRepo && !query.repo
      ? await findDiverse(filter, sort, query.maxPerRepo, skip, query.limit)
      : await Promise.all([
          Issue.find(filter).sort(sort).skip(skip).limit(query.limit).select(LIST_FIELDS),
          Issue.countDocuments(filter),
        ]).then(([items, count]) => ({ issues: items, total: count }));

  res.json({
    issues,
    pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
  });
};

// Filter values with counts, over open issues.
const getIssueMeta = async (req, res) => {
  const countBy = (field, match = {}) =>
    Issue.aggregate([
      { $match: { state: 'open', ...match } },
      { $unwind: `$${field}` },
      { $group: { _id: `$${field}`, count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
      { $project: { _id: 0, value: '$_id', count: 1 } },
    ]);

  const visible = { availability: 'open', 'analysis.templated': { $ne: true }, 'repo.issueFarm': { $ne: true } };

  const [languages, categories, availability, difficulty, analyzed] = await Promise.all([
    countBy('repo.language', visible),
    countBy('categories', visible),
    Issue.aggregate([
      { $match: { state: 'open' } },
      { $group: { _id: '$availability', count: { $sum: 1 } } },
      { $project: { _id: 0, value: '$_id', count: 1 } },
    ]),
    Issue.aggregate([
      { $match: { state: 'open', ...visible, 'analysis.difficulty': { $exists: true } } },
      { $group: { _id: '$analysis.difficulty', count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, value: '$_id', count: 1 } },
    ]),
    Issue.countDocuments({ state: 'open', 'analysis.difficulty': { $exists: true } }),
  ]);

  res.json({ languages, categories, availability, difficulty, analyzed, categoryOptions: ISSUE_CATEGORIES });
};

const idParamsSchema = z.object({ id: z.string() });

const PROJECT_DETAIL_FIELDS =
  'name fullName description repoUrl homepage language techStack license stars forks newcomerIssueCount ' +
  'hasContributingGuide hasCodeOfConduct metrics activityLevel competitionLevel lastUpdated issueFarm';

const getIssue = async (req, res) => {
  const { id } = req.validated.params;
  if (!/^[a-f\d]{24}$/i.test(id)) throw notFound('Issue not found');

  const issue = await Issue.findById(id).select('-contentHash');
  if (!issue) throw notFound('Issue not found');

  // Context for the detail page: the project's health signals, and other open issues from the same repository.
  const [project, related] = await Promise.all([
    Project.findById(issue.project).select(PROJECT_DETAIL_FIELDS),
    Issue.find({
      project: issue.project,
      _id: { $ne: issue._id },
      state: 'open',
      availability: 'open',
      'analysis.templated': { $ne: true },
    })
      .sort({ 'analysis.difficulty': 1, lastActivityAt: -1 })
      .limit(4)
      .select(LIST_FIELDS),
  ]);

  res.json({ issue, project, related });
};

module.exports = { listIssues, getIssueMeta, getIssue, listQuerySchema, idParamsSchema };
