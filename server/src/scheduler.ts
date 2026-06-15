
import fs from 'fs';
import path from 'path';
import { fetchAndComputeStats, PipelineStats, PipelineRun } from './lib/fetcher';
import { getGitHubToken } from './lib/github-app';
import axios from 'axios';

// Definitions
export type AlertType = 'queue-duration' | 'queue-count' | 'significant-queuing' | 'run-duration' | 'new-failure' | 'consecutive-failure' | 'consecutive-failure-icm';
export type BranchFilter = 'all' | 'main' | 'merge-queue' | 'pr';

export interface AlertHistoryEntry {
  timestamp: number;
  success: boolean;
  status?: number;
  error?: string;
  runNumber?: string | number;
  runLink?: string;
  payload?: any;
  reason?: string;
}

export interface PipelineAlertConfig {
  type: AlertType;
  threshold: number;
  webhookUrl: string;
  branch?: BranchFilter;
  cooldownHours?: number;
  primaryOwner?: string;
  backupOwner?: string;
  platform?: string;
  history?: AlertHistoryEntry[];
  icmKey?: string;
  icmRoutingId?: string;
  icmSeverity?: number;
  enabled?: boolean; // defaults to true if omitted
}

export interface PipelineDashboardItem {
  id: string;
  name: string;
  definitionId: string;
  source?: 'ado' | 'github';
  orgUrl?: string;
  project?: string;
  alerts?: PipelineAlertConfig[];
  cardType?: string;
  // Legacy single alert support
  alert?: PipelineAlertConfig;
}

interface AlertState {
    // Key: dashboardId::alertKey
    // Value: timestamp (number) OR runId (number)
    lastAlertAt: Record<string, number>;
    // Key: dashboardId::alertKey
    // Value: AlertHistoryEntry[]
    history?: Record<string, AlertHistoryEntry[]>;
}

const STATE_FILE = path.join(process.env.PERSISTENT_DATA_PATH || path.join(__dirname, '../data'), 'alert_state.json');

// --- Helper Functions ---

export function loadAlertState(): AlertState {
    if (fs.existsSync(STATE_FILE)) {
        try {
            return JSON.parse(fs.readFileSync(STATE_FILE, 'utf-8'));
        } catch (e) {
            console.error('[Scheduler] Failed to load alert state', e);
        }
    }
    return { lastAlertAt: {}, history: {} };
}

export function saveAlertState(state: AlertState) {
    try {
        const dir = path.dirname(STATE_FILE);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

        // Clean up old history if needed (optional)
        if (state.history) {
             for (const key in state.history) {
                 if (state.history[key].length > 50) {
                     state.history[key] = state.history[key].slice(0, 50); // Keep last 50
                 }
             }
        }

        fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
    } catch (e) {
        console.error('[Scheduler] Failed to save alert state', e);
    }
}

export function makeAlertCooldownKey(dashboardId: string, alert: PipelineAlertConfig): string {
  const branchPart = alert.branch ?? 'all';
  const cooldownPart = typeof alert.cooldownHours === 'number' ? String(alert.cooldownHours) : '';
  const urlPart = alert.webhookUrl ? alert.webhookUrl.substring(0, 20) : (alert.type === 'consecutive-failure-icm' ? 'ICM' : '');
  // For consecutive-failure-icm, we should include severity/routing/key in uniqueness?
  // User asked: "Delete and re-add -> Will it be deduped?"
  // If we change parameters (like severity or routingId), the key SHOULD change to allow re-alerting.
  // But if parameters are identical, it will re-use the old key and thus the old history -> Deduped.

  // CURRENT BEHAVIOR: Key = ID + Type + Threshold + Branch + Cooldown + WebhookURL.
  // For IcM: WebhookURL is undefined or 'ICM'.
  // Severity/Routing ID are NOT in the key.

  // Implication: If you delete an alert and add it back with *identical* Threshold/Branch/Cooldown, it shares the history.
  // If you change Threshold, it gets a new key -> New Alert.

  // To support "Delete and Add back = Reset", we could include a creation timestamp or UUID in the alert config?
  // But our config is simple JSON.

  // Maybe we should include Severity/Routing in the key for IcM?
  if (alert.type === 'consecutive-failure-icm') {
      const routing = alert.icmRoutingId || '';
      const sev = alert.icmSeverity || '';
      return `${dashboardId}::${alert.type}::${alert.threshold}::${branchPart}::${cooldownPart}::${routing}::${sev}`;
  }

  return `${dashboardId}::${alert.type}::${alert.threshold}::${branchPart}::${cooldownPart}::${urlPart}`;
}

