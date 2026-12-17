# Source Spark — Architecture & Upgrade Plan

> Status: **Phases 0–5 complete**, Phase 6 next · Last updated: 2026-12-18

Source Spark helps developers find open-source work they can actually do. The upgrade turns it from a static directory into a system that **knows the developer** (GitHub profile), **knows the work** (live repos + issues, analyzed by AI/ML), and **matches the two** (recommendations + personalized roadmaps).

---

## 1. Guiding principles

1. **Real data before AI.** Every AI feature runs on live GitHub data. No mock data in the product.
2. **Compute once, serve many.** Expensive work (GitHub sync, LLM analysis, embeddings) runs in background jobs and is cached in MongoDB. User requests only read precomputed data, so they stay fast and cheap.
3. **LLMs never invent links.** The LLM only ranks, labels, or explains items we retrieved ourselves. Every repo or issue it mentions is referenced by our database ID.
4. **Every AI output is versioned.** Store `model`, `promptVersion` and `analyzedAt` with every result, so outputs can be re-run, compared and evaluated.
5. **Self-hostable.** One `docker compose up` runs the whole stack locally. AI features degrade gracefully when no API key is set.
6. **Collect feedback from day one.** User signals (saved, dismissed, started, PR merged) become training data for our own ML model.

---

## 2. System overview

```mermaid
flowchart LR
  subgraph Client
    WEB[React + Vite SPA]
  end

  subgraph Backend
    API[Express API]
    WORKER[Worker<br/>scheduled jobs]
  end

  subgraph Data
    DB[(MongoDB Atlas<br/>+ Vector Search)]
  end

  subgraph External
    GH[GitHub REST + GraphQL]
    LLM[LLM provider<br/>Claude Haiku / Sonnet]
    EMB[Embedding model<br/>local or hosted]
  end

  WEB -- JSON / cookie auth --> API
  API --> DB
  API -- OAuth + profile import --> GH
  WORKER --> DB
  WORKER -- repo + issue sync --> GH
  WORKER -- issue analysis, roadmaps --> LLM
  WORKER -- vectors --> EMB
  API -- on-demand roadmap --> LLM
```

| Component | Responsibility | Tech |
|---|---|---|
| **Web** | UI, routing, data fetching/caching | React 19, Vite, React Router, TanStack Query |
| **API** | Auth, REST endpoints, recommendations at request time | Express, Mongoose, zod |
| **Worker** | GitHub sync, metrics, AI analysis, embeddings, model inference | Node (same codebase as the API, separate entry point), node-cron |
| **Database** | Documents, job state, vector indexes | MongoDB Atlas (free tier) with Atlas Vector Search |
| **LLM** | Issue analysis (bulk), roadmap generation (on demand) | Behind a `llm` service interface; Claude Haiku 5.5 for bulk, Sonnet 5.5 for roadmaps |
| **Embeddings** | Semantic matching of users ↔ repos ↔ issues | Default: local `transformers.js` (free, no key); optional: hosted (e.g. Voyage AI) |
| **ML model** | Issue difficulty prediction (Phase 6) | Trained in Python (LightGBM), exported to ONNX, run in Node via `onnxruntime-node` |

**Why the API and the worker are separate processes:** GitHub sync and LLM batches run for minutes and must not block user requests. They share models and services, but scale and crash independently.

**Why not Redis/BullMQ yet:** it's extra infrastructure. A `jobRuns` collection with a lock plus `node-cron` is enough at this scale. Move to BullMQ only if jobs need retries across many workers.

---

## 3. Repository layout (target)

```
source-spark/
├── backend/
│   ├── src/
│   │   ├── config/          # env validation (zod), constants
│   │   ├── models/          # Mongoose schemas
│   │   ├── routes/          # Express routers
│   │   ├── controllers/
│   │   ├── middleware/      # auth, rate limit, error handler, validation
│   │   ├── services/
│   │   │   ├── github/      # Octokit client, throttling, GraphQL queries
│   │   │   ├── llm/         # provider interface + Claude implementation + prompts
│   │   │   ├── embeddings/  # provider interface + local/hosted implementations
│   │   │   ├── scoring/     # repo metrics, issue availability, difficulty fit
│   │   │   ├── recommend/   # candidate generation, ranking, explanations
│   │   │   └── roadmap/
│   │   ├── jobs/            # sync-repos, sync-issues, analyze-issues, embed, profile-refresh
│   │   ├── server.js        # API entry point
│   │   └── worker.js        # Worker entry point
│   └── test/
├── frontend/
│   └── src/{pages,components,features,hooks,lib}
├── ml/                      # Python: dataset export, training, evaluation, ONNX export
├── docs/
├── docker-compose.yml       # mongodb-atlas-local + api + worker + web
├── .github/workflows/ci.yml
└── LICENSE
```

