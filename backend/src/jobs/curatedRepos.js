// Hand-picked repositories that are always tracked, with a friendlier display name and curated stack tags.
// Derived from the sample dataset so there is a single list to maintain.
const sampleProjects = require('../scripts/data/projects');

const curatedRepos = sampleProjects.map((project) => ({
  fullName: new URL(project.repoUrl).pathname.replace(/^\/|\/$/g, ''),
  displayName: project.name,
  techStack: project.techStack,
}));

module.exports = curatedRepos;
