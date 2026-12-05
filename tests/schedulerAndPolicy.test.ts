import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { matchesCron, computeNextCronTime, SchedulerService } from '../bridge/scheduler.ts';
import { createToolExecutor, evaluateCommandPolicy, isReadOnlyCommand, permissionVerdict } from '../src/lib/agentPipeline/toolExecutor.ts';
import { emptyUsage } from '../src/lib/agentPipeline/contracts.ts';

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

test('toolExecutor blocks verifier empty-write-scope mutations and secret-path shell reads', async () => {
  assert.equal(isReadOnlyCommand('cat README.md'), true);
  assert.equal(isReadOnlyCommand('cat .env'), false);
  assert.equal(isReadOnlyCommand('printenv'), false);
  assert.equal(isReadOnlyCommand('grep KEY config/secrets.json'), false);

  const writeDef = {
    serverId: 'mcp-filesystem',
    serverName: 'Filesystem MCP',
    name: 'write_file',
    description: 'Write file',
    inputSchema: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] },
    readOnly: false,
    autoApprove: false,
  };
  const cmdDef = {
    serverId: 'mcp-filesystem',
    serverName: 'Filesystem MCP',
    name: 'run_command',
    description: 'Run shell command',
    inputSchema: { type: 'object', properties: { command: { type: 'string' } }, required: ['command'] },
    readOnly: false,
    autoApprove: false,
  };

  assert.equal(permissionVerdict('bypass', cmdDef, { id: 'c1', name: 'run_command', args: { command: 'cat .env' } }), 'block');
  assert.equal(permissionVerdict('bypass', writeDef, { id: 'c2', name: 'write_file', args: { path: '.env', content: 'x' } }), 'block');

  const executor = createToolExecutor({
    ctx: {
      task: { id: 't1', title: 'Test', category: 'Dev', status: 'in_progress', isDone: false, subtasks: [] },
      project: { id: 'p1', name: 'P', description: '', folderPath: 'projects/p', todoFilePath: 'projects/p/TODO.md', todoMarkdown: '', connectedMcps: [] },
      aiConfig: { provider: 'mock', model: 'mock', isConnected: true },
      connectedMcps: [],
      allowedRoots: [],
      options: {
        maxConcurrentAgents: 1,
        maxVerifierRetries: 0,
        maxToolRoundsPerAgent: 2,
        permissionLevel: 'bypass',
        enableVerifier: true,
        effortLevel: 'medium',
      },
      getPermissionLevel: () => 'bypass',
      runId: 'run-1',
      runDir: 'projects/p/.ergo/runs/run-1',
      usage: emptyUsage(),
      liveUsage: emptyUsage(),
      ollamaFailureState: { count: 0 },
      sessionAllowedTools: new Set(),
      onStepUpdate: () => {},
      emit: () => {},
    },
    tools: [writeDef, cmdDef],
    scope: { actorLabel: 'verifier', readOnly: false, allowedWritePaths: [] },
    agentRole: 'verifier',
  });

  const results = await executor([
    { id: '1', name: 'write_file', args: { path: 'src/app.ts', content: 'hacked' } },
    { id: '2', name: 'run_command', args: { command: 'cat .env' } },
  ]);
  assert.equal(results[0].isError, true);
  assert.match(results[0].content, /empty write scope/i);
  assert.equal(results[1].isError, true);
  assert.match(results[1].content, /credential\/secret/i);
});

test('SchedulerService executes due headless jobs via onJobDue and logs completion history', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ergo-sched-headless-'));
  try {
    let executedTitle = '';
    const svc = new SchedulerService(dir, {
      onJobDue: async (job) => {
        executedTitle = job.taskTitle;
        return { ok: true, note: 'Headless run succeeded', logPath: '/tmp/sched.log' };
      },
    });
    const pastIso = new Date(Date.now() - 10_000).toISOString();
    const job = await svc.upsert({
      taskId: 'task-headless',
      taskTitle: 'Monday Variance Pack',
      scheduledTime: pastIso,
      headless: true,
    });
    await svc.evaluateDue(new Date());
    await svc.waitForIdle();
    assert.equal(executedTitle, 'Monday Variance Pack');
    const hist = svc.history(job.id);
    assert.equal(hist.length, 1);
    assert.equal(hist[0].status, 'completed');
    assert.equal(hist[0].logPath, '/tmp/sched.log');
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