---

## 4. Data model

All collections live in MongoDB. Fields marked 🔍 have a vector index.

### `users`
```js
{
  githubId, login, name, avatarUrl, email?,
  githubToken: <AES-256-GCM encrypted>,      // read-only scopes only
  profile: {
    languages: [{ name: 'TypeScript', weight: 0.42 }],   // from repo language bytes
    topics:    [{ name: 'react', weight: 0.3 }],
    experience: 'beginner' | 'intermediate' | 'advanced', // derived, user-editable
    mergedExternalPRs: 3,
    interests: ['docs', 'frontend'],                      // onboarding / manual
    availabilityHoursPerWeek: 5,
    source: 'github' | 'manual',
    refreshedAt
  },
  embedding 🔍,                               // vector of the profile text
  settings: { publicProfile: false },
  createdAt
}
```

### `repos`
```js
{
  githubId, fullName: 'vercel/swr', description, homepage,
  languages: { TypeScript: 91234, JavaScript: 1200 },
  topics, license, stars, forks, openIssues,
  hasContributingGuide, hasCodeOfConduct, goodFirstIssueCount,
  metrics: {
    commitsLast90d, mergedPRsLast90d,
    medianFirstResponseHours,      // how fast maintainers reply to newcomers
    newcomerPRMergeRate,           // share of first-time contributors' PRs that get merged
    activityScore: 0..1,           // replaces the hand-set activityLevel
    competitionScore: 0..1,        // replaces the hand-set competitionLevel
    healthScore: 0..1
  },
  readmeExcerpt,
  embedding 🔍,
  tracked: true,                   // included in issue sync
  source: 'curated' | 'discovered',
  etag, syncedAt
}
```

### `issues`
```js
{
  githubId, repoId, number, url, title, bodyExcerpt, labels,
  state, assigneeCount, commentCount, reactions,
  linkedOpenPRs, lastActivityAt, createdAt,
  availability: 'open' | 'claimed' | 'in_progress' | 'stale',
  contentHash,                     // skip re-analysis when unchanged
  analysis: {                      // LLM output (Phase 3)
    difficulty: 1..5,
    type: 'bug' | 'feature' | 'docs' | 'test' | 'refactor' | 'chore',
    skills: ['React', 'CSS'],
    estimatedEffort: 'hours' | 'day' | 'days' | 'week+',
    summary,                        // one plain-language sentence
    beginnerFriendlyReasons: [],
    confidence: 0..1,
    model, promptVersion, analyzedAt
  },
  prediction: {                    // own ML model (Phase 6)
    difficulty, confidence, modelVersion
  },
  embedding 🔍
}
```

### Supporting collections
| Collection | Purpose |
|---|---|
| `interactions` | `{ userId, itemType, itemId, action: view\|save\|dismiss\|start\|pr_opened\|pr_merged, userDifficultyRating?, at }`. Drives the recommender and is the ML training signal. |
| `roadmaps` | `{ userId, goal, stages: [{ title, why, steps: [{ type: 'learn'\|'issue', issueId?, resourceUrl?, status }] }], model, generatedAt }` |
| `programs` | Programs like GSoC and Outreachy, moved from hardcoded frontend data into the DB (name, deadlines, eligibility, links) |
| `jobRuns` | `{ name, status, startedAt, finishedAt, stats, error, lockedUntil }`: scheduling, locking, observability |
| `llmUsage` | `{ day, model, inputTokens, outputTokens, costUsd }`: enforces the daily budget cap |

---

## 5. Pipelines

### 5.1 Repo discovery & sync (worker, daily)

```mermaid
flowchart LR
  A[Curated seed list] --> C[Upsert repos]
  B[GitHub search<br/>topic, good-first-issues > N,<br/>pushed < 30d, stars range] --> C
  C --> D[Fetch metadata via GraphQL<br/>languages, topics, community files]
  D --> E[Compute metrics<br/>activity, competition, health]
  E --> F[Embed name + description +<br/>topics + README excerpt]
```

