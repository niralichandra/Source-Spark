/**
 * GitHub has no "tech stack" field, so it is derived from repository topics.
 * Keys are GitHub topic names (lowercase); values are display names used in filters.
 */
const TOPIC_TO_STACK = {
  react: 'React',
  reactjs: 'React',
  'react-native': 'React Native',
  nextjs: 'Next.js',
  'next-js': 'Next.js',
  vue: 'Vue',
  vuejs: 'Vue',
  nuxt: 'Nuxt',
  nuxtjs: 'Nuxt',
  angular: 'Angular',
  svelte: 'Svelte',
  sveltekit: 'Svelte',
  astro: 'Astro',
  solidjs: 'Solid',
  nodejs: 'Node.js',
  node: 'Node.js',
  'node-js': 'Node.js',
  deno: 'Deno',
  bun: 'Bun',
  express: 'Express',
  expressjs: 'Express',
  nestjs: 'NestJS',
  fastify: 'Fastify',
  django: 'Django',
  flask: 'Flask',
  fastapi: 'FastAPI',
  rails: 'Rails',
  'ruby-on-rails': 'Rails',
  laravel: 'Laravel',
  spring: 'Spring',
  'spring-boot': 'Spring',
  dotnet: '.NET',
  aspnetcore: '.NET',
  flutter: 'Flutter',
  electron: 'Electron',
  tauri: 'Tauri',
  graphql: 'GraphQL',
  postgresql: 'Postgres',
  postgres: 'Postgres',
  mysql: 'MySQL',
  mongodb: 'MongoDB',
  redis: 'Redis',
  sqlite: 'SQLite',
  prisma: 'Prisma',
  docker: 'Docker',
  kubernetes: 'Kubernetes',
  k8s: 'Kubernetes',
  terraform: 'Terraform',
  aws: 'AWS',
  tailwindcss: 'Tailwind CSS',
  tailwind: 'Tailwind CSS',
  vite: 'Vite',
  webassembly: 'WebAssembly',
  wasm: 'WebAssembly',
  pytorch: 'PyTorch',
  tensorflow: 'TensorFlow',
  'machine-learning': 'Machine Learning',
  'deep-learning': 'Machine Learning',
  llm: 'LLM',
  cli: 'CLI',
  'command-line': 'CLI',
  'game-engine': 'Game Dev',
  gamedev: 'Game Dev',
  blockchain: 'Blockchain',
};

/**
 * @param {string[]} topics      GitHub topics
 * @param {string[]} [extra]     stack entries to always include (e.g. curated values)
 */
const deriveTechStack = (topics = [], extra = []) => {
  const stack = new Set(extra);
  for (const topic of topics) {
    const mapped = TOPIC_TO_STACK[topic.toLowerCase()];
    if (mapped) stack.add(mapped);
  }
  return [...stack];
};

/**
 * Keeps the languages that make up a meaningful share of the code (max 3, always at least the largest).
 * @param {Array<{name: string, size: number}>} languages  sorted by size, descending
 */
const significantLanguages = (languages = [], minShare = 0.1) => {
  const total = languages.reduce((sum, language) => sum + language.size, 0);
  if (total === 0) return [];
  const kept = languages.filter((language, index) => index === 0 || language.size / total >= minShare);
  return kept.slice(0, 3).map((language) => language.name);
};

module.exports = { deriveTechStack, significantLanguages, TOPIC_TO_STACK };
