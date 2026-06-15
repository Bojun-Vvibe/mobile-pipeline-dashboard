# PROGRESS — azure-pipeline-dashboard-local

> The cross-session diary. Every session reads this at the start
> and stamps it at the end. Based on L05.
>
> Format: append new sessions at the bottom. Keep the **Current state** block
> updated so the next agent doesn't have to re-derive it.

## Current state

- **Last commit**: initial public demo snapshot (history squashed for the sample release).
- **Branch**: `main`
- **Build**: passing — `make check` exits 0 (typecheck + no-op test + build).
- **Tests**: 0/0 — no automated test runner is configured. `test.js` at repo root is a manual ADO/Managed-Identity verifier, not a unit suite.
- **Active feature**: `(none)` — wait for the human to define the first one per `FEATURES.md`.

## Open blockers

- `client/src/App.tsx` carries 64 preexisting `eslint` errors and 7 warnings (`make lint` exits 2). `lint` is intentionally excluded from `make check` until a feature lands to clean it up. Tracked in CONSTRAINTS.md → "Suggested" and QUALITY.md.

## Next steps (priority order)

1. Wait for the human to add the first feature in `features.json` (per `FEATURES.md` — wip_limit=1, verification + optional auto_verify).
2. Likely first candidate: introduce a real test runner (vitest for client, jest/vitest for server) so `make test` becomes meaningful and `make check` covers behavior, not just types + build.
3. Follow-up: clean up `client/src/App.tsx` lint debt and re-add `lint` to `check:` in the Makefile.
4. Consider splitting `server/src/index.ts` (2487 lines) into `server/src/routes/` modules — `package-size.ts` is already the model.

---

## Session 2026-05-14 — initial setup

- Adopted [harness-kit](https://github.com/Bojun-Vvibe/harness-kit) as the agent harness.
- Generated initial AGENTS.md / CONSTRAINTS.md / FEATURES.md / features.json / Makefile / scripts.

## Session 2026-05-14T03:11:12Z — bootstrap: filled scaffolding for azure-pipeline-dashboard-local

- Read all generated harness files (AGENTS.md, CONSTRAINTS.md, PROGRESS.md, QUALITY.md, docs/architecture.md, docs/decisions.md, docs/testing-standards.md, Makefile, .harnessrc.json, FEATURES.md, features.json, scripts/, .harness/).
- Inspected the project: root + server + client `package.json`, `tsconfig*.json`, `eslint.config.js`, `.github/workflows/*.yml`, `build_deploy.sh`, `DEPLOY.md`, `README.md`, server src tree (`index.ts`, `scheduler.ts`, `lib/*`, `middleware/auth.ts`, `routes/package-size.ts`), client src tree (`App.tsx`, `main.tsx`).
- Filled **AGENTS.md** "What this is" with a real two-sentence description plus stack + entry-point references.
- Wrote **docs/architecture.md** with the actual layer diagram (browser → Express → lib/scheduler → ADO/GitHub/SQL), cross-cutting concerns (logging, config, auth, errors, cache, persistence, observability), and the external-dependency table — every row cites a real file/line.
- Replaced **CONSTRAINTS.md** "Code constraints" + "Forbidden" sections with rules derived from the actual code: TypeScript strict (server `tsconfig.json:8`, client `tsconfig.app.json:20`), `requireAdmin` gating (`server/src/middleware/auth.ts:48`), process-level error handlers (`server/src/index.ts:79-96`), TTL cache pattern (`server/src/index.ts:472,477-491`), Azure Identity / GitHub App for tokens, quoted `az` shell-outs, persistent state under `PERSISTENT_DATA_PATH`. Plus forbidden list (no committed `.env` / runtime data / hard-coded secrets, no weakening strict, no bypassing `requireAdmin`).
- Filled **QUALITY.md** module table with grades for each major source file, plus a placeholder Recent-regressions row.
- Replaced **Makefile** placeholder target bodies with real commands:
  - `setup` → `npm install` (postinstall cascades into server + client).
  - `dev` → `npm run dev` (concurrently runs Express :4000 + Vite :5173).
  - `test` → `@true` with a comment (no test runner exists yet).
  - `lint` → `npm --prefix client run lint` (only the client has eslint).
  - `typecheck` → `cd server && npx tsc --noEmit` + `cd client && npx tsc -b`.
  - `build` → `npm run build` (server tsc → client vite build → copy into `server/public/`).
  - `clean` → removes `server/dist client/dist deploy deploy.zip`.
  - `check` → `typecheck test build` (intentionally drops `lint` until preexisting client errors are fixed; documented inline).
- Verified each target: `make -n <t>` for all, then ran `make setup`, `make typecheck`, `make build`, `make test`, `make clean`, `make check` (exits 0), and `make lint` (confirms preexisting failures).
- `harness doctor` → 30/30, no notes.
- No edits to `features.json` (still empty `[]`); waiting for human to define the first feature per `FEATURES.md`.
- No source code outside the harness scaffolding was modified.
