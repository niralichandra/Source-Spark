const Project = require('../models/Project');

// Public, real numbers for the landing page and dashboard (replaces hardcoded marketing figures).
const getStats = async (req, res) => {
  const [projects, languages, techStacks] = await Promise.all([
    Project.countDocuments(),
    Project.distinct('language'),
    Project.distinct('techStack'),
  ]);

  res.json({
    projects,
    languages: languages.length,
    techStacks: techStacks.length,
  });
};

module.exports = { getStats };