function getAlertCooldownMs(alert: PipelineAlertConfig): number {
  const h = typeof alert.cooldownHours === 'number' && !Number.isNaN(alert.cooldownHours) && alert.cooldownHours > 0
    ? alert.cooldownHours
    : 0;
  return h > 0 ? h * 60 * 60 * 1000 : 0;
}

function alertMatchesBranch(alert: PipelineAlertConfig, currentBranch?: string): boolean {
    // In server-side fetcher, 'currentBranch' logic is handled by API filtering usually.
    // But for 'all' mode where each run has a branch, we need to check if run matches alert.
    // However, we are simulating the client logic where we pass 'branchFilter' to the fetcher directly.
    // So if the alert is for 'main', we should fetch only 'main' data for that alert check.
    return true;
}


async function sendAlertWebhook(url: string, payload: any) {
    console.log(`[Scheduler] Sending webhook to ${url}...`);
    // Throw error so caller can catch and record history
    await axios.post(url, payload);
}

export async function sendIcmAlert(alert: PipelineAlertConfig, dashboard: PipelineDashboardItem, runNumber: string | number, consecutiveCount: number, buildUrl: string) {
    const icmKey = alert.icmKey || process.env.ICM_KEY;
    if (!icmKey) {
        throw new Error('IcM Key is missing (neither in alert config nor environment variable).');
    }

    const url = 'https://icmcustomconnector.azure-api.net/copilotapp/Custom/createIncident';
    const dateStr = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
    const branchType = alert.branch || 'all';
    const severity = alert.icmSeverity || 2;
    const routingId = alert.icmRoutingId || "copilotapp://mobile_quality";

    const payload = {
        "data": {
            "description_title": `Consecutive Failures - ${dashboard.name} [- ${branchType}]`,
            "metric_alert": `Pipeline: ${dashboard.name}\nDate: ${dateStr}\nConsecutive Failures: ${consecutiveCount}\n\n[Failed Builds Info...]\n\nAlert triggered by build: ${buildUrl}`
        },
        "severity": severity,
        "routing_id": routingId
    };

    console.log(`[Scheduler] Sending IcM alert to ${url} (Sev: ${severity}, Routing: ${routingId})...`);
    await axios.post(url, payload, {
        headers: {
            'Content-Type': 'application/json',
            'ocp-apim-subscription-key': icmKey
        }
    });
}


// --- Main Scheduler Logic ---

let isRunning = false;
const lastDashboardFetch: Record<string, number> = {};

