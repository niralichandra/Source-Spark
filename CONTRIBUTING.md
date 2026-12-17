# Contributing to Source Spark

Thanks for helping! Source Spark helps people find their way into open source, so it should be a friendly first project too. Small fixes, documentation and bug reports are all welcome.

## Ways to help

- **Report a bug** or **suggest a feature** with the issue templates.
- **Improve the docs**: the README, `docs/ARCHITECTURE.md` and code comments.
- **Pick up an issue** labeled `good first issue` or `help wanted`. Comment on it first so nobody duplicates work.
- **Check the AI evaluation labels** in `ml/eval/issues.json` (see `ml/README.md`). Human-checked labels make the accuracy numbers trustworthy.

## Getting set up

Follow **Getting started** in the [README](README.md). In short:

```bash
npm run setup                     # install everything
cp backend/.env.example backend/.env
# set MONGO_URI and JWT_SECRET (npm run secret --prefix backend generates one)
npm run seed                      # demo account + sample projects
npm run dev                       # API on :5000, web app on :5173
```

You don't need any API keys for most work: GitHub sync, GitHub sign-in and AI analysis are all optional and switch off cleanly when their keys are missing. The tests never call external services.

## Making a change

1. Create a branch from `main` (`fix/short-description` or `feature/short-description`).
2. Keep the change focused: one fix or feature per pull request.
3. Add or update tests for behavior you change:
   - backend: `backend/test/` (Vitest + Supertest, in-memory MongoDB)
   - frontend: `*.test.jsx` next to the component (Vitest + Testing Library)
4. Run the checks before you push:

   ```bash
   npm run lint
   npm test
   npm run build
   ```

5. Open a pull request using the template. Explain **what** changed and **why**, and how you tested it.

CI runs the same lint, tests and build on every pull request.

## Code conventions

- **Backend:** CommonJS, Express 5, Mongoose. Validate input with zod schemas next to the controller, throw errors from `utils/httpError.js`, and keep business logic in `services/` as pure functions where possible: they are much easier to test.
- **Frontend:** React function components and hooks, TanStack Query for server data, plain CSS in `index.css`.
- **Security:** never commit secrets (`.env` files are git-ignored). Treat GitHub issue text as untrusted input, especially anywhere it reaches an LLM prompt.
- **Comments:** explain *why*, not *what*.

## Changing the AI prompt

If you change `backend/src/services/llm/issueAnalysis.js`:

1. Run `npm run eval:analysis --prefix backend` before and after, and include both results in the pull request.
2. Bump `PROMPT_VERSION` so existing issues are re-analyzed with the new prompt.

## Code of conduct

Be kind and assume good intent. Harassment or discrimination of any kind isn't tolerated. Maintainers may remove comments or contributions that break this.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
