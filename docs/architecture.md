# Architecture — azure-pipeline-dashboard-local

> Keep this short and current. If it disagrees with the code, the code wins
> (and this doc needs updating). Stale docs are worse than no docs (L03).

## One-paragraph overview

A single-page React 19 dashboard (`client/src/App.tsx`) talks to an Express 5 backend (`server/src/index.ts`) over `/api/*`. The backend fetches build/run history from two upstream systems — Azure DevOps (`contoso.visualstudio.com/MobileApps`) and GitHub Actions (`contoso-mobile/*`) — computes queue/duration/failure stats per pipeline, runs a periodic scheduler that posts Teams and IcM alerts, and reads CD package-size telemetry from an Azure SQL database (`copilot-pkgsize-db-srv`). Used by the Microsoft mobile pipelines team via `pipelines.example.com`.

## Layers (boundaries are enforced)

```
browser (React/Vite SPA)
    │
    │  HTTPS  /api/*
    ▼
Express app (server/src/index.ts)
    │
    ├── auth middleware  (server/src/middleware/auth.ts)
    │      Easy Auth header → req.user → requireAdmin gate
    │
    ├── route handlers   (in index.ts and server/src/routes/*.ts)
    │      shape requests, format responses, manage in-process cache
    │
    ├── lib/             (pure-ish helpers: fetcher, github-app, sql-pool)
    │      external I/O and token acquisition
    │
    └── scheduler        (server/src/scheduler.ts)
           background loop: fetch stats → evaluate alerts → POST to Teams / IcM
                                ▲
                                │
                  external systems (no direct UI access)
                  ── Azure DevOps REST + `az pipelines` CLI
                  ── GitHub REST API (App or PAT)
                  ── Azure SQL (cd-package-size-db) via `mssql`
                  ── Azure Identity (DefaultAzureCredential / ManagedIdentityCredential)
```

- **client (`client/src/`)**: SPA. No direct knowledge of ADO or GitHub APIs — it only calls the server's `/api/*` surface.
- **server routes (`server/src/index.ts`, `server/src/routes/`)**: HTTP entry points. Validate query params, look up the in-memory cache (`server/src/index.ts:472`), and dispatch to `lib/`.
- **server lib (`server/src/lib/`)**: external integration. `fetcher.ts` talks to ADO/GitHub, `github-app.ts` mints GitHub installation tokens, `sql-pool.ts` opens AAD-token-authenticated SQL connections.
- **scheduler (`server/src/scheduler.ts`)**: time-driven; reads dashboard config from `server/data/dashboards.json`, computes stats, evaluates alert conditions, and ships outbound webhooks.

**Forbidden**:

- Client code reaching past `/api/*` to ADO or GitHub directly (it doesn't have credentials anyway, but don't add proxies that leak tokens).
- Route handlers calling the SQL pool, ADO, or GitHub directly without going through `lib/` — keep the integration code in one place.
- `lib/` files importing from `routes/` or from `scheduler.ts` (reverse dependency).

## Cross-cutting concerns

- **Logging**: `console.log` / `console.error` everywhere — Azure App Service captures stdout/stderr to Log Stream. The convention is a bracketed prefix (`[Server Init]`, `[Cache Hit]`, `[Diagnostic]`, `[Alert]`). See `server/src/index.ts:23` onward for the dominant style.
- **Config**: env vars loaded via `dotenv` at startup (`server/src/index.ts:51`). Local dev reads `server/.env`; deployed envs use App Service Configuration (see `DEPLOY.md:60`). Defaults are inlined (e.g., `DEFAULT_ORG_URL` at `server/src/index.ts:142`).
- **Auth**: Azure App Service Easy Auth. Identity arrives in the `x-ms-client-principal-name` header; `checkAuth` middleware (`server/src/middleware/auth.ts:21`) populates `req.user` for every request, and `requireAdmin` (`server/src/middleware/auth.ts:48`) gates mutating endpoints. Locally, `DEV_USER_EMAIL` simulates an identity.
- **Errors**: process-level handlers for `uncaughtException` and `unhandledRejection` log + exit after 1 s flush (`server/src/index.ts:79-96`). Per-route handlers wrap external calls in try/catch and return JSON `{ error, details }` shapes.
- **Caching**: a single in-process `Map` (`server/src/index.ts:472`, TTL 30 min) is shared across run-list, timeline, GitHub-jobs, and queue-time endpoints. A periodic cleanup loop (`server/src/index.ts:477-491`) prunes expired entries hourly. There is no Redis / external cache.
- **Persistence**: JSON files under `process.env.PERSISTENT_DATA_PATH || server/data/` (alert state, dashboard config, layouts) — see `server/src/index.ts:117`. Package-size data lives in Azure SQL (`server/src/lib/sql-pool.ts`).
- **Observability**: Log Stream in Azure Portal is the primary surface. There is no Application Insights wiring; alerts to `#mobile-pipeline-alert` and IcM are the proactive channel.

## External dependencies

| Dependency | Used for | Failure mode |
|---|---|---|
| Azure DevOps REST API (`contoso.visualstudio.com/MobileApps`, `_apis/build/builds`, `_apis/build/builds/{id}/timeline`) | pipeline run history + per-build stage timelines | Calls return non-2xx → handler returns `500 { error, details }` (`server/src/index.ts:846`); cache continues to serve stale data within TTL. |
| `az` CLI (`az pipelines runs list`, `az rest`) | local-dev path when Managed Identity is unavailable | Missing or non-PATH `az` returns `ENOENT` → `500` with a guidance message (`server/src/index.ts:855`). Production uses Managed Identity instead. |
| GitHub REST API (`api.github.com/repos/.../actions/runs`, `.../jobs`) | GitHub Actions run/job/queue-time data | 401/403 from auth flips `getAuthFailureState` and triggers an auth alert (`server/src/lib/github-app.ts`); rate-limit is checked before fan-out. |
| Azure SQL — `copilot-pkgsize-db-srv` / `cd-package-size-db` | package-size dashboard endpoints (`server/src/routes/package-size.ts`) | Pool init failures are logged; subsequent calls retry on next request (`server/src/lib/sql-pool.ts:62-68`). Affects only the package-size cards. |
| `@azure/identity` (`DefaultAzureCredential` / `ManagedIdentityCredential`) | acquires AAD tokens for ADO REST and SQL | Token fetch failures throw → bubble to the 500 handler. App Service uses System-Assigned Managed Identity by default (`server/src/lib/sql-pool.ts:19`). |
| Outgoing Teams Incoming Webhook (`#mobile-pipeline-alert`) | scheduler alert delivery | POST failures are recorded in alert history (`AlertHistoryEntry.success=false`). Local dev is muted by default (`server/src/index.ts:129`). |
| IcM webhook | high-severity / consecutive-failure alerts | Same pattern: failure recorded but does not crash the scheduler. |
