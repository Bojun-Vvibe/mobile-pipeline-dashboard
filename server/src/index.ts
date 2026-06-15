import express from 'express';
import cors from 'cors';
import { exec } from 'child_process';
import { promisify } from 'util';
import axios from 'axios';
import * as cheerio from 'cheerio';
import * as dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { DefaultAzureCredential, ManagedIdentityCredential } from '@azure/identity';
import { checkAuth, requireAdmin, ADMIN_EMAILS, reloadAdminEmails } from './middleware/auth';
import { runSchedulerOnce, PipelineDashboardItem, loadAlertState, saveAlertState, makeAlertCooldownKey, PipelineAlertConfig, sendIcmAlert } from './scheduler';
import { getGitHubRateLimit, fetchGitHubRateLimitDirect, fetchGithubRuns, fetchAndComputeStats } from './lib/fetcher';
import { getGitHubToken, logGitHubAuthMode, isGitHubAppConfigured, getGitHubAppToken, registerAuthAlertCallback, getAuthFailureState } from './lib/github-app';
import packageSizeRouter from './routes/package-size';

// Try to load .env from the server root (one level up from src)
const envPath = path.resolve(__dirname, '../.env');

// Manual debug check
try {
  if (fs.existsSync(envPath)) {
    console.log(`[Server Init] Found .env at: ${envPath}`);
    const rawContent = fs.readFileSync(envPath, 'utf-8');
    const firstLine = rawContent.split('\n')[0] || '';
    console.log(`[Server Init] File start preview: ${firstLine.substring(0, 20)}...`);

    // Explicitly parse it to ensure it works
    const parsed = dotenv.parse(rawContent);
    if (parsed.GITHUB_COOKIE) {
      console.log(`[Server Init] Manually parsed GITHUB_COOKIE length: ${parsed.GITHUB_COOKIE.length}`);
      process.env.GITHUB_COOKIE = parsed.GITHUB_COOKIE; // Force set
    } else {
      console.log('[Server Init] Manually parsed .env but GITHUB_COOKIE was not found in keys:', Object.keys(parsed));
    }

    // Explicitly load ADMIN_EMAILS and DEV_USER_EMAIL for local dev
    if (parsed.ADMIN_EMAILS) {
        process.env.ADMIN_EMAILS = parsed.ADMIN_EMAILS;
    }
    if (parsed.DEV_USER_EMAIL) {
        process.env.DEV_USER_EMAIL = parsed.DEV_USER_EMAIL;
    }
  } else {
    console.warn(`[Server Init] .env NOT FOUND at: ${envPath}`);
  }
} catch (e) {
  console.error('[Server Init] Error reading .env manually:', e);
}

const result = dotenv.config({ path: envPath });

if (result.error) {
  console.error('[Server Init] Failed to load .env file:', result.error);
} else {
  console.log('[Server Init] .env loaded successfully.');
  if (result.parsed) {
    console.log('[Server Init] Loaded keys:', Object.keys(result.parsed).join(', '));
  }
}

// Reload auth config after dotenv loading to ensure ADMIN_EMAILS are picked up
reloadAdminEmails();

// Log cookie status immediately on startup
const cookie = process.env.GITHUB_COOKIE;
console.log(`[Server Init] GITHUB_COOKIE is ${cookie ? 'Present' : 'MISSING (Length: 0)'}`);
if (cookie) {
  console.log(`[Server Init] Cookie length: ${cookie.length}`);
}

const execAsync = promisify(exec);

// --- Global Error Handlers ---
// Track scheduler health for monitoring
let lastSchedulerRun: number = Date.now();

// Prevent unhandled exceptions from crashing the process silently
process.on('uncaughtException', (error: Error) => {
  console.error('[Fatal] Uncaught Exception:', error);
  console.error('[Fatal] Stack:', error.stack);
  // Give time to flush logs before exiting
  setTimeout(() => {
    process.exit(1);
  }, 1000);
});

// Prevent unhandled promise rejections from crashing silently
process.on('unhandledRejection', (reason: any, promise: Promise<any>) => {
  console.error('[Fatal] Unhandled Rejection at:', promise);
  console.error('[Fatal] Reason:', reason);
  // Give time to flush logs before exiting
  setTimeout(() => {
    process.exit(1);
  }, 1000);
});

console.log('[Server Init] Global error handlers registered');

const app = express();
const port = process.env.PORT || 4000;

app.use(cors());
app.use(express.json({ limit: '5mb' }));

// Auth Middleware: Check user identity on all requests
// This populates req.user but does NOT block access (unless requireAdmin is used later)
app.use(checkAuth as any);

// Detect if running locally (not deployed to Azure)
const IS_LOCAL = !process.env.WEBSITE_SITE_NAME && !process.env.MANAGED_IDENTITY_CLIENT_ID;
console.log(`[Server Init] Environment: ${IS_LOCAL ? 'LOCAL' : 'PRODUCTION'}`);

// --- Local Alert Mute ---
// When running locally, alerts can be muted to prevent conflicts with production.
// Test alerts always go through regardless of mute state.
const ALERT_MUTE_FILE = path.join(process.env.PERSISTENT_DATA_PATH || path.join(__dirname, '../data'), 'alert_mute.json');

function loadAlertMute(): boolean {
    if (!IS_LOCAL) return false; // Production never muted
    try {
        if (fs.existsSync(ALERT_MUTE_FILE)) {
            const data = JSON.parse(fs.readFileSync(ALERT_MUTE_FILE, 'utf-8'));
            return !!data.muted;
        }
    } catch (e) {
        console.error('[Alert Mute] Failed to load mute state:', e);
    }
    return true; // Default: muted on local to be safe
}

function saveAlertMute(muted: boolean): void {
    try {
        const dir = path.dirname(ALERT_MUTE_FILE);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(ALERT_MUTE_FILE, JSON.stringify({ muted }, null, 2));
    } catch (e) {
        console.error('[Alert Mute] Failed to save mute state:', e);
    }
}

const DEFAULT_ORG_URL = process.env.AZ_ORG_URL || process.env.ADO_ORG_URL || 'https://contoso.visualstudio.com';
const DEFAULT_PROJECT = process.env.AZ_PROJECT || process.env.ADO_PROJECT || 'MobileApps';
const GITHUB_COOKIE = process.env.GITHUB_COOKIE || '';

const rawAzCli = process.env.AZ_CLI;
const AZ_CLI = rawAzCli ? rawAzCli.trim().replace(/^"(.*)"$/, '$1') : 'az';

// Managed Identity Check
const USE_MANAGED_IDENTITY = !!(process.env.MANAGED_IDENTITY_CLIENT_ID || process.env.StartWithManagedIdentity);
const MANAGED_IDENTITY_CLIENT_ID = process.env.MANAGED_IDENTITY_CLIENT_ID;

export type RunStatus = 'queued' | 'running' | 'completed' | 'failed' | 'canceled' | 'other';

interface PipelineRun {
  id: number;
  state?: string;
  status?: string;
  result?: string;
  queueTime?: string;
  startTime?: string;
  finishTime?: string;
  url?: string;
  sourceBranch?: string;
}

interface PipelineStats {
  definitionId: string;
  name: string;
  orgUrl: string;
  project: string;
  pipelineUrl: string;
  latestRunStatus: RunStatus | null;
  latestRunId: number | null;
  latestRunUrl: string | null;
  latestRunLabel: string | null;
  longestQueuedRunId: number | null;
  longestQueuedRunUrl: string | null;
  longestRunningRunId: number | null;
  longestRunningRunUrl: string | null;
  totals: {
    queued: number;
    running: number;
    completed: number;
    failed: number;
    canceled: number;
    other: number;
  };
  averages: {
    queuedWaitSeconds: number | null;
    completedDurationSeconds: number | null;
    runningDurationSeconds: number | null;
    completedQueueWaitSeconds: number | null;
    completedTotalDurationSeconds: number | null;
    maxQueuedWaitSeconds: number | null;
    maxRunningDurationSeconds: number | null;
  };
  percentiles: {
    completedQueueWaitSeconds: { p50: number | null; p75: number | null; p90: number | null };
    completedDurationSeconds: { p50: number | null; p75: number | null; p90: number | null };
    completedTotalDurationSeconds: { p50: number | null; p75: number | null; p90: number | null };
  };
  rawRuns: PipelineRun[];
}

interface StageTimelineRecord {
  id: string;
  name: string;
  startTime: string | null;
  finishTime: string | null;
  result: string;
  durationSeconds: number;
  orderIndex?: number;
}

interface StageTimelineResponse {
  buildId: number;
  pipelineStartTime: string | null;
  totalWallClockSeconds: number;
  stages: StageTimelineRecord[];
}

interface AvgStageTimelineResponse {
  sampleCount: number;
  avgTotalWallClockSeconds: number;
  stages: (Omit<StageTimelineRecord, 'id' | 'startTime' | 'finishTime' | 'orderIndex'> & {
    avgDurationSeconds: number;
    p50DurationSeconds: number;
    p75DurationSeconds: number;
    p90DurationSeconds: number;
    avgStartOffsetSeconds: number;
    avgFinishOffsetSeconds: number;
    stageSampleCount: number;
    avgOrderIndex: number;
  })[];
}

function calculatePercentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, index)];
}

function mapRunStatus(run: PipelineRun): RunStatus {
  const state = (run.state || run.status || '').toLowerCase();
  const result = (run.result || '').toLowerCase();

  // GitHub: 'status' can be 'queued', 'in_progress', 'completed'
  // ADO: 'state' can be 'queued', 'notStarted', 'inProgress', 'completed'

  if (state === 'queued' || state === 'notstarted' || state === 'pending' || state === 'waiting' || state === 'requested') return 'queued';
  if (state === 'inprogress' || state === 'in_progress' || state === 'cancelling' || state === 'postponed') return 'running';

  if (state === 'completed') {
    // GitHub: conclusion can be 'success', 'failure', 'cancelled', 'skipped', 'timed_out'
    // ADO: result can be 'succeeded', 'failed', 'canceled', 'partiallySucceeded'

    if (result === 'succeeded' || result === 'partiallysucceeded' || result === 'success') return 'completed';
    if (result === 'failed' || result === 'failure' || result === 'timed_out') return 'failed';
    if (result === 'canceled' || result === 'cancelled') return 'canceled';
  }

  return 'other';
}

function parseDate(value?: string): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

