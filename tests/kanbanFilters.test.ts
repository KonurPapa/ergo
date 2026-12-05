import test from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_KANBAN_FILTER, collectBoardFacets, filterKanbanTasks } from '../src/lib/kanbanFilters.ts';
import type { TaskItem } from '../src/types/index.ts';

function mkTask(overrides: Partial<TaskItem>): TaskItem {
  return {
    id: overrides.id ?? 't1',
    title: overrides.title ?? 'Sample task',
    category: overrides.category ?? 'General',
    status: 'not_started',
    isDone: false,
    subtasks: [],
    ...overrides,
  };
}

test('collectBoardFacets extracts sorted priorities, owners, tags, and due-date flag', () => {
  const tasks = [
    mkTask({ id: '1', priority: 'low', owner: 'alex', tags: ['docs', 'ui'], dueDate: '2026-12-10' }),
    mkTask({ id: '2', priority: 'urgent', owner: 'maya', tags: ['security', 'ui'] }),
  ];
  const facets = collectBoardFacets(tasks);
  assert.deepEqual(facets.priorities, ['urgent', 'low']);
  assert.deepEqual(facets.owners, ['alex', 'maya']);
  assert.deepEqual(facets.tags, ['docs', 'security', 'ui']);
  assert.equal(facets.hasAnyDueDate, true);
});

test('filterKanbanTasks filters by text query, priority, owner, tag, and dueDate', () => {
  const tasks = [
    mkTask({ id: '1', title: 'Patch OAuth callback', priority: 'urgent', owner: 'maya', tags: ['security'], dueDate: '2026-12-08' }),
    mkTask({ id: '2', title: 'Write release notes', priority: 'low', owner: 'elena', tags: ['docs'] }),
    mkTask({ id: '3', title: 'Audit bridge token', priority: 'high', owner: 'maya', tags: ['security'], subtasks: [{ id: 's1', text: 'Check constant-time compare', isDone: false }] }),
  ];

  assert.equal(filterKanbanTasks(tasks, EMPTY_KANBAN_FILTER).length, 3);
  assert.deepEqual(filterKanbanTasks(tasks, { ...EMPTY_KANBAN_FILTER, owner: 'maya' }).map((t) => t.id), ['1', '3']);
  assert.deepEqual(filterKanbanTasks(tasks, { ...EMPTY_KANBAN_FILTER, priority: 'urgent' }).map((t) => t.id), ['1']);
  assert.deepEqual(filterKanbanTasks(tasks, { ...EMPTY_KANBAN_FILTER, tag: 'docs' }).map((t) => t.id), ['2']);
  assert.deepEqual(filterKanbanTasks(tasks, { ...EMPTY_KANBAN_FILTER, onlyWithDueDate: true }).map((t) => t.id), ['1']);
  assert.deepEqual(filterKanbanTasks(tasks, { ...EMPTY_KANBAN_FILTER, query: 'constant-time' }).map((t) => t.id), ['3']);
});