- Use **GraphQL** to fetch many fields per repository in one call.
- A small fetch-based client (`services/github/client.js`) handles the rate limits (5,000 requests or points/hour per token, 30 searches/minute), `Retry-After`, and retries for server errors.
- **Lesson learned from the first live run:** GitHub spends about 1 s of server time *per repository* in a query and cancels queries after about 10 s. Large batches (10 repos) timed out and the retries crawled. Now: **batches of 3, 3 in parallel, and a failing batch is split in half recursively**, so a slow repo is isolated instead of failing its neighbours (`jobs/batching.js`).
- Jobs hold a **15-minute lock renewed every 5 minutes** while running, so a crashed worker blocks syncing for minutes, not hours.
- Metrics are computed from data, replacing today's hand-written `activityLevel` / `competitionLevel`. Keep those labels as threshold buckets so the existing UI filters still work.

### 5.2 Issue sync & availability (worker, every 3–6 h for tracked repos)

- Fetch open issues, optionally only those with newcomer labels (`good first issue`, `help wanted`, `documentation`, …).
- **Availability detection** (this is what makes the issue finder better than filtering by label):
  - `claimed`: has an assignee, or a recent comment like "can I work on this?" (regex first, LLM fallback).
  - `in_progress`: has a linked or cross-referenced open PR (GraphQL `timelineItems`).
  - `stale`: no activity for more than 180 days.
- Compute a `contentHash` of title + body + labels. Only new or changed issues go to analysis.

### 5.3 Issue analysis — the "AI issue detector" (worker, after each sync)

```mermaid
flowchart LR
  A[New / changed issues] --> B{Own ML model<br/>available and confident?}
  B -- yes --> D[Store prediction]
  B -- no --> C[LLM batch analysis<br/>structured JSON output]
  C --> V[Validate with zod]
  V --> D
  D --> E[Embed title + labels + summary]
```

- The LLM gets the repo context (languages, README excerpt) plus the issue, and must return JSON that matches a schema (difficulty, type, skills, effort, summary, confidence).
- Bulk analysis runs through the provider's **batch API** (about 50% cheaper, results within hours, which is fine for background work).
- **Cost controls:** contentHash skip, a daily budget cap tracked in `llmUsage`, issue bodies truncated to a token limit, only open + available issues analyzed.
- **Evaluation:** keep a hand-labeled set of about 100 issues in `ml/eval/`. Every prompt change is scored against it before it's deployed.

### 5.4 Developer profile builder (API, on GitHub sign-in; worker refresh weekly)

1. GitHub OAuth with **read-only scopes** (`read:user`, public data only; never `repo`).
2. Import the user's non-fork repos → aggregate language bytes (weighted by recency) and topics.
3. Search for the user's merged PRs to other people's repos → contribution count, repos touched.
4. Estimate experience level with a transparent heuristic. Show it to the user, who can edit it.
5. Build a profile text ("TypeScript, React, some Python; 3 merged external PRs; interested in docs") → embedding.
6. Users without GitHub data take a 5-question onboarding quiz that produces the same profile shape.

**Public developer profiles** (opt-in): verified contributions, skills, the user's roadmap progress, and a real contribution heatmap built from GitHub activity (replacing today's generated fake one).

### 5.5 Recommendation engine (API, request time; results cached per user for a few hours)

```mermaid
flowchart LR
  P[User profile + embedding] --> CG[Candidate generation<br/>Atlas vector search, top 300<br/>filter: available, language overlap]
  CG --> R[Rank]
  R --> DV[Diversify<br/>max 3 per repo]
  DV --> X[Explain<br/>'Matches your React skills,<br/>maintainers reply in ~1 day']
  X --> OUT[Feed]
  I[(interactions)] --> R
```

**Ranking score (v1: a transparent weighted sum, tuned by hand):**

```
score = 0.35 · semantic similarity (user ↔ issue)
      + 0.25 · difficulty fit      (peaks where issue difficulty ≈ user level + 0.5)
      + 0.15 · repo health         (responsiveness, newcomer merge rate)
      + 0.10 · freshness
      − 0.10 · competition
      − penalty for dismissed items / repos
```

- Explanations are **template-based** from the factors that scored highest. That's free and instant. Use an LLM only for richer text on the detail page.
- Repo recommendations use the same approach with repo embeddings and repo metrics.
- **v2 (later):** learn the weights from `interactions` (learning-to-rank) once enough feedback exists.

> **As built (v1):** recommendations use a transparent weighted score over structured signals instead of embeddings + vector search: language match 25%, AI difficulty vs. experience 25%, interests vs. AI type/skills 15%, repo health 10%, competition 10%, freshness 7%, effort vs. available time 5%, analysis quality 3%, plus a small bonus for projects the user saved or opened. Phase 3 already gives every issue structured skills and difficulty, so embeddings would add little, while vector search would tie the project to Atlas and break self-hosting and in-memory tests. Candidates exclude unavailable, templated, farm and dismissed issues; at most 2 per repository. Code: `backend/src/services/recommend/issueRecommender.js`. Embeddings remain a possible v2 signal.