function computeStats(definitionId: string, name: string, orgUrl: string, project: string, runs: PipelineRun[]): PipelineStats {
  const isGithub = orgUrl.includes('github.com');
  const cleanOrg = orgUrl.replace(/\/$/, '');

  let pipelineUrl: string;
  if (isGithub) {
      // https://github.com/owner/repo/actions/workflows/workflow.yml
      pipelineUrl = `${cleanOrg}/${project}/actions/workflows/${definitionId}`;
  } else {
      pipelineUrl = `${cleanOrg}/${encodeURIComponent(project)}/_build?definitionId=${definitionId}`;
  }

  const sortedRuns = [...runs].sort((a, b) => {
    const ad = parseDate(a.queueTime || a.startTime || '');
    const bd = parseDate(b.queueTime || b.startTime || '');
    return (bd?.getTime() || 0) - (ad?.getTime() || 0);
  });

  const latest = sortedRuns[0];
  const latestStatus = latest ? mapRunStatus(latest) : null;

  let latestRunUrl: string | null = null;
  if (latest) {
      if (isGithub && latest.url && !latest.url.includes('_apis')) {
          latestRunUrl = latest.url;
      } else {
          latestRunUrl = `${cleanOrg}/${encodeURIComponent(project)}/_build/results?buildId=${latest.id}`;
      }
  }

  const latestRunLabel = latest
    ? `#${(latest as any).buildNumber ?? latest.id}${(latest as any).sourceVersionMessage ? ` • ${(latest as any).sourceVersionMessage}` : ''}`
    : null;

  const totals = {
    queued: 0,
    running: 0,
    completed: 0,
    failed: 0,
    canceled: 0,
    other: 0,
  };

  let totalQueuedWait = 0;
  let queuedCountForAvg = 0;
  let maxQueuedWait = 0;
  let totalCompletedDuration = 0;
  let completedCountForAvg = 0;
  let totalCompletedQueueWait = 0;
  let completedQueueWaitCount = 0;
  let totalCompletedTotalDuration = 0;
  let completedTotalDurationCount = 0;
  let totalRunningDuration = 0;
  let runningCountForAvg = 0;
  let maxRunningDuration = 0;

  const completedQueueWaitValues: number[] = [];
  const completedDurationValues: number[] = [];
  const completedTotalDurationValues: number[] = [];

  let longestQueuedRunId: number | null = null;
  let longestRunningRunId: number | null = null;

  const now = new Date();

  for (const run of runs) {
    const s = mapRunStatus(run);
    totals[s]++;

    if (s === 'queued') {
      const q = parseDate(run.queueTime);
      if (q) {
        const waitSeconds = (now.getTime() - q.getTime()) / 1000;
        totalQueuedWait += waitSeconds;
        queuedCountForAvg++;
        if (waitSeconds > maxQueuedWait) {
          maxQueuedWait = waitSeconds;
          longestQueuedRunId = run.id;
        }
      }
    }

    if (s === 'completed') {
      const start = parseDate(run.startTime);
      const finish = parseDate(run.finishTime);
      if (start && finish) {
        const val = (finish.getTime() - start.getTime()) / 1000;
        totalCompletedDuration += val;
        completedCountForAvg++;
        completedDurationValues.push(val);
      }

      const queue = parseDate(run.queueTime);
      if (queue && start) {
        let val = (start.getTime() - queue.getTime()) / 1000;

        // ADO builds can have multiple attempts (retries) within the same build.
        // queueTime stays at the original queue time, but startTime updates to the latest attempt.
        // This inflates start-queue to include inter-attempt gaps, not real queue wait.
        if (val > 4 * 60 * 60) {
             val = 0;
        }

        totalCompletedQueueWait += val;
        completedQueueWaitCount++;
        completedQueueWaitValues.push(val);
      }

      if (queue && finish) {
        let val = (finish.getTime() - queue.getTime()) / 1000;

        // Same retry-attempt logic: if queue gap > 4h, use run duration only
        if (start) {
            const rawQueueDuration = (start.getTime() - queue.getTime()) / 1000;
            if (rawQueueDuration > 4 * 60 * 60) {
                val = (finish.getTime() - start.getTime()) / 1000;
            }
        }

        totalCompletedTotalDuration += val;
        completedTotalDurationCount++;
        completedTotalDurationValues.push(val);
      }
    }

    if (s === 'running') {
      const start = parseDate(run.startTime);
      if (start) {
        const durationSeconds = (now.getTime() - start.getTime()) / 1000;
        totalRunningDuration += durationSeconds;
        runningCountForAvg++;
        if (durationSeconds > maxRunningDuration) {
          maxRunningDuration = durationSeconds;
          longestRunningRunId = run.id;
        }
      }
    }
  }

  const orgBase = orgUrl.replace(/\/$/, '');
  const projectEnc = encodeURIComponent(project);

  let longestQueuedRunUrl: string | null = null;
  let longestRunningRunUrl: string | null = null;

  if (isGithub) {
      if (longestQueuedRunId != null) longestQueuedRunUrl = `${orgBase}/${project}/actions/runs/${longestQueuedRunId}`;
      if (longestRunningRunId != null) longestRunningRunUrl = `${orgBase}/${project}/actions/runs/${longestRunningRunId}`;
  } else {
      if (longestQueuedRunId != null) longestQueuedRunUrl = `${orgBase}/${projectEnc}/_build/results?buildId=${longestQueuedRunId}`;
      if (longestRunningRunId != null) longestRunningRunUrl = `${orgBase}/${projectEnc}/_build/results?buildId=${longestRunningRunId}`;
  }

  return {
    definitionId,
    name,
    orgUrl,
    project,
    pipelineUrl,
    latestRunStatus: latestStatus,
    latestRunId: latest?.id ?? null,
    latestRunUrl,
    latestRunLabel,
    longestQueuedRunId,
    longestQueuedRunUrl,
    longestRunningRunId,
    longestRunningRunUrl,
    totals,
    averages: {
      queuedWaitSeconds: queuedCountForAvg ? totalQueuedWait / queuedCountForAvg : null,
      completedDurationSeconds: completedCountForAvg ? totalCompletedDuration / completedCountForAvg : null,
      runningDurationSeconds: runningCountForAvg ? totalRunningDuration / runningCountForAvg : null,
      completedQueueWaitSeconds: completedQueueWaitCount ? totalCompletedQueueWait / completedQueueWaitCount : null,
      completedTotalDurationSeconds: completedTotalDurationCount ? totalCompletedTotalDuration / completedTotalDurationCount : null,
      maxQueuedWaitSeconds: queuedCountForAvg ? maxQueuedWait : null,
      maxRunningDurationSeconds: runningCountForAvg ? maxRunningDuration : null,
    },
    percentiles: {
      completedQueueWaitSeconds: {
        p50: calculatePercentile(completedQueueWaitValues, 50),
        p75: calculatePercentile(completedQueueWaitValues, 75),
        p90: calculatePercentile(completedQueueWaitValues, 90),
      },
      completedDurationSeconds: {
        p50: calculatePercentile(completedDurationValues, 50),
        p75: calculatePercentile(completedDurationValues, 75),
        p90: calculatePercentile(completedDurationValues, 90),
      },
      completedTotalDurationSeconds: {
        p50: calculatePercentile(completedTotalDurationValues, 50),
        p75: calculatePercentile(completedTotalDurationValues, 75),
        p90: calculatePercentile(completedTotalDurationValues, 90),
      },
    },
    rawRuns: runs,
  };
}

// --- GITHUB HELPER ---
const cache = new Map<string, { timestamp: number; data: any }>();
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes (increased from 5 minutes for better performance)

// Periodic cache cleanup to prevent memory leaks
// Runs every hour to remove expired entries
setInterval(() => {
  const now = Date.now();
  let cleanedCount = 0;

  for (const [key, value] of cache.entries()) {
    if (now - value.timestamp > CACHE_TTL_MS) {
      cache.delete(key);
      cleanedCount++;
    }
  }

  if (cleanedCount > 0) {
    console.log(`[Cache Cleanup] Removed ${cleanedCount} expired entries. Cache size: ${cache.size}`);
  }
}, 60 * 60 * 1000); // Run every hour

