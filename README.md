# Azure DevOps Pipeline Dashboard

**Live demo**: [bojun-vvibe.github.io/mobile-pipeline-dashboard](https://bojun-vvibe.github.io/mobile-pipeline-dashboard/)

A web app for monitoring Azure DevOps classic build pipelines and GitHub Actions
workflows. This public repository is a mock-data sample (no backend, no real
credentials) of an internal monitoring tool, kept as a portfolio showcase of an
AI-native development harness.

## Live demo (mock data, on GitHub Pages)

A fully self-contained showcase build runs in the browser with **no backend** —
every `/api/*` call is served from realistic, in-browser mock data. It is the
artifact produced by this repo's AI-native development harness, published as a
live sample.

- **Demo URL**: [`https://bojun-vvibe.github.io/mobile-pipeline-dashboard/`](https://bojun-vvibe.github.io/mobile-pipeline-dashboard/)
- One-command local preview: `cd client && npm install && npm run dev:demo`
- The demo is auto-deployed by [`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml)
  on every push to `main`.

> How it works: when built with `VITE_DEMO=true` (`npm run build:demo`),
> `client/src/main.tsx` installs [`client/src/mock/mockApi.ts`](./client/src/mock/mockApi.ts),
> which patches `window.fetch` and generates deterministic pipeline runs, merge
> queues, and stage timelines. The normal server build is unaffected. Dashboard
> edits in the demo persist to `localStorage`.

## Capabilities: Accessibility & Compliance

- **Deployed in an Azure Resource Group**, ensuring access compliance.
- **Managed Identity + Service Connection**, enforcing data compliance.
- **AAD login required**, protecting production data privacy.

## Project Structure

- **`client/`**: Frontend React application (Vite + TypeScript).
- **`server/`**: Backend Express application (Node.js + TypeScript).
- **`build_deploy.sh` / `build_deploy_artifact.ps1`**: Scripts to build and package the application for deployment.
- **`.github/`**: GitHub workflows, policies, and access control lists.

## Features

- **Pipeline cards**: Observable success rates, efficiency and trends.
- **Flexible filters**: Filter by time range, run, and branch.
- **Merge queue**: Mini-cards show real-time queue size and duration visibility.
- **Alert systems**: Supports multiple alert types and notifications to `#mobile-pipeline-alert`.
- **UI**: Dark, tech-style UI with draggable and resizable dashboard cards.
- **Access Control**: Repository access is managed via `.github/acl/access.yml`.

## What’s Next

- Code accessibility & CI/CD deployment
- More card & alert types & metrics
- Access management & control
- Expansion to Github action, Mac pipelines etc..

## Requirements

- Node.js 20.19+ is recommended (Vite 7 requires Node 20+).
- **Azure CLI (`az`)**: Required for local development. Must be installed and configured with access to your Azure DevOps organization and project.
  - Run `az login` to authenticate.
- **Managed Identity (Optional)**: In deployed environments, the app can use Azure Managed Identity instead of CLI.

## Configuration

By default, the backend assumes:

- Organization URL: `https://contoso.visualstudio.com`
- Project: `MobileApps`

You can override these with environment variables in a `.env` file or system environment:
- `AZ_ORG_URL`
- `AZ_PROJECT`
- `USE_MANAGED_IDENTITY` (Set to `true` to use Managed Identity instead of `az` CLI)

## Setup

From the project root:

```bash
npm run install-all
```

## Running in development

In one terminal, from the project root:

```bash
npm run dev
```

This runs:

- Express backend on `http://localhost:4000`
- Vite dev server on `http://localhost:5173` with `/api` proxied to the backend

> Note: If Vite fails to start due to Node 18, please upgrade Node to 20.19+ (or install an LTS version compatible with Vite 7).

## Usage

1. Open `http://localhost:5173` in your browser.
2. Click the "+" / "Create dashboard" button.
3. Enter a friendly pipeline name and the `definitionId` from your Azure DevOps URL, e.g.
   - URL: `https://contoso.visualstudio.com/MobileApps/_build?definitionId=50210`
   - Definition ID: `50210`
4. The dashboard will query the backend for the latest 20 runs using `az pipelines runs list` and show:
   - Current status (most recent run)
   - Count of queued / running / completed / canceled / failed
   - Average queued wait time for currently queued runs
   - Average duration for completed successful runs

All dashboards are stored locally in `localStorage` in your browser.

## Deployment

This project includes scripts for packaging and deploying to Azure App Service.
See [DEPLOY.md](./DEPLOY.md) for detailed deployment instructions, including how to deploy without `az` CLI on the target environment.