// Helper to process a single alert logic
async function processAlert(
    alert: PipelineAlertConfig,
    dashboard: PipelineDashboardItem,
    stats: PipelineStats,
    state: AlertState,
    now: number,
    stateChanged: { value: boolean }
) {
    // Skip disabled alerts (enabled defaults to true if not set)
    if (alert.enabled === false) return;

    if (!alert.webhookUrl && alert.type !== 'consecutive-failure-icm') return;

    const key = makeAlertCooldownKey(dashboard.id, alert);
    const lastValue = state.lastAlertAt[key] || 0;

    // Debug log for new alert type
    if (alert.type === 'consecutive-failure-icm') {
        const branchPart = alert.branch || 'all';
                        // console.log(`[Scheduler Debug] Checking IcM alert for ${dashboard.name} (Branch: ${branchPart}). Last run: ${lastValue}. Raw runs: ${(stats.rawRuns || []).length}`);

        // Detailed debug for the first few runs to inspect failure detection
        const total = stats.rawRuns.length;
        const failed = stats.rawRuns.filter(r => r.result === 'failed' || r.result === 'failure').length;
        const succeeded = stats.rawRuns.filter(r => r.result === 'succeeded' || r.result === 'success' || r.result === 'partiallySucceeded' || r.result === 'partiallysucceeded').length;
        console.log(`[Scheduler Debug] Checking IcM alert for ${dashboard.name}. History: ${total} runs (Fail: ${failed}, Success: ${succeeded})`);
    }

    let shouldFire = false;
    let reason = '';
    let link = '';
    let newValue = lastValue; // What to save as new state
    let additionalPayload = {};
    let runNumber: string | number | undefined;

    // --- Queue Count ---
    if ((alert.type === 'queue-count' || alert.type === 'significant-queuing') && alert.threshold > 0) {
            // Note: In client this logic is slightly different (edge triggered). I will use level triggered + cooldown.
            const queued = stats.totals.queued;
            const cooldownMs = getAlertCooldownMs(alert);
            const hasCooldown = cooldownMs > 0;
            const withinCooldown = hasCooldown && lastValue && (now - lastValue < cooldownMs);

            if (queued > alert.threshold && !withinCooldown) {
                shouldFire = true;
                reason = `Queue count > ${alert.threshold}`;
                link = stats.pipelineUrl;
                newValue = now;
            }
    }

    // --- Queue Duration ---
    if (alert.type === 'queue-duration' && alert.threshold > 0) {
        const maxWait = stats.averages.maxQueuedWaitSeconds || 0;
        const thresholdSec = alert.threshold * 60;
        const cooldownMs = getAlertCooldownMs(alert);
        const hasCooldown = cooldownMs > 0;
        const withinCooldown = hasCooldown && lastValue && (now - lastValue < cooldownMs);

        if (maxWait > thresholdSec && !withinCooldown) {
                shouldFire = true;
                reason = `Queue duration > ${alert.threshold} minutes`;
                link = stats.longestQueuedRunUrl || stats.pipelineUrl;
                newValue = now;
        }
    }

    // --- Failure Alerts ---
    if (alert.type === 'new-failure' || alert.type === 'consecutive-failure' || alert.type === 'consecutive-failure-icm') {
        let relevantRuns = stats.rawRuns || [];
        // Even though we fetched with a branch filter, we can double check or just use rawRuns.
        // If fetcher worked correctly, relevantRuns contains only the requested branch runs (plus filtered 'all').

        if (relevantRuns.length > 0) {
                if (alert.type === 'new-failure') {
                    // Logic: ID > lastValue (lastValue is run ID here)
                    const recentRuns = relevantRuns.slice(0, 50);
                    const failedRuns = recentRuns.filter(r => r.result === 'failed' || r.result === 'failure');
                    failedRuns.sort((a, b) => a.id - b.id); // Oldest first

                    const nextUnreported = failedRuns.find(r => r.id > lastValue);

                    if (nextUnreported) {
                        shouldFire = true;
                        reason = `New failure detected on ${nextUnreported.sourceBranch} (Run ${nextUnreported.id})`;
                        link = nextUnreported.url || stats.pipelineUrl;
                        newValue = nextUnreported.id; // Save ID as state
                        runNumber = nextUnreported.buildNumber || nextUnreported.id;

                        // Calc consecutive
                        let cons = 1;
                        // Use consistent sorting: relevantRuns is usually newest first.
                        // We found nextUnreported at index `idx` (or search for it).
                        const idx = relevantRuns.findIndex(r => r.id === nextUnreported.id);
                        if (idx !== -1) {
                            // Check previous runs (which are newer in the array: idx-1, idx-2...)
                            // Wait, 'consecutive failure' usually means failures *before* this one AND this one?
                            // OR failures *after* this one?
                            // "Consecutive" implies a chain.
                            // If we use 'new-failure' logic, we are iterating oldest -> newest.
                            // Run 10 Failed. Is it consecutive? Check Run 9.

                            // Let's look at Run 9, Run 8... (indices > idx)
                            for (let i = idx + 1; i < relevantRuns.length; i++) {
                                 if (relevantRuns[i].id < relevantRuns[i-1].id) { /* unexpected order? just checking */ }

                                 const r = relevantRuns[i];
                                 const status = r.result ? r.result.toLowerCase() : '';
                                 if (status === 'failed' || status === 'failure') {
                                     cons++;
                                 } else if (!status) {
                                     continue; // Skip running
                                 } else {
                                     break; // specific status like success breaks it
                                 }
                            }
                        }
                        additionalPayload = {
                            run_number: String(nextUnreported.buildNumber || nextUnreported.id),
                            consecutive_failures: String(cons),
                            conclusion: 'failure',
                            html_url: link,
                            head_branch: nextUnreported.sourceBranch,
                            repository: dashboard.project || dashboard.name,
                            workflow_name: dashboard.name,
                            primary_owner: alert.primaryOwner,
                            backup_owner: alert.backupOwner,
                            emoji: (dashboard.name.toLowerCase().includes('ios') ? ":ios:" : ":android:")
                        };
                    }
                }

                if (alert.type === 'consecutive-failure' || alert.type === 'consecutive-failure-icm') {
                    const threshold = alert.threshold || 3;
                    const cooldownMs = getAlertCooldownMs(alert);

                    // Logic Update:
                    // 1. Identify "Consecutive Failure Blocks" in the history.
                    // 2. We only care about the *latest* block if it meets threshold.
                    // 3. AND we only alert if we haven't alerted for *this specific block* (or later) yet.
                    //    We use `lastValue` to store the Run ID of the *latest run* in the failure chain we alerted on.

                    // Sort Newest -> Oldest (standard relevantRuns)
                    // relevantRuns[0] is latest.

                    let currentChain = 0;
                    let latestRunInChain: PipelineRun | null = null;
                    let chainIsValid = true; // stops when we hit success

                    for (const r of relevantRuns) {
                        const status = r.result ? r.result.toLowerCase() : '';

                        // Treat running/queued as invisible (don't break chain, don't add to chain)
                        if (!status) continue;

                        if (status === 'failed' || status === 'failure') {
                            currentChain++;
                            if (!latestRunInChain) latestRunInChain = r;
                        } else {
                            // Success or Canceled breaks the chain - unless user wants to ignore it for testing
                            // chainIsValid = false;
                            // break;

                            // For Testing: Just ignore success and keep counting failures in the window?
                            // Or maybe just look for *any* failure block?
                            // User asked: "remove this logic so I can test" referring to "latest success resets the count".

                            // So we basically remove the `else { break }` part.
                            // But we still need to know if we are counting "consecutive".
                            // If we remove break, we are counting "total failures in recent history" not consecutive.

                            // Wait, if I remove the break, then `failed, success, failed` -> count=2. That is not consecutive.
                            // Maybe user wants to find the *first* consecutive block in history?
                            // "I have 1 failure in history. Why not alert?" -> Because it's old.

                            // Let's implement: Use the *most recent* failure to start checking?

                            // If the user wants to test with their "1 failure in 50 runs" which is old:
                            // We should iterate until we find *a* failure, then check consecutive?

                            // Let's just comment out the break for now as requested, effectively making it "count failures in the recent window" or making it resilient to intervening successes (which is weird for 'consecutive').

                            // Actually, re-reading: "occurred once, consecutive is 1, why is it 0?"
                            // User wants it to be 1 even if followed by success.
                            // This means looking for *any* failure in the list?

                            // Let's modify to: find the MOST RECENT failure, and count consecutive backwards from THERE.
                            // Ignoring any successes *after* it (newer than it).

                            // Implementation: Find first failure in list. Then count.
                        }
                    }

                    // REVISED LOGIC FOR TESTING:
                    // Find the most recent failure index first.
                    let firstFailureIndex = -1;
                    for (let i = 0; i < relevantRuns.length; i++) {
                        const r = relevantRuns[i];
                        const s = r.result ? r.result.toLowerCase() : '';
                        if (s === 'failed' || s === 'failure') {
                             firstFailureIndex = i;
                             break; // found most recent failure
                        }
                    }

                    // Reset and recount from that failure backwards
                    currentChain = 0;
                    latestRunInChain = null;

                    if (firstFailureIndex !== -1) {
                         // Start counting from the most recent failure
                         for (let i = firstFailureIndex; i < relevantRuns.length; i++) {
                             const r = relevantRuns[i];
                             const s = r.result ? r.result.toLowerCase() : '';
                             if (!s) continue; // skip running

                             if (s === 'failed' || s === 'failure') {
                                 currentChain++;
                                 if (!latestRunInChain) latestRunInChain = r;
                             } else {
                                 break; // Stop at success *before* this failure block
                             }
                         }
                    }

                    // Check Debug
                    if (alert.type === 'consecutive-failure-icm') {
                       // Look for run before the first failure index to see what "Latest Status" refers to relative to the chain
                       const actualLatest = relevantRuns[0];
                       const chainHead = relevantRuns[firstFailureIndex];
                       console.log(`[Consecutive Debug] Result: ${currentChain}/${threshold}. Actual Latest: ${actualLatest?.result} (ID: ${actualLatest?.id}). Chain Head: ${chainHead?.result} (ID: ${chainHead?.id}). FirstFailureIdx: ${firstFailureIndex}`);
                    }

                    // Condition 1: Threshold met
                    if (currentChain >= threshold && latestRunInChain) {
                        const latestRunId = latestRunInChain.id;

                        // Condition 2: Have we already alerted for this specific chain/run?
                        // If we alerted for Run 100, and now latest is Run 100 (still), and chain is still valid,
                        // we normally don't alert again unless cooldown allows repeated alerts for SAME incident (persistence).
                        // BUT user said: "record this reporting, next time don't repeat".
                        // Use `runNumber` based tracking (using `lastValue` as Run ID for state).
                        // Note: normal 'consecutive-failure' might want time-based cooldown.
                        // 'consecutive-failure-icm' requested ID-based tracking.

                        let isNewAlert = false;

                        if (alert.type === 'consecutive-failure-icm') {
                             // Strict ID filtering: Only alert if latestRunId > lastAlertedRunId
                             // This means if we alerted on Run 100 (part of a 3-fail chain), we won't alert again
                             // until we see a NEW failure Run 101 that is ALSO part of a threshold chain.
                             // Actually, user said: "within interval... do not report even if new consecutive error... until interval deleted"

                            const hasCooldown = cooldownMs > 0;
                            const withinCooldown = hasCooldown && state.lastAlertAt[key] && (typeof state.lastAlertAt[key] === 'number' && now - (state.lastAlertAt[key] as number) < cooldownMs);

                             // User requirement breakdown:
                             // A. "Record reporting, don't repeat" -> implies ID tracking.
                             // B. "Within interval, do not report even if NEW consecutive error" -> implies Time Cooldown takes precedence.

                             // So:
                             // 1. Check Cooldown. If within cooldown, SKIP.
                             // 2. If no cooldown blocking, Check ID. If latestRunId <= lastRunIdAlerted, SKIP.

                             // We need to store TWO things:
                             // 1. Time of last alert (for cooldown)
                             // 2. ID of run alerted (to avoid repeat of same incident)
                             // `state.lastAlertAt` stores ONE value.

                             // Currently `state.lastAlertAt` is `number`.
                             // For 'new-failure', we store RunID.
                             // For 'queue', we store Timestamp.

                             // Hybrid approach:
                             // We can use `history` to search for last alert time? Or just stick to one strategy.
                             // If user wants strictly Time Cooldown AND ID check:
                             // We can check `history` for the last alert timestamp.

                            const lastEntry = state.history?.[key]?.[0];
                            const lastAlertTime = lastEntry ? lastEntry.timestamp : 0;
                            const lastAlertRunId = lastEntry && lastEntry.runNumber ? Number(lastEntry.runNumber) : 0; // Assuming runNumber stored as ID or buildNum

                            const inTimeCooldown = cooldownMs > 0 && (now - lastAlertTime < cooldownMs);

                            if (!inTimeCooldown) {
                                 // Not in cooldown. Is this a new incident?
                                 // Check if we already alerted for this chain (represented by latestRunId)
                                 // or if user simply wants "If threshold met, and not in cooldown, send it"
                                 // User said: "record this report, next time don't repeat" (ID check)
                                 // "if next time found new consecutive error ... but within interval ... wait"

                                 // If latestRunId > lastAlertRunId -> It IS a new error/chain extension.
                                 // So logic:
                                 // if (latestRunId > lastAlertRunId) -> SEND (and Record Time + ID)

                                 if (latestRunId > lastAlertRunId) {
                                     shouldFire = true;
                                     newValue = latestRunId; // We might need to handle this carefully if newValue is expected to be timestamp elsewhere
                                     // Actually processAlert saves `newValue` to `state.lastAlertAt`.
                                     // If we save ID here, then `withinCooldown` check at top needs to understand ID vs Timestamp.
                                     // Let's rely on HISTORY timestamps for cooldown logic since we have access to it.

                                     // NOTE: processAlert saves `state.lastAlertAt[key] = newValue`.
                                     // We will perform the saving manually or let the function do it.
                                 }
                            }

                        } else {
                            // Standard behavior (Time based)
                             const hasCooldown = cooldownMs > 0;
                             const withinCooldown = hasCooldown && lastValue && (now - lastValue < cooldownMs);
                             if (!withinCooldown) shouldFire = true;
                             newValue = now;
                        }

                        if (shouldFire) {
                            reason = `${currentChain} consecutive failures on ${alert.branch || 'any'}`;
                            // REVISED: Use latestRunInChain (the head of failure) instead of relevantRuns[0] (which might be success)
                            link = latestRunInChain?.url || stats.pipelineUrl;
                            runNumber = latestRunId;

                            if (alert.type === 'consecutive-failure') {
                                additionalPayload = {
                                    run_number: String(latestRunInChain?.buildNumber || latestRunInChain?.id || ''),
                                    consecutive_failures: String(currentChain),
                                    conclusion: 'failure',
                                    html_url: link,
                                    head_branch: relevantRuns[0].sourceBranch,
                                    repository: dashboard.project || dashboard.name,
                                    workflow_name: dashboard.name,
                                    primary_owner: alert.primaryOwner,
                                    backup_owner: alert.backupOwner,
                                    emoji: (dashboard.name.toLowerCase().includes('ios') ? ":ios:" : ":android:")
                                };
                            } else {
                                additionalPayload = {
                                    consecutive_failures: currentChain,
                                    run_url: link
                                };
                            }
                        }
                    } // end if chain >= threshold
                } // end consecutive block
        }
    }

    if (shouldFire) {
        let success = false;
        let errorMsg = '';

        if (alert.type === 'consecutive-failure-icm') {
             try {
                const consecutiveCount = (additionalPayload as any).consecutive_failures || 0;
                const buildUrl = (additionalPayload as any).run_url || link;
                await sendIcmAlert(alert, dashboard, runNumber || '', consecutiveCount, buildUrl);
                success = true;
            } catch (e: any) {
                success = false;
                errorMsg = e.message || String(e);
                console.error(`[Scheduler] IcM Alert failed: ${errorMsg}`);
            }
        } else {
            const payload = {
                webhookUrl: alert.webhookUrl,
                link,
                pipeline: dashboard.name,
                reason,
                ...additionalPayload
            };

            try {
                await sendAlertWebhook(alert.webhookUrl, payload);
                success = true;
            } catch (e: any) {
                success = false;
                errorMsg = e.message || String(e);
                console.error(`[Scheduler] Webhook failed (${alert.webhookUrl}): ${errorMsg}`);
            }
        }

        if (success) { // Only update lastAlertAt on success? Or always? Usually always to prevent retry storm.
                state.lastAlertAt[key] = newValue;
        }

        // Save history
        if (!state.history) state.history = {};
        if (!state.history[key]) state.history[key] = [];

        // Add new entry at start
        state.history[key].unshift({
            timestamp: Date.now(),
            success,
            error: errorMsg || undefined,
            reason,
            runLink: link,
            runNumber: runNumber,
            payload: additionalPayload
        });

        // Trim history
        if (state.history[key].length > 50) {
            state.history[key] = state.history[key].slice(0, 50);
        }

        saveAlertState(state); // Save immediately
        stateChanged.value = true;

        // Small delay to avoid 429 if multiple alerts fire
        await new Promise(r => setTimeout(r, 500));
    }
}