### 5.6 Personalized learning roadmap (API, on demand)

1. The user picks a goal: "First merged PR", "Get ready for GSoC", "Contribute to Rust projects", or free text.
2. Retrieve candidates: matching issues (5.5), relevant programs, and learning resources from a curated resource list.
3. The LLM (Sonnet) arranges them into 3–5 stages with a "why" for each step, **choosing only from the provided IDs**.
4. Progress is **checked automatically**: the worker looks for the user's PRs on roadmap issues and marks steps done when a PR merges. If a step's issue gets taken, the roadmap suggests a replacement.

This replaces the static 32-module OSS Sheet. Its modules become the curated "learn" resources.

> **As built:** roadmaps are goal templates (`backend/src/services/roadmap/goals.js`) whose issue slots are filled deterministically from the recommender's scored candidates, relaxing criteria in a fixed order (variety first, then language/difficulty, then unanalyzed issues) and warning when a stage stays short. Learning steps are the Learning Guide modules, sharing `user.roadmapProgress`. An optional AI pass (the configured analysis model, Haiku by default) writes the intro and per-step reasons and may only reference existing step keys; without a key, template text is used. The `check-roadmaps` job ticks issue steps closed by a merged PR from the user's own GitHub account; taken issues can be replaced by another issue matching the same slot.

### 5.7 Own difficulty model — "ML difficulty predictor" (Phase 6)

| | |
|---|---|
| **Labels** | LLM analyses (lots, noisy) · GitHub labels as weak labels (`good first issue` → easy) · user difficulty ratings · **outcomes**: size of the merged fixing PR (files and lines changed) and time from first attempt to merge, the most objective signal |
| **Features** | body length, code-block count, file paths mentioned, label set, repo language, repo size, maintainer response time, comment count, text embedding (reduced to fewer dimensions) |
| **Model** | LightGBM classifier (difficulty 1–5) trained in `ml/`, compared against the LLM on the eval set |
| **Serving** | Export to ONNX and run in the worker. The LLM is called only when model confidence is low, which cuts LLM cost sharply |
| **Retraining** | A monthly job exports new data; the new model replaces the old one only if it beats it on the eval set |

---

## 6. API surface (v1)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/health` | |
| GET | `/api/auth/github` → `/api/auth/github/callback` | OAuth, sets httpOnly session cookie |
| POST | `/api/auth/logout` | |
| GET | `/api/me` · PATCH `/api/me/profile` | view / edit derived profile |
| GET | `/api/repos` | filters: language, topic, activity, competition, q, cursor |
| GET | `/api/repos/:owner/:name` | repo detail + metrics + top issues |
| GET | `/api/issues` | filters: language, difficulty, type, availability, repo, q |
| GET | `/api/issues/:id` | issue detail + analysis |
| GET | `/api/recommendations/issues` · `/repos` | personalized feed with explanations |
| POST | `/api/interactions` | save / dismiss / start / rate |
| GET | `/api/saved` | |
| POST | `/api/roadmaps` · GET `/api/roadmaps/current` · PATCH `/api/roadmaps/:id/steps/:stepId` | |
| GET | `/api/programs` | |
| GET | `/api/u/:login` | public profile (if opted in) |

All inputs are validated with zod. Lists use cursor pagination with a capped `limit`. Errors use one format: `{ error: { code, message } }`, with no internal details.

---

## 7. Frontend

| Page | Content |
|---|---|
| Landing | Real numbers from the API (repos indexed, issues analyzed). No made-up testimonials |
| Onboarding | GitHub sign-in → review the detected profile → pick interests/goal |
| **For You** (home) | Recommended issues + repos with "why" chips, save/dismiss |
| Explore Issues | Filterable list: difficulty, type, language, availability |
| Explore Repos | Current Projects page, connected to the API |
| Repo / Issue detail | Metrics, AI summary, skills, "start working" → tracks the interaction |
| Roadmap | Stages, progress, auto-completed steps |
| Saved | Bookmarks |
| Programs | From the API, with upcoming deadlines highlighted |
| Profile (private + public) | Skills, contributions, real heatmap |

Technical changes: TanStack Query for server state, `VITE_API_URL` env var, a working mobile navigation drawer, CSS split per feature, and loading, empty and error states on every page.

---

## 8. Security & operations

