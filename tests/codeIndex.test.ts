import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { buildAstSections, extractNotebookText } from '../src/lib/codeIndex/astChunker.ts';
import { CodeIndex, compileIgnorePatterns, createIgnoreMatcher, detectAutoPresets, matchesIndexConfig } from '../src/lib/codeIndex/codeIndex.ts';

test('buildAstSections keeps functions intact and sub-chunks >150-line bodies with header preserved', () => {
  const lines: string[] = [
    'export function alphaHelper(x: number) {',
    '  return x + 1;',
    '}',
    '',
    'export function megaPipeline(input: string) {',
  ];
  for (let i = 0; i < 180; i++) {
    lines.push(`  const step${i} = input.trim();`);
  }
  lines.push('  return step0;');
  lines.push('}');

  const sections = buildAstSections('src/pipeline.ts', lines);
  assert.ok(sections.length >= 3, `expected at least 3 sections, got ${sections.length}`);
  assert.equal(sections[0].start, 1);
  assert.ok(sections[0].tf.has('alpha'));
  const subChunks = sections.slice(1);
  assert.ok(subChunks.every((s) => s.tf.has('mega') && s.tf.has('pipeline')), 'sub-chunks preserve enclosing signature header');
});

test('extractNotebookText extracts markdown and code cells while stripping base64 blobs', () => {
  const nb = JSON.stringify({
    cells: [
      { cell_type: 'markdown', source: ['# Experiment 4\n', 'Evaluates cosine loss.'] },
      {
        cell_type: 'code',
        source: ['def evaluate_loss(y_true, y_pred):\n', '    return abs(y_true - y_pred)\n'],
        outputs: [
          { output_type: 'display_data', data: { 'image/png': 'data:image/png;base64,' + 'A'.repeat(5000) } },
          { output_type: 'stream', text: ['loss=0.042'] },
        ],
      },
    ],
  });

  const text = extractNotebookText(nb);
  assert.match(text, /Experiment 4/);
  assert.match(text, /def evaluate_loss/);
  assert.match(text, /loss=0\.042/);
  assert.ok(!text.includes('AAAAA'), 'huge base64 image data must be stripped');
});

test('matchesIndexConfig supports gamedev/configs presets, .ergoignore globs, and always blocks secret paths', () => {
  const ignoreMatchers = compileIgnorePatterns(['generated/**', '*.tmp.ts', 'build_cache/']);

  assert.equal(matchesIndexConfig('scripts/player.gd', { presets: ['gamedev'], ignoreMatchers }), true);
  assert.equal(matchesIndexConfig('shaders/water.gdshader', { presets: ['gamedev'], ignoreMatchers }), true);
  assert.equal(matchesIndexConfig('config/app.yaml', { presets: ['configs'], ignoreMatchers }), true);
  assert.equal(matchesIndexConfig('Cargo.toml', { presets: ['configs'], ignoreMatchers }), true);
  assert.equal(matchesIndexConfig('shader.wgsl', { presets: ['docs'], customExtensions: ['.wgsl'], ignoreMatchers }), true);

  assert.equal(matchesIndexConfig('generated/client.ts', { presets: ['code'], ignoreMatchers }), false);
  assert.equal(matchesIndexConfig('src/foo.tmp.ts', { presets: ['code'], ignoreMatchers }), false);
  assert.equal(matchesIndexConfig('build_cache/obj.ts', { presets: ['code'], ignoreMatchers }), false);

  // Security invariant: customExtensions cannot bypass secret path denylist
  assert.equal(matchesIndexConfig('.env', { presets: ['code'], customExtensions: ['.env'] }), false);
  assert.equal(matchesIndexConfig('.env.production', { presets: ['code'], customExtensions: ['.env.production', '.production'] }), false);
  assert.equal(matchesIndexConfig('certs/server.pem', { presets: ['configs'], customExtensions: ['.pem'] }), false);
});

test('CodeIndex end-to-end respects .ergoignore and indexes .ipynb and .gd files when enabled', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ergo-codeindex-'));
  try {
    await fs.writeFile(path.join(dir, '.ergoignore'), 'ignored_dir/**\n*.skip.ts\n', 'utf8');
    await fs.mkdir(path.join(dir, 'ignored_dir'), { recursive: true });
    await fs.writeFile(path.join(dir, 'ignored_dir', 'secret_logic.ts'), 'export function hiddenFn() { return 1; }\n', 'utf8');
    await fs.writeFile(path.join(dir, 'player.gd'), 'extends CharacterBody2D\nfunc move_hero():\n\tvelocity.x = 120\n', 'utf8');
    await fs.writeFile(
      path.join(dir, 'analysis.ipynb'),
      JSON.stringify({
        cells: [{ cell_type: 'code', source: ['def compute_sharpe_ratio(returns):\n    return sum(returns)\n'] }],
      }),
      'utf8'
    );

    const idx = new CodeIndex({
      root: dir,
      storeFile: path.join(dir, '.index.json'),
      embed: async (texts) => texts.map(() => new Float32Array([1, 0])),
      log: () => {},
      indexPresets: ['code', 'gamedev', 'notebooks'],
    });
    await idx.rescan();

    const gdHit = await idx.search('move_hero velocity');
    assert.match(gdHit, /player\.gd/);

    const nbHit = await idx.search('compute_sharpe_ratio');
    assert.match(nbHit, /analysis\.ipynb/);

    const ignoredHit = await idx.search('hiddenFn');
    assert.ok(!ignoredHit.includes('ignored_dir/secret_logic.ts'), '.ergoignore excluded file must not be returned');

    idx.dispose(true);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('createIgnoreMatcher supports ordered ! negation rules and detectAutoPresets enables domain presets', async () => {
  const matcher = createIgnoreMatcher(['vendor/**', '!vendor/my-hal/**']);
  assert.equal(matcher('vendor/other/lib.c'), true);
  assert.equal(matcher('vendor/my-hal/gpio.c'), false);

  const godotDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ergo-preset-godot-'));
  try {
    await fs.writeFile(path.join(godotDir, 'project.godot'), '[application]\nconfig/name="Hero"\n', 'utf8');
    await fs.mkdir(path.join(godotDir, 'notebooks'), { recursive: true });
    await fs.writeFile(path.join(godotDir, 'notebooks', 'train.ipynb'), '{}', 'utf8');
    await fs.writeFile(path.join(godotDir, 'paper.tex'), '\\documentclass{article}', 'utf8');

    const presets = detectAutoPresets(godotDir);
    assert.ok(presets.includes('gamedev'));
    assert.ok(presets.includes('notebooks'));
    assert.ok(presets.includes('research'));
  } finally {
    await fs.rm(godotDir, { recursive: true, force: true });
  }
});
