import crypto from 'crypto';
import fs from 'fs';
import axios from 'axios';

// ─── Configuration ──────────────────────────────────────────────────────────

// Read env vars lazily (dotenv runs after module imports)
let resolvedInstallationId = '';

function getAppId(): string {
  return process.env.GITHUB_APP_ID || '';
}

function loadPrivateKey(): string {
  // Priority 1: Base64-encoded key in env var
  const keyBase64 = process.env.GITHUB_APP_PRIVATE_KEY;
  if (keyBase64) {
    try {
      return Buffer.from(keyBase64, 'base64').toString('utf-8');
    } catch {
      console.error('[GitHub App] Failed to decode GITHUB_APP_PRIVATE_KEY from base64');
      return '';
    }
  }

  // Priority 2: File path
  const keyPath = process.env.GITHUB_APP_PRIVATE_KEY_PATH;
  if (keyPath) {
    try {
      return fs.readFileSync(keyPath, 'utf-8');
    } catch (err) {
      console.error(`[GitHub App] Failed to read private key from ${keyPath}:`, err);
      return '';
    }
  }

  return '';
}

function hasPrivateKey(): boolean {
  return !!(process.env.GITHUB_APP_PRIVATE_KEY || process.env.GITHUB_APP_PRIVATE_KEY_PATH);
}

// ─── Public: Check if GitHub App is configured ──────────────────────────────

export function isGitHubAppConfigured(): boolean {
  return !!(getAppId() && hasPrivateKey());
}

// ─── JWT Generation (RS256, no external deps) ───────────────────────────────

function generateJWT(): string {
  const privateKey = loadPrivateKey();
  if (!privateKey) {
    throw new Error('[GitHub App] No private key available');
  }

  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT' };
  const payload = {
    iat: now - 60,   // 60s clock skew tolerance
    exp: now + 600,  // 10 min validity
    iss: getAppId()
  };

  const encode = (obj: object) =>
    Buffer.from(JSON.stringify(obj)).toString('base64url');

  const unsigned = `${encode(header)}.${encode(payload)}`;
  const signature = crypto
    .createSign('RSA-SHA256')
    .update(unsigned)
    .sign(privateKey, 'base64url');

  return `${unsigned}.${signature}`;
}

// ─── Auto-discover Installation ID ──────────────────────────────────────────

async function discoverInstallationId(): Promise<string> {
  const jwt = generateJWT();
  const res = await axios.get('https://api.github.com/app/installations', {
    headers: {
      Authorization: `Bearer ${jwt}`,
      Accept: 'application/vnd.github.v3+json'
    }
  });

  const installations = res.data as any[];
  if (!installations || installations.length === 0) {
    throw new Error('[GitHub App] No installations found. Install the App on your org/repo first.');
  }

  // Use the first installation
  const installation = installations[0];
  const id = String(installation.id);
  const target = installation.account?.login || installation.target_type || 'unknown';
  console.log(`[GitHub App] Auto-discovered Installation ID: ${id} (target: ${target})`);

  if (installations.length > 1) {
    console.log(`[GitHub App] Note: ${installations.length} installations found. Using first one. Set GITHUB_APP_INSTALLATION_ID to override.`);
  }

  return id;
}

async function getInstallationId(): Promise<string> {
  if (!resolvedInstallationId) {
    resolvedInstallationId = process.env.GITHUB_APP_INSTALLATION_ID || '';
  }
  if (resolvedInstallationId) {
    return resolvedInstallationId;
  }

  resolvedInstallationId = await discoverInstallationId();
  return resolvedInstallationId;
}

// ─── Installation Token Cache ───────────────────────────────────────────────

interface CachedToken {
  token: string;
  expiresAt: number; // unix ms
}

let cachedToken: CachedToken | null = null;
let refreshPromise: Promise<string> | null = null;

const REFRESH_MARGIN_MS = 5 * 60 * 1000; // refresh 5 min before expiry

function isTokenValid(): boolean {
  return !!cachedToken && Date.now() < (cachedToken.expiresAt - REFRESH_MARGIN_MS);
}

async function fetchInstallationToken(): Promise<CachedToken> {
  const jwt = generateJWT();
  const installationId = await getInstallationId();

  const res = await axios.post(
    `https://api.github.com/app/installations/${installationId}/access_tokens`,
    {},
    {
      headers: {
        Authorization: `Bearer ${jwt}`,
        Accept: 'application/vnd.github.v3+json'
      }
    }
  );

  const token = res.data.token as string;
  const expiresAt = new Date(res.data.expires_at as string).getTime();

  console.log(`[GitHub App] Installation token acquired, expires at ${res.data.expires_at}`);

  return { token, expiresAt };
}

// ─── Auth Failure Tracking & Alert ──────────────────────────────────────────

const AUTH_FAILURE_THRESHOLD = 3;      // consecutive failures before alerting
const AUTH_RETRY_DELAY_MS = 2000;      // delay between retries
const AUTH_MAX_RETRIES = 2;            // retry count on failure (total attempts = 1 + retries)

interface AuthFailureState {
  consecutiveFailures: number;
  lastFailureAt: number;
  lastError: string;
  lastAlertSentAt: number;
  // Track recovery so we can log it
  wasUnhealthy: boolean;
}

