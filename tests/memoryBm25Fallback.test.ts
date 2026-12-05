import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStore, bm25ScoreIndices, type MemoryStoreIo } from '../src/lib/memory/memoryStore.ts';

function createInMemoryIo(): MemoryStoreIo {
  const files = new Map<string, string | Uint8Array>();
  return {
    async readText(file) {
      const v = files.get(file);
      return typeof v === 'string' ? v : null;
    },
    async readBytes(file) {
      const v = files.get(file);
      return v instanceof Uint8Array ? v : null;
    },
    async writeAtomic(file, data) {
      files.set(file, typeof data === 'string' ? data : new Uint8Array(data));
    },
    writeAtomicSync(file, data) {
      files.set(file, typeof data === 'string' ? data : new Uint8Array(data));
    },
  };
}

test('bm25ScoreIndices ranks relevant chunks above unrelated chunks', () => {
  const docs = [
    'Configure nightly Postgres database backups with retention policy',
    'Fix button border radius on settings modal',
    'Migrate Postgres SQLite tables and verify database constraints',
  ];
  const hits = bm25ScoreIndices('postgres database migration', (i) => docs[i], [0, 1, 2], 3, 0.3);
  assert.equal(hits.length, 2);
  assert.equal(hits[0].index, 2);
  assert.equal(hits[1].index, 0);
  assert.ok(hits[0].score >= 0.35 && hits[0].score <= 0.99);
});

test('MemoryStore falls back cleanly to BM25 for search, add, insights, and relatedTasks when offline embeddings fail', async () => {
  const store = createMemoryStore({
    dir: '/tmp/mem-test',
    chunksFile: '/tmp/mem-test/chunks.json',
    vectorsFile: '/tmp/mem-test/vectors.f32',
    modelsDir: '/tmp/mem-test/models',
    io: createInMemoryIo(),
    log: () => {},
    embedder: async () => {
      throw new Error('Offline Air-Gap Mode: Xenova/all-MiniLM-L6-v2 not cached');
    },
  });

  const added = await store.add([
    { id: 'c1', namespace: 'learnings', text: 'Always run npm test after editing commandPolicy.ts', metadata: { projectId: 'p1' } },
    { id: 'c2', namespace: 'learnings', text: 'CSS tokens live in src/styles/tokens.css', metadata: { projectId: 'p1' } },
  ]);
  assert.equal(added, 2);

  const hits = await store.search({ query: 'commandPolicy npm test', projectId: 'p1', topK: 5 });
  assert.equal(hits.length, 1);
  assert.equal(hits[0].chunk.id, 'c1');
  assert.ok(hits[0].similarity >= 0.3);

  await store.syncWorkspace('p1', [
    { id: 't1', kind: 'task', title: 'Fix OAuth PKCE redirect URI validation', subtasks: [{ text: 'Check 127.0.0.1 callback' }] },
    { id: 't2', kind: 'task', title: 'Update OAuth PKCE token exchange error handling', subtasks: [] },
    { id: 't3', kind: 'task', title: 'Add dark theme CSS tokens', subtasks: [] },
  ]);
  const rel = await store.relatedTasks({ projectId: 'p1', taskId: 't1', title: 'Fix OAuth PKCE redirect URI validation', topK: 5 });
  assert.equal(rel.success, true);
  assert.ok(rel.candidates.some((c) => c.taskId === 't2'));

  const ins = await store.applyInsightOps(
    'p1',
    [{ op: 'add', text: 'Keep secrets out of localStorage', scope: 'topical' }],
    { origin: 'learned' }
  );
  assert.equal(ins.success, true);
  assert.equal(ins.insights.length, 1);
});