app.get('/api/pipelines/:definitionId/runs', async (req, res) => {
  const definitionId = req.params.definitionId;
  const name = (req.query.name as string) || `Pipeline ${definitionId}`;
  const orgUrl = (req.query.orgUrl as string) || DEFAULT_ORG_URL;
  const proj = (req.query.project as string) || DEFAULT_PROJECT;
  const project = proj;
  const cardType = (req.query.cardType as string) || 'standard';
  const source = (req.query.source as string) || 'ado';

  const windowModeRaw = (req.query.windowMode as string) || 'runs';
  const windowValueRaw = Number.parseInt(req.query.windowValue as string, 10);

  const branchFilterRaw = (req.query.branchFilter as string) || 'all';

  // Cache Key: definitionId + windowMode + windowValue + branchFilter + source
  // We include window params because different windows mean different data.
  const cacheKey = `${definitionId}:${windowModeRaw}:${windowValueRaw}:${branchFilterRaw}:${source}`;

  // Check manual force refresh header
  const forceRefresh = req.get('Cache-Control') === 'no-cache';

  const cached = cache.get(cacheKey);
  if (cached && !forceRefresh) {
    const age = Date.now() - cached.timestamp;
    if (age < CACHE_TTL_MS) {
      console.log(`[Cache Hit] Serving ${definitionId} from server cache (${(age / 1000).toFixed(1)}s old)`);
      res.json(cached.data);
      return;
    } else {
      console.log(`[Cache Stale] Cache for ${definitionId} expired (${(age / 1000).toFixed(1)}s > ${CACHE_TTL_MS / 1000}s). Fetching...`);
    }
  } else if (forceRefresh) {
      console.log(`[Force Refresh] Bypassing cache for ${definitionId}`);
  } else {
      console.log(`[Cache Miss] No cache for ${cacheKey}. Fetching...`);
  }
  const branchFilter: 'all' | 'main' | 'merge-queue' | 'pr' =
    branchFilterRaw === 'main' || branchFilterRaw === 'merge-queue' || branchFilterRaw === 'pr'
      ? (branchFilterRaw as 'main' | 'merge-queue' | 'pr')
      : 'all';

  const windowMode: 'runs' | 'days' = windowModeRaw === 'days' ? 'days' : 'runs';

  let windowValue = Number.isFinite(windowValueRaw) && windowValueRaw > 0 ? windowValueRaw : windowMode === 'runs' ? 20 : 1;
  if (windowMode === 'days') {
    windowValue = Math.min(windowValue, 30);
  } else {
    windowValue = Math.min(windowValue, 200);
  }

  console.log(`[API REQUEST] Fetching for Source=${source}, Definition=${definitionId}, Window=${windowMode}:${windowValue}, Branch=${branchFilter}`);

  try {
    let runs: PipelineRun[] = [];

    if (source === 'github') {
        // Parse owner from orgUrl (expected format: https://github.com/owner)
        // or just expect owner to be passed in orgUrl if simplicity needed.
        // But keeping compat with ADO structure where orgUrl is full URL.
        let owner = orgUrl.replace('https://github.com/', '').replace(/\/$/, '');
        if (owner.includes('/')) owner = owner.split('/')[0]; // Safety check

        console.log(`[Data Fetch] GitHub Action: ${owner}/${project} workflow: ${definitionId}`);

        let topForRuns = 100;
        let windowDays: number | undefined = undefined;

         if (windowMode === 'days') {
             // Use time-range query for better performance
             windowDays = windowValue;
             // Let the GitHub created>= time filter handle scoping;
             // do NOT cap by count so high-frequency repos return all runs in the window.
             topForRuns = Infinity;
         } else {
             const base = windowValue > 0 ? windowValue : 20;
             const multiplier = branchFilter === 'all' ? 2 : 5;
             topForRuns = base * multiplier;
         }
         // Only cap for 'runs' mode; 'days' mode relies on the time-range filter
         if (windowMode !== 'days' && topForRuns > 1500) topForRuns = 1500;
         if (isFinite(topForRuns) && topForRuns < 50) topForRuns = 50;

        const ghToken = await getGitHubToken();
        runs = await fetchGithubRuns(owner, project, definitionId, ghToken, topForRuns, branchFilter, windowDays);

        // Enrich GitHub runs with approximate queue times from job-level sampling
        await sampleAndEnrichQueueTimes(runs, owner, project, 3);

    } else if (USE_MANAGED_IDENTITY) {
      console.log(`[Data Fetch] Using Managed Identity for ${definitionId}`);
      // Managed Identity Logic
      const credential = MANAGED_IDENTITY_CLIENT_ID
        ? new ManagedIdentityCredential(MANAGED_IDENTITY_CLIENT_ID)
        : new DefaultAzureCredential();

      const scope = "499b84ac-1321-427f-aa17-267ca6975798/.default"; // ADO Scope
      const tokenResponse = await credential.getToken(scope);
      const token = tokenResponse.token;

      // Ensure org URL doesn't end with slash
      const cleanOrgUrl = orgUrl.replace(/\/$/, '');
      const encodedProject = encodeURIComponent(project);

      // Increase fetch limit (top) significantly to handle heavy filtering (e.g. branch filters).
      // If we only fetch windowValue * 5 (e.g. 100 runs), but 90% are from other branches,
      // we end up with only 10 valid runs, which breaks trend calculation.
      // We align this with the CLI logic (multiplier 10) or higher.
      let top: number;
      if (windowMode === 'days') {
         // Validated 7-day window issue:
         // If window is "days", we need much more data. If a pipeline runs 100 times/day,
         // 7 days = 700 runs. 14 days (for trend) = 1400 runs.
         // High-volume pipelines (e.g. 1500/day) need >10000 runs for 7 days.
         // However, Azure DevOps API strictly limits 'top' to 5000.
         // If we need more, we rely on the pagination loop below (for REST) or accept the limit (for CLI).
         console.log(`[Data Fetch] WindowMode=days, forcing top=5000 (API limit) for definitionId=${definitionId}`);
         top = 5000;
      } else {
         const base = windowValue > 0 ? windowValue : 20;
         const multiplier = branchFilter === 'all' ? 5 : 20; // Aggressive over-fetch for filtered branches
         top = base * multiplier;
      }

      // Cap at reasonable max to avoid timeouts
      if (top < 200) top = 200;
      if (top > 5000) top = 5000;

      let collectedBuilds: any[] = [];
      let continuationToken: string | undefined;
      let loops = 0;
      const MAX_LOOPS = 10; // Allow multiple pages to reach requested 'top'

      console.log(`[Data Fetch] Starting fetch loop for ${definitionId}. Target top=${top}`);

      do {
          const queryParams = new URLSearchParams();
          queryParams.append('definitions', definitionId);
          queryParams.append('api-version', '7.1');

          // We ask for 'top' every time. If API limits to 1000, it returns 1000 + token.
          // We stop when we have enough collected builds.
          queryParams.append('top', String(top));

          if (continuationToken) {
              queryParams.append('continuationToken', continuationToken);
          }

          const loopUrl = `${cleanOrgUrl}/${encodedProject}/_apis/build/builds?${queryParams.toString()}`;

          // console.log(`[Data Fetch Debug] Fetching page ${loops + 1} for ${definitionId}...`);

          const response = await axios.get(loopUrl, {
            headers: { Authorization: `Bearer ${token}` }
          });

          const pageBuilds = response.data.value || [];
          collectedBuilds.push(...pageBuilds);

          // Header keys are lower-cased by axios/node usually
          continuationToken = response.headers['x-ms-continuationtoken'];
          loops++;

          if (collectedBuilds.length >= top) {
            // console.log(`[Data Fetch Debug] Reached target top. Collected: ${collectedBuilds.length}`);
            break;
          }

      } while (continuationToken && loops < MAX_LOOPS);

      console.log(`[Data Fetch] Finished loop for ${definitionId}. Total Fetched: ${collectedBuilds.length}. Pages: ${loops}`);

      runs = collectedBuilds.map((r: any) => ({
        id: r.id,
        state: r.status, // REST API: status (queued, inProgress...), result (succeeded, failed...)
        status: r.status,
        result: r.result,
        queueTime: r.queueTime,
        startTime: r.startTime,
        finishTime: r.finishTime,
        url: r.url, // Note: REST API url is API url, typically. UI url requires construction or verification.
                    // But 'az pipelines runs list' also returns similar structure.
        sourceBranch: r.sourceBranch,
        buildNumber: r.buildNumber,
        sourceVersionMessage: r.sourceVersionMessage // Verify if this field exists in default REST response
      }));

    } else {
      console.log(`[Data Fetch] Using Azure CLI for ${definitionId}`);
      const quotedOrg = `"${orgUrl.replace(/"/g, '\"')}"`;
      const quotedProject = `"${project.replace(/"/g, '\"')}"`;
      const quotedDefId = `"${definitionId.replace(/"/g, '\"')}"`;
      const cli = AZ_CLI.includes(' ') ? `"${AZ_CLI}"` : AZ_CLI;

      // Decide how many runs to fetch from az.
      // We want branch filtering to happen *before* applying the
      // logical window, e.g. "main 分支最近 50 个". To make that
      // possible, we over-fetch here (up to a reasonable cap),
      // then filter by branch and finally apply the window.
      const MAX_API_TOP = 5000;
      let topForRuns: number;

      if (windowMode === 'runs') {
        const base = windowValue > 0 ? windowValue : 20;
        const multiplier = branchFilter === 'all' ? 2 : 10;
        topForRuns = base * multiplier;
        if (topForRuns < 200) topForRuns = 200;
        if (topForRuns > MAX_API_TOP) topForRuns = MAX_API_TOP;
      } else {
        // For day-based windows (max 30 days today), a fixed
        // over-fetch is usually enough. Max allowed is 5000.
        topForRuns = 5000;
      }

      const cmd = `${cli} pipelines runs list --org ${quotedOrg} --project ${quotedProject} --pipeline-ids ${quotedDefId} --top ${topForRuns} -o json`;

      // Max buffer increased to 200MB to handle large JSON output when fetching 30 days of data
      const { stdout } = await execAsync(cmd, { maxBuffer: 200 * 1024 * 1024 });

      const raw = JSON.parse(stdout) as any[];
      runs = Array.isArray(raw)
        ? raw.map((r) => ({
            id: r.id,
            state: r.state,
            status: r.status,
            result: r.result,
            queueTime: r.queueTime,
            startTime: r.startTime,
            finishTime: r.finishTime,
            url: r.url,
            sourceBranch: (r as any).sourceBranch,
            // These fields are present in az pipelines runs list output for build number and commit message
            // and are used to construct a friendly label for the latest run.
            buildNumber: (r as any).buildNumber,
            sourceVersionMessage: (r as any).sourceVersionMessage,
          }))
        : [];
    }

    // Filter out deleted runs so they are not counted
    // in any statistics or window calculations.
    let runsForStats = (runs || []).filter((run) => {
      const state = (run.state || '').toLowerCase();
      const status = (run.status || '').toLowerCase();
      const result = (run.result || '').toLowerCase();
      return state !== 'deleted' && status !== 'deleted' && result !== 'deleted';
    });

    if (branchFilter !== 'all') {
      runsForStats = runsForStats.filter((run) => {
        const branch = (run as any).sourceBranch?.toLowerCase?.() ?? '';
        if (!branch) return false;

        if (branchFilter === 'main') {
          return branch === 'refs/heads/main' || branch.endsWith('/main') || branch === 'main' || branch === 'master';
        }

        if (branchFilter === 'merge-queue') {
          return branch.includes('gh-readonly-queue') || branch.includes('merge-queue');
        }

        // GitHub often returns 'refs/heads/...' or just branch names
        // PR branches in ADO: 'refs/pull/...'
        // GitHub PR events don't strictly have a "branch" in the same way for workflow_runs sometimes,
        // but 'head_branch' usually holds the feature branch name.
        if (branchFilter === 'pr') {
             // Treat anything that is NOT 'main' AND NOT 'merge-queue' as a PR (feature branch)
             const isMain = branch === 'refs/heads/main' || branch.endsWith('/main') || branch === 'main' || branch === 'master';
             const isMergeQueue = branch.includes('gh-readonly-queue') || branch.includes('merge-queue');
             return !isMain && !isMergeQueue;
        }

        return true;
      });
    }

    let runsForRaw = runsForStats;

    if (windowMode === 'days' && windowValue > 0) {
      const now = new Date();
      const cutoff = now.getTime() - windowValue * 24 * 60 * 60 * 1000;

      const isEfficiency = cardType === 'efficiency' || cardType === 'stage-breakdown';
      const rawCutoff = isEfficiency
        ? now.getTime() - windowValue * 2 * 24 * 60 * 60 * 1000
        : cutoff;

      runsForRaw = runsForStats.filter((run) => {
        const when = parseDate(run.queueTime || run.startTime || '');
        return when != null && when.getTime() >= rawCutoff;
      });

      runsForStats = runsForStats.filter((run) => {
        const when = parseDate(run.queueTime || run.startTime || '');
        return when != null && when.getTime() >= cutoff;
      });
    }

    if (windowMode === 'runs' && windowValue > 0) {
      // Take the latest N non-deleted runs by time, matching
      // the sort order used inside computeStats.
      const sortedByTime = [...runsForStats].sort((a, b) => {
        const ad = parseDate(a.queueTime || a.startTime || '');
        const bd = parseDate(b.queueTime || b.startTime || '');
        return (bd?.getTime() || 0) - (ad?.getTime() || 0);
      });

      runsForStats = sortedByTime.slice(0, windowValue);

      const isEfficiency = cardType === 'efficiency' || cardType === 'stage-breakdown';
      // Ensure we fetch enough runs for:
      // 1. Efficiency/Trend comparisons (need 2x window)
      // 2. Alert reliability during peaks (need fixed buffer, e.g. 50)
      const neededForEfficiency = isEfficiency ? windowValue * 2 : windowValue;
      const MIN_RAW_RUNS_FOR_ALERTS = 50;

      const rawLimit = Math.max(neededForEfficiency, MIN_RAW_RUNS_FOR_ALERTS);
      runsForRaw = sortedByTime.slice(0, rawLimit);
    }

    const stats = computeStats(definitionId, name, orgUrl, project, runsForStats);
    stats.rawRuns = runsForRaw;

    // --- DIAGNOSTIC LOGGING ---
    console.log(`[Diagnostic] Pipeline ${definitionId} (${windowMode}=${windowValue}) - Runs fetched: ${runs?.length || 0}`);
    if (runs && runs.length > 0) {
        const oldest = runs[runs.length - 1];
        const newest = runs[0];
        const oldestDate = parseDate(oldest.queueTime || oldest.startTime || '');
        const newestDate = parseDate(newest.queueTime || newest.startTime || '');

        console.log(`[Diagnostic] Pipeline ${definitionId} (${windowMode}=${windowValue})`);
        console.log(`   Fetched Count: ${runs.length}`);
        console.log(`   Time Range: ${newestDate?.toISOString()} to ${oldestDate?.toISOString()}`);
        console.log(`   Filtered (Branch=${branchFilter}): ${runsForStats.length} runs`);

        if (windowMode === 'days') {
             const neededDays = windowValue * 2;
             const cutoffNeeded = new Date(new Date().getTime() - neededDays * 24 * 60 * 60 * 1000);
             if (oldestDate && oldestDate > cutoffNeeded) {
                 console.warn(`[Diagnostic WARNING] Insufficient history! We have data back to ${oldestDate.toISOString()} but need ${cutoffNeeded.toISOString()} for full trend calculation.`);
             } else {
                 console.log(`[Diagnostic] History coverage looks sufficient.`);
             }
        }
    }
    // ---------------------------

    // Update Cache
    cache.set(cacheKey, { timestamp: Date.now(), data: stats });
    console.log(`[Cache Update] Stored ${definitionId} in cache (TTL 5m)`);

    res.json(stats);
  } catch (error: any) {
    console.error('Error fetching pipeline runs via az:', {
      message: error?.message || error,
      code: error?.code,
      syscall: error?.syscall,
      path: error?.path,
      spawnargs: error?.spawnargs,
      azCli: AZ_CLI,
    });

    if (error?.code === 'ENOENT' || error?.code === 'EINVAL') {
      res.status(500).json({
        error: 'Failed to fetch pipeline runs via az CLI',
        details:
          'Azure CLI executable not found or invalid. Ensure az is installed, on PATH, or set AZ_CLI to the full az path without surrounding quotes.',
      });
      return;
    }

    res.status(500).json({
      error: 'Failed to fetch pipeline runs via az CLI',
      details: error?.message || String(error),
    });
  }
});

// --- TIMELINE HELPERS ---