const authFailureState: AuthFailureState = {
  consecutiveFailures: 0,
  lastFailureAt: 0,
  lastError: '',
  lastAlertSentAt: 0,
  wasUnhealthy: false,
};

// Callback registered by index.ts to actually send the alert
type AuthAlertCallback = (error: string, consecutiveFailures: number) => void;
let onAuthFailureAlert: AuthAlertCallback | null = null;

/**
 * Register a callback to be invoked when GitHub App auth is confirmed unhealthy.
 * The callback should handle sending the Slack webhook, cooldown, etc.
 */
export function registerAuthAlertCallback(cb: AuthAlertCallback): void {
  onAuthFailureAlert = cb;
}

/** Expose failure state for health-check endpoint */
export function getAuthFailureState(): Readonly<AuthFailureState> {
  return { ...authFailureState };
}

function recordAuthSuccess(): void {
  if (authFailureState.wasUnhealthy) {
    console.log(`[GitHub App Auth] RECOVERED after ${authFailureState.consecutiveFailures} consecutive failures`);
  }
  authFailureState.consecutiveFailures = 0;
  authFailureState.lastError = '';
  authFailureState.wasUnhealthy = false;
}

function recordAuthFailure(error: string): void {
  authFailureState.consecutiveFailures++;
  authFailureState.lastFailureAt = Date.now();
  authFailureState.lastError = error;

  console.error(`[GitHub App Auth] Failure #${authFailureState.consecutiveFailures}: ${error}`);

  if (authFailureState.consecutiveFailures >= AUTH_FAILURE_THRESHOLD) {
    authFailureState.wasUnhealthy = true;
    // Fire alert callback
    if (onAuthFailureAlert) {
      try {
        onAuthFailureAlert(error, authFailureState.consecutiveFailures);
      } catch (e) {
        console.error('[GitHub App Auth] Alert callback threw:', e);
      }
    }
  }
}

/** Retry helper: attempts the token fetch with retries before giving up */
async function fetchTokenWithRetry(): Promise<CachedToken> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= AUTH_MAX_RETRIES; attempt++) {
    try {
      if (attempt > 0) {
        console.log(`[GitHub App Auth] Retry attempt ${attempt}/${AUTH_MAX_RETRIES}...`);
        await new Promise(r => setTimeout(r, AUTH_RETRY_DELAY_MS));
      }
      const result = await fetchInstallationToken();
      // Success — record recovery if needed
      recordAuthSuccess();
      return result;
    } catch (err: any) {
      lastError = err;
      const msg = err?.message || String(err);
      if (attempt < AUTH_MAX_RETRIES) {
        console.warn(`[GitHub App Auth] Attempt ${attempt + 1} failed: ${msg}, will retry...`);
      }
    }
  }

  // All attempts failed
  const errorMsg = lastError?.message || 'Unknown error';
  recordAuthFailure(errorMsg);
  throw lastError;
}

// ─── Public: Get a valid GitHub token ───────────────────────────────────────

/**
 * Returns a valid GitHub App Installation Access Token.
 * Caches the token and refreshes automatically before expiry.
 * Concurrent callers share the same refresh promise to avoid duplicate requests.
 *
 * On failure: retries up to AUTH_MAX_RETRIES times, tracks consecutive failures,
 * and fires an alert callback after AUTH_FAILURE_THRESHOLD consecutive failures.
 *
 * Throws if GitHub App is misconfigured or token fetch fails after retries.
 */
export async function getGitHubAppToken(): Promise<string> {
  if (isTokenValid()) {
    return cachedToken!.token;
  }

  // Avoid concurrent refresh — share a single in-flight promise
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        cachedToken = await fetchTokenWithRetry();
        return cachedToken.token;
      } finally {
        refreshPromise = null;
      }
    })();
  }

  return refreshPromise;
}

/**
 * Returns a valid GitHub token, with fallback strategy:
 *   1. GitHub App Installation Token (if configured)
 *   2. GITHUB_TOKEN env var (PAT)
 *   3. Empty string (unauthenticated)
 *
 * When GitHub App auth fails (after retries), the failure is tracked.
 * After AUTH_FAILURE_THRESHOLD consecutive failures across any callers,
 * the registered alert callback fires (subject to external cooldown).
 */
export async function getGitHubToken(): Promise<string> {
  if (isGitHubAppConfigured()) {
    try {
      return await getGitHubAppToken();
    } catch (err) {
      console.error('[GitHub App] Failed to get installation token, falling back to GITHUB_TOKEN:', err);
    }
  }

  return process.env.GITHUB_TOKEN || '';
}

// ─── Public: Log auth mode on startup ───────────────────────────────────────

export function logGitHubAuthMode(): void {
  if (isGitHubAppConfigured()) {
    const appId = getAppId();
    const idInfo = resolvedInstallationId ? `Installation ID: ${resolvedInstallationId}` : 'Installation ID: auto-discover';
    console.log(`[GitHub Auth] Using GitHub App (App ID: ${appId}, ${idInfo})`);
  } else if (process.env.GITHUB_TOKEN) {
    console.log('[GitHub Auth] Using Personal Access Token (GITHUB_TOKEN)');
  } else {
    console.warn('[GitHub Auth] No GitHub authentication configured. API requests will be rate-limited to 60/hour.');
  }
}
