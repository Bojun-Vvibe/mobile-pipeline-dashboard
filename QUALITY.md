# Quality Document — azure-pipeline-dashboard-local

> Per-module quality grade. Updated by humans (or your evaluator agent)
> at session end. New sessions read this to know where to focus next.
> Based on L12.

## Grades

- **A**: passes verification, agent-comprehensible, stable tests, architecture-compliant.
- **B**: above + minor stylistic deviations.
- **C**: works but has known smells (flaky tests, unclear ownership, partial test coverage).
- **D**: bugs known but unfixed, or violates an architecture boundary.
- **F**: broken or unverifiable.

## Modules

| Module | Grade | Verification | Stability | Notes |
|--------|-------|--------------|-----------|-------|
| `server/src/index.ts` (HTTP routes + cache) | C | `tsc --noEmit` only; no behavior tests | stable in prod | 2487 lines; mixes route handlers, cache, scheduler bootstrap. Splitting into `server/src/routes/` (only `package-size.ts` lives there today) is the obvious next move. |
| `server/src/scheduler.ts` (alert scheduler) | C | `tsc --noEmit` only | stable in prod | Posts to Teams + IcM. No tests around alert-firing logic; consecutive-failure rules are intricate. |
| `server/src/lib/fetcher.ts` (ADO/GitHub fetch + stats) | C | `tsc --noEmit` only | stable in prod | 828 lines; the math (percentiles, queue/duration aggregations) is the highest-value place to add unit tests later. |
| `server/src/lib/github-app.ts` (GitHub App auth) | B | `tsc --noEmit` + manual run | stable | Token caching + auth-failure alerting. |
| `server/src/lib/sql-pool.ts` (Azure SQL pool) | B | `tsc --noEmit` only | stable | Token refresh via 45 min interval. |
| `server/src/middleware/auth.ts` (Easy Auth + admin gate) | B | `tsc --noEmit` only | stable | Small surface, easy to reason about. |
| `server/src/routes/package-size.ts` (SQL-backed routes) | B | `tsc --noEmit` only | stable | Newest split-out route file; the model for future extractions. |
| `client/src/App.tsx` (entire SPA) | D | `tsc -b` passes; `eslint .` reports 64 errors / 7 warnings (preexisting) | stable in prod | 7770 lines in a single file. Lint debt is currently excluded from `make check` (see `Makefile:check`). |
| `test.js` (root manual auth verifier) | D | none | rarely used | Misleading filename — not a test runner. Consider renaming to `scripts/verify-ado-auth.js` if kept. |

## Recent regressions

- _(no regressions tracked since harness adoption — log here on first session that downgrades a module)_

## Pin: lowest-grade module

The next session should treat the lowest-graded non-blocked module as the default
target for cleanup, unless an active feature already takes priority.