async function runWithLimit<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>) {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let index = 0;

  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const current = index++;
      try {
        const value = await worker(items[current]);
        results[current] = { status: 'fulfilled', value } as PromiseFulfilledResult<R>;
      } catch (reason) {
        results[current] = { status: 'rejected', reason } as PromiseRejectedResult;
      }
    }
  });

  await Promise.all(workers);
  return results;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

// Fetch and parse stage records for a single build, with per-build server-side cache.
async function fetchBuildStages(
  buildId: string,
  orgUrl: string,
  project: string,
): Promise<StageTimelineRecord[]> {
  const cacheKey = `timeline:${buildId}`;
  const cached = cache.get(cacheKey);
  if (cached) {
    const age = Date.now() - cached.timestamp;
    if (age < CACHE_TTL_MS) return cached.data.stages as StageTimelineRecord[];
  }

  const cleanOrgUrl = orgUrl.replace(/\/$/, '');
  const encodedProject = encodeURIComponent(project);
  const timelineUrl = `${cleanOrgUrl}/${encodedProject}/_apis/build/builds/${buildId}/timeline?api-version=7.1`;

  let records: any[] = [];

  if (USE_MANAGED_IDENTITY) {
    const credential = MANAGED_IDENTITY_CLIENT_ID
      ? new ManagedIdentityCredential(MANAGED_IDENTITY_CLIENT_ID)
      : new DefaultAzureCredential();
    const scope = '499b84ac-1321-427f-aa17-267ca6975798/.default';
    const tokenResponse = await credential.getToken(scope);
    const response = await axios.get(timelineUrl, {
      headers: { Authorization: `Bearer ${tokenResponse.token}` },
    });
    records = response.data?.records || [];
  } else {
    const cli = AZ_CLI.includes(' ') ? `"${AZ_CLI}"` : AZ_CLI;
    const { stdout } = await execAsync(
      `${cli} rest --method get --url "${timelineUrl}" --resource "499b84ac-1321-427f-aa17-267ca6975798"`,
      { maxBuffer: 10 * 1024 * 1024 },
    );
    records = JSON.parse(stdout)?.records || [];
  }

  const stageRecords = records.filter((r: any) => r.type === 'Stage');
  const stages: StageTimelineRecord[] = stageRecords
    .map((r: any, idx: number) => {
      const start = r.startTime ? new Date(r.startTime) : null;
      const finish = r.finishTime ? new Date(r.finishTime) : null;
      const durationSeconds =
        start && finish && finish > start ? (finish.getTime() - start.getTime()) / 1000 : 0;
      return {
        id: r.id,
        name: r.name,
        startTime: r.startTime ?? null,
        finishTime: r.finishTime ?? null,
        result: r.result ?? '',
        durationSeconds,
        orderIndex: idx,
      };
    })
    .sort((a: StageTimelineRecord, b: StageTimelineRecord) => {
      const at = a.startTime ? new Date(a.startTime).getTime() : 0;
      const bt = b.startTime ? new Date(b.startTime).getTime() : 0;
      return at - bt;
    });

  // Cache the single-build result so both single and avg endpoints benefit
  const startTimes = records.filter((r: any) => r.startTime).map((r: any) => new Date(r.startTime).getTime());
  const finishTimes = records.filter((r: any) => r.finishTime).map((r: any) => new Date(r.finishTime).getTime());
  const pipelineStart = startTimes.length ? Math.min(...startTimes) : null;
  const pipelineFinish = finishTimes.length ? Math.max(...finishTimes) : null;
  const totalWallClockSeconds =
    pipelineStart && pipelineFinish ? (pipelineFinish - pipelineStart) / 1000 : 0;

  cache.set(cacheKey, {
    data: {
      buildId: Number(buildId),
      pipelineStartTime: pipelineStart ? new Date(pipelineStart).toISOString() : null,
      totalWallClockSeconds,
      stages,
    } as StageTimelineResponse,
    timestamp: Date.now(),
  });

  return stages;
}

// --- TIMELINE ENDPOINT ---
// Returns stage timing for a single ADO build run (used by EfficiencyCard back face)
app.get('/api/pipelines/:buildId/timeline', async (req, res) => {
  const buildId = req.params.buildId;
  const orgUrl = (req.query.orgUrl as string) || DEFAULT_ORG_URL;
  const project = (req.query.project as string) || DEFAULT_PROJECT;

  // Check cache (fetchBuildStages also caches, but check here to avoid function call overhead)
  const cacheKey = `timeline:${buildId}`;
  const forceRefresh = req.get('Cache-Control') === 'no-cache';
  if (!forceRefresh) {
    const cached = cache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      res.json(cached.data);
      return;
    }
  }

  try {
    await fetchBuildStages(buildId, orgUrl, project);
    // fetchBuildStages already populated the cache; read it back to get full response shape
    const cached = cache.get(cacheKey);
    res.json(cached!.data);
  } catch (error: any) {
    console.error('[Timeline] Error fetching timeline:', error?.message || error);
    res.status(500).json({
      error: 'Failed to fetch pipeline timeline',
      details: error?.message || String(error),
    });
  }
});

// --- TIMELINE AVG ENDPOINT ---
// Returns averaged stage timings across multiple builds within a time window.
// Query params: buildIds (comma-separated), orgUrl, project
app.get('/api/pipelines/timeline-avg', async (req, res) => {
  const rawIds = (req.query.buildIds as string) || '';
  const buildIds = rawIds.split(',').map(s => s.trim()).filter(Boolean);
  if (buildIds.length === 0) {
    res.status(400).json({ error: 'buildIds query param is required' });
    return;
  }


  const orgUrl = (req.query.orgUrl as string) || DEFAULT_ORG_URL;
  const project = (req.query.project as string) || DEFAULT_PROJECT;

  // Cache key based on sorted ids so order doesn't matter
  const cacheKey = `timeline-avg:${[...buildIds].sort().join(',')}`;
  const forceRefresh = req.get('Cache-Control') === 'no-cache';
  if (!forceRefresh) {
    const cached = cache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      res.json(cached.data);
      return;
    }
  }

  try {
    // Fetch builds with limited concurrency to avoid resource spikes
    const limit = USE_MANAGED_IDENTITY ? 12 : 4;
    const results = await runWithLimit(buildIds, limit, (id) =>
      withTimeout(fetchBuildStages(id, orgUrl, project), 15000, `timeline ${id}`)
    );

    const successful = results
      .filter((r): r is PromiseFulfilledResult<StageTimelineRecord[]> => r.status === 'fulfilled')
      .map(r => r.value)
      .filter(stages => stages.length > 0);

    if (successful.length === 0) {
      res.json({ sampleCount: 0, avgTotalWallClockSeconds: 0, stages: [] } as AvgStageTimelineResponse);
      return;
    }

    // Aggregate: sum durations and offsets per stage name across all builds
    // Only accumulate time-based values for stages that have valid startTime; always accumulate orderIndex
    const stageAccum = new Map<string, { durations: number[]; startOffsets: number[]; finishOffsets: number[]; orderIndices: number[] }>();
    const wallClocks: number[] = [];

    for (const stages of successful) {
      const starts = stages.map(s => s.startTime).filter(Boolean).map(t => new Date(t as string).getTime());
      const finishes = stages.map(s => s.finishTime).filter(Boolean).map(t => new Date(t as string).getTime());
      const pipelineStart = starts.length ? Math.min(...starts) : null;
      if (starts.length && finishes.length) {
        wallClocks.push((Math.max(...finishes) - Math.min(...starts)) / 1000);
      }

      for (const stage of stages) {
        const startMs = stage.startTime ? new Date(stage.startTime).getTime() : null;
        const finishMs = stage.finishTime ? new Date(stage.finishTime).getTime() : null;
        const hasValidStart = pipelineStart != null && startMs != null;
        const startOffset = hasValidStart ? (startMs! - pipelineStart!) / 1000 : null;
        const finishOffset = pipelineStart != null && finishMs != null
          ? (finishMs - pipelineStart) / 1000
          : startOffset != null ? startOffset + stage.durationSeconds : null;
        const existing = stageAccum.get(stage.name);
        if (existing) {
          if (stage.durationSeconds > 0) existing.durations.push(stage.durationSeconds);
          if (startOffset != null) existing.startOffsets.push(startOffset);
          if (finishOffset != null) existing.finishOffsets.push(finishOffset);
          existing.orderIndices.push(stage.orderIndex ?? 999);
        } else {
          stageAccum.set(stage.name, {
            durations: stage.durationSeconds > 0 ? [stage.durationSeconds] : [],
            startOffsets: startOffset != null ? [startOffset] : [],
            finishOffsets: finishOffset != null ? [finishOffset] : [],
            orderIndices: [stage.orderIndex ?? 999],
          });
        }
      }
    }

    const avgStages = Array.from(stageAccum.entries())
      .map(([name, acc]) => {
        const avg = (arr: number[]) => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
        const pct = (arr: number[], p: number) => {
          if (!arr.length) return 0;
          const sorted = [...arr].sort((a, b) => a - b);
          return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];
        };
        const avgDurationSeconds = avg(acc.durations);
        const avgStartOffsetSeconds = avg(acc.startOffsets);
        const avgFinishOffsetSeconds = avg(acc.finishOffsets);
        const avgOrderIndex = avg(acc.orderIndices);
        return {
          name,
          result: 'succeeded',
          avgDurationSeconds,
          p50DurationSeconds: pct(acc.durations, 50),
          p75DurationSeconds: pct(acc.durations, 75),
          p90DurationSeconds: pct(acc.durations, 90),
          durationSeconds: avgDurationSeconds,
          avgStartOffsetSeconds,
          avgFinishOffsetSeconds,
          stageSampleCount: acc.orderIndices.length,
          avgOrderIndex,
        };
      })
      .sort((a, b) => {
        const aHasStart = a.avgStartOffsetSeconds > 0 || a.avgFinishOffsetSeconds > 0;
        const bHasStart = b.avgStartOffsetSeconds > 0 || b.avgFinishOffsetSeconds > 0;
        if (aHasStart && bHasStart) return a.avgStartOffsetSeconds - b.avgStartOffsetSeconds;
        if (aHasStart) return -1;
        if (bHasStart) return 1;
        return a.avgOrderIndex - b.avgOrderIndex;
      });

    const avgWallClock = wallClocks.length
      ? wallClocks.reduce((a, b) => a + b, 0) / wallClocks.length
      : 0;

    const responseData: AvgStageTimelineResponse = {
      sampleCount: successful.length,
      avgTotalWallClockSeconds: avgWallClock,
      stages: avgStages,
    };

    console.log(`[Timeline-Avg] BuildIds ${buildIds.length} stages:`, avgStages.map(s => `${s.name}|start=${s.avgStartOffsetSeconds}|dur=${s.avgDurationSeconds}`));

    cache.set(cacheKey, { timestamp: Date.now(), data: responseData });
    res.json(responseData);
  } catch (error: any) {
    console.error('[Timeline-Avg] Error:', error?.message || error);
    res.status(500).json({
      error: 'Failed to fetch averaged timeline',
      details: error?.message || String(error),
    });
  }
});

