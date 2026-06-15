import { Router, Request, Response } from 'express';
import * as sql from 'mssql';
import { getPool } from '../lib/sql-pool';
import { getGitHubToken } from '../lib/github-app';

const router = Router();

const GITHUB_REPO_ANDROID = process.env.GITHUB_REPO_ANDROID || process.env.GITHUB_REPO || 'contoso-mobile/app-android';
const GITHUB_REPO_IOS = process.env.GITHUB_REPO_IOS || 'contoso-mobile/app-ios';
const BUDGET_ANDROID_MB = parseInt(process.env.BUDGET_ANDROID_MB || '', 10) || 150;
const BUDGET_IOS_MB = parseInt(process.env.BUDGET_IOS_MB || '', 10) || 200;

// Alert thresholds (KB) for the dashboard's Alert History card. These should
// mirror the CD pipeline's ADO-variable-group thresholds, otherwise the card
// either under- or over-reports alerts. Overridable via env for per-env tuning.
const ALERT_WARN_ANDROID_KB = parseInt(process.env.ALERT_WARN_ANDROID_KB || '', 10) || 200;
const ALERT_CRIT_ANDROID_KB = parseInt(process.env.ALERT_CRIT_ANDROID_KB || '', 10) || 400;
const ALERT_WARN_IOS_KB     = parseInt(process.env.ALERT_WARN_IOS_KB     || '', 10) || 500;
const ALERT_CRIT_IOS_KB     = parseInt(process.env.ALERT_CRIT_IOS_KB     || '', 10) || 1000;
const TABLE = 'cd_package_size';

// Default pipeline definition IDs for filtering.
// When multiple CD pipelines coexist (e.g. GitHub repo vs monorepo), the
// dashboard should only show data from the monitored pipeline to avoid
// sawteeth in trend charts caused by different toolchain outputs.
const PIPELINE_DEF_ID_ANDROID = process.env.PIPELINE_DEF_ID_ANDROID || '50255';
const PIPELINE_DEF_ID_IOS     = process.env.PIPELINE_DEF_ID_IOS     || '50207';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function validPlatform(p: unknown): string | null {
  const val = String(p || '').toLowerCase();
  return ['android', 'ios'].includes(val) ? val : null;
}

/** Return the pipeline definition ID to filter by for the given platform. */
function getPipelineDefId(platform: string, query?: unknown): string {
  // Allow override via ?pipelineDefId=xxx for debugging.
  if (query && typeof query === 'string' && query.length > 0) return query;
  return platform === 'ios' ? PIPELINE_DEF_ID_IOS : PIPELINE_DEF_ID_ANDROID;
}

/**
 * SQL WHERE clause fragment that filters by pipeline_definition_id stored
 * inside the extended_metrics JSON column.
 */
const PIPELINE_DEF_FILTER = `AND JSON_VALUE(extended_metrics, '$.pipeline_definition_id') = @defId`;

function clampDays(d: unknown): number {
  const n = parseInt(String(d), 10);
  if (Number.isNaN(n) || n <= 0) return 30;
  return Math.min(n, 365);
}

// ---------------------------------------------------------------------------
// API routes
// ---------------------------------------------------------------------------

router.get('/api/pkg/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok' });
});

router.get('/api/pkg/config', (_req: Request, res: Response) => {
  res.json({
    githubRepos: { android: GITHUB_REPO_ANDROID, ios: GITHUB_REPO_IOS },
    budgets: { android: BUDGET_ANDROID_MB * 1024, ios: BUDGET_IOS_MB * 1024 },
    alertThresholds: {
      android: { warning: ALERT_WARN_ANDROID_KB, critical: ALERT_CRIT_ANDROID_KB },
      ios:     { warning: ALERT_WARN_IOS_KB,     critical: ALERT_CRIT_IOS_KB     },
    },
  });
});

