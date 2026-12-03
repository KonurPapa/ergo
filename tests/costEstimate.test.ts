import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateBatchCost, estimateTaskCost, formatCostRange } from '../src/lib/agentPipeline/costEstimate.ts';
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
