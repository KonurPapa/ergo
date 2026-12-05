/**
 * Persistent cron/interval task scheduler running inside the Ergo Bridge process.
 *
 * Schedules are stored under `<storageDir>/config/schedules.json` and execution history is stored
 * in `<storageDir>/config/schedule-history.json` (last 100 entries). A background 30s ticker marks
 * due jobs (never silently dropping overdue jobs from closed sessions) and exposes `/api/schedules/*`
 * so connected clients—or catch-up on reconnect—execute due runs cleanly.
 */
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';

export interface BridgeScheduledJob {
  id: string;
  taskId: string | number;
  taskTitle: string;
  scheduledTime: string;
  cronExpression?: string;
  status: 'pending' | 'due' | 'running' | 'completed' | 'cancelled';
  createdAt: string;
  lastTriggeredAt?: string;
  overdueSince?: string;
  missedCount?: number;
  projectId?: string;
  folderPath?: string;
  prompt?: string;
  cli?: string;
  headless?: boolean;
  lastLogPath?: string;
  alertOn?: 'off' | 'failure' | 'always';
  alertWebhookUrl?: string;
  alertSlackChannel?: string;
}

export interface ScheduleHistoryEntry {
  id: string;
  jobId: string;
  taskId: string | number;
  taskTitle: string;
  status: 'triggered' | 'completed' | 'failed' | 'missed';
  scheduledTime: string;
  recordedAt: string;
  note?: string;
  logPath?: string;
}

export type ScheduledJobRunner = (
  job: BridgeScheduledJob
) => Promise<{ ok: boolean; note?: string; logPath?: string; skipped?: boolean }>;

export type ScheduledJobOutcomeHook = (
  job: BridgeScheduledJob,
  entry: ScheduleHistoryEntry
) => Promise<void> | void;

export function isValidAlertWebhookUrl(raw: string | undefined): boolean {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:') return true;
    if (parsed.protocol === 'http:') {
      return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '::1' || parsed.hostname === '[::1]';
    }
    return false;
  } catch {
    return false;
  }
}

export async function dispatchScheduleAlert(opts: {
  job: BridgeScheduledJob;
  entry: ScheduleHistoryEntry;
  airGapEnabled?: boolean;
  slackToken?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ sent: boolean; channels: string[]; reason?: string }> {
  const { job, entry, airGapEnabled = false, slackToken, fetchImpl = fetch } = opts;
  const mode = job.alertOn || 'off';
  if (mode === 'off') return { sent: false, channels: [], reason: 'disabled' };
  const isFailure = entry.status === 'failed' || entry.status === 'missed';
  if (mode === 'failure' && !isFailure) return { sent: false, channels: [], reason: 'not-failure' };
  if (airGapEnabled) return { sent: false, channels: [], reason: 'air-gap' };

  const channels: string[] = [];
  const statusLabel = entry.status === 'failed' ? 'FAILED' : entry.status === 'missed' ? 'MISSED' : 'COMPLETED';
  const summary = `[Ergo Scheduler] ${statusLabel}: "${job.taskTitle}"${entry.note ? ` — ${entry.note}` : ''}`;

  if (job.alertSlackChannel?.trim() && slackToken?.trim()) {
    try {
      const res = await fetchImpl('https://slack.com/api/chat.postMessage', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          Authorization: `Bearer ${slackToken.trim()}`,
        },
        body: JSON.stringify({
          channel: job.alertSlackChannel.trim(),
          text: summary,
        }),
        signal: AbortSignal.timeout(5_000),
      });
      if (res.ok) channels.push('slack');
    } catch {
      // Non-fatal alert failure
    }
  }

  if (isValidAlertWebhookUrl(job.alertWebhookUrl)) {
    try {
      const res = await fetchImpl(job.alertWebhookUrl!.trim(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'ergo.schedule.outcome',
          status: entry.status,
          jobId: job.id,
          taskId: job.taskId,
          taskTitle: job.taskTitle,
          recordedAt: entry.recordedAt,
          note: entry.note,
          text: summary,
        }),
        signal: AbortSignal.timeout(5_000),
      });
      if (res.ok) channels.push('webhook');
    } catch {
      // Non-fatal alert failure
    }
  }

  return { sent: channels.length > 0, channels };
}