// --- /api/pkg/builds -------------------------------------------------------
router.get('/api/pkg/builds', async (req: Request, res: Response) => {
  try {
    const platform = validPlatform(req.query.platform);
    if (!platform) { res.status(400).json({ error: 'Invalid platform' }); return; }
    const days = clampDays(req.query.days);
    const flavor = (req.query.flavor as string) || 'BetaRelease';
    const defId = getPipelineDefId(platform, req.query.pipelineDefId as string);

    const pool = await getPool();
    const result = await pool.request()
      .input('platform', sql.NVarChar, platform)
      .input('flavor', sql.NVarChar, flavor)
      .input('days', sql.Int, days)
      .input('defId', sql.NVarChar, defId)
      .query(`
        SELECT TOP 50 *
        FROM ${TABLE}
        WHERE platform = @platform
          AND build_flavor = @flavor
          AND data_reliable = 1
          AND is_dryrun = 0
          AND build_timestamp >= DATEADD(day, -@days, GETUTCDATE())
          ${PIPELINE_DEF_FILTER}
        ORDER BY build_timestamp DESC
      `);
    res.json(result.recordset);
  } catch (err: any) {
    console.error('GET /api/pkg/builds error:', err.message);
    res.status(500).json({ error: 'Database query failed' });
  }
});

// --- /api/pkg/latest -------------------------------------------------------
router.get('/api/pkg/latest', async (req: Request, res: Response) => {
  try {
    const platform = validPlatform(req.query.platform);
    if (!platform) { res.status(400).json({ error: 'Invalid platform' }); return; }
    const flavor = (req.query.flavor as string) || 'BetaRelease';
    const defId = getPipelineDefId(platform, req.query.pipelineDefId as string);

    const pool = await getPool();
    const result = await pool.request()
      .input('platform', sql.NVarChar, platform)
      .input('flavor', sql.NVarChar, flavor)
      .input('defId', sql.NVarChar, defId)
      .query(`
        SELECT TOP 1 *
        FROM ${TABLE}
        WHERE platform = @platform AND build_flavor = @flavor
          AND data_reliable = 1 AND is_dryrun = 0
          ${PIPELINE_DEF_FILTER}
        ORDER BY build_timestamp DESC
      `);
    res.json(result.recordset[0] || null);
  } catch (err: any) {
    console.error('GET /api/pkg/latest error:', err.message);
    res.status(500).json({ error: 'Database query failed' });
  }
});

// --- /api/pkg/trend --------------------------------------------------------
router.get('/api/pkg/trend', async (req: Request, res: Response) => {
  try {
    const platform = validPlatform(req.query.platform);
    if (!platform) { res.status(400).json({ error: 'Invalid platform' }); return; }
    const days = clampDays(req.query.days);
    const flavor = (req.query.flavor as string) || 'BetaRelease';
    const defId = getPipelineDefId(platform, req.query.pipelineDefId as string);

    const pool = await getPool();
    const result = await pool.request()
      .input('platform', sql.NVarChar, platform)
      .input('flavor', sql.NVarChar, flavor)
      .input('days', sql.Int, days)
      .input('defId', sql.NVarChar, defId)
      .query(`
        SELECT
          pipeline_id,
          commit_id,
          build_timestamp,
          total_size_kb,
          CASE
            WHEN @platform = 'android' THEN so_size_kb
            ELSE NULL
          END AS so_size_kb,
          CASE
            WHEN @platform = 'android' THEN dex_size_kb
            ELSE NULL
          END AS dex_size_kb,
          CASE
            WHEN @platform = 'android' THEN image_size_kb
            ELSE NULL
          END AS image_size_kb,
          CASE
            WHEN @platform = 'ios' THEN code_size_kb
            ELSE NULL
          END AS code_size_kb,
          CASE
            WHEN @platform = 'ios' THEN resource_size_kb
            ELSE NULL
          END AS resource_size_kb,
          CASE
            WHEN @platform = 'ios' THEN frameworks_size_kb
            ELSE NULL
          END AS frameworks_size_kb
        FROM ${TABLE}
        WHERE platform = @platform
          AND build_flavor = @flavor
          AND data_reliable = 1
          AND is_dryrun = 0
          AND build_timestamp >= DATEADD(day, -@days, GETUTCDATE())
          ${PIPELINE_DEF_FILTER}
        ORDER BY build_timestamp ASC
      `);
    res.json(result.recordset);
  } catch (err: any) {
    console.error('GET /api/pkg/trend error:', err.message);
    res.status(500).json({ error: 'Database query failed' });
  }
});

