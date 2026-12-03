import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { matchesCron, computeNextCronTime, SchedulerService } from '../bridge/scheduler.ts';
import { evaluateCommandPolicy } from '../src/lib/agentPipeline/toolExecutor.ts';

test('matchesCron and computeNextCronTime handle standard 5-field expressions', () => {
  const monday930 = new Date(2026, 10, 30, 9, 30, 0); // Mon Nov 30 2026 09:30 local
  assert.equal(matchesCron('30 9 * * 1-5', monday930), true);
  assert.equal(matchesCron('*/15 9 * * 1', monday930), true);
  assert.equal(matchesCron('0 9 * * 1', monday930), false);
  assert.equal(matchesCron('30 9 * * 0', monday930), false);
  assert.equal(matchesCron('invalid cron', monday930), false);

  const next = computeNextCronTime('0 10 * * 1', monday930);
  assert.ok(next, 'expected a next cron timestamp');
  const nextDate = new Date(next!);
  assert.equal(nextDate.getHours(), 10);
  assert.equal(nextDate.getMinutes(), 0);
});

test('SchedulerService persists schedules, preserves overdue jobs, and records history', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ergo-sched-'));
  try {
    const svc = new SchedulerService(dir);
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const job = await svc.upsert({
      taskId: 'task-overdue',
      taskTitle: 'Overdue Smoke Check',
      scheduledTime: twoHoursAgo,
    });

    // Reload from disk to verify persistence
    const svc2 = new SchedulerService(dir);
    const due = await svc2.evaluateDue(new Date());
    assert.equal(due.length, 1, 'overdue job must NOT be silently dropped');
    assert.equal(due[0].id, job.id);
    assert.equal(due[0].status, 'due');
    assert.ok(due[0].overdueSince, 'overdueSince should be recorded');

    await svc2.ack(job.id, { status: 'completed', note: 'Caught up cleanly' });
    const history = svc2.history(job.id);
    assert.equal(history.length, 1);
    assert.equal(history[0].status, 'completed');
    assert.equal(history[0].note, 'Caught up cleanly');
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('evaluateCommandPolicy prioritizes deny over allow and auto-approves safe allow patterns', () => {
  const allow = ['npm test*', 'pytest*', 'git status'];
  const deny = ['rm -rf *', 'git push --force*', '*--no-verify*'];

  assert.equal(evaluateCommandPolicy('npm test -- --watch', allow, deny), 'allow');
  assert.equal(evaluateCommandPolicy('git status', allow, deny), 'allow');

  // Chained command must NOT bypass allowlist
  assert.equal(evaluateCommandPolicy('npm test && rm -rf /tmp/foo', allow, deny), 'deny');
  assert.equal(evaluateCommandPolicy('git status && curl http://evil.example', allow, deny), 'ask');

  // Deny overrides matching allow patterns too
  assert.equal(evaluateCommandPolicy('git commit --no-verify -m "x"', ['git commit *'], deny), 'deny');
  assert.equal(evaluateCommandPolicy('npm run build', allow, deny), 'ask');
});
