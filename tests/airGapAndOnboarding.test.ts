import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertNetworkAllowed,
  assertUrlAllowedInAirGap,
  getUserRole,
  isAirGapMode,
  isLocalProvider,
  parseOllamaTagsResponse,
  setAirGapMode,
  setUserRole,
} from '../src/lib/airGap.ts';

test('airGap mode blocks cloud providers while allowing Ollama and localhost endpoints', () => {
  setAirGapMode(false);
  assert.equal(isAirGapMode(), false);
  assert.doesNotThrow(() => assertNetworkAllowed('anthropic'));

  setAirGapMode(true);
  assert.equal(isAirGapMode(), true);
  assert.equal(isLocalProvider('ollama'), true);
  assert.equal(isLocalProvider('openai', 'http://localhost:1234/v1'), true);
  assert.equal(isLocalProvider('openai', 'http://127.0.0.1:8080/v1'), true);
  assert.equal(isLocalProvider('anthropic'), false);

  assert.doesNotThrow(() => assertNetworkAllowed('ollama'));
  assert.doesNotThrow(() => assertNetworkAllowed('openai', 'http://127.0.0.1:8080/v1'));
  assert.throws(() => assertNetworkAllowed('anthropic'), /Air-Gap Mode is enabled/i);
  assert.throws(() => assertNetworkAllowed('openai'), /Air-Gap Mode is enabled/i);
  assert.throws(() => assertNetworkAllowed('gemini'), /Air-Gap Mode is enabled/i);

  assert.doesNotThrow(() => assertUrlAllowedInAirGap('http://127.0.0.1:11434/api/chat', 'Ollama'));
  assert.throws(() => assertUrlAllowedInAirGap('https://cdn.jsdelivr.net/npm/mermaid', 'Mermaid CDN'), /Air-Gap Mode is enabled/i);

  setAirGapMode(false);
});

test('user role preference persists and defaults to engineering', () => {
  assert.equal(getUserRole(), 'engineering');
  setUserRole('product_ops');
  assert.equal(getUserRole(), 'product_ops');
  setUserRole('writing_docs');
  assert.equal(getUserRole(), 'writing_docs');
  setUserRole('engineering');
});

test('parseOllamaTagsResponse classifies 7B Solo vs 14B+ Full vs <7B Light models', () => {
  const models = parseOllamaTagsResponse({
    models: [
      { name: 'qwen2.5-coder:0.5b', size: 491_000_000, details: { parameter_size: '0.5B' } },
      { name: 'qwen2.5-coder:7b', size: 4_700_000_000, details: { parameter_size: '7.6B' } },
      { name: 'qwen2.5-coder:14b', size: 9_000_000_000, details: { parameter_size: '14.8B' } },
    ],
  });
  assert.equal(models.length, 3);
  assert.equal(models[0].tierLabel, 'Light helper (<7B)');
  assert.equal(models[1].tierLabel, 'Solo mode (7B+)');
  assert.equal(models[2].tierLabel, 'Full pipeline (14B+)');
});
