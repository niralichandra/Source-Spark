# ml/

Evaluation data for the AI issue analyzer (Phase 3), and later the training code for Source Spark's own difficulty model (Phase 6).

## eval/issues.json

60 real open issues sampled from synced repositories (at most 2 per repository, 18 languages), each with **reference labels**: `difficulty` (1–5, same scale as the prompt), `type`, `beginnerFriendly` and `templated`.

The first labels were drafted by an AI reviewer and are marked `labeledBy: "claude-review (needs human spot-check)"`. Correct any you disagree with and change `labeledBy` to your name: human-checked labels make the evaluation trustworthy.

## Running the evaluation

```bash
cd backend
npm run eval:analysis                      # the configured model (default claude-haiku-5-5)
npm run eval:analysis -- claude-sonnet-5-5 # compare another model
```

It calls the model directly (not as a batch), prints agreement with the reference labels (difficulty exact / within ±1, type, beginner-friendly, templated) and the cost, and writes per-issue results to `eval/results/` (git-ignored). Run it after every prompt change, and bump `PROMPT_VERSION` in `backend/src/services/llm/issueAnalysis.js` when you ship a new prompt.

To rebuild or grow the set from your database (existing labels are kept): `node src/scripts/buildEvalSet.js 100`.
