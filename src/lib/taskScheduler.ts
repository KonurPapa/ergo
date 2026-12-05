import { getPref, setPref } from './userPrefs';
import { bridgeClient } from './bridgeClient';

export interface ScheduledJob {
  id: string;
  taskId: string | number;
  taskTitle: string;
  scheduledTime: string; // ISO 8601 string
  cronExpression?: string;
  createdAt: string;
  status: 'pending' | 'due' | 'running' | 'executing' | 'completed' | 'cancelled';
  lastRunAt?: string;
  lastTriggeredAt?: string;
  overdueSince?: string;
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

/** Kept on the user's machine with their other preferences (userPrefs.ts) as offline/preview fallback. */
const STORAGE_KEY = 'ergo_scheduled_tasks';

export function getScheduledJobs(): ScheduledJob[] {
  try {
    const raw = getPref(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.error('[Scheduler] Failed to load scheduled jobs:', err);
    return [];
  }
}

export function saveScheduledJobs(jobs: ScheduledJob[]): void {
  try {
    setPref(STORAGE_KEY, JSON.stringify(jobs));
  } catch (err) {
    console.error('[Scheduler] Failed to save scheduled jobs:', err);
  }
}

export function addScheduledJob(job: Omit<ScheduledJob, 'id' | 'createdAt' | 'status'>): ScheduledJob {
  const jobs = getScheduledJobs();
  // Filter out any existing pending/due job for the exact same task
  const filtered = jobs.filter((j) => String(j.taskId) !== String(job.taskId) || (j.status !== 'pending' && j.status !== 'due'));
  const newJob: ScheduledJob = {
    ...job,
    id: `sched_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    status: 'pending',
  };
  filtered.push(newJob);
  saveScheduledJobs(filtered);
  return newJob;
}

export function cancelScheduledJob(taskId: string | number): void {
  const jobs = getScheduledJobs();
  const updated = jobs.map((j) =>
    String(j.taskId) === String(taskId) && (j.status === 'pending' || j.status === 'due')
      ? { ...j, status: 'cancelled' as const }
      : j
  );
  saveScheduledJobs(updated);
}

export function markJobCompleted(taskId: string | number): void {
  const jobs = getScheduledJobs();
  const updated = jobs.map((j) =>
    String(j.taskId) === String(taskId) && (j.status === 'pending' || j.status === 'due' || j.status === 'executing')
      ? { ...j, status: 'completed' as const, lastRunAt: new Date().toISOString() }
      : j
  );
  saveScheduledJobs(updated);
}

export function getJobForTask(taskId: string | number): ScheduledJob | undefined {
  const jobs = getScheduledJobs();
  return jobs.find((j) => String(j.taskId) === String(taskId) && (j.status === 'pending' || j.status === 'due'));
}

function expandField(field: string, min: number, max: number): Set<number> | null {
  const out = new Set<number>();
  for (const rawPart of field.split(',')) {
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
    for (let v = start; v <= end; v += step) out.add(v);
  }
  return out.size > 0 ? out : null;
}

export function computeNextRunLocally(cronExpr: string, fromDate: Date = new Date()): string | null {
  const parts = (cronExpr || '').trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const mins = expandField(parts[0], 0, 59);
  const hours = expandField(parts[1], 0, 23);
  const doms = expandField(parts[2], 1, 31);
  const months = expandField(parts[3], 1, 12);
  const dows = expandField(parts[4].replace(/\b7\b/g, '0'), 0, 6);
  if (!mins || !hours || !doms || !months || !dows) return null;

  const probe = new Date(fromDate.getTime());
  probe.setSeconds(0, 0);
  probe.setMinutes(probe.getMinutes() + 1);
  for (let i = 0; i < 31 * 24 * 60; i++) {
    if (
      mins.has(probe.getMinutes()) &&
      hours.has(probe.getHours()) &&
      doms.has(probe.getDate()) &&
      months.has(probe.getMonth() + 1) &&
      dows.has(probe.getDay())
    ) {
      return probe.toISOString();
    }
    probe.setMinutes(probe.getMinutes() + 1);
  }
  return null;
}

export async function syncSchedulesFromBridge(): Promise<ScheduledJob[] | null> {
  try {
    const res = await bridgeClient.fetch('/api/schedules');
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.success && Array.isArray(data.jobs)) {
      saveScheduledJobs(data.jobs);
      return data.jobs;
    }
  } catch { }
  return null;
}

export async function upsertScheduledJobRemote(job: ScheduledJob): Promise<void> {
  try {
    const res = await bridgeClient.fetch('/api/schedules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(job),
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.jobs)) saveScheduledJobs(data.jobs);
    }
  } catch { }
}

export async function cancelScheduledJobRemote(taskIdOrJobId: string | number): Promise<void> {
  try {
    const res = await bridgeClient.fetch(`/api/schedules/${encodeURIComponent(String(taskIdOrJobId))}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.jobs)) saveScheduledJobs(data.jobs);
    }
  } catch { }
}

export async function ackScheduledJobRemote(
  taskIdOrJobId: string | number,
  status: 'triggered' | 'completed' | 'failed' | 'missed',
  note?: string
): Promise<ScheduledJob[] | null> {
  try {
    const res = await bridgeClient.fetch(`/api/schedules/${encodeURIComponent(String(taskIdOrJobId))}/ack`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, note }),
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.jobs)) {
        saveScheduledJobs(data.jobs);
        return data.jobs;
      }
    }
  } catch { }
  return null;
}

export async function fetchScheduleHistory(jobOrTaskId?: string): Promise<ScheduleHistoryEntry[]> {
  try {
    const qs = jobOrTaskId ? `?jobId=${encodeURIComponent(jobOrTaskId)}` : '';
    const res = await bridgeClient.fetch(`/api/schedules/history${qs}`);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.entries) ? data.entries : [];
  } catch {
    return [];
  }
}