- **Secrets:** `.env` never committed. A validated config module checks the env at startup and refuses to start if required variables are missing. No fallback secrets.
- **Auth:** GitHub OAuth → session JWT in an **httpOnly, Secure, SameSite** cookie (not localStorage). GitHub tokens are encrypted at rest.
- **HTTP hardening:** `helmet`, CORS allowlist, `express-rate-limit` (strict on auth and AI endpoints), request size limits, user-supplied search text escaped before it goes into a regex.
- **AI safety:** issue text is untrusted input. Prompts treat it as data, outputs are schema-validated, and HTML is never rendered from LLM output.
- **Observability:** `pino` structured logs, `jobRuns` dashboard (admin page), LLM spend in `llmUsage`.
- **Testing:** Vitest + Supertest + `mongodb-memory-server` for the API; GitHub and LLM calls mocked with recorded fixtures; prompt eval script in CI (manual trigger).
- **CI:** GitHub Actions runs lint → test → build on every PR.
- **Deployment (low-cost):** web on Vercel/Netlify · API + worker on Render/Railway/Fly · MongoDB Atlas M0 (Vector Search works on the free tier) · local/self-host via `docker compose` with the `mongodb/mongodb-atlas-local` image (includes Vector Search).

---

## 9. Improvement flow — phases

Each phase ships something usable on its own.

```mermaid
flowchart TD
  P0[Phase 0 · Foundation<br/>secure, fix, connect, license] --> P1[Phase 1 · Real data<br/>GitHub repo + issue sync]
  P1 --> P2[Phase 2 · Identity<br/>GitHub OAuth + profiles]
  P1 --> P3[Phase 3 · Issue intelligence<br/>availability + LLM analysis]
  P2 --> P4[Phase 4 · Recommendations]
  P3 --> P4
  P4 --> P5[Phase 5 · Personalized roadmaps]
  P4 --> P6[Phase 6 · Own ML difficulty model]
  P5 --> P7[Phase 7 · Community & launch<br/>public profiles, real heatmap, docs]
  P6 --> P7
```

| Phase | Deliverables | Done when |
|---|---|---|
| **0 · Foundation** | Rotate secrets, fix `.gitignore`, env validation, fix regex/pagination/ObjectId bugs, remove fallback JWT secret, helmet + rate limit + CORS allowlist, frontend uses the real API, remove fake data, `VITE_API_URL`, LICENSE, rewritten README, ESLint + test setup, CI | A fresh clone runs with documented steps, the UI shows only real data, CI is green |
| **1 · Real data** | Worker process, GitHub client with throttling, repo discovery + sync, computed metrics, issue sync, availability detection, Explore Issues page, Docker Compose | Hundreds of live repos and thousands of current issues, refreshed on schedule, within rate limits |
| **2 · Identity** | GitHub OAuth, cookie sessions, profile builder, onboarding flow, editable profile, saved items, `interactions` logging | Signing in with GitHub produces a correct skill profile in under 10 s |
| **3 · Issue intelligence** | LLM service + prompts, batch analysis job, zod validation, budget cap, eval set + script, embeddings for repos/issues | ≥ 80% agreement with the hand-labeled eval set; daily cost under budget |
| **4 · Recommendations** | Vector indexes, candidate generation, ranking, diversification, explanations, **For You** page | Recommendations look relevant to test users; save rate tracked |
| **5 · Roadmaps** | Goal picker, retrieval + LLM planning, automatic PR-based progress, replaces the OSS Sheet | A user can go from goal to a first real issue in under 2 minutes |
| **6 · Own ML model** | Dataset export, LightGBM training, evaluation report, ONNX serving, LLM fallback only for low confidence | Model ≥ LLM accuracy on the eval set and LLM calls cut ≥ 60% |
| **7 · Community & launch** | Public profiles, real heatmap, CONTRIBUTING.md, issue templates, demo deployment, screenshots/GIF in README | Public demo URL live, project open for outside contributors |

Phases 2 and 3 only depend on Phase 1, so they can be built in parallel.

---

## 10. Open decisions

| Decision | Recommendation |
|---|---|
| License | MIT (agree with the original group members and credit them in the README) |
| Keep email/password login? | Keep it as a fallback, but make GitHub OAuth the main path |
| JavaScript → TypeScript? | Write new backend code (`services/`, `jobs/`) in TypeScript, or at least use JSDoc + `checkJs`; migrate the rest gradually |
| LLM provider | Claude (Haiku for bulk, Sonnet for roadmaps) behind an interface so self-hosters can swap it |
| Embeddings | Local `transformers.js` by default (free, no key); hosted model as an option |
| Hosting | Vercel + Render + Atlas M0 to start (≈ $0 plus LLM usage) |
