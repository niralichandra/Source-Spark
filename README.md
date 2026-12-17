# Source Spark

**Find your way into open source.** Source Spark helps developers discover open-source projects that match their stack and skill level, compare how active and competitive they are, and follow a guided roadmap from zero to a first merged pull request.

> 🚧 Under active development. See the [architecture & roadmap](docs/ARCHITECTURE.md) for where it's heading: live GitHub data, GitHub sign-in, AI-analyzed issues, and personalized recommendations.

## Features

- **Project explorer:** search and filter projects by language, tech stack, activity and competition level, with sorting and pagination
- **Contributor roadmap:** 16 steps from "what is open source" to "apply to GSoC", each linked to a trusted guide, with progress tracking
- **Mentorship programs:** GSoC, Outreachy, LFX, MLH Fellowship, Season of KDE
- **Accounts:** email/password sign-up with JWT authentication
- **Responsive:** works on desktop and mobile

## Tech stack

| Layer | Tech |
|---|---|
| Frontend | React 19, Vite, React Router 7, TanStack Query, Axios |
| Backend | Node.js, Express 5, Mongoose 9, zod, helmet, express-rate-limit |
| Database | MongoDB (local or Atlas) |
| Auth | JWT, bcrypt |
| Tests / CI | Vitest, Supertest, mongodb-memory-server, GitHub Actions |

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

The API refuses to start if a required variable is missing or the secret is too weak.

The frontend needs no configuration for local development. To show the **"Use demo account"** button on the sign-in page, copy `frontend/.env.example` to `frontend/.env.local`.

### 3. Load sample data and run

```bash
npm run seed         # loads 40 sample projects + a demo account (demo@sourcespark.dev / password123)
npm run dev          # starts the API (http://localhost:5000) and the web app (http://localhost:5173)
```

Open http://localhost:5173.

## Scripts

Run from the repository root:

| Command | What it does |
|---|---|
| `npm run setup` | Install all dependencies |
| `npm run dev` | Run the API and the web app together with hot reload |
| `npm run seed` | Replace projects with sample data and create the demo account |
| `npm test` | Run the backend test suite (uses an in-memory MongoDB, no setup needed) |
| `npm run lint` | Lint backend and frontend |
| `npm run build` | Build the frontend for production |

## Project structure

```
├── backend/
│   ├── src/
│   │   ├── config/        # environment validation
│   │   ├── controllers/   # request handlers + input schemas
│   │   ├── middleware/    # auth, validation, rate limiting, errors
│   │   ├── models/        # Mongoose models
│   │   ├── routes/
│   │   ├── scripts/       # seed script + sample data
│   │   ├── app.js         # Express app (used by server and tests)
│   │   └── server.js      # entry point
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
| POST | `/auth/register` | Create an account `{ name, email, password }` |
| POST | `/auth/login` | Sign in `{ email, password }` and receive a JWT |
| GET | `/auth/me` | Current user (requires `Authorization: Bearer <token>`) |
| GET | `/projects` | List projects. Query: `search`, `language`, `techStack` (comma-separated), `activityLevel`, `competitionLevel`, `sort` (`stars` \| `updated` \| `name`), `page`, `limit` (max 50) |
| GET | `/projects/meta` | Available filter values with counts |
| GET | `/projects/:id` | One project |
| GET | `/stats` | Totals for projects, languages and tech stacks |

Errors always have the shape `{ "error": { "code": "...", "message": "..." } }`.

## Deployment

- **Frontend:** any static host (Vercel, Netlify, …). Build with `npm run build --prefix frontend` and set `VITE_API_URL` to your API URL, e.g. `https://your-api.onrender.com/api`.
- **Backend:** any Node host (Render, Railway, Fly.io, …). Set `NODE_ENV=production`, `MONGO_URI`, `JWT_SECRET`, and `CLIENT_ORIGINS` (your frontend URL).

## Roadmap

| Phase | Status |
|---|---|
| 0 · Foundation: security, real API data, tests, CI | ✅ Done |
| 1 · Live GitHub repo + issue sync | Planned |
| 2 · GitHub sign-in + developer profiles | Planned |
| 3 · AI issue analysis (difficulty, skills, summary) | Planned |
| 4 · Personalized recommendations | Planned |
| 5 · Personalized learning roadmaps | Planned |
| 6 · Own ML difficulty model | Planned |
| 7 · Public profiles + launch | Planned |

Details in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Contributing

Issues and pull requests are welcome. Before opening a PR, please run `npm run lint` and `npm test`.

## Credits

Source Spark started as a college group project and is now maintained as an open-source project.
<!-- Add your original teammates here, e.g. "Originally built by A, B and C." -->

## License

[MIT](LICENSE)