export async function runSchedulerOnce(configItems: PipelineDashboardItem[]) {
    if (isRunning) {
        console.log('[Scheduler] Previous run still active, skipping...');
        return;
    }
    isRunning = true;

    try {
        // console.log(`[Scheduler] Starting check for ${configItems.length} dashboards...`);
        const state = loadAlertState();
        let stateChanged = { value: false };
        const now = Date.now();

        for (const dashboard of configItems) {
            const alerts = dashboard.alerts || [];
            if (dashboard.alert) alerts.push(dashboard.alert); // legacy

            if (alerts.length === 0) continue;

            // Group alerts by branch requirement
            // Key: branchFilter ('all' | 'main' | 'merge-queue' | 'pr' | custom)
            // Value: List of alarms capable of using this filter
            const alertsByBranch: Record<string, PipelineAlertConfig[]> = {};

            for (const alert of alerts) {
                // If the alert triggers on failure, strictly follow its branch setting (default 'all')
                // If the alert triggers on queue, we usually look at 'all' branches, but technically queue duration defaults to 'all'
                let targetBranch = 'all';

                if (alert.type === 'new-failure' || alert.type === 'consecutive-failure' || alert.type === 'consecutive-failure-icm') {
                    // Normalize branch
                    targetBranch = alert.branch || 'all';
                }
                // Queue type alerts stick to 'all' usually

                if (!alertsByBranch[targetBranch]) {
                    alertsByBranch[targetBranch] = [];
                }
                alertsByBranch[targetBranch].push(alert);
            }

            // Iterate each group and fetch separately
            for (const [branchFilter, groupAlerts] of Object.entries(alertsByBranch)) {

                const hasFailureAlert = groupAlerts.some(a => a.type === 'new-failure' || a.type === 'consecutive-failure' || a.type === 'consecutive-failure-icm');

                // Construct a composite key for lastFetch to avoid over-fetching if we split by branch
                // We use branchFilter in the key so 'main' fetch doesn't block 'all' fetch if timings are different
                const fetchKey = `${dashboard.id}::${branchFilter}`;
                const lastFetch = lastDashboardFetch[fetchKey] || 0;
                const timeSinceLastFetch = now - lastFetch;

                let shouldFetch = false;
                if (hasFailureAlert) {
                     shouldFetch = true; // Check every cycle (30s) for failures
                } else {
                    if (timeSinceLastFetch >= 55000) shouldFetch = true; // Every ~60s for others
                }

                if (!shouldFetch) continue;

                // Prepare fetch options
                const ghToken = await getGitHubToken();
                const options = {
                    definitionId: dashboard.definitionId,
                    project: dashboard.project || process.env.AZ_PROJECT || process.env.ADO_PROJECT || 'MobileApps',
                    orgUrl: dashboard.orgUrl || process.env.AZ_ORG_URL || process.env.ADO_ORG_URL || 'https://contoso.visualstudio.com',
                    source: dashboard.source || 'ado',
                    windowMode: 'runs' as const,
                    windowValue: 50, // Enough for history
                    branchFilter: branchFilter as any, // Filter at fetch time!
                    cardType: dashboard.cardType || 'standard',
                    managedIdentityClientId: process.env.MANAGED_IDENTITY_CLIENT_ID,
                    azCliPath: process.env.AZ_CLI,
                    githubToken: ghToken,
                    name: dashboard.name
                };

                try {
                    // Fetch Data
                    // console.log(`[Scheduler] Fetching data for ${dashboard.name} (Branch: ${branchFilter})...`);
                    const stats = await fetchAndComputeStats(options);

                    if (!stats || !stats.totals) continue;

                    lastDashboardFetch[fetchKey] = Date.now();

                    for (const alert of groupAlerts) {
                        await processAlert(alert, dashboard, stats, state, now, stateChanged);
                    }

                } catch (err) {
                    console.error(`[Scheduler] Error processing ${dashboard.name} [Branch: ${branchFilter}]:`, err);
                }

                // Small delay between fetches for same dashboard
                await new Promise(r => setTimeout(r, 500));
            }

            // Pace requests between Daskboards
            await new Promise(r => setTimeout(r, 1000));
        }

        if (stateChanged.value) {
            saveAlertState(state);
        }

    } finally {
        isRunning = false;
    }
}
