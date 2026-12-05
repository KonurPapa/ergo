import type { TaskItem } from '../types';

export interface KanbanFilterState {
  query: string;
  priority: '' | 'urgent' | 'high' | 'low';
  owner: string;
  tag: string;
  onlyWithDueDate: boolean;
}

export const EMPTY_KANBAN_FILTER: KanbanFilterState = {
  query: '',
  priority: '',
  owner: '',
  tag: '',
  onlyWithDueDate: false,
};

export interface KanbanBoardFacets {
  priorities: Array<'urgent' | 'high' | 'low'>;
  owners: string[];
  tags: string[];
  hasAnyDueDate: boolean;
}

export function isKanbanFilterActive(f: KanbanFilterState): boolean {
  return Boolean(f.query.trim() || f.priority || f.owner || f.tag || f.onlyWithDueDate);
}

/** Collects unique priorities, @owners, #tags, and due-date presence across all board tasks. */
export function collectBoardFacets(tasks: ReadonlyArray<TaskItem>): KanbanBoardFacets {
  const priorityOrder: Array<'urgent' | 'high' | 'low'> = ['urgent', 'high', 'low'];
  const prioritySet = new Set<'urgent' | 'high' | 'low'>();
  const owners = new Set<string>();
  const tags = new Set<string>();
  let hasAnyDueDate = false;

  for (const t of tasks) {
    if (t.priority) prioritySet.add(t.priority);
    if (t.owner) owners.add(t.owner);
    if (t.dueDate) hasAnyDueDate = true;
    for (const tg of t.tags || []) {
      if (tg) tags.add(tg);
    }
  }

  return {
    priorities: priorityOrder.filter((p) => prioritySet.has(p)),
    owners: Array.from(owners).sort((a, b) => a.localeCompare(b)),
    tags: Array.from(tags).sort((a, b) => a.localeCompare(b)),
    hasAnyDueDate,
  };
}

/** Filters Kanban tasks by free-text query, priority, owner, tag, and due-date presence. */
export function filterKanbanTasks(tasks: ReadonlyArray<TaskItem>, filter: KanbanFilterState): TaskItem[] {
  if (!isKanbanFilterActive(filter)) return [...tasks];
  const q = filter.query.trim().toLowerCase();
  const ownerLower = filter.owner.toLowerCase();
  const tagLower = filter.tag.toLowerCase();

  return tasks.filter((t) => {
    if (filter.priority && t.priority !== filter.priority) return false;
    if (filter.owner && (t.owner || '').toLowerCase() !== ownerLower) return false;
    if (filter.tag && !(t.tags || []).some((tg) => tg.toLowerCase() === tagLower)) return false;
    if (filter.onlyWithDueDate && !t.dueDate) return false;
    if (q) {
      const hay = [
        t.title,
        t.category,
        t.owner || '',
        t.priority || '',
        t.dueDate || '',
        ...(t.tags || []),
        ...t.subtasks.map((s) => s.text),
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
