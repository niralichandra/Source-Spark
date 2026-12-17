# Source Spark

**Find your way into open source.** Source Spark helps developers discover open-source projects that match their stack and skill level, compare how active and competitive they are, and follow a guided roadmap from zero to a first merged pull request.

> 🚧 Under active development. See the [architecture & roadmap](docs/ARCHITECTURE.md) for where it's heading: an in-house difficulty model and a public launch.

## Features

- **Sign in with GitHub:** your profile (languages, stack, experience level) is built automatically from your public repositories and merged pull requests, and you can adjust it any time
- **For You:** a personal feed of issues ranked by how well they fit your languages, experience, interests and available time, and how welcoming the project is, each with a short "why this fits you". "Not for me" hides an issue and teaches the feed
- **My Roadmap:** pick a goal (first PR, regular contributor, GSoC/Outreachy prep, learn a language, portfolio) and get a step-by-step plan of guides and real, currently available issues chosen for you. Steps tick themselves when your merged pull request closes an issue, and taken issues can be swapped with one click
- **AI issue analysis:** every beginner issue gets an AI-estimated difficulty (1–5), effort, required skills and a one-line summary (Claude Haiku, batched, with a daily spending cap). Mass-produced "issue farms" are detected and hidden
- **Personalized issue search:** Find Issues starts from your profile's languages and a difficulty range that matches your experience
- **Issue and project pages:** what an issue needs, why it is (or isn't) available, and how newcomer-friendly its project is (reply times, newcomer merge rate, activity, contributing guide)
- **Public profiles (opt-in):** share `/u/<github-login>` with your languages, contributions, roadmap progress and a real GitHub contribution heatmap. Your email is never shown
- **Saved items:** bookmark issues and projects for later
- **Live GitHub data:** hundreds of active repositories that label beginner issues, discovered across 14 languages and refreshed automatically
- **Find Issues:** beginner-friendly issues that are *actually available*: nobody assigned, nobody asking to take them, no open pull request already fixing them, and not stale
- **Computed project signals:** activity, competition and newcomer-friendliness calculated from real commits, merged pull requests and maintainer response times
- **Project explorer:** search and filter projects by language, tech stack, activity and competition level, with sorting and pagination
- **Learning guide:** 16 steps from "what is open source" to "apply to GSoC", each linked to a trusted guide, with progress saved to your account
- **Mentorship programs:** GSoC, Outreachy, LFX, MLH Fellowship, Season of KDE
- **Accounts:** GitHub or email/password, with sessions in secure httpOnly cookies
- **Responsive:** works on desktop and mobile

## Tech stack

| Layer | Tech |
|---|---|
| Frontend | React 19, Vite, React Router 7, TanStack Query, Axios |
| Backend | Node.js, Express 5, Mongoose 9, zod, helmet, express-rate-limit |
| AI | Claude Haiku 5.5 via the Anthropic API (Message Batches, structured outputs) |
| Database | MongoDB (local or Atlas) |
| Auth | GitHub OAuth, JWT in httpOnly cookies, bcrypt |
| Tests / CI | Vitest, Supertest, mongodb-memory-server, Testing Library, GitHub Actions |

## Getting started

### Prerequisites

- Node.js 20 or newer
- A MongoDB database: either [MongoDB Community](https://www.mongodb.com/try/download/community) running locally, or a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster

### 1. Install

```bash
git clone https://github.com/<your-username>/source-spark.git
cd source-spark
npm run setup        # installs root, backend and frontend dependencies
```

### 2. Configure the backend

```bash
cp backend/.env.example backend/.env
```

Edit `backend/.env`:

- `MONGO_URI`: your MongoDB connection string
- `JWT_SECRET`: a long random string. Generate one with `npm run secret --prefix backend`
- `GITHUB_TOKEN`: a [fine-grained personal access token](https://github.com/settings/personal-access-tokens/new) with **"Public repositories"** access and no extra permissions. Only needed for syncing live data from GitHub.

The API refuses to start if a required variable is missing or the secret is too weak.

**Optional: Sign in with GitHub.** Create an [OAuth App](https://github.com/settings/applications/new) with:

| Field | Value |
|---|---|
| Homepage URL | `http://localhost:5173` |
| Authorization callback URL | `http://localhost:5173/api/auth/github/callback` |

Then set `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` in `backend/.env`. The callback goes through the web app's address (Vite forwards `/api` to the backend) so the session cookie belongs to the same site as the app. Without these, the GitHub button is simply hidden.

The frontend needs no configuration for local development. To show the **"Use demo account"** button on the sign-in page, copy `frontend/.env.example` to `frontend/.env.local`.

### 3. Load data and run

```bash
npm run seed         # creates the demo account (demo@sourcespark.dev / password123) + offline sample projects
npm run sync         # fetches live repositories and issues from GitHub (a few minutes)
npm run dev          # starts the API (http://localhost:5000) and the web app (http://localhost:5173)
```

Open http://localhost:5173.

### Keeping data fresh

The sync runs as a background worker: repositories are refreshed daily and issues every 4 hours (configurable in `backend/.env`).

- `npm run dev:all` runs the API, the web app **and** the worker together.
- In production, run the worker as its own process (`npm run worker --prefix backend`), or set `RUN_WORKER_IN_API=true` to run it inside the API process on hosts without background workers.

### System status page

Add your email (or GitHub login) to `ADMIN_EMAILS` / `ADMIN_GITHUB_LOGINS` in `backend/.env` and an **Admin** link appears in the sidebar: background job runs and failures, AI spend against the daily budget, recent analysis batches, data counts, detected issue farms and user activity.

### Optional: AI issue analysis

Set `ANTHROPIC_API_KEY` in `backend/.env` (create a key at [console.anthropic.com](https://console.anthropic.com), and set a spend limit there too). The worker then analyzes new and changed issues with **Claude Haiku 5.5**:

- issues are sent as **Message Batches** (half price; results usually within an hour) and each issue is analyzed only once, again only when its text changes
- `ANALYSIS_DAILY_BUDGET_USD` (default `1`) is a hard daily cap based on actual usage; at about $0.0002 per issue, $1 covers roughly 4,000 issues
- results are structured JSON (difficulty, type, skills, effort, summary, beginner-friendly, actionable, templated), validated before they're stored

Run `npm run analyze --prefix backend` to analyze once and wait for the results. Accuracy is measured against a labeled set of real issues; see [ml/README.md](ml/README.md).

### Run everything with Docker

```bash
cp .env.example .env   # set JWT_SECRET and GITHUB_TOKEN
docker compose up --build
```

Open http://localhost:8080. This starts MongoDB, the API, the sync worker and the web app.

## Scripts

Run from the repository root:

| Command | What it does |
|---|---|
| `npm run setup` | Install all dependencies |
| `npm run dev` | Run the API and the web app together with hot reload |
| `npm run dev:all` | Same, plus the GitHub sync worker |
| `npm run sync` | Sync repositories and issues from GitHub once |
| `npm run analyze --prefix backend` | Analyze new or changed issues with Claude once and wait for the batch |
| `npm run eval:analysis --prefix backend` | Measure analysis accuracy against the labeled eval set (see [ml/README.md](ml/README.md)) |
| `npm run seed` | Create the demo account, and sample projects if nothing has been synced yet |
| `npm test` | Run the backend tests (in-memory MongoDB, no setup needed) and the frontend component tests |
| `npm run lint` | Lint backend and frontend |
| `npm run build` | Build the frontend for production |

## Project structure

```
├── backend/
│   ├── src/
│   │   ├── config/        # environment validation
│   │   ├── controllers/   # request handlers + input schemas
│   │   ├── jobs/          # GitHub sync jobs, scheduler, job locking
│   │   ├── middleware/    # auth, validation, rate limiting, errors
│   │   ├── models/        # Mongoose models
│   │   ├── routes/
│   │   ├── scripts/       # seed script + sample data
│   │   ├── services/
│   │   │   ├── github/    # GitHub API client + GraphQL queries
│   │   │   └── scoring/   # activity/competition metrics, issue availability
│   │   ├── app.js         # Express app (used by server and tests)
│   │   ├── server.js      # API entry point
│   │   └── worker.js      # sync worker entry point
│   └── test/
├── frontend/
│   └── src/
│       ├── components/
│       ├── context/       # auth state
│       ├── hooks/         # data fetching
│       └── pages/
└── docs/ARCHITECTURE.md   # architecture and roadmap
```

## API

Base URL: `http://localhost:5000/api`

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | Health check |
| POST | `/auth/register` | Create an account `{ name, email, password }` and start a session |
| POST | `/auth/login` | Sign in `{ email, password }` and start a session |
| POST | `/auth/logout` | End the session |
| GET | `/auth/me` | Current user and profile |
| GET | `/auth/providers` | Available sign-in methods, e.g. `{ "github": true }` |
| GET | `/auth/github` | Start "Sign in with GitHub" (`?returnTo=/path`, or `?link=1` to connect GitHub to the signed-in account) |
| PATCH | `/me/profile` | Update `languages`, `experience`, `interests`, `hoursPerWeek`, `goal` (also completes onboarding) |
| POST | `/me/profile/refresh` | Re-read public GitHub activity |
| GET | `/me/saved` · `/me/saved/ids` | Saved issues and projects |
| POST | `/me/saved` | Save `{ itemType: "issue" \| "project", itemId }` |
| DELETE | `/me/saved/:itemType/:itemId` | Remove a saved item |
| GET | `/roadmaps/goals` | Available roadmap goals |
| POST | `/roadmaps` | Build a roadmap `{ goal, language? }` (replaces the active one; max 10 a day) |
| GET | `/roadmaps/current` | The active roadmap with live issue status and progress |
| PATCH | `/roadmaps/current/steps/:key` | Set a step's status: `todo`, `done` or `skipped` |
| POST | `/roadmaps/current/steps/:key/replace` | Swap a taken issue for another matching one |
| PATCH | `/me/settings` | Turn the public profile on or off: `{ publicProfile }` (needs a connected GitHub account) |
| GET | `/u/:login` | Public profile of an opted-in user (no sign-in needed) |
| PUT | `/me/roadmap` | Save completed roadmap modules `{ completed: [ids] }` |
| GET | `/admin/status` | Background jobs, AI spend, data and user counts (admins only, see `ADMIN_EMAILS` / `ADMIN_GITHUB_LOGINS`) |
| POST | `/me/interactions` | Record `{ itemType, itemId, action: "open" \| "dismiss" \| "start" }` |
| GET | `/projects` | List projects. Query: `search`, `language`, `techStack` (comma-separated), `activityLevel`, `competitionLevel`, `sort` (`stars` \| `issues` \| `activity` \| `updated` \| `name`), `page`, `limit` (max 50) |
| GET | `/projects/meta` | Available filter values with counts |
| GET | `/projects/:id` | One project |
| GET | `/issues` | Open beginner issues, with AI `analysis` when available. Query: `search`, `language`, `category` (`good-first-issue`, `help-wanted`, `documentation`, `bug`, `enhancement`), `difficulty` (1–5, comma-separated), `availability` (`open` by default, or `claimed`, `in_progress`, `stale`, `all`), `hideTemplated` (default `true`), `repo` (`owner/name`), `maxPerRepo`, `sort` (`updated` \| `newest` \| `least_discussed` \| `stars` \| `easiest`), `page`, `limit` (max 50) |
| GET | `/recommendations/issues` | Personalized issues for the signed-in user, each with `recommendation: { score, reasons }` (`?limit=`, max 50) |
| GET | `/issues/meta` | Issue filter values with counts |
| GET | `/issues/:id` | One issue, with its project's health signals and related open issues |
| GET | `/stats` | Totals (projects, available issues, languages) and last sync times |

Sessions use an httpOnly `ss_session` cookie, so browsers send it automatically and page scripts can't read it. `/me` endpoints require a session. Errors always have the shape `{ "error": { "code": "...", "message": "..." } }`.

## Deployment

- **Frontend:** any static host (Vercel, Netlify, …). Build with `npm run build --prefix frontend`.
- **Backend:** any Node host (Render, Railway, Fly.io, …). Set `NODE_ENV=production`, `MONGO_URI`, `JWT_SECRET`, `CLIENT_ORIGINS` and `APP_URL` (your frontend URL), `GITHUB_TOKEN`, and optionally `GITHUB_CLIENT_ID`/`GITHUB_CLIENT_SECRET`. Run the worker as a separate background process, or set `RUN_WORKER_IN_API=true`.
- **Recommended:** serve the API under the frontend's domain at `/api` (a rewrite rule on Vercel/Netlify, or nginx as in `docker-compose.yml`). Then the session cookie is first-party and browsers that block third-party cookies keep users signed in. Register the OAuth callback as `https://<your-frontend>/api/auth/github/callback`.

## Roadmap and project history

| Phase | Status |
|---|---|
| 0 · Foundation: security, real API data, tests, CI | ✅ Done |
| 1 · Live GitHub repo + issue sync | ✅ Done |
| 2 · GitHub sign-in + developer profiles | ✅ Done |
| 3 · AI issue analysis (difficulty, skills, summary) | ✅ Done |
| 4 · Personalized recommendations | ✅ Done |
| 5 · Personalized learning roadmaps | ✅ Done |
| 6 · Own ML difficulty model | Planned |
| 7 · Public profiles + launch | 🟡 Profiles and contributor docs done; deployment pending |

Source Spark started as a college group project: a React + Express app with sample data. It was then rebuilt step by step into the platform described here. Design details are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

### What each phase delivered

**Phase 0: Foundation**
- Security: secrets out of git, startup config validation (no weak or missing secrets), `helmet`, CORS allowlist, rate limiting, zod input validation, consistent error responses, and fixes for search-crash and pagination bugs
- Real data instead of mock content (projects, stats, testimonials, heatmap); the Learning Guide links to real guides
- Restructured backend, tests, GitHub Actions CI, one-command scripts, MIT license, documentation
- Dependency upgrades for security fixes (Express 5, Mongoose 9, React Router 7) and mobile layout fixes

**Phase 1: Live GitHub data**
- A background worker discovers ~500 active repositories across 14 languages and syncs ~7,700 beginner issues on a schedule
- Availability detection (assigned, claimed in comments, open PR, stale): only about 23% of "good first issues" turned out to be truly available
- Activity, competition and health scores computed from real commits, PRs and maintainer response times; per-repository diversity in results; Docker Compose
- Hardened by testing against live GitHub: query timeouts (a 20-minute sync became 4 minutes), secondary rate limits, stale job locks, lopsided levels

**Phase 2: Identity**
- Sign in with GitHub (minimal scope; the user's token is never stored); sessions in httpOnly, SameSite cookies
- Developer profiles built from public GitHub activity (languages, stack, experience with reasons), onboarding, editable profile page
- Saved items and interaction logging
- Protections against account takeover via matching emails, login CSRF and open redirects

**Phase 3: AI issue analysis**
- Claude Haiku rates every issue: difficulty 1–5, type, skills, effort, summary, beginner-friendly / actionable / templated
- Message Batches (half price), a daily budget cap, re-analysis only when an issue changes, structured outputs validated before storage
- "Issue farm" detection hides repositories that mass-produce templated issues
- A labeled evaluation set of 60 real issues (`ml/eval/`) to measure accuracy

**Phase 4: Recommendations**
- "For You": issues ranked by language, experience, interests, available time and repository health, each with plain-English reasons; "Not for me" feedback

**Polish**
- Issue and project detail pages, roadmap progress saved to the account, an admin System Status page, frontend component tests

**Phase 5: Personal roadmaps**
- "My Roadmap": five goals, each a plan of guides and real issues that ticks itself off when the user's pull request is merged; taken issues can be swapped

**Phase 7: Community**
- Opt-in public profiles with a real GitHub contribution heatmap; CONTRIBUTING, issue and PR templates, SECURITY policy

Every feature is covered by automated tests (167 backend, 17 frontend, run in CI) and was checked in the browser, several against live GitHub data.

### Next steps
- **Validate AI analysis in production:** the pipeline is fully tested against a simulated model; run the evaluation (`npm run eval:analysis`) and review the first live batch
- **Human-check the evaluation labels** in `ml/eval/issues.json`, which were drafted by an AI reviewer (contributions welcome, see [ml/README.md](ml/README.md))
- **Deploy a public demo** (static frontend, API and worker on a Node host, MongoDB Atlas)
- **Phase 6:** train an in-house difficulty model once enough real analysis results and user feedback exist

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, conventions and the checks to run. Security issues: please follow [SECURITY.md](SECURITY.md).

## Credits

Source Spark started as a college group project and is now maintained as an open-source project.
<!-- Add your original teammates here, e.g. "Originally built by A, B and C." -->

## License

[MIT](LICENSE)
