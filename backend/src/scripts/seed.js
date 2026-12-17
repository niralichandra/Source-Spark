/**
 * Loads sample data for local development:
 *   - loads the sample projects, unless live GitHub data has already been synced
 *   - creates (or resets) the demo account used by the "Use demo account" button
 *
 * Refuses to run against a production environment unless --force is passed.
 */
const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const Project = require('../models/Project');
const User = require('../models/User');
const projects = require('./data/projects');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const DEMO_USER = {
  name: 'Demo Contributor',
  email: 'demo@sourcespark.dev',
  password: 'password123',
};

const run = async () => {
  const { MONGO_URI, NODE_ENV } = process.env;

  if (!MONGO_URI) {
    throw new Error('MONGO_URI is not set. Copy backend/.env.example to backend/.env first.');
  }
  if (NODE_ENV === 'production' && !process.argv.includes('--force')) {
    throw new Error('Refusing to seed (and delete existing projects) with NODE_ENV=production. Pass --force to override.');
  }

  await mongoose.connect(MONGO_URI);

  // Synced GitHub data (projects with a githubId) is never touched by the seed.
  const synced = await Project.countDocuments({ githubId: { $exists: true } });
  if (synced > 0) {
    console.log(`Skipping sample projects: ${synced} projects are already synced from GitHub`);
  } else {
    await Project.deleteMany({ githubId: { $exists: false } });
    await Project.insertMany(projects.map((project) => ({ ...project, source: 'sample' })));
    console.log(`Seeded ${projects.length} sample projects (run "npm run sync" to load live GitHub data)`);
  }

  const password = await bcrypt.hash(DEMO_USER.password, 12);
  await User.findOneAndUpdate(
    { email: DEMO_USER.email },
    {
      name: DEMO_USER.name,
      email: DEMO_USER.email,
      password,
      avatar: `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(DEMO_USER.name)}`,
    },
    { upsert: true, setDefaultsOnInsert: true }
  );
  console.log(`Demo account ready: ${DEMO_USER.email} / ${DEMO_USER.password}`);
};

run()
  .then(() => mongoose.disconnect())
  .catch(async (error) => {
    console.error('Seed failed:', error.message);
    await mongoose.disconnect();
    process.exit(1);
  });