const MAX_HISTORY_ENTRIES = 100;
const TICK_INTERVAL_MS = 30_000;

function expandCronField(field: string, min: number, max: number): Set<number> | null {
  const out = new Set<number>();
  const parts = field.split(',');
  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (!part) return null;
    const [rangeRaw, stepRaw] = part.split('/');
    let step = 1;
    if (stepRaw !== undefined) {
      if (!/^\d+$/.test(stepRaw)) return null;
      step = Number(stepRaw);
      if (step <= 0) return null;
    }

    let start = min;
    let end = max;
    if (rangeRaw === '*') {
      start = min;
      end = max;
    } else if (rangeRaw.includes('-')) {
      const [aRaw, bRaw] = rangeRaw.split('-');
      if (!/^\d+$/.test(aRaw) || !/^\d+$/.test(bRaw)) return null;
      start = Number(aRaw);
      end = Number(bRaw);
      if (start > end || start < min || end > max) return null;
    } else if (/^\d+$/.test(rangeRaw)) {
      const val = Number(rangeRaw);
      if (val < min || val > max) return null;
      if (stepRaw !== undefined) {
        start = val;
        end = max;
      } else {
        out.add(val);
        continue;
      }
    } else {
      return null;
    }

    for (let v = start; v <= end; v += step) {
      out.add(v);
    }
  }
  return out.size > 0 ? out : null;
}

/**
 * Evaluates a standard 5-field cron expression (`min hour dom month dow`, 0/7 = Sunday) against `date`.
 * Returns `false` for malformed expressions.
 */
export function matchesCron(expr: string, date: Date): boolean {
  if (!expr || typeof expr !== 'string') return false;
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) return false;

  const mins = expandCronField(parts[0], 0, 59);
  const hours = expandCronField(parts[1], 0, 23);
  const doms = expandCronField(parts[2], 1, 31);
  const months = expandCronField(parts[3], 1, 12);
  const dows = expandCronField(parts[4].replace(/\b7\b/g, '0'), 0, 6);
  if (!mins || !hours || !doms || !months || !dows) return false;

  return (
    mins.has(date.getMinutes()) &&
    hours.has(date.getHours()) &&
    doms.has(date.getDate()) &&
    months.has(date.getMonth() + 1) &&
    dows.has(date.getDay())
  );
}

/**
 * Scans forward minute-by-minute (up to 31 days) to find the next UTC/local timestamp matching `expr`.
 */
export function computeNextCronTime(expr: string, fromDate: Date = new Date()): string | null {
  const parts = (expr || '').trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const probe = new Date(fromDate.getTime());
  probe.setSeconds(0, 0);
  probe.setMinutes(probe.getMinutes() + 1);
  const maxMinutes = 31 * 24 * 60;
  for (let i = 0; i < maxMinutes; i++) {
    if (matchesCron(expr, probe)) {
      return probe.toISOString();
    }
    probe.setMinutes(probe.getMinutes() + 1);
  }
  return null;
}

export class SchedulerService {
  private readonly schedulesFile: string;
  private readonly historyFile: string;
  private jobs: BridgeScheduledJob[] = [];
  private historyEntries: ScheduleHistoryEntry[] = [];
  private timer: NodeJS.Timeout | null = null;
  private onJobDue?: ScheduledJobRunner;
  private onJobOutcome?: ScheduledJobOutcomeHook;
  private inFlight = new Map<string, Promise<void>>();

  constructor(storageDir: string, options?: { onJobDue?: ScheduledJobRunner; onJobOutcome?: ScheduledJobOutcomeHook }) {
    const configDir = path.join(path.resolve(storageDir), 'config');
    this.schedulesFile = path.join(configDir, 'schedules.json');
    this.historyFile = path.join(configDir, 'schedule-history.json');
    this.onJobDue = options?.onJobDue;
    this.onJobOutcome = options?.onJobOutcome;
    this.loadSync();
  }

  setRunner(runner: ScheduledJobRunner | undefined): void {
    this.onJobDue = runner;
  }