// Fetch GitHub workflow run jobs and return as StageTimelineRecord-compatible array
async function fetchGithubRunJobs(runId: string, owner: string, repo: string): Promise<StageTimelineRecord[]> {
  const cacheKey = `gh-jobs:${runId}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return cached.data as StageTimelineRecord[];
  }

  const url = `https://api.github.com/repos/${owner}/${repo}/actions/runs/${runId}/jobs?per_page=100`;
  const ghToken = await getGitHubToken();
  const response = await axios.get(url, {
    headers: {
      Authorization: ghToken ? `Bearer ${ghToken}` : undefined,
      Accept: 'application/vnd.github.v3+json',
    },
  });

  const jobs: any[] = response.data?.jobs || [];
  const stages: StageTimelineRecord[] = jobs
    .filter((j: any) => j.started_at)
    .map((j: any, idx: number) => {
      const start = j.started_at ? new Date(j.started_at) : null;
      const finish = j.completed_at ? new Date(j.completed_at) : null;
      const durationSeconds = start && finish && finish > start ? (finish.getTime() - start.getTime()) / 1000 : 0;
      return {
        id: String(j.id),
        name: j.name,
        startTime: j.started_at ?? null,
        finishTime: j.completed_at ?? null,
        result: j.conclusion ?? '',
        durationSeconds,
        orderIndex: idx,
      };
    })
    .sort((a, b) => {
      const at = a.startTime ? new Date(a.startTime).getTime() : 0;
      const bt = b.startTime ? new Date(b.startTime).getTime() : 0;
      return at - bt;
    });

  cache.set(cacheKey, { timestamp: Date.now(), data: stages });
  return stages;
}

// Fetch job-level queue time for a single GitHub run.
// Queue time = max(job.started_at - job.created_at) across all jobs in the run.
// This represents the longest runner wait time, which is the actual bottleneck.
async function fetchRunQueueTime(runId: string, owner: string, repo: string): Promise<number> {
  const cacheKey = `gh-queue:${runId}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return cached.data as number;
  }

  const url = `https://api.github.com/repos/${owner}/${repo}/actions/runs/${runId}/jobs?per_page=100`;
  const ghToken = await getGitHubToken();
  const response = await axios.get(url, {
    headers: {
      Authorization: ghToken ? `Bearer ${ghToken}` : undefined,
      Accept: 'application/vnd.github.v3+json',
    },
  });

  const jobs: any[] = response.data?.jobs || [];
  let maxQueueSeconds = 0;

  for (const j of jobs) {
    if (!j.created_at || !j.started_at) continue;
    const created = new Date(j.created_at).getTime();
    const started = new Date(j.started_at).getTime();
    if (isNaN(created) || isNaN(started)) continue;
    const queueSec = (started - created) / 1000;
    // Only count positive values under 4h (job-level rerun can inflate this)
    if (queueSec > 0 && queueSec < 4 * 3600) {
      maxQueueSeconds = Math.max(maxQueueSeconds, queueSec);
    }
  }

  cache.set(cacheKey, { timestamp: Date.now(), data: maxQueueSeconds });
  return maxQueueSeconds;
}

// Sample a few runs per day, fetch job-level queue times, and write
// the per-day average back into all successful runs' queueTime field.
// This gives the efficiency chart approximate queue data for GitHub Actions.
async function sampleAndEnrichQueueTimes(
  runs: PipelineRun[],
  owner: string,
  repo: string,
  samplesPerDay: number = 3
): Promise<void> {
  // Group successful runs by date (YYYY-MM-DD)
  const byDay = new Map<string, PipelineRun[]>();
  for (const run of runs) {
    const result = (run.result || '').toLowerCase();
    if (result !== 'success' && result !== 'succeeded' && result !== 'partiallysucceeded') continue;
    const dateStr = run.startTime || run.queueTime;
    if (!dateStr) continue;
    const day = new Date(dateStr).toISOString().slice(0, 10);
    const arr = byDay.get(day) || [];
    arr.push(run);
    byDay.set(day, arr);
  }

  // Select evenly-spaced samples from each day
  const sampled: PipelineRun[] = [];
  for (const [, dayRuns] of byDay) {
    dayRuns.sort((a, b) =>
      new Date(a.startTime || '').getTime() - new Date(b.startTime || '').getTime()
    );
    if (dayRuns.length <= samplesPerDay) {
      sampled.push(...dayRuns);
    } else {
      const indices = new Set<number>();
      for (let i = 0; i < samplesPerDay; i++) {
        indices.add(Math.round(i * (dayRuns.length - 1) / (samplesPerDay - 1)));
      }
      for (const idx of indices) sampled.push(dayRuns[idx]);
    }
  }

  if (sampled.length === 0) return;

  // Fetch queue times concurrently (max 6 in parallel)
  const results = await runWithLimit(sampled, 6, (run) =>
    withTimeout(fetchRunQueueTime(String(run.id), owner, repo), 10000, `queue-${run.id}`)
  );

  // Build per-day average queue time from samples
  const dayQueueSums = new Map<string, { total: number; count: number }>();
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    if (r.status !== 'fulfilled' || r.value <= 0) continue;
    const run = sampled[i];
    const day = new Date(run.startTime || '').toISOString().slice(0, 10);
    const entry = dayQueueSums.get(day) || { total: 0, count: 0 };
    entry.total += r.value;
    entry.count++;
    dayQueueSums.set(day, entry);
  }

  // Apply per-day average queue time to ALL successful runs for that day
  let enrichedDays = 0;
  for (const [day, stats] of dayQueueSums) {
    if (stats.count === 0) continue;
    const avgQueueSec = stats.total / stats.count;
    enrichedDays++;

    const dayRuns = byDay.get(day) || [];
    for (const run of dayRuns) {
      if (!run.startTime) continue;
      const startMs = new Date(run.startTime).getTime();
      run.queueTime = new Date(startMs - avgQueueSec * 1000).toISOString();
    }
  }

  console.log(`[Queue Sampling] Enriched ${enrichedDays} days with avg queue times from ${sampled.length} sampled runs`);
}

app.get('/api/github/timeline-avg', async (req, res) => {
  const rawIds = (req.query.runIds as string) || '';
  const runIds = rawIds.split(',').map(s => s.trim()).filter(Boolean);
  if (runIds.length === 0) {
    res.status(400).json({ error: 'runIds query param is required' });
    return;
  }

  let owner = (req.query.owner as string) || '';
  if (!owner) {
    const orgUrl = (req.query.orgUrl as string) || '';
    owner = orgUrl.replace('https://github.com/', '').replace(/\/$/, '').split('/')[0];
  }
  const repo = (req.query.repo as string) || '';
  if (!owner || !repo) {
    res.status(400).json({ error: 'owner (or orgUrl) and repo query params are required' });
    return;
  }

  const cacheKey = `gh-timeline-avg:${owner}/${repo}:${[...runIds].sort().join(',')}`;
  const forceRefresh = req.get('Cache-Control') === 'no-cache';
  if (!forceRefresh) {
    const cached = cache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      res.json(cached.data);
      return;
    }
  }

  try {
    const results = await runWithLimit(runIds, 8, (id) =>
      withTimeout(fetchGithubRunJobs(id, owner, repo), 15000, `gh-jobs ${id}`)
    );

    const successful = results
      .filter((r): r is PromiseFulfilledResult<StageTimelineRecord[]> => r.status === 'fulfilled')
      .map(r => r.value)
      .filter(jobs => jobs.length > 0);

    if (successful.length === 0) {
      res.json({ sampleCount: 0, avgTotalWallClockSeconds: 0, stages: [] } as AvgStageTimelineResponse);
      return;
    }

    const stageAccum = new Map<string, { durations: number[]; startOffsets: number[]; finishOffsets: number[]; orderIndices: number[] }>();
    const wallClocks: number[] = [];

    for (const jobs of successful) {
      const starts = jobs.map(j => j.startTime).filter(Boolean).map(t => new Date(t as string).getTime());
      const finishes = jobs.map(j => j.finishTime).filter(Boolean).map(t => new Date(t as string).getTime());
      const pipelineStart = starts.length ? Math.min(...starts) : null;
      if (starts.length && finishes.length) {
        wallClocks.push((Math.max(...finishes) - Math.min(...starts)) / 1000);
      }

      for (const job of jobs) {
        const startMs = job.startTime ? new Date(job.startTime).getTime() : null;
        const finishMs = job.finishTime ? new Date(job.finishTime).getTime() : null;
        const hasValidStart = pipelineStart != null && startMs != null;
        const startOffset = hasValidStart ? (startMs! - pipelineStart!) / 1000 : null;
        const finishOffset = pipelineStart != null && finishMs != null
          ? (finishMs - pipelineStart) / 1000
          : startOffset != null ? startOffset + job.durationSeconds : null;
        const existing = stageAccum.get(job.name);
        if (existing) {
          if (job.durationSeconds > 0) existing.durations.push(job.durationSeconds);
          if (startOffset != null) existing.startOffsets.push(startOffset);
          if (finishOffset != null) existing.finishOffsets.push(finishOffset);
          existing.orderIndices.push(job.orderIndex ?? 999);
        } else {
          stageAccum.set(job.name, {
            durations: job.durationSeconds > 0 ? [job.durationSeconds] : [],
            startOffsets: startOffset != null ? [startOffset] : [],
            finishOffsets: finishOffset != null ? [finishOffset] : [],
            orderIndices: [job.orderIndex ?? 999],
          });
        }
      }
    }

    const avg = (arr: number[]) => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
    const pct = (arr: number[], p: number) => {
      if (!arr.length) return 0;
      const sorted = [...arr].sort((a, b) => a - b);
      return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];
    };

    const avgStages = Array.from(stageAccum.entries())
      .map(([name, acc]) => {
        const avgDurationSeconds = avg(acc.durations);
        const avgStartOffsetSeconds = avg(acc.startOffsets);
        const avgFinishOffsetSeconds = avg(acc.finishOffsets);
        const avgOrderIndex = avg(acc.orderIndices);
        return {
          name,
          result: 'succeeded',
          avgDurationSeconds,
          p50DurationSeconds: pct(acc.durations, 50),
          p75DurationSeconds: pct(acc.durations, 75),
          p90DurationSeconds: pct(acc.durations, 90),
          durationSeconds: avgDurationSeconds,
          avgStartOffsetSeconds,
          avgFinishOffsetSeconds,
          stageSampleCount: acc.orderIndices.length,
          avgOrderIndex,
        };
      })
      .sort((a, b) => {
        const aHasStart = a.avgStartOffsetSeconds > 0 || a.avgFinishOffsetSeconds > 0;
        const bHasStart = b.avgStartOffsetSeconds > 0 || b.avgFinishOffsetSeconds > 0;
        if (aHasStart && bHasStart) return a.avgStartOffsetSeconds - b.avgStartOffsetSeconds;
        if (aHasStart) return -1;
        if (bHasStart) return 1;
        return a.avgOrderIndex - b.avgOrderIndex;
      });

    const avgWallClock = wallClocks.length ? avg(wallClocks) : 0;

    const responseData: AvgStageTimelineResponse = {
      sampleCount: successful.length,
      avgTotalWallClockSeconds: avgWallClock,
      stages: avgStages,
    };

    console.log(`[GH Timeline-Avg] ${owner}/${repo} runIds=${runIds.length} stages=${avgStages.length}`);
    cache.set(cacheKey, { timestamp: Date.now(), data: responseData });
    res.json(responseData);
  } catch (error: any) {
    console.error('[GH Timeline-Avg] Error:', error?.message || error);
    res.status(500).json({ error: 'Failed to fetch GitHub averaged timeline', details: error?.message || String(error) });
  }
});