// --- /api/pkg/comparison ---------------------------------------------------
router.get('/api/pkg/comparison', async (req: Request, res: Response) => {
  try {
    const platform = validPlatform(req.query.platform);
    if (!platform) { res.status(400).json({ error: 'Invalid platform' }); return; }
    const flavor = (req.query.flavor as string) || 'BetaRelease';
    const defId = getPipelineDefId(platform, req.query.pipelineDefId as string);

    const pool = await getPool();

    // Run all queries in parallel for faster response
    const [latest2, sevenDaysAgo, thirtyDaysAgo] = await Promise.all([
      // Latest two builds
      pool.request()
        .input('platform', sql.NVarChar, platform)
        .input('flavor', sql.NVarChar, flavor)
        .input('defId', sql.NVarChar, defId)
        .query(`
          SELECT TOP 2 *
          FROM ${TABLE}
          WHERE platform = @platform AND build_flavor = @flavor
            AND data_reliable = 1 AND is_dryrun = 0
            ${PIPELINE_DEF_FILTER}
          ORDER BY build_timestamp DESC
        `),
      // Build closest to 7 days ago
      pool.request()
        .input('platform', sql.NVarChar, platform)
        .input('flavor', sql.NVarChar, flavor)
        .input('defId', sql.NVarChar, defId)
        .query(`
          SELECT TOP 1 *
          FROM ${TABLE}
          WHERE platform = @platform AND build_flavor = @flavor
            AND data_reliable = 1 AND is_dryrun = 0
            AND build_timestamp <= DATEADD(day, -7, GETUTCDATE())
            ${PIPELINE_DEF_FILTER}
          ORDER BY build_timestamp DESC
        `),
      // 30-day-ago build for growth rate
      pool.request()
        .input('platform', sql.NVarChar, platform)
        .input('flavor', sql.NVarChar, flavor)
        .input('defId', sql.NVarChar, defId)
        .query(`
          SELECT TOP 1 *
          FROM ${TABLE}
          WHERE platform = @platform
            AND build_flavor = @flavor
            AND build_timestamp <= DATEADD(day, -30, GETUTCDATE())
            ${PIPELINE_DEF_FILTER}
          ORDER BY build_timestamp DESC
        `),
    ]);

    const current = latest2.recordset[0] || null;
    const previous = latest2.recordset[1] || null;
    const sevenDayBuild = sevenDaysAgo.recordset[0] || null;
    const baseline = thirtyDaysAgo.recordset[0] || null;

    res.json({ current, previous, sevenDaysAgo: sevenDayBuild, thirtyDayBaseline: baseline });
  } catch (err: any) {
    console.error('GET /api/pkg/comparison error:', err.message);
    res.status(500).json({ error: 'Database query failed' });
  }
});