  async waitForIdle(): Promise<void> {
    while (this.inFlight.size > 0) {
      await Promise.allSettled(Array.from(this.inFlight.values()));
    }
  }

  private loadSync(): void {
    try {
      const raw = fsSync.readFileSync(this.schedulesFile, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) this.jobs = parsed;
    } catch {
      this.jobs = [];
    }
    try {
      const raw = fsSync.readFileSync(this.historyFile, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) this.historyEntries = parsed.slice(-MAX_HISTORY_ENTRIES);
    } catch {
      this.historyEntries = [];
    }
  }

  private async persist(): Promise<void> {
    await fs.mkdir(path.dirname(this.schedulesFile), { recursive: true });
    await fs.writeFile(this.schedulesFile, JSON.stringify(this.jobs, null, 2), 'utf8');
    await fs.writeFile(this.historyFile, JSON.stringify(this.historyEntries.slice(-MAX_HISTORY_ENTRIES), null, 2), 'utf8');
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.evaluateDue(new Date());
    }, TICK_INTERVAL_MS);
    this.timer.unref?.();
    void this.evaluateDue(new Date());
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  list(): BridgeScheduledJob[] {
    return [...this.jobs];
  }

  history(jobId?: string): ScheduleHistoryEntry[] {
    const list = jobId
      ? this.historyEntries.filter((e) => e.jobId === jobId || String(e.taskId) === String(jobId))
      : this.historyEntries;
    return [...list].reverse();
  }

  async upsert(input: Partial<BridgeScheduledJob> & { taskId: string | number; taskTitle: string; scheduledTime: string }): Promise<BridgeScheduledJob> {
    const nowIso = new Date().toISOString();
    const taskIdStr = String(input.taskId);
    const existingIdx = this.jobs.findIndex((j) => (input.id && j.id === input.id) || String(j.taskId) === taskIdStr);
    const nextJob: BridgeScheduledJob = {
      id: input.id || (existingIdx >= 0 ? this.jobs[existingIdx].id : `sched-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
      taskId: input.taskId,
      taskTitle: input.taskTitle,
      scheduledTime: input.scheduledTime,
      ...(input.cronExpression ? { cronExpression: input.cronExpression } : {}),
      status: input.status || 'pending',
      createdAt: input.createdAt || (existingIdx >= 0 ? this.jobs[existingIdx].createdAt : nowIso),
      ...(input.lastTriggeredAt ? { lastTriggeredAt: input.lastTriggeredAt } : {}),
      ...(input.projectId ? { projectId: input.projectId } : {}),
      ...(input.folderPath ? { folderPath: input.folderPath } : {}),
      ...(input.prompt ? { prompt: input.prompt } : {}),
      ...(input.cli ? { cli: input.cli } : {}),
      ...(typeof input.headless === 'boolean' ? { headless: input.headless } : {}),
      ...(input.alertOn ? { alertOn: input.alertOn } : {}),
      ...(input.alertWebhookUrl ? { alertWebhookUrl: input.alertWebhookUrl } : {}),
      ...(input.alertSlackChannel ? { alertSlackChannel: input.alertSlackChannel } : {}),
    };
    if (existingIdx >= 0) this.jobs[existingIdx] = nextJob;
    else this.jobs.push(nextJob);
    await this.persist();
    return nextJob;
  }

  async remove(idOrTaskId: string): Promise<boolean> {
    const before = this.jobs.length;
    this.jobs = this.jobs.filter((j) => j.id !== idOrTaskId && String(j.taskId) !== idOrTaskId);
    if (this.jobs.length !== before) {
      await this.persist();
      return true;
    }
    return false;
  }

  /**
   * Finds all jobs whose `scheduledTime <= now` (or `cronExpression` matches this minute and wasn't already triggered this minute).
   * Unlike the legacy browser check, overdue one-off jobs from closed sessions are NEVER silently dropped—they transition
   * to `'due'` with `overdueSince` preserved so users can execute or acknowledge them cleanly.
   */
  async evaluateDue(now: Date = new Date()): Promise<BridgeScheduledJob[]> {
    const nowMs = now.getTime();
    const dueJobs: BridgeScheduledJob[] = [];
    let dirty = false;

    for (const job of this.jobs) {
      if (job.status === 'cancelled' || job.status === 'completed' || job.status === 'running') continue;

      const scheduledMs = new Date(job.scheduledTime).getTime();
      const cronMatch = Boolean(job.cronExpression && matchesCron(job.cronExpression, now));
      const sameMinute =
        job.lastTriggeredAt &&
        Math.floor(new Date(job.lastTriggeredAt).getTime() / 60_000) === Math.floor(nowMs / 60_000);

      const timeDue = !Number.isNaN(scheduledMs) && scheduledMs <= nowMs;
      if ((timeDue || (cronMatch && !sameMinute)) && (job.status === 'pending' || job.status === 'due')) {
        if (job.status !== 'due') {
          job.status = 'due';
          if (timeDue && nowMs - scheduledMs > 60_000 && !job.overdueSince) {
            job.overdueSince = job.scheduledTime;
            job.missedCount = (job.missedCount || 0) + 1;
          }
          dirty = true;
        }
        dueJobs.push({ ...job });
      }
    }

    if (dirty) await this.persist();
    if (this.onJobDue && dueJobs.length > 0) {
      for (const due of dueJobs) {
        if (this.inFlight.has(due.id)) continue;
        const jobRef = this.jobs.find((j) => j.id === due.id);
        if (!jobRef) continue;
        jobRef.status = 'running';
        await this.persist();
        const runner = this.onJobDue;
        const runPromise = (async () => {
          try {
            const res = await runner({ ...jobRef });
            if (res?.skipped) {
              const current = this.jobs.find((j) => j.id === due.id);
              if (current && current.status === 'running') {
                current.status = 'due';
                await this.persist();
              }
              return;
            }
            await this.ack(due.id, {
              status: res?.ok ? 'completed' : 'failed',
              note: res?.note,
              logPath: res?.logPath,
            });
          } catch (err: any) {
            await this.ack(due.id, {
              status: 'failed',
              note: err?.message || 'Headless scheduled execution failed',
            });
          } finally {
            this.inFlight.delete(due.id);
          }
        })();
        this.inFlight.set(due.id, runPromise);
      }
    }
    return dueJobs;
  }

  async ack(
    idOrTaskId: string,
    outcome: { status: 'triggered' | 'completed' | 'failed' | 'missed'; note?: string; logPath?: string }
  ): Promise<BridgeScheduledJob | null> {
    const job = this.jobs.find((j) => j.id === idOrTaskId || String(j.taskId) === idOrTaskId);
    if (!job) return null;

    const now = new Date();
    const nowIso = now.toISOString();
    const entry: ScheduleHistoryEntry = {
      id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      jobId: job.id,
      taskId: job.taskId,
      taskTitle: job.taskTitle,
      status: outcome.status,
      scheduledTime: job.scheduledTime,
      recordedAt: nowIso,
      ...(outcome.note ? { note: outcome.note } : {}),
      ...(outcome.logPath ? { logPath: outcome.logPath } : {}),
    };
    this.historyEntries.push(entry);
    if (this.historyEntries.length > MAX_HISTORY_ENTRIES) {
      this.historyEntries = this.historyEntries.slice(-MAX_HISTORY_ENTRIES);
    }

    job.lastTriggeredAt = nowIso;
    if (outcome.logPath) job.lastLogPath = outcome.logPath;
    delete job.overdueSince;
    if (outcome.status === 'triggered' || outcome.status === 'completed' || outcome.status === 'failed' || outcome.status === 'missed') {
      if (job.cronExpression) {
        const nextIso = computeNextCronTime(job.cronExpression, now);
        if (nextIso) {
          job.scheduledTime = nextIso;
          job.status = 'pending';
        } else {
          job.status = 'completed';
        }
      } else {
        job.status = 'completed';
      }
    }

    await this.persist();
    if (this.onJobOutcome) {
      try {
        await this.onJobOutcome({ ...job }, { ...entry });
      } catch {
        // Alert hooks never block scheduler state updates.
      }
    }
    return { ...job };
  }
}