app.post('/api/alerts/webhook', async (req, res) => {
  const { webhookUrl, alertType, icmConfig, dashboardId, alertConfig, ...payload } = req.body || {};

  // Helper: persist test alert history entry to alert_state.json
  function persistTestHistory(success: boolean, errorMsg?: string) {
      if (!dashboardId || !alertConfig) return;
      try {
          const state = loadAlertState();
          const key = makeAlertCooldownKey(dashboardId, alertConfig as PipelineAlertConfig);
          if (!state.history) state.history = {};
          if (!state.history[key]) state.history[key] = [];

          const isFailure = alertConfig.type === 'new-failure' || alertConfig.type === 'consecutive-failure' || alertConfig.type === 'consecutive-failure-icm';
          const entry: any = {
              timestamp: Date.now(),
              success,
              isTest: true,
              reason: '[Test] ' + (alertConfig.type || 'alert'),
              payload,
          };
          if (errorMsg) entry.error = errorMsg;
          if (isFailure) {
              entry.runLink = payload.html_url || payload.run_url || payload.link || '';
              entry.runNumber = payload.run_number || '';
          }

          state.history[key].unshift(entry);
          saveAlertState(state);
          console.log(`[Test Alert] Persisted history for key=${key}`);
      } catch (e) {
          console.error('[Test Alert] Failed to persist history', e);
      }
  }

  if (alertType === 'consecutive-failure-icm') {
      try {
          // Construct fake entities for the helper
          const fakeAlert: PipelineAlertConfig = {
              type: 'consecutive-failure-icm',
              threshold: parseInt(payload.consecutive_failures) || 1,
              webhookUrl: '',
              icmKey: icmConfig?.icmKey,
              icmRoutingId: icmConfig?.icmRoutingId,
              icmSeverity: icmConfig?.icmSeverity
          };
          const fakeDashboard: PipelineDashboardItem = {
              id: 'test',
              name: payload.pipeline || 'Test Pipeline',
              definitionId: '0'
          };

          await sendIcmAlert(
              fakeAlert,
              fakeDashboard,
              'TEST',
              payload.consecutive_failures || 1,
              payload.run_url || payload.html_url || payload.link || 'http://example.com'
          );

          persistTestHistory(true);
          res.json({ success: true, message: 'IcM Alert Sent' });
          return;
      } catch (e: any) {
          console.error('Failed to send test IcM alert', e);
          persistTestHistory(false, e.message);
          res.status(500).json({ error: e.message });
          return;
      }
  }

  if (!webhookUrl || typeof webhookUrl !== 'string') {
    res.status(400).json({ error: 'webhookUrl is required' });
    return;
  }

  try {
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      console.error('Failed to POST to alert webhook', {
        status: response.status,
        statusText: response.statusText,
        body: text,
      });
      persistTestHistory(false, `${response.status} ${response.statusText}`);
      res.status(502).json({
        error: 'Failed to deliver alert to webhook',
        status: response.status,
        statusText: response.statusText,
      });
      return;
    }

    persistTestHistory(true);
    res.json({ ok: true });
  } catch (err: any) {
    console.error('Error calling alert webhook', err?.message || err);
    persistTestHistory(false, err?.message || String(err));
    res.status(500).json({
      error: 'Error calling alert webhook',
      details: err?.message || String(err),
    });
  }
});

app.get('/api/health', (_req, res) => {
  const now = Date.now();
  const schedulerHealthy = lastSchedulerRun && (now - lastSchedulerRun) < 120000; // 2 minutes

  if (!schedulerHealthy) {
    return res.status(503).json({
      status: 'unhealthy',
      reason: 'Scheduler not running',
      lastSchedulerRun: lastSchedulerRun ? new Date(lastSchedulerRun).toISOString() : 'never',
      uptime: process.uptime()
    });
  }

  res.json({
    status: 'ok',
    uptime: process.uptime(),
    lastSchedulerRun: new Date(lastSchedulerRun).toISOString()
  });
});

app.get('/api/github/rate-limit', async (_req, res) => {
  let rateLimit = getGitHubRateLimit();

  // If no cached data, try fetching directly from GitHub API
  if (!rateLimit) {
    const ghToken = await getGitHubToken();
    if (ghToken) {
      console.log('[GitHub Rate Limit] Cache empty, fetching directly from GitHub API');
      rateLimit = await fetchGitHubRateLimitDirect(ghToken);
    }
  }

  if (!rateLimit) {
    res.json({
      available: false,
      message: 'No rate limit data available yet'
    });
    return;
  }

  const now = Math.floor(Date.now() / 1000);
  const resetIn = Math.max(0, rateLimit.reset - now);
  const percentUsed = rateLimit.limit > 0
    ? ((rateLimit.used / rateLimit.limit) * 100)
    : 0;

  res.json({
    available: true,
    limit: rateLimit.limit,
    remaining: rateLimit.remaining,
    reset: rateLimit.reset,
    used: rateLimit.used,
    lastUpdated: rateLimit.lastUpdated,
    resource: rateLimit.resource,
    percentUsed: Math.round(percentUsed * 10) / 10,
    resetIn: resetIn,
    resetAt: new Date(rateLimit.reset * 1000).toISOString()
  });
});

// ─── GitHub App Auth Health Check ──────────────────────────────────────────
app.get('/api/github/auth-health', async (_req, res) => {
  if (!isGitHubAppConfigured()) {
    res.json({
      healthy: false,
      mode: 'none',
      error: 'GitHub App is not configured. Using PAT or unauthenticated mode.'
    });
    return;
  }

  const failureState = getAuthFailureState();

  // If there are recent consecutive failures, report unhealthy based on tracked state
  if (failureState.consecutiveFailures > 0) {
    res.json({
      healthy: false,
      mode: 'github-app',
      error: failureState.lastError || 'Auth failures detected',
      consecutiveFailures: failureState.consecutiveFailures,
      lastFailureAt: failureState.lastFailureAt ? new Date(failureState.lastFailureAt).toISOString() : null,
      checkedAt: new Date().toISOString()
    });
    return;
  }

  // No tracked failures — try to get a token to confirm health
  try {
    const token = await getGitHubAppToken();
    res.json({
      healthy: true,
      mode: 'github-app',
      tokenPreview: token ? `${token.substring(0, 6)}...` : null,
      consecutiveFailures: 0,
      checkedAt: new Date().toISOString()
    });
  } catch (err: any) {
    const updatedState = getAuthFailureState();
    res.json({
      healthy: false,
      mode: 'github-app',
      error: err?.message || String(err),
      consecutiveFailures: updatedState.consecutiveFailures,
      lastFailureAt: updatedState.lastFailureAt ? new Date(updatedState.lastFailureAt).toISOString() : null,
      checkedAt: new Date().toISOString()
    });
  }
});

// ─── GitHub App Auth Alert Configuration ──────────────────────────────────
const AUTH_ALERT_CONFIG_FILE = path.join(process.env.PERSISTENT_DATA_PATH || path.join(__dirname, '../data'), 'auth_alert_config.json');

interface AuthAlertConfig {
  enabled: boolean;
  webhookUrl: string;
  intervalMinutes: number;
  source: string;
  message: string;
  link: string;
}

function loadAuthAlertConfig(): AuthAlertConfig {
  try {
    if (fs.existsSync(AUTH_ALERT_CONFIG_FILE)) {
      return JSON.parse(fs.readFileSync(AUTH_ALERT_CONFIG_FILE, 'utf-8'));
    }
  } catch (e) {
    console.error('[Auth Alert] Failed to load config:', e);
  }
  return { enabled: false, webhookUrl: '', intervalMinutes: 5, source: 'pipelines.example.com', message: '', link: '' };
}