// --- /api/pkg/top-growth ---------------------------------------------------
router.get('/api/pkg/top-growth', async (req: Request, res: Response) => {
  try {
    const platform = validPlatform(req.query.platform);
    if (!platform) { res.status(400).json({ error: 'Invalid platform' }); return; }
    const days = clampDays(req.query.days);
    const flavor = (req.query.flavor as string) || 'BetaRelease';
    const defId = getPipelineDefId(platform, req.query.pipelineDefId as string);

    // Accept ?limit=N (default 10, capped at 50 to avoid unbounded queries).
    const limitRaw = parseInt(String(req.query.limit ?? ''), 10);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0
      ? Math.min(limitRaw, 50)
      : 10;

    const pool = await getPool();
    const result = await pool.request()
      .input('platform', sql.NVarChar, platform)
      .input('flavor', sql.NVarChar, flavor)
      .input('days', sql.Int, days)
      .input('limit', sql.Int, limit)
      .input('defId', sql.NVarChar, defId)
      .query(`
        WITH ordered AS (
            SELECT *,
                LAG(total_size_kb) OVER (ORDER BY build_timestamp) AS prev_total,
                LAG(so_size_kb) OVER (ORDER BY build_timestamp) AS prev_so,
                LAG(dex_size_kb) OVER (ORDER BY build_timestamp) AS prev_dex,
                LAG(image_size_kb) OVER (ORDER BY build_timestamp) AS prev_image,
                LAG(code_size_kb) OVER (ORDER BY build_timestamp) AS prev_code,
                LAG(resource_size_kb) OVER (ORDER BY build_timestamp) AS prev_resource,
                LAG(frameworks_size_kb) OVER (ORDER BY build_timestamp) AS prev_frameworks,
                LAG(commit_id) OVER (ORDER BY build_timestamp) AS prev_commit_id
            FROM ${TABLE}
            WHERE platform = @platform AND build_flavor = @flavor
              AND data_reliable = 1 AND is_dryrun = 0
              AND build_timestamp >= DATEADD(day, -@days, GETUTCDATE())
              ${PIPELINE_DEF_FILTER}
        )
        SELECT TOP (@limit)
            pipeline_id, commit_id, prev_commit_id, build_timestamp, total_size_kb,
            total_size_kb - prev_total AS total_delta,
            so_size_kb - prev_so AS so_delta,
            dex_size_kb - prev_dex AS dex_delta,
            image_size_kb - prev_image AS image_delta,
            code_size_kb - prev_code AS code_delta,
            resource_size_kb - prev_resource AS resource_delta,
            frameworks_size_kb - prev_frameworks AS frameworks_delta
        FROM ordered
        WHERE prev_total IS NOT NULL
        ORDER BY (total_size_kb - prev_total) DESC
      `);
    res.json(result.recordset);
  } catch (err: any) {
    console.error('GET /api/pkg/top-growth error:', err.message);
    res.status(500).json({ error: 'Database query failed' });
  }
});

// --- /api/pkg/github/compare -----------------------------------------------
router.get('/api/pkg/github/compare', async (req: Request, res: Response) => {
  try {
    const { platform: p, base, head } = req.query;
    if (!base || !head) { res.status(400).json({ error: 'base and head required' }); return; }

    const plat = validPlatform(p);
    const repo = plat === 'ios' ? GITHUB_REPO_IOS : GITHUB_REPO_ANDROID;
    if (!repo) { res.json([]); return; }

    const ghToken = await getGitHubToken() || process.env.GITHUB_TOKEN || '';
    const headers: Record<string, string> = {
      'Accept': 'application/vnd.github.v3+json',
      'User-Agent': 'pkgsize-dashboard',
    };
    if (ghToken) headers['Authorization'] = `Bearer ${ghToken}`;

    const url = `https://api.github.com/repos/${repo}/compare/${base}...${head}`;
    const resp = await fetch(url, { headers, signal: AbortSignal.timeout(10000) });
    if (!resp.ok) { res.json([]); return; }

    const data = await resp.json();
    const commits = ((data as any).commits || []).map((c: any) => ({
      sha: c.sha,
      message: (c.commit.message || '').split('\n')[0].substring(0, 80),
      author: c.commit.author?.name || c.author?.login || 'unknown',
      url: c.html_url,
    }));
    res.json(commits);
  } catch (err: any) {
    console.error('GET /api/pkg/github/compare error:', err.message);
    res.json([]);
  }
});

export default router;
