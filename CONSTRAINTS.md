# azure-pipeline-dashboard-local — Hard Constraints

Non-negotiable rules. Violating these breaks the build or fails review.

> Keep this list short — only rules that, if violated, *must* block a merge.
> Soft preferences (style, opinion) belong in `docs/` or in the linter, not here.
> There is no required count; some projects have 3 hard rules, some have 30.

## Process constraints

- Respect `wip_limit` in `features.json` (default `1`). At most that many `features.json` items may be in state `active`. (L07)
- Every feature must have a `verification` description. No verification, no `done`. (L08)
- A feature only enters `passing` after `bash scripts/validate-feature.sh <id>` exits 0 — either via its `auto_verify` invocation or via a human-run `--ack`. Not by visual inspection. (L09)
- Don't merge to `main` if `make check` fails. (Local commits to feature branches are fine — half-finished WIP is a useful checkpoint.)
- Don't refactor unrelated code while a feature is `active`. Finish, then refactor. (L09)
- See [`FEATURES.md`](./FEATURES.md) for the full state machine and anti-patterns when editing `features.json`.

## Code constraints

- TypeScript `strict` mode is non-negotiable on both sides — `server/tsconfig.json:8` and `client/tsconfig.app.json:20`. Do not weaken it.
- Client code additionally has to compile under `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`, `noUncheckedSideEffectImports` (`client/tsconfig.app.json:21-25`).
- Mutating `/api/*` endpoints (anything that writes JSON state, edits dashboards, posts alerts, etc.) MUST be wrapped with `requireAdmin` from `server/src/middleware/auth.ts:48`. Read-only endpoints may stay open.
- The process-level error handlers for `uncaughtException` and `unhandledRejection` (`server/src/index.ts:79-96`) must remain installed — they prevent silent crashes on App Service.
- Long-lived in-memory caches (the `cache: Map<string, …>` at `server/src/index.ts:472`) must come with a TTL eviction loop. The pattern is established at `server/src/index.ts:477-491`. Anything new that hangs onto request-scoped data forever is a leak.
- Outbound calls to ADO REST and Azure SQL acquire tokens via `@azure/identity` (`DefaultAzureCredential` / `ManagedIdentityCredential`), and GitHub calls go through `getGitHubToken()` in `server/src/lib/github-app.ts`. No hard-coded PATs, cookies, or bearer tokens in source.
- Shell-outs to `az` (`server/src/index.ts:706`, `server/src/index.ts:939`) MUST quote inputs that come from query parameters — see the existing `quotedOrg` / `quotedProject` / `quotedDefId` pattern at `server/src/index.ts:681-684`.
- Persistent runtime state belongs under `process.env.PERSISTENT_DATA_PATH || server/data/` (`server/src/index.ts:117`). Do not invent parallel storage paths.
- Build for production uses the root `npm run build` chain (`package.json:11`), which depends on `server/public/` being writable and overwritten. Don't hand-edit `server/public/` outputs that the build will clobber.

## Forbidden in committed code

- No new top-level dependencies in `package.json`, `server/package.json`, or `client/package.json` without an entry in `docs/decisions.md` explaining why.
- No committed `.env` files or credentials. `.gitignore:16-18` enforces this; reviewers reject anything that slips through.
- No committed runtime state under `server/data/*.json` — already gitignored at `.gitignore:31`. These are user-managed.
- Do not bypass `requireAdmin` on a mutating endpoint, even temporarily for debugging.
- Do not weaken `strict` / `noUnusedLocals` / related flags in `tsconfig.json` to land a change. Fix the type, or accept the lint debt.
- Server-side `console.log` is fine and is the project's primary log surface — but do not paste production secrets (tokens, cookies, full request bodies with credentials) into log lines.

## Suggested (not required)

- TODOs in source code are easier to track when they include an owner: `TODO(@you): ...` or `TODO(LIN-1234): ...`. Required format is your team's call, not harness-kit's.
- Client `eslint` (`npm --prefix client run lint`) currently reports preexisting errors in `client/src/App.tsx`. New client work should not add to that count; carve out a feature in `features.json` to clean them up before re-enabling lint inside `make check`.