function saveAuthAlertConfig(config: AuthAlertConfig): void {
  const dir = path.dirname(AUTH_ALERT_CONFIG_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(AUTH_ALERT_CONFIG_FILE, JSON.stringify(config, null, 2));
}

app.get('/api/github/auth-alert-config', (_req, res) => {
  try {
    const config = loadAuthAlertConfig();
    res.json(config);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/github/auth-alert-config', requireAdmin as any, (req: any, res) => {
  try {
    const { enabled, webhookUrl, intervalMinutes, source, message, link } = req.body;
    const config: AuthAlertConfig = {
      enabled: !!enabled,
      webhookUrl: webhookUrl || '',
      intervalMinutes: Math.max(1, Math.min(1440, Number(intervalMinutes) || 5)),
      source: source || 'pipelines.example.com',
      message: message || '',
      link: link || ''
    };
    saveAuthAlertConfig(config);
    console.log(`[Auth Alert] Config saved: enabled=${config.enabled}, cooldown=${config.intervalMinutes}min`);
    res.json({ success: true, config });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// --- Local Alert Mute Endpoints ---
// GET /api/env - Returns whether running locally (used by client to show/hide mute toggle)
app.get('/api/env', (_req, res) => {
  res.json({ isLocal: IS_LOCAL });
});

// GET /api/alert-mute - Returns current mute state
app.get('/api/alert-mute', (_req, res) => {
  res.json({ muted: loadAlertMute() });
});

// POST /api/alert-mute - Set mute state (admin only)
app.post('/api/alert-mute', requireAdmin as any, (req: any, res) => {
  if (!IS_LOCAL) {
    res.status(403).json({ error: 'Alert mute is only available in local development' });
    return;
  }
  const { muted } = req.body;
  saveAlertMute(!!muted);
  console.log(`[Alert Mute] ${muted ? 'MUTED' : 'UNMUTED'} by ${req.user?.email || 'unknown'}`);
  res.json({ success: true, muted: !!muted });
});

app.post('/api/github/auth-alert-test', async (req, res) => {
  const { webhookUrl, source, message, link } = req.body || {};
  if (!webhookUrl) {
    res.status(400).json({ error: 'webhookUrl is required' });
    return;
  }

  const payload = {
    source: source || 'pipelines.example.com',
    message: message || '',
    link: link || ''
  };

  try {
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      res.status(502).json({
        error: 'Webhook delivery failed',
        status: response.status,
        statusText: response.statusText,
        body: text
      });
      return;
    }

    res.json({ success: true, payload });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || String(err) });
  }
});

// ─── GitHub App Auth Alert: Callback-based (Event-driven) ─────────────────
// Instead of polling, we register a callback that fires whenever github-app.ts
// detects consecutive auth failures (after retries). The callback reads the
// config, enforces the cooldown (intervalMinutes), and sends the Slack webhook.
let lastAuthAlertSentAt = 0;

function setupAuthAlertCallback() {
  registerAuthAlertCallback((error: string, consecutiveFailures: number) => {
    // Read config on every invocation so changes take effect immediately
    const config = loadAuthAlertConfig();
    if (!config.enabled || !config.webhookUrl) {
      console.log('[Auth Alert] Callback fired but alerting is disabled or webhook not configured');
      return;
    }

    // Cooldown check: only alert once per intervalMinutes
    const cooldownMs = config.intervalMinutes * 60 * 1000;
    if (Date.now() - lastAuthAlertSentAt < cooldownMs) {
      console.log(`[Auth Alert] Skipping alert (within ${config.intervalMinutes}min cooldown)`);
      return;
    }

    // Fire and forget the webhook send
    const payload = {
      source: config.source,
      message: config.message || '',
      link: config.link || ''
    };

    fetch(config.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })
      .then(() => {
        lastAuthAlertSentAt = Date.now();
        console.log(`[Auth Alert] Alert sent to webhook (failures: ${consecutiveFailures})`);
      })
      .catch((e: any) => {
        console.error(`[Auth Alert] Failed to send webhook: ${e?.message || e}`);
      });
  });

  console.log('[Auth Alert] Callback registered (event-driven, fires on consecutive auth failures)');
}

// Register callback on boot
setupAuthAlertCallback();

app.get('/api/merge-queues', async (_req, res) => {
  const queues = [
    { name: 'iOS', url: 'https://github.com/contoso-mobile/app-ios/queue/main' },
    { name: 'Android', url: 'https://github.com/contoso-mobile/app-android/queue/main' }
  ];

  // If we have a GitHub Token, use the GraphQL API (More reliable)
  const mergeQueueToken = await getGitHubToken();
  if (mergeQueueToken) {
    try {
      const results = await Promise.all(queues.map(async (queue) => {
        try {
          // Parse owner/repo/branch from URL
          // Format: https://github.com/OWNER/REPO/queue/BRANCH
          const match = queue.url.match(/github\.com\/([^/]+)\/([^/]+)\/queue\/([^/]+)/);
          if (!match) {
            throw new Error('Invalid GitHub Queue URL format');
          }
          const [, owner, repo, branch] = match;

          // Calculate date 30 days ago for merge stats
          const date30DaysAgo = new Date();
          date30DaysAgo.setDate(date30DaysAgo.getDate() - 30);
          const dateStr = date30DaysAgo.toISOString().split('T')[0];
          const searchQuery = `repo:${owner}/${repo} is:pr is:merged merged:>${dateStr}`;

          const query = `
            query($owner: String!, $repo: String!, $branch: String!, $searchQuery: String!) {
              repository(owner: $owner, name: $repo) {
                mergeQueue(branch: $branch) {
                  entries(first: 5) {
                    totalCount
                    nodes {
                      pullRequest {
                        number
                        timelineItems(itemTypes: [ADDED_TO_MERGE_QUEUE_EVENT], last: 1) {
                          nodes {
                            ... on AddedToMergeQueueEvent {
                              createdAt
                            }
                          }
                        }
                      }
                    }
                  }
                }
              }
              search(query: $searchQuery, type: ISSUE) {
                issueCount
              }
            }
          `;

          const response = await axios.post(
            'https://api.github.com/graphql',
            {
              query,
              variables: { owner, repo, branch, searchQuery }
            },
            {
              headers: {
                'Authorization': `Bearer ${mergeQueueToken}`,
                'Content-Type': 'application/json',
              }
            }
          );

          if (response.data.errors) {
            console.error(`GraphQL errors for ${queue.name}:`, response.data.errors);
            throw new Error(response.data.errors[0].message);
          }

          const data = response.data.data;
          // Note: data.repository.mergeQueue can be null if feature is not enabled or inaccessible
          const queueData = data.repository?.mergeQueue;
          const count = queueData?.entries?.totalCount ?? 0;
          const mergeCount = data.search?.issueCount ?? 0;

          let oldestQueuedDate: string | null = null;

          if (count > 0 && queueData?.entries?.nodes) {
            const entries = queueData.entries.nodes;
            let minTime = Infinity;

            for (const entry of entries) {
               // Find when this PR entered the queue
               const event = entry.pullRequest?.timelineItems?.nodes?.[0];
               if (event?.createdAt) {
                 const time = new Date(event.createdAt).getTime();
                 if (time < minTime) {
                   minTime = time;
                   oldestQueuedDate = event.createdAt;
                 }
               }
            }
            // If no valid time found, leave null
          }

          return {
            ...queue,
            count,
            oldestQueuedDate,
            avgDuration: 'deprecated', // kept for interface compat if needed, but we rely on date
            mergeCount: mergeCount.toString(),
            status: 'ok'
          };

        } catch (err: any) {
          console.error(`Error fetching queue ${queue.name} via GraphQL:`, err.message);
          return {
            ...queue,
            count: 0,
            avgDuration: 'Error',
            mergeCount: '-',
            status: 'error',
            error: err.message
          };
        }
      }));

      // Check if all requests failed, if so, we might want to fallback (or partial fallback)
      const allFailed = results.every(r => r.status === 'error');
      const hasAuthError = results.some(r => (r as any).error && ((r as any).error.includes('Could not resolve to a Repository') || (r as any).error.includes('Bad credentials')));

      if (allFailed && hasAuthError) {
         console.warn("GraphQL Token failed to resolve repositories. Falling back to scraping logic...");
         // Proceed to scraping block below by NOT returning here
      } else {
         res.json(results);
         return;
      }

    } catch (e) {
      console.error('Global error in GraphQL path, falling back to scraping if enabled...', e);
      // Fall through to scraping
    }
  }

  try {
    const results = await Promise.all(queues.map(async (queue) => {
      try {
        console.log(`[Queue Start] Fetching ${queue.name}... Cookie length: ${GITHUB_COOKIE?.length || 0}`);
        const response = await axios.get(queue.url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,image/apng,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
            'Referer': 'https://github.com/',
            'Cache-Control': 'no-cache',
            'Pragma': 'no-cache',
            'Cookie': GITHUB_COOKIE?.trim()
          },
          maxRedirects: 0, // Don't automatically follow redirect to login page logic
          validateStatus: (status) => status >= 200 && status < 400 // Accept 3xx to handle them manually if needed
        });

        if (response.status === 302 || response.status === 301) {
             const location = response.headers['location'];
             if (location && location.includes('login')) {
                 return { ...queue, count: 0, avgDuration: 'Needs Auth', error: 'Redirected to Login' };
             }
        }

        const $ = cheerio.load(response.data);
        const title = $('title').text().trim();
        const bodyText = $('body').text();

        console.log(`[Queue Debug] ${queue.name} Title: ${title}`);

        // Check for login redirection
        if (title.includes('Sign in') || bodyText.includes('Sign in to GitHub')) {
          console.warn(`[Queue Warning] ${queue.name} seems to be redirected to login. Check cookie.`);
          return { ...queue, count: 0, avgDuration: 'Needs Auth', error: 'Login Required' };
        }

        // 1. Try generic search for "X pull requests"
        let count = 0;

        // Try to find the explicit "Queued" count if available
        const specificQueuedMatch = bodyText.match(/Queue\s*\((\d+)\)/i); // Tab: "Queue (5)"
        if (specificQueuedMatch) {
             count = parseInt(specificQueuedMatch[1], 10);
        } else {
             // Try "X queued" again
             const textQueuedMatch = bodyText.match(/(\d+)\s+queued/i);
             if (textQueuedMatch) {
                 count = parseInt(textQueuedMatch[1], 10);
             } else {
                 // Fallback to total pull requests - 1 (Assuming 1 is usually in progress if queue is active)
                 const totalMatch = bodyText.match(/(\d+)\s+pull requests?/i);
                 if (totalMatch) {
                     const total = parseInt(totalMatch[1], 10);
                     count = total > 0 ? total - 1 : 0;
                 }
             }
        }

        // Average duration
        const durationMatch = bodyText.match(/Estimated\s+time\s+to\s+merge\s*(\d+[dhms]\s*\d*[dhms]?)/i);
        const avgDuration = durationMatch
          ? durationMatch[1]
          : (bodyText.match(/(Average|Avg\.)\s*time.*?:?\s*(\d+[dhms]\s*\d*[dhms]?)/i)?.[2] || 'Unknown');

        // 30 day merge count
        const mergesMatch = bodyText.match(/30\s+day\s+merge\s+count\s*(\d+)/i);
        const mergeCount = mergesMatch
          ? mergesMatch[1]
          : (bodyText.match(/(\d+)\s+merges?.*?last\s+30\s+days/i)?.[1] || '-');

        console.log(`[Queue Result] ${queue.name}: Count=${count}, Duration=${avgDuration}, 30d=${mergeCount}`);

        return {
          ...queue,
          count,
          avgDuration,
          mergeCount,
          status: 'ok'
        };
      } catch (err: any) {
        console.error(`Error fetching queue ${queue.name}:`, err.message);
        return {
          ...queue,
          count: 0,
          avgDuration: 'N/A',
          status: 'error',
          error: err.message
        };
      }
    }));

    res.json(results);
  } catch (error) {
    console.error('Error in merge-queues endpoint:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// --- Package Size Dashboard ---
app.use(packageSizeRouter);

app.get('/package-size', (_req, res) => {
  res.sendFile(path.join(__dirname, '../public/package-size/index.html'));
});

// Serve static files from the public directory (where client dist should be copied)
const publicPath = path.join(__dirname, '../public');

// --- Config API ---
// Use environment variable for persistent storage if available (Azure: /home/site/data), otherwise local.
const PERSISTENT_ROOT = process.env.PERSISTENT_DATA_PATH || path.join(__dirname, '../data');
const DATA_FILE = path.join(PERSISTENT_ROOT, 'dashboard_config.json');
console.log(`[Config API] Using data file: ${DATA_FILE}`);

// Ensure data dir exists
const dataDir = path.dirname(DATA_FILE);
if (!fs.existsSync(dataDir)) {
    try {
        fs.mkdirSync(dataDir, { recursive: true });
    } catch (err) {
        console.error('[Config API] Failed to create data directory:', err);
    }
}

const DEFAULT_CONFIG = {
    items: [],
    layouts: {},
    windowConfig: { mode: 'runs', value: 20 },
    alertCooldowns: {}
};

// ── Generate Report ──────────────────────────────────────────────────────────
const REPORT_CONFIG = {
    sections: [
        {
            title: 'Android CI/CD Reliability',
            metric: 'success-rate' as const,
            goalLabel: '7D success rate on main branch',
            description: 'Percentage of successful runs over the last 7 days on the main branch.',
            items: [
                { label: '[CI] Android PR', definitionId: 'android-pr.yml', source: 'github', repo: 'app-android', branchFilter: 'main' as const, goal: 95 },
                { label: '[CI] Android Snapshot check', definitionId: '59514', source: 'ado', branchFilter: 'main' as const, goal: 95 },
                { label: '[CD] Android AppCenter Distribution', definitionId: '50255', source: 'ado', branchFilter: 'main' as const, goal: 90 },
            ],
        },
        {
            title: 'iOS CI/CD Reliability',
            metric: 'success-rate' as const,
            goalLabel: '7D success rate on main branch',
            description: 'Percentage of successful runs over the last 7 days on the main branch.',
            items: [
                { label: '[CI] iOS PR', definitionId: 'ios-build-validation.yml', source: 'github', repo: 'app-ios', branchFilter: 'main' as const, goal: 95 },
                { label: '[CI] iOS PR Maestro Test', definitionId: 'ios-maestro-pr-test.yml', source: 'github', repo: 'app-ios', branchFilter: 'main' as const, goal: 95 },
                { label: '[CD] iOS AppCenter Distribution', definitionId: '50207', source: 'ado', branchFilter: 'main' as const, goal: 90 },
            ],
        },
        {
            title: 'Android CI/CD Efficiency',
            metric: 'p50-duration' as const,
            goalLabel: 'CI 7D P50 PR, CD 7D P50 main',
            description: 'Median pipeline duration over the last 7 days.',
            items: [
                { label: '[CI] Android PR', definitionId: 'android-pr.yml', source: 'github', repo: 'app-android', branchFilter: 'pr' as const, goal: 20 },
                { label: '[CI] Android Snapshot check', definitionId: '59514', source: 'ado', branchFilter: 'pr' as const, goal: 20 },
                { label: '[CD] Android AppCenter Distribution', definitionId: '50255', source: 'ado', branchFilter: 'main' as const, goal: 30 },
            ],
        },
        {
            title: 'iOS CI/CD Efficiency',
            metric: 'p50-duration' as const,
            goalLabel: 'CI 7D P50 PR, CD 7D P50 main',
            description: 'Median pipeline duration over the last 7 days.',
            items: [
                { label: '[CI] iOS PR', definitionId: 'ios-build-validation.yml', source: 'github', repo: 'app-ios', branchFilter: 'pr' as const, goal: 20 },
                { label: '[CI] iOS PR Maestro Test', definitionId: 'ios-maestro-pr-test.yml', source: 'github', repo: 'app-ios', branchFilter: 'pr' as const, goal: 20 },
                { label: '[CD] iOS AppCenter Distribution', definitionId: '50207', source: 'ado', branchFilter: 'main' as const, goal: 30 },
            ],
        },
        {
            title: 'QE Reliability',
            metric: 'success-rate' as const,
            goalLabel: '7D success rate on main branch',
            description: 'Percentage of successful QE runs over the last 7 days on the main branch.',
            items: [
                { label: 'Android Daily Maestro Test', definitionId: '64378', source: 'ado', branchFilter: 'main' as const, goal: 80 },
                { label: 'iOS Daily Maestro Test', definitionId: '64401', source: 'ado', branchFilter: 'main' as const, goal: 80 },
                { label: 'Android UT Flakey Detection', definitionId: '65011', source: 'ado', branchFilter: 'main' as const, goal: 80 },
                { label: 'iOS UT Flakey Detection', definitionId: '64518', source: 'ado', branchFilter: 'main' as const, goal: 80 },
                { label: 'Android Headspin Perf Test', definitionId: '62896', source: 'ado', branchFilter: 'main' as const, goal: 80 },
                { label: 'iOS Headspin Perf Test', definitionId: '62737', source: 'ado', branchFilter: 'main' as const, goal: 80 },
            ],
        },
    ],
};

let reportCache: { data: any; timestamp: number } | null = null;
const REPORT_CACHE_TTL = 5 * 60 * 1000; // 5 minutes

app.get('/api/report', async (req, res) => {
    try {
        const forceRefresh = req.query.refresh === '1';
        if (!forceRefresh && reportCache && Date.now() - reportCache.timestamp < REPORT_CACHE_TTL) {
            return res.json(reportCache.data);
        }

        const ghToken = await getGitHubToken(); // needed by internal API
        const defaultProject = process.env.AZ_PROJECT || process.env.ADO_PROJECT || 'MobileApps';
        const defaultOrgUrl = process.env.AZ_ORG_URL || process.env.ADO_ORG_URL || 'https://contoso.visualstudio.com';

        const sections = await Promise.all(REPORT_CONFIG.sections.map(async (section) => {
            const items = await Promise.all(section.items.map(async (item) => {
                try {
                    const isGitHub = item.source === 'github';
                    const itemOrgUrl = isGitHub ? 'https://github.com/contoso-mobile' : defaultOrgUrl;
                    const itemProject = isGitHub ? ((item as any).repo || 'app-ios') : defaultProject;

                    // Use the same internal API endpoint as card frontend to ensure identical data
                    const params = new URLSearchParams({
                        name: item.label,
                        orgUrl: itemOrgUrl,
                        project: itemProject,
                        source: item.source,
                        windowMode: 'days',
                        windowValue: '14',
                        branchFilter: 'all',
                        cardType: 'standard',
                    });
                    const internalUrl = `http://localhost:${port}/api/pipelines/${encodeURIComponent(item.definitionId)}/runs?${params.toString()}`;
                    const resp = await axios.get(internalUrl);
                    const rawStats: PipelineStats = resp.data;
                    const allRuns = rawStats.rawRuns || [];

                    // Apply branch filter (same logic as client-side App.tsx — case-sensitive to match)
                    let branchFilteredRuns = allRuns;
                    if (item.branchFilter === 'main') {
                        branchFilteredRuns = allRuns.filter((r) => {
                            const b = (r as any).sourceBranch || '';
                            return b === 'main' || b === 'master' || b === 'refs/heads/main' || b === 'refs/heads/master';
                        });
                    } else if (item.branchFilter === 'pr') {
                        if (isGitHub) {
                            branchFilteredRuns = allRuns.filter((r) => {
                                const b = (r as any).sourceBranch || '';
                                const isMain = b === 'main' || b === 'master' || b === 'refs/heads/main' || b === 'refs/heads/master';
                                const isMergeQueue = b.includes('gh-readonly-queue') || b.includes('merge-queue');
                                return !isMain && !isMergeQueue;
                            });
                        } else {
                            branchFilteredRuns = allRuns.filter((r) => {
                                const b = (r as any).sourceBranch || '';
                                return b.includes('/pull/') || b.includes('refs/pull/');
                            });
                        }
                    }

                    // Apply 7-day time window filter (same logic as client-side filterRunsByWindow)
                    // Client uses startTime || queueTime priority — match exactly
                    const now = Date.now();
                    const cutoff = now - 7 * 24 * 60 * 60 * 1000;
                    const windowFilteredRuns = branchFilteredRuns.filter((r) => {
                        const when = r.startTime || r.queueTime;
                        if (!when) return false;
                        const d = new Date(when);
                        return !isNaN(d.getTime()) && d.getTime() >= cutoff;
                    });

                    // Recompute stats from filtered runs (same as client-side computeLocalStats)
                    const stats = computeStats(item.definitionId, item.label, itemOrgUrl, itemProject, windowFilteredRuns);

                    const { completed, failed } = stats.totals;
                    const runCount = completed + failed;

                    let value: number | null = null;
                    let meetsGoal = false;

                    if (section.metric === 'success-rate') {
                        // Match card frontend: ((completed / finished) * 100).toFixed(1)
                        value = runCount > 0 ? parseFloat(((completed / runCount) * 100).toFixed(1)) : null;
                        meetsGoal = value !== null && value >= item.goal;
                    } else {
                        const p50Seconds = stats.percentiles.completedDurationSeconds.p50;
                        // Match card frontend: formatSeconds shows exact seconds, report shows rounded minutes
                        value = p50Seconds !== null ? Math.round(p50Seconds / 60) : null;
                        meetsGoal = value !== null && value <= item.goal;
                    }

                    return {
                        label: item.label,
                        source: item.source,
                        value,
                        goal: item.goal,
                        meetsGoal,
                        runCount,
                        error: null as string | null,
                    };
                } catch (err: any) {
                    console.error(`[Report] Error fetching ${item.label}:`, err.message);
                    return {
                        label: item.label,
                        source: item.source,
                        value: null as number | null,
                        goal: item.goal,
                        meetsGoal: false,
                        runCount: 0,
                        error: err.message,
                    };
                }
            }));

            // Treat N/A (no data, no error) as passing — only real failures or errors break the section
            const overallMeetsGoal = items.every(i => i.meetsGoal || (i.value === null && !i.error));

            return {
                title: section.title,
                goalLabel: section.goalLabel,
                description: section.description,
                metric: section.metric,
                overallMeetsGoal,
                items,
            };
        }));

        const result = {
            generatedAt: new Date().toISOString(),
            sections,
        };
        reportCache = { data: result, timestamp: Date.now() };
        res.json(result);
    } catch (err: any) {
        console.error('[Report] Error generating report:', err.message);
        res.status(500).json({ error: 'Failed to generate report' });
    }
});

app.get('/api/auth/me', (req: any, res) => {
    res.json(req.user || { email: 'anonymous', isAdmin: false });
});

app.get('/api/auth/admins', (req, res) => {
    res.json(ADMIN_EMAILS);
});

app.get('/api/config', (req, res) => {
    try {
        let config: any = { items: [], layouts: {}, windowConfig: { mode: 'days', value: 7 } };
        if (fs.existsSync(DATA_FILE)) {
            const data = fs.readFileSync(DATA_FILE, 'utf-8');
            config = JSON.parse(data);
        }

        // --- Inject Alert History & Cooldowns ---
        const state = loadAlertState();

        if (config.items && Array.isArray(config.items)) {
            config.items.forEach((dashboard: PipelineDashboardItem) => {
                const alerts = dashboard.alerts || [];
                // if (dashboard.alert) alerts.push(dashboard.alert); // Handled by client logic?

                alerts.forEach((alert: any) => {
                    const key = makeAlertCooldownKey(dashboard.id, alert);

                    // Inject history
                    if (state.history && state.history[key]) {
                        alert.history = state.history[key];
                    }
                });

                // Assign back if needed (arrays are ref, so alert object is mutated in place)
            });
        }

        // Send cooldown state separately for client logic
        config.alertCooldowns = state.lastAlertAt || {};

        res.json(config);
    } catch (error) {
        console.error('[Config API] Error reading config:', error);
        res.status(500).json({ error: 'Failed to read config' });
    }
});

app.post('/api/config', requireAdmin as any, (req: any, res) => {
    try {
        const newConfig = req.body;
        // Basic validation
        if (!newConfig || typeof newConfig !== 'object') {
             res.status(400).json({ error: 'Invalid config format' });
             return;
        }

        // --- Strip Alert History Before Saving ---
        if (newConfig.items && Array.isArray(newConfig.items)) {
            newConfig.items.forEach((item: any) => {
                if (item.alerts) {
                    item.alerts.forEach((alert: any) => {
                        if (alert.history) {
                            delete alert.history;
                        }
                    });
                }
            });
        }

        fs.writeFileSync(DATA_FILE, JSON.stringify(newConfig, null, 2));
        console.log('[Config API] Configuration saved successfully');
        res.json({ success: true });
    } catch (error) {
        console.error('[Config API] Error saving config:', error);
        res.status(500).json({ error: 'Failed to save config' });
    }
});
// ------------------

if (fs.existsSync(publicPath)) {
  console.log(`[Server] Serving static files from: ${publicPath}`);
  app.use(express.static(publicPath));

  // Handle client-side routing by returning index.html for all other routes
  // Express 5: '*' is not supported, use /(.*)/ or (.*)
  app.get(/(.*)/, (_req, res) => {
    res.sendFile(path.join(publicPath, 'index.html'));
  });
} else {
  console.log(`[Server] Public directory not found at: ${publicPath}. Running in API-only mode.`);
}

// --- Background Scheduler ---
function startDataScheduler() {
    console.log('[Server] Starting background scheduler to run every 30 seconds...');

    // Run immediately on startup (with small delay to let server settle)
    setTimeout(() => runSchedulerJob(), 5000);

    // Run interval
    setInterval(() => runSchedulerJob(), 30 * 1000);
}

async function runSchedulerJob() {
    try {
        // Check local alert mute - if muted, skip all alert processing
        if (IS_LOCAL && loadAlertMute()) {
            // console.log('[SchedulerJob] Alerts muted locally, skipping...');
            lastSchedulerRun = Date.now(); // Still update health timestamp
            return;
        }

        if (fs.existsSync(DATA_FILE)) {
            const data = fs.readFileSync(DATA_FILE, 'utf-8');
            const config = JSON.parse(data);
            const items = config.items as PipelineDashboardItem[];
            if (items && Array.isArray(items) && items.length > 0) {
                // Filter items that have alerts
                const itemsWithAlerts = items.filter(i => (i.alerts && i.alerts.length > 0) || (i as any).alert);
                if (itemsWithAlerts.length > 0) {
                     // console.log(`[SchedulerJob] Checking alerts for ${itemsWithAlerts.length} pipelines...`);
                     await runSchedulerOnce(items);
                } else {
                    // console.log('[SchedulerJob] No alerts configured.');
                }
            }
        }
        // Update scheduler health timestamp on successful run
        lastSchedulerRun = Date.now();
    } catch (e) {
        console.error('[SchedulerJob] Failed:', e);
        // Don't update lastSchedulerRun on failure to trigger unhealthy state
    }
}

startDataScheduler();
// ----------------------------

const server = app.listen(port, () => {
  console.log(`Server listening on http://localhost:${port}`);
  logGitHubAuthMode();
});

// --- Graceful Shutdown Handlers ---
// Handle Azure App Service lifecycle events (SIGTERM during platform maintenance/restarts)
process.on('SIGTERM', () => {
  console.log('[Shutdown] SIGTERM received, closing server gracefully...');
  server.close(() => {
    console.log('[Shutdown] HTTP server closed');
    process.exit(0);
  });

  // Force shutdown after 10 seconds if graceful shutdown fails
  setTimeout(() => {
    console.error('[Shutdown] Forced shutdown after timeout');
    process.exit(1);
  }, 10000);
});

// Handle Ctrl+C during local development
process.on('SIGINT', () => {
  console.log('[Shutdown] SIGINT received, closing server gracefully...');
  server.close(() => {
    console.log('[Shutdown] HTTP server closed');
    process.exit(0);
  });

  // Force shutdown after 10 seconds if graceful shutdown fails
  setTimeout(() => {
    console.error('[Shutdown] Forced shutdown after timeout');
    process.exit(1);
  }, 10000);
});

console.log('[Server Init] Graceful shutdown handlers registered');
