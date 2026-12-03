import assert from 'node:assert/strict';
import test from 'node:test';

import { isSmallLocalModel } from '../src/lib/agentPipeline/manager.ts';
import { parseInlineTaskMetadata } from '../src/lib/parser.ts';

test('isSmallLocalModel detects <14B and local Ollama models while preserving 14B+ and cloud models', () => {
  assert.equal(isSmallLocalModel('ollama', 'qwen2.5-coder:0.5b'), true);
  assert.equal(isSmallLocalModel('ollama', 'llama3.2:3b'), true);
  assert.equal(isSmallLocalModel('ollama', 'mistral:7b'), true);
  assert.equal(isSmallLocalModel('ollama', 'qwen2.5-coder:14b'), false);
  assert.equal(isSmallLocalModel('ollama', 'qwen2.5:32b'), false);
  assert.equal(isSmallLocalModel('anthropic', 'claude-sonnet-4-5'), false);
  assert.equal(isSmallLocalModel('openai', 'gpt-4o'), false);
});

test('parseInlineTaskMetadata extracts priority, owner, dueDate, and unique tags non-destructively', () => {
  const meta = parseInlineTaskMetadata('Ship auth fix !urgent @alice due:2026-12-15 #security #backend #security');
  assert.equal(meta.priority, 'urgent');
  assert.equal(meta.owner, 'alice');
  assert.equal(meta.dueDate, '2026-12-15');
  assert.deepEqual(meta.tags, ['security', 'backend']);

  const empty = parseInlineTaskMetadata('Plain task with email bob@example.com');
  assert.equal(empty.priority, undefined);
  assert.equal(empty.owner, undefined);
  assert.equal(empty.dueDate, undefined);
  assert.equal(empty.tags, undefined);
});
