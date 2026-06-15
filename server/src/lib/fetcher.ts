import { exec } from 'child_process';
import { promisify } from 'util';
import axios from 'axios';
import { DefaultAzureCredential, ManagedIdentityCredential } from '@azure/identity';

const execAsync = promisify(exec);

// GitHub Rate Limit tracking
export interface GitHubRateLimit {
  limit: number;
  remaining: number;
  reset: number;
  used: number;
  lastUpdated: string;
  resource?: string;
}

let githubRateLimitCache: GitHubRateLimit | null = null;

export function getGitHubRateLimit(): GitHubRateLimit | null {
  return githubRateLimitCache;
}

/**
 * Fetches the current rate limit status directly from GitHub API
 * This is used to populate rate limit data proactively, rather than
 * waiting for a workflow run fetch to happen.
 */
export async function fetchGitHubRateLimitDirect(token: string): Promise<GitHubRateLimit | null> {
  try {
    if (!token) {
      console.warn('[GitHub Rate Limit] No token provided, skipping rate limit fetch');
      return null;
    }

    const res = await axios.get('https://api.github.com/rate_limit', {
      headers: {
        'Authorization': `Bearer ${token}`,
        'Accept': 'application/vnd.github.v3+json'
      }
    });

    // GitHub rate limit API returns: { resources: { core: { limit, used, remaining, reset }, ... } }
    const coreRateLimit = res.data?.resources?.core;
    if (!coreRateLimit) {
      console.warn('[GitHub Rate Limit] No core rate limit data in response');
      return null;
    }

    githubRateLimitCache = {
      limit: coreRateLimit.limit || 0,
      remaining: coreRateLimit.remaining || 0,
      reset: coreRateLimit.reset || 0,
      used: coreRateLimit.used || 0,
      lastUpdated: new Date().toISOString(),
      resource: 'core'
    };

    console.log('[GitHub Rate Limit] Fetched directly:', githubRateLimitCache);
    return githubRateLimitCache;
  } catch (err: any) {
    console.error('[GitHub Rate Limit Error]', err.message);
    return null;
  }
}

export type RunStatus = 'queued' | 'running' | 'completed' | 'failed' | 'canceled' | 'other';

export interface PipelineRun {
  id: number;
  state?: string;
  status?: string;
  result?: string;
  queueTime?: string;
  startTime?: string;
  finishTime?: string;
  url?: string;
  sourceBranch?: string;
  buildNumber?: string;
  sourceVersionMessage?: string;
}

export interface PipelineStats {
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

function calculatePercentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, index)];
}

