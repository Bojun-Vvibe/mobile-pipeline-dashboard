// ---------------------------------------------------------------------------
// Mock API layer for the GitHub Pages "live demo" build.
//
// The dashboard normally talks to an Express backend through relative `/api/*`
// calls. On GitHub Pages there is no backend, so this module patches
// `window.fetch` and answers every `/api/*` request with deterministic,
// realistic mock data generated entirely in the browser.
//
// It is activated only when `import.meta.env.VITE_DEMO === 'true'`
// (see main.tsx + `.env.demo`), so the integrated server build is untouched.
//
// The client recomputes all stats/percentiles/reports from `rawRuns`, so the
// only thing that needs to look real is the array of pipeline runs.
// ---------------------------------------------------------------------------

import seedConfig from './dashboardConfig.json'

const STORAGE_CONFIG_KEY = 'demo:dashboard-config'

// --- deterministic PRNG (mulberry32) ---------------------------------------

function hashString(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// --- run generation ---------------------------------------------------------

interface MockRun {
  id: number
  state: string
  result?: string
  queueTime: string
  startTime?: string
  finishTime?: string
  url: string
  sourceBranch: string
}

const DAY_MS = 24 * 60 * 60 * 1000

interface PipelineProfile {
  failureRate: number
  baseDurationSec: number
  baseQueueSec: number
  runCount: number
}

function profileFor(definitionId: string): PipelineProfile {
  const r = mulberry32(hashString(definitionId))
  return {
    // 4%–22% failure rate gives a believable spread of red/green cards.
    failureRate: 0.04 + r() * 0.18,
    // 6–45 minute typical duration.
    baseDurationSec: 360 + Math.floor(r() * 2340),
    // 5s–4min typical queue wait.
    baseQueueSec: 5 + Math.floor(r() * 235),
    // 60–110 runs across the 14-day window.
    runCount: 60 + Math.floor(r() * 50),
  }
}

function pickBranch(rng: () => number, source: string, index: number): string {
  const roll = rng()
  if (source === 'github') {
    if (roll < 0.45) return 'main'
    if (roll < 0.65) return `gh-readonly-queue/main/pr-${5000 + index}-${Math.floor(rng() * 1e6)}`
    const authors = ['alice', 'bob', 'chen', 'dana', 'erin']
    return `users/${authors[index % authors.length]}/feature-${1000 + index}`
  }
  // ADO
  if (roll < 0.55) return 'refs/heads/main'
  return `refs/pull/${3000 + index}/merge`
}

function buildRunUrl(source: string, orgUrl: string, project: string, id: number): string {
  if (source === 'github') {
    return `${orgUrl}/${project}/actions/runs/${id}`
  }
  return `${orgUrl}/${project}/_build/results?buildId=${id}`
}

function generateRuns(
  definitionId: string,
  source: string,
  orgUrl: string,
  project: string,
): MockRun[] {
  const profile = profileFor(definitionId)
  const rng = mulberry32(hashString(`${definitionId}:${source}`))
  const now = Date.now()
  const idBase = 100000 + (hashString(definitionId) % 800000)

  const runs: MockRun[] = []

  for (let i = 0; i < profile.runCount; i++) {
    // Bias slightly toward more-recent runs so the 7-day window stays busy.
    const ageMs = Math.pow(rng(), 0.85) * 14 * DAY_MS
    const queueMs = now - ageMs
    const branch = pickBranch(rng, source, i)

    const queueWaitSec = Math.floor(profile.baseQueueSec * (0.2 + rng() * 1.6))
    const durationSec = Math.floor(profile.baseDurationSec * (0.55 + rng() * 0.9))

    const startMs = queueMs + queueWaitSec * 1000
    const finishMs = startMs + durationSec * 1000

    let result = 'succeeded'
    const fate = rng()
    if (fate < profile.failureRate) result = 'failed'
    else if (fate < profile.failureRate + 0.03) result = 'canceled'

    runs.push({
      id: 0, // assigned after sort
      state: 'completed',
      result,
      queueTime: new Date(queueMs).toISOString(),
      startTime: new Date(startMs).toISOString(),
      finishTime: new Date(finishMs).toISOString(),
      url: '', // assigned after sort
      sourceBranch: branch,
    })
  }

  // Sort newest-first by queue time.
  runs.sort((a, b) => new Date(b.queueTime).getTime() - new Date(a.queueTime).getTime())

  // Inject a couple of in-flight runs at the front so cards show live activity.
  const liveSeed = mulberry32(hashString(`${definitionId}:live`))
  if (liveSeed() < 0.7) {
    const startMs = now - Math.floor(profile.baseDurationSec * 0.4) * 1000
    runs.unshift({
      id: 0,
      state: 'inProgress',
      queueTime: new Date(startMs - profile.baseQueueSec * 1000).toISOString(),
      startTime: new Date(startMs).toISOString(),
      url: '',
      sourceBranch: pickBranch(liveSeed, source, 9001),
    })
  }
  if (liveSeed() < 0.4) {
    const queueMs = now - Math.floor(profile.baseQueueSec * 1.5) * 1000
    runs.unshift({
      id: 0,
      state: 'notStarted',
      queueTime: new Date(queueMs).toISOString(),
      url: '',
      sourceBranch: pickBranch(liveSeed, source, 9002),
    })
  }

  // Assign descending ids + urls now that order is final.
  for (let i = 0; i < runs.length; i++) {
    const id = idBase + (runs.length - i)
    runs[i].id = id
    runs[i].url = buildRunUrl(source, orgUrl, project, id)
  }

  return runs
}

// --- response builders ------------------------------------------------------

function buildPipelineStats(definitionId: string, query: URLSearchParams) {
  const source = query.get('source') || 'ado'
  const orgUrl = query.get('orgUrl') || 'https://contoso.visualstudio.com'
  const project = query.get('project') || 'MobileApps'
  const name = query.get('name') || definitionId

  const rawRuns = generateRuns(definitionId, source, orgUrl, project)
  const latest = rawRuns[0]
  const pipelineUrl =
    source === 'github'
      ? `${orgUrl}/${project}/actions/workflows/${definitionId}`
      : `${orgUrl}/${project}/_build?definitionId=${definitionId}`

  return {
    definitionId,
    name,
    orgUrl,
    project,
    pipelineUrl,
    latestRunStatus: null,
    latestRunId: latest ? latest.id : null,
    latestRunUrl: latest ? latest.url : null,
    latestRunLabel: latest ? `#${latest.id}` : null,
    totals: { queued: 0, running: 0, completed: 0, failed: 0, canceled: 0, other: 0 },
    averages: {
      queuedWaitSeconds: null,
      completedDurationSeconds: null,
      runningDurationSeconds: null,
    },
    rawRuns,
  }
}

function buildTimelineAvg(query: URLSearchParams) {
  const ids = (query.get('buildIds') || query.get('runIds') || '').split(',').filter(Boolean)
  const sampleCount = Math.max(1, ids.length)
  const seed = mulberry32(hashString(ids.join(',') || 'timeline'))

  const stageDefs = ['Initialize', 'Build', 'Unit Tests', 'UI Tests', 'Publish Artifacts']
  let offset = 0
  const stages = stageDefs.map((stageName, idx) => {
    const dur = Math.floor(60 + seed() * 540)
    const startOffset = offset
    offset += dur
    return {
      name: stageName,
      result: 'succeeded',
      durationSeconds: dur,
      avgDurationSeconds: dur,
      p50DurationSeconds: Math.floor(dur * 0.95),
      p75DurationSeconds: Math.floor(dur * 1.1),
      p90DurationSeconds: Math.floor(dur * 1.25),
      avgStartOffsetSeconds: startOffset,
      avgFinishOffsetSeconds: startOffset + dur,
      stageSampleCount: sampleCount,
      avgOrderIndex: idx,
    }
  })

  return {
    sampleCount,
    avgTotalWallClockSeconds: offset,
    stages,
  }
}

function buildMergeQueues() {
  const now = Date.now()
  return [
    {
      name: 'iOS',
      url: 'https://github.com/contoso-mobile/app-ios/queue/main',
      count: 3,
      avgDuration: '14m 20s',
      oldestQueuedDate: new Date(now - 22 * 60 * 1000).toISOString(),
      mergeCount: '28',
      status: 'active',
    },
    {
      name: 'Android',
      url: 'https://github.com/contoso-mobile/app-android/queue/main',
      count: 1,
      avgDuration: '9m 05s',
      oldestQueuedDate: new Date(now - 6 * 60 * 1000).toISOString(),
      mergeCount: '35',
      status: 'active',
    },
  ]
}

function buildRateLimit() {
  const now = Math.floor(Date.now() / 1000)
  const reset = now + 2400
  return {
    available: true,
    limit: 5000,
    remaining: 4873,
    used: 127,
    percentUsed: 2.5,
    reset,
    resetIn: 2400,
    resetAt: new Date(reset * 1000).toISOString(),
  }
}

function getStoredConfig(): unknown {
  try {
    const raw = localStorage.getItem(STORAGE_CONFIG_KEY)
    if (raw) return JSON.parse(raw)
  } catch {
    /* ignore */
  }
  return seedConfig
}

// --- router -----------------------------------------------------------------

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

async function routeRequest(
  method: string,
  url: URL,
  init?: RequestInit,
): Promise<Response | null> {
  const path = url.pathname
  const q = url.searchParams

  // --- pipeline runs (the core data endpoint) ---
  const runsMatch = path.match(/^\/api\/pipelines\/([^/]+)\/runs$/)
  if (runsMatch) {
    const definitionId = decodeURIComponent(runsMatch[1])
    return json(buildPipelineStats(definitionId, q))
  }

  // --- stage timelines ---
  if (path === '/api/pipelines/timeline-avg' || path === '/api/github/timeline-avg') {
    return json(buildTimelineAvg(q))
  }

  // --- merge queues ---
  if (path === '/api/merge-queues') {
    return json(buildMergeQueues())
  }

  // --- dashboard config (GET load / POST save) ---
  if (path === '/api/config') {
    if (method === 'POST') {
      try {
        if (init && typeof init.body === 'string') {
          localStorage.setItem(STORAGE_CONFIG_KEY, init.body)
        }
      } catch {
        /* ignore quota errors */
      }
      return json({ success: true })
    }
    return json(getStoredConfig())
  }

  // --- auth / env / misc small endpoints ---
  if (path === '/api/auth/me') return json({ email: 'demo@sample.dev', isAdmin: true })
  if (path === '/api/auth/admins') return json(['demo@sample.dev'])
  if (path === '/api/env') return json({ isLocal: false })
  if (path === '/api/alert-mute') {
    if (method === 'POST') return json({ success: true, muted: true })
    return json({ muted: true })
  }
  if (path === '/api/github/rate-limit') return json(buildRateLimit())
  if (path === '/api/github/auth-health') {
    return json({ healthy: true, mode: 'demo', checkedAt: new Date().toISOString() })
  }
  if (path === '/api/github/auth-alert-config') {
    if (method === 'POST') return json({ success: true })
    return json({
      enabled: false,
      webhookUrl: '',
      intervalMinutes: 5,
      source: 'pipelines.example.com',
      message: '',
      link: '',
    })
  }
  if (path === '/api/github/auth-alert-test') {
    return json({ ok: true, message: 'Demo mode — no webhook sent', sentPayload: {} })
  }
  if (path === '/api/alerts/webhook') {
    return json({ success: true, status: 200, demo: true })
  }

  // Any other /api/* call → benign empty success so the UI never hard-fails.
  if (path.startsWith('/api/')) {
    return json({ success: true, demo: true })
  }

  return null
}

// --- install ----------------------------------------------------------------

export function installMockApi(): void {
  const originalFetch = window.fetch.bind(window)

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    let urlStr: string
    let method = init?.method || 'GET'

    if (typeof input === 'string') {
      urlStr = input
    } else if (input instanceof URL) {
      urlStr = input.href
    } else {
      urlStr = input.url
      method = init?.method || input.method || 'GET'
    }

    let url: URL
    try {
      url = new URL(urlStr, window.location.origin)
    } catch {
      return originalFetch(input as RequestInfo, init)
    }

    if (url.pathname.startsWith('/api/')) {
      try {
        const response = await routeRequest(method.toUpperCase(), url, init)
        if (response) return response
      } catch (err) {
        console.error('[MockApi] handler error for', url.pathname, err)
        return json({ error: 'mock handler failed' }, 500)
      }
    }

    return originalFetch(input as RequestInfo, init)
  }

  console.info('[MockApi] Demo mode active — all /api/* calls are served from in-browser mock data.')
}
