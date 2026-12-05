import test from 'node:test';
import assert from 'node:assert/strict';
import { createSpendCapChecker, estimateBatchCost, estimateTaskCost, formatCostRange } from '../src/lib/agentPipeline/costEstimate.ts';
import { emptyUsage, type PipelineContext } from '../src/lib/agentPipeline/contracts.ts';
import { computePieceUsageDelta } from '../src/lib/agentPipeline/manager.ts';
import type { AIProviderConfig } from '../src/types/index.ts';

test('estimateTaskCost predicts direct mode for simple tasks and fanout for multi-file coding tasks', () => {
  const aiConfig: AIProviderConfig = {
    provider: 'anthropic',
    model: 'claude-sonnet-5-5',
    isConnected: true,
  };

  const simple = estimateTaskCost({ title: 'Add dark mode toggle in src/App.tsx', subtasks: [] }, aiConfig);
  assert.equal(simple.mode, 'direct');
  assert.equal(simple.isLocal, false);
  assert.equal(simple.isSubscription, false);
  assert.ok(simple.minUsd > 0 && simple.maxUsd > simple.minUsd);

  const complex = estimateTaskCost(
    {
      title: 'Refactor auth, bridge, and database pipeline',
      subtasks: [
        { text: 'Update src/auth.ts' },
        { text: 'Update bridge/server.ts' },
        { text: 'Update src/db.ts' },
        { text: 'Write integration tests' },
      ],
    },
    aiConfig,
    undefined,
    'high'
  );
  assert.equal(complex.mode, 'fanout');
  assert.ok(complex.maxUsd > simple.maxUsd * 2);
});

test('estimateTaskCost handles local Ollama and CLI subscriptions appropriately', () => {
  const ollamaEst = estimateTaskCost(
    { title: 'Fix typo in README', subtasks: [] },
    { provider: 'ollama', model: 'qwen2.5-coder:7b', isConnected: true }
  );
  assert.equal(ollamaEst.isLocal, true);
  assert.equal(ollamaEst.minUsd, 0);
  assert.equal(formatCostRange(ollamaEst), '$0.00 (local model)');

  const subEst = estimateTaskCost(
    { title: 'Build component', subtasks: [] },
    { provider: 'cli_subscription', authMode: 'cli_subscription', model: 'claude-code', isConnected: true }
  );
  assert.equal(subEst.isSubscription, true);
  assert.match(formatCostRange(subEst), /API value \(covered by subscription\)/);
});

test('estimateBatchCost sums individual task estimates', () => {
  const aiConfig: AIProviderConfig = { provider: 'openai', model: 'gpt-5', isConnected: true };
  const tasks = [
    { title: 'Task A', subtasks: [] },
    { title: 'Task B', subtasks: [{ text: 'Sub 1' }] },
  ];
  const batch = estimateBatchCost(tasks, aiConfig);
  assert.equal(batch.taskCount, 2);
  assert.ok(batch.maxUsd > batch.minUsd);
});

test('computePieceUsageDelta preserves worker costUsd and createSpendCapChecker counts baseUsage', async () => {
  const before = { ...emptyUsage(), inputTokens: 100, outputTokens: 50, calls: 1, costUsd: 0.05 };
  const after = { ...emptyUsage(), inputTokens: 500, outputTokens: 250, calls: 3, costUsd: 0.27 };
  const delta = computePieceUsageDelta(after, before);
  assert.equal(delta.inputTokens, 400);
  assert.equal(delta.calls, 2);
  assert.ok(Math.abs((delta.costUsd ?? 0) - 0.22) < 1e-6);

  let promptedQuestion = '';
  const ctx = {
    task: { id: 't-cap', title: 'Cap Test', category: 'Dev', status: 'in_progress', isDone: false, subtasks: [] },
    project: { id: 'p', name: 'P', description: '', folderPath: 'projects/p', todoFilePath: 'projects/p/TODO.md', todoMarkdown: '', connectedMcps: [] },
    aiConfig: { provider: 'anthropic', model: 'claude-sonnet', isConnected: true },
    connectedMcps: [],
    allowedRoots: [],
    options: { maxConcurrentAgents: 1, maxVerifierRetries: 0, maxToolRoundsPerAgent: 2, permissionLevel: 'acceptEdits', enableVerifier: true, effortLevel: 'medium' },
    getPermissionLevel: () => 'acceptEdits',
    runId: 'r-cap',
    runDir: 'projects/p/.ergo/runs/r-cap',
    usage: { ...emptyUsage(), costUsd: 0.3 },
    liveUsage: { ...emptyUsage(), calls: 1, costUsd: 0.3 },
    baseUsage: { ...emptyUsage(), calls: 2, costUsd: 0.8 },
    ollamaFailureState: { count: 0 },
    sessionAllowedTools: new Set<string>(),
    activeCostCapUsd: 1.0,
    onStepUpdate: () => {},
    emit: () => {},
    onRequestHumanInput: async (prompt) => {
      promptedQuestion = prompt.question;
      return 'Add $1.00 to cap';
    },
  } as PipelineContext;

  const checkCap = createSpendCapChecker(ctx);
  const keepGoing = await checkCap();
  assert.equal(keepGoing, true);
  assert.match(promptedQuestion, /\$1\.100 spent/);
  assert.equal(ctx.activeCostCapUsd, 2.0);
});