export function computeStats(definitionId: string, name: string, orgUrl: string, project: string, runs: PipelineRun[]): PipelineStats {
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
                // "Fix" the total duration by ignoring the queue part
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

  let longestRunningRunUrl: string | null = null;
  let longestQueuedRunUrl: string | null = null;

  if (isGithub) {
      if (longestRunningRunId != null) longestRunningRunUrl = `${orgUrl}/actions/runs/${longestRunningRunId}`;
      if (longestQueuedRunId != null) longestQueuedRunUrl = `${orgUrl}/actions/runs/${longestQueuedRunId}`;
  } else {
      const orgBase = orgUrl.replace(/\/$/, '');
      const projectEnc = encodeURIComponent(project);
      if (longestRunningRunId != null) longestRunningRunUrl = `${orgBase}/${projectEnc}/_build/results?buildId=${longestRunningRunId}`;
      if (longestQueuedRunId != null) longestQueuedRunUrl = `${orgBase}/${projectEnc}/_build/results?buildId=${longestQueuedRunId}`;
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

export async function fetchGithubRuns(
  owner: string,
  repo: string,
  workflowId: string, // filename or ID
  token: string,
  top: number,
  branchFilter: string,
  windowDays?: number // Optional: if provided, use time-range query for optimization
): Promise<PipelineRun[]> {
  const mapRun = (r: any): PipelineRun => {
      // GitHub's run-level API: created_at == run_started_at for normal (attempt=1) runs.
      // For reruns (attempt>=2), created_at is the ORIGINAL workflow creation time,
      // while run_started_at updates to the latest attempt — the gap is NOT queue time.
      // Real queue time (waiting for runner) is only available at the job level.
      // Use run_started_at as queueTime to avoid false queue inflation from reruns.
      const effectiveStart = r.run_started_at || r.created_at;
      return {
          id: r.id,
          state: r.status,
          status: r.status,
          result: r.conclusion,
          queueTime: effectiveStart,
          startTime: effectiveStart,
          finishTime: r.updated_at,
          url: r.html_url,
          sourceBranch: r.head_branch,
          buildNumber: r.run_number ? String(r.run_number) : String(r.id),
          sourceVersionMessage: r.head_commit?.message?.split('\n')[0]
      };
  };

  const authHeaders = {
      'Authorization': token ? `Bearer ${token}` : undefined,
      'Accept': 'application/vnd.github.v3+json'
  };

  const updateRateLimit = (resHeaders: any) => {
      if (resHeaders['x-ratelimit-limit']) {
          githubRateLimitCache = {
              limit: parseInt(resHeaders['x-ratelimit-limit'] || '0', 10),
              remaining: parseInt(resHeaders['x-ratelimit-remaining'] || '0', 10),
              reset: parseInt(resHeaders['x-ratelimit-reset'] || '0', 10),
              used: parseInt(resHeaders['x-ratelimit-used'] || '0', 10),
              lastUpdated: new Date().toISOString(),
              resource: resHeaders['x-ratelimit-resource'] || 'core'
          };
      }
  };

  try {
    let ghBranchParam: string | undefined = undefined;
    if (branchFilter === 'main') ghBranchParam = 'main';

    if (!token) {
        console.warn('[GitHub Fetch] No GITHUB_TOKEN provided. Requests may be rate limited.');
    }

    const perPage = 100; // GitHub max per page

    // Build base URL with common parameters (no time filter yet)
    let basePart = `https://api.github.com/repos/${owner}/${repo}/actions/workflows/${workflowId}/runs?per_page=${perPage}`;
    if (ghBranchParam) {
        basePart += `&branch=${ghBranchParam}`;
    }

    // Helper: fetch all pages for a single query URL (up to GitHub's 1000-result limit)
    const fetchAllPages = async (baseUrl: string, label: string): Promise<any[]> => {
        const firstPageRes = await axios.get(`${baseUrl}&page=1`, { headers: authHeaders });
        updateRateLimit(firstPageRes.headers);

        const totalCount = firstPageRes.data.total_count || 0;
        const firstPageRuns = firstPageRes.data.workflow_runs || [];

        if (totalCount <= perPage) {
            return firstPageRuns;
        }

        // GitHub API caps at 1000 results per query, so max 10 pages
        const maxResults = Math.min(totalCount, 1000);
        const additionalPagesNeeded = Math.ceil((maxResults - perPage) / perPage);
        const actualAdditionalPages = Math.min(additionalPagesNeeded, 9); // 10 pages max

        console.log(`[GitHub Fetch] ${label}: ${totalCount} total, fetching ${actualAdditionalPages + 1} pages (up to ${maxResults} runs)`);

        const pageNumbers = Array.from({ length: actualAdditionalPages }, (_, i) => i + 2);
        const rawPages = await Promise.all(
            pageNumbers.map(async (p) => {
                try {
                    const res = await axios.get(`${baseUrl}&page=${p}`, { headers: authHeaders });
                    updateRateLimit(res.headers);
                    return res.data.workflow_runs || [];
                } catch (e: any) {
                    console.warn(`[GitHub Fetch] ${label} page ${p} failed: ${e.message}`);
                    return [];
                }
            })
        );

        return [...firstPageRuns, ...rawPages.flat()];
    };

    // When windowDays is set, check if total exceeds GitHub's 1000-result limit.
    // If so, split into per-day queries to bypass the limit.
    if (windowDays && windowDays > 0) {
        // First, probe total count with the full range
        const cutoffDate = new Date();
        cutoffDate.setDate(cutoffDate.getDate() - windowDays);
        const createdAfter = cutoffDate.toISOString();
        const rangeUrl = `${basePart}&created=>${createdAfter}`;

        console.log(`[GitHub Fetch] Using time filter: created after ${createdAfter} (${windowDays} days)`);

        const probeRes = await axios.get(`${rangeUrl}&page=1`, { headers: authHeaders });
        updateRateLimit(probeRes.headers);
        const totalCount = probeRes.data.total_count || 0;

        console.log(`[GitHub Fetch] Total runs available: ${totalCount}`);

        if (totalCount <= 1000) {
            // Under the GitHub limit — fetch normally with the range filter
            const firstPageRuns = probeRes.data.workflow_runs || [];
            if (totalCount <= perPage) {
                return firstPageRuns.map(mapRun);
            }

            const additionalPages = Math.min(Math.ceil((totalCount - perPage) / perPage), 9);
            const pageNumbers = Array.from({ length: additionalPages }, (_, i) => i + 2);
            const rawPages = await Promise.all(
                pageNumbers.map(async (p) => {
                    try {
                        const res = await axios.get(`${rangeUrl}&page=${p}`, { headers: authHeaders });
                        updateRateLimit(res.headers);
                        return res.data.workflow_runs || [];
                    } catch (e: any) {
                        console.warn(`[GitHub Fetch] Page ${p} failed: ${e.message}`);
                        return [];
                    }
                })
            );

            const allRuns = [...firstPageRuns, ...rawPages.flat()];
            console.log(`[GitHub Fetch] Collected ${allRuns.length} runs (single range query)`);
            return allRuns.map(mapRun);
        }

        // Over 1000 — split into per-day queries
        console.log(`[GitHub Fetch] Total ${totalCount} exceeds 1000 limit, splitting into per-day queries`);

        const dayQueries: string[] = [];
        for (let i = 0; i < windowDays; i++) {
            const d = new Date();
            d.setDate(d.getDate() - i);
            const dayStr = d.toISOString().split('T')[0]; // YYYY-MM-DD
            dayQueries.push(`${basePart}&created=${dayStr}`);
        }

        // Fetch days in parallel (each day ≤1000 runs, safe for single-range fetch)
        const dayResults = await Promise.all(
            dayQueries.map((url, idx) => {
                const d = new Date();
                d.setDate(d.getDate() - idx);
                const label = d.toISOString().split('T')[0];
                return fetchAllPages(url, label);
            })
        );

        const allRuns = dayResults.flat();
        console.log(`[GitHub Fetch] Collected ${allRuns.length} runs via per-day queries (${windowDays} days)`);
        return allRuns.map(mapRun);
    }

    // Non-windowDays path: standard paginated fetch with count cap
    const baseUrl = basePart;

    const firstPageUrl = `${baseUrl}&page=1`;
    const firstPageRes = await axios.get(firstPageUrl, { headers: authHeaders });
    updateRateLimit(firstPageRes.headers);

    const totalCount = firstPageRes.data.total_count || 0;
    const firstPageRuns = firstPageRes.data.workflow_runs || [];

    console.log(`[GitHub Fetch] Total runs available: ${totalCount}, fetching up to ${top} runs`);

    if (totalCount <= perPage || firstPageRuns.length >= top) {
        console.log(`[GitHub Fetch] First page sufficient (${firstPageRuns.length} runs)`);
        return firstPageRuns.slice(0, top).map(mapRun);
    }

    const neededRuns = Math.min(totalCount, top);
    const additionalPagesNeeded = Math.ceil((neededRuns - perPage) / perPage);
    const SAFE_MAX_PAGES = 9; // GitHub caps at 1000 results (10 pages)
    const actualAdditionalPages = Math.min(additionalPagesNeeded, SAFE_MAX_PAGES);

    console.log(`[GitHub Fetch] Fetching ${actualAdditionalPages} additional pages (total: ${actualAdditionalPages + 1} pages for ${neededRuns} runs)`);

    let collectedRuns: any[] = [...firstPageRuns];

    if (actualAdditionalPages > 0) {
        const additionalPageNumbers = Array.from({ length: actualAdditionalPages }, (_, i) => i + 2);

        const rawPages = await Promise.all(
            additionalPageNumbers.map(async (p) => {
                try {
                    const res = await axios.get(`${baseUrl}&page=${p}`, { headers: authHeaders });
                    updateRateLimit(res.headers);
                    return res.data.workflow_runs || [];
                } catch (e: any) {
                    console.warn(`[GitHub Fetch] Page ${p} failed: ${e.message}`);
                    return [];
                }
            })
        );

        collectedRuns = [...collectedRuns, ...rawPages.flat()];
    }

    return collectedRuns.slice(0, top).map(mapRun);
  } catch (err: any) {
    console.error(`[GitHub Fetch Error] ${err.message}`, err.response?.data);
    throw new Error(`GitHub Fetch Failed: ${err.message}`);
  }
}

export interface FetchPipelineDataOptions {
    definitionId: string;
    project: string;
    orgUrl: string;
    source: string;
    windowMode: 'runs' | 'days';
    windowValue: number;
    branchFilter: 'all' | 'main' | 'merge-queue' | 'pr';
    cardType: string;
    managedIdentityClientId?: string;
    azCliPath?: string;
    githubToken?: string;
    name: string; // Dashboard name (for stats)
}

export async function fetchAndComputeStats(options: FetchPipelineDataOptions): Promise<PipelineStats> {
    const { definitionId, project, orgUrl, source, windowMode, windowValue, branchFilter, cardType, managedIdentityClientId, azCliPath, githubToken, name } = options;

    const AZ_CLI = azCliPath ? azCliPath.trim().replace(/^"(.*)"$/, '$1') : 'az';

    const USE_MANAGED_IDENTITY = !!(managedIdentityClientId || process.env.StartWithManagedIdentity);

    let runs: PipelineRun[] = [];

    // console.log(`[Fetcher] Fetching ${definitionId} (Source: ${source})`);

    if (source === 'github') {
        let owner = orgUrl.replace('https://github.com/', '').replace(/\/$/, '');
        if (owner.includes('/')) owner = owner.split('/')[0];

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

        runs = await fetchGithubRuns(owner, project, definitionId, githubToken || '', topForRuns, branchFilter, windowDays);

    } else if (USE_MANAGED_IDENTITY) {
      console.log(`[Data Fetch] Using Managed Identity for ${definitionId}`);

      const credential = managedIdentityClientId
        ? new ManagedIdentityCredential(managedIdentityClientId)
        : new DefaultAzureCredential();

      const scope = "499b84ac-1321-427f-aa17-267ca6975798/.default";
      const tokenResponse = await credential.getToken(scope);
      const token = tokenResponse.token;

      const cleanOrgUrl = orgUrl.replace(/\/$/, '');
      const encodedProject = encodeURIComponent(project);

      let top: number;
      if (windowMode === 'days') {
         top = 5000;
      } else {
         const base = windowValue > 0 ? windowValue : 20;
         const multiplier = branchFilter === 'all' ? 5 : 20;
         top = base * multiplier;
      }

      if (top < 200) top = 200;
      if (top > 5000) top = 5000;

      let collectedBuilds: any[] = [];
      let continuationToken: string | undefined;
      let loops = 0;
      const MAX_LOOPS = 10;

      do {
          const queryParams = new URLSearchParams();
          queryParams.append('definitions', definitionId);
          queryParams.append('api-version', '7.1');
          queryParams.append('top', String(top));

          // Optimize for 'main' branch filter by applying it at API level
          if (branchFilter === 'main') {
              queryParams.append('branchName', 'refs/heads/main');
          }

          if (continuationToken) {
              queryParams.append('continuationToken', continuationToken);
          }

          const loopUrl = `${cleanOrgUrl}/${encodedProject}/_apis/build/builds?${queryParams.toString()}`;

          const response = await axios.get(loopUrl, {
            headers: { Authorization: `Bearer ${token}` }
          });

          const pageBuilds = response.data.value || [];
          collectedBuilds.push(...pageBuilds);

          continuationToken = response.headers['x-ms-continuationtoken'];
          loops++;

          if (collectedBuilds.length >= top) break;
      } while (continuationToken && loops < MAX_LOOPS);

      runs = collectedBuilds.map((r: any) => ({
        id: r.id,
        state: r.status,
        status: r.status,
        result: r.result,
        queueTime: r.queueTime,
        startTime: r.startTime,
        finishTime: r.finishTime,
        url: r._links?.web?.href || `${cleanOrgUrl}/${encodeURIComponent(project)}/_build/results?buildId=${r.id}`,
        sourceBranch: r.sourceBranch,
        buildNumber: r.buildNumber,
        sourceVersionMessage: r.sourceVersionMessage
      }));

    } else {
      console.log(`[Data Fetch] Using Azure CLI for ${definitionId}`);
      const quotedOrg = `"${orgUrl.replace(/"/g, '\\"')}"`;
      const quotedProject = `"${project.replace(/"/g, '\\"')}"`;
      const quotedDefId = `"${definitionId.replace(/"/g, '\\"')}"`;
      const cli = AZ_CLI.includes(' ') ? `"${AZ_CLI}"` : AZ_CLI;

      const MAX_API_TOP = 5000;
      let topForRuns: number;

      if (windowMode === 'runs') {
        const base = windowValue > 0 ? windowValue : 20;
        const multiplier = branchFilter === 'all' ? 2 : 10;
        topForRuns = base * multiplier;
        if (topForRuns < 200) topForRuns = 200;
        if (topForRuns > MAX_API_TOP) topForRuns = MAX_API_TOP;
      } else {
        topForRuns = 5000;
      }

      let cmd = `${cli} pipelines runs list --org ${quotedOrg} --project ${quotedProject} --pipeline-ids ${quotedDefId} --top ${topForRuns} -o json`;

      // Optimize for 'main' branch filter
      if (branchFilter === 'main') {
          cmd += ' --branch refs/heads/main';
      }

      const { stdout } = await execAsync(cmd, { maxBuffer: 200 * 1024 * 1024 });
      const raw = JSON.parse(stdout) as any[];

      const cliCleanOrgUrl = orgUrl.replace(/\/$/, '');
      runs = Array.isArray(raw)
        ? raw.map((r) => ({
            id: r.id,
            state: r.state,
            status: r.status,
            result: r.result,
            queueTime: r.queueTime,
            startTime: r.startTime,
            finishTime: r.finishTime,
            url: r._links?.web?.href || `${cliCleanOrgUrl}/${encodeURIComponent(project)}/_build/results?buildId=${r.id}`,
            sourceBranch: (r as any).sourceBranch,
            buildNumber: (r as any).buildNumber,
            sourceVersionMessage: (r as any).sourceVersionMessage,
          }))
        : [];
    }

    // Common Filtering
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
        if (branchFilter === 'pr') {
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
    return stats;
}
