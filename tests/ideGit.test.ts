import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  cleanupRunWorktree,
  commitAndCreatePr,
  createRunWorktree,
  mergeRunWorktree,
  revertRunHunk,
} from '../bridge/ideGit.ts';

function gitSync(args: string[], cwd: string) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' });
}

test('ephemeral Git worktree lifecycle: create -> edit -> merge -> cleanup', async () => {
  const repo = await fs.mkdtemp(path.join(os.tmpdir(), 'ergo-wt-'));
  try {
    gitSync(['init'], repo);
    gitSync(['config', 'user.email', 'test@ergo.local'], repo);
    gitSync(['config', 'user.name', 'Ergo Test'], repo);
    await fs.writeFile(path.join(repo, 'app.ts'), 'export const v = 1;\n', 'utf8');
    gitSync(['add', '-A'], repo);
    gitSync(['commit', '-m', 'init'], repo);

    const wt = await createRunWorktree(repo, 'run-123');
    assert.equal(wt.ok, true);
    assert.ok(wt.worktreePath);
    assert.equal(wt.branch, 'ergo/run-run-123');

    // Edit inside worktree and verify main repo stays untouched
    await fs.writeFile(path.join(wt.worktreePath!, 'app.ts'), 'export const v = 2;\n', 'utf8');
    await fs.writeFile(path.join(wt.worktreePath!, 'added.ts'), 'export const added = true;\n', 'utf8');
    const mainContentBefore = await fs.readFile(path.join(repo, 'app.ts'), 'utf8');
    assert.equal(mainContentBefore, 'export const v = 1;\n');

    // Merge back and clean up
    const merged = await mergeRunWorktree(repo, 'run-123', { cleanup: true });
    assert.equal(merged.ok, true);
    assert.ok(merged.appliedFiles.includes('app.ts'));
    assert.ok(merged.appliedFiles.includes('added.ts'));
    assert.equal(await fs.readFile(path.join(repo, 'app.ts'), 'utf8'), 'export const v = 2;\n');
    assert.equal(await fs.readFile(path.join(repo, 'added.ts'), 'utf8'), 'export const added = true;\n');

    // Cleanup ensures worktree dir is gone
    await cleanupRunWorktree(repo, 'run-123');
    const wtExists = await fs.access(wt.worktreePath!).then(() => true, () => false);
    assert.equal(wtExists, false);
  } finally {
    await fs.rm(repo, { recursive: true, force: true });
  }
});

test('revertRunHunk reverts one hunk while preserving other edits in the same file', async () => {
  const repo = await fs.mkdtemp(path.join(os.tmpdir(), 'ergo-hunk-'));
  try {
    gitSync(['init'], repo);
    gitSync(['config', 'user.email', 'test@ergo.local'], repo);
    gitSync(['config', 'user.name', 'Ergo Test'], repo);
    const lines = Array.from({ length: 20 }, (_, i) => `line ${i + 1}`);
    await fs.writeFile(path.join(repo, 'file.txt'), lines.join('\n') + '\n', 'utf8');
    gitSync(['add', '-A'], repo);
    gitSync(['commit', '-m', 'init'], repo);

    // Edit line 2 and line 19 (two distinct hunks)
    const edited = [...lines];
    edited[1] = 'line 2 EDITED';
    edited[18] = 'line 19 EDITED';
    await fs.writeFile(path.join(repo, 'file.txt'), edited.join('\n') + '\n', 'utf8');

    const fullDiff = gitSync(['diff', 'file.txt'], repo);
    const hunkStarts = [...fullDiff.matchAll(/^@@ .*$/gm)].map((m) => m.index!);
    assert.equal(hunkStarts.length, 2, 'Expected 2 distinct diff hunks');
    const firstHunkPatch = fullDiff.slice(hunkStarts[0], hunkStarts[1]);

    const rev = await revertRunHunk(repo, 'file.txt', firstHunkPatch);
    assert.equal(rev.ok, true, rev.error);

    const after = await fs.readFile(path.join(repo, 'file.txt'), 'utf8');
    assert.ok(after.includes('line 2\n'), 'First hunk should be reverted');
    assert.ok(after.includes('line 19 EDITED\n'), 'Second hunk should remain edited');
  } finally {
    await fs.rm(repo, { recursive: true, force: true });
  }
});

test('commitAndCreatePr creates branch and commits specified files cleanly', async () => {
  const repo = await fs.mkdtemp(path.join(os.tmpdir(), 'ergo-commit-'));
  try {
    gitSync(['init'], repo);
    gitSync(['config', 'user.email', 'test@ergo.local'], repo);
    gitSync(['config', 'user.name', 'Ergo Test'], repo);
    await fs.writeFile(path.join(repo, 'a.txt'), 'one\n', 'utf8');
    gitSync(['add', '-A'], repo);
    gitSync(['commit', '-m', 'init'], repo);

    await fs.writeFile(path.join(repo, 'a.txt'), 'two\n', 'utf8');
    const res = await commitAndCreatePr(repo, {
      files: ['a.txt'],
      message: 'feat: update a.txt',
      branchName: 'feat/test-branch',
    });
    assert.equal(res.ok, true, res.error);
    assert.equal(res.branch, 'feat/test-branch');
    assert.ok(res.commitSha);
    const log = gitSync(['log', '-n', '1', '--pretty=%s'], repo).trim();
    assert.equal(log, 'feat: update a.txt');
  } finally {
    await fs.rm(repo, { recursive: true, force: true });
  }
});
