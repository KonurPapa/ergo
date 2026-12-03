import {
  type MCPServer,
  type MCPTool,
  type TaskItem,
  type TaskStatus,
  type Subtask,
  type AgentContextItem,
  type SwimLaneDoc,
  type WorkspaceSkill,
  type McpToolExecutionResult
} from '../types/index.ts';

export interface WorkspaceBridgeRuleItem {
  id: string;
  text: string;
}

export interface WorkspaceBridgeScopeConfig {
  rules: WorkspaceBridgeRuleItem[];
  skillIds: string[];
}

export interface WorkspaceBridgeScheduledJob {
  id: string;
  taskId: string | number;
  taskTitle: string;
  scheduledTime: string;
  cronExpression?: string;
  status: string;
}

export interface WorkspaceBridgeProjectRef {
  id: string;
  name: string;
  folderPath: string;
}

export interface WorkspaceBridgeView {
  style: 'list' | 'kanban';
  layout: 'columns' | 'tabs';
  laneOrder?: string[];
}

/**
 * Interface for live React workspace context callbacks.
 * IMPORTANT: Keep this file free of Vite-only imports or browser-only APIs because
 * bridge/plugins.ts imports WORKSPACE_MCP_TOOLS in Node via esbuild.
 */
export interface WorkspaceActionBridge {
  getState: () => {
    tasks: TaskItem[];
    briefs: AgentContextItem[];
    swimLanes: SwimLaneDoc[];
    mcpServers: MCPServer[];
    project?: WorkspaceBridgeProjectRef;
    projects?: WorkspaceBridgeProjectRef[];
    projectView?: WorkspaceBridgeView;
    runningTaskIds?: Array<string | number>;
    queuedTaskIds?: Array<string | number>;
    selectedTaskId?: string | number | null;
  };
  saveProject: (
    tasks: TaskItem[],
    briefs: AgentContextItem[],
    swimLanes?: SwimLaneDoc[]
  ) => void;
  executeAiTask?: (taskId: string | number, notes?: string) => void;
  stopAiTask?: (taskId: string | number) => void | Promise<void>;
  runTasksSequence?: (tasks: TaskItem[], laneId: string, laneTitle: string) => void;
  runTasksParallel?: (tasks: TaskItem[], laneId: string, laneTitle: string) => void;
  scheduleTask?: (taskId: string | number, iso: string, cron?: string) => void;
  cancelScheduledTask?: (taskId: string | number) => void;
  listScheduledJobs?: () => WorkspaceBridgeScheduledJob[];
  archiveTask?: (taskId: string | number, scope?: 'both' | 'ai') => void;
  updateTaskMcpTools?: (taskId: string | number, toolNames: string[]) => void;
  renameSwimLane?: (laneId: string, newTitle: string) => void;
  moveTaskToLane?: (taskId: string | number, targetLaneId: string, beforeAnchorId?: string | null) => boolean;
  setProjectView?: (patch: { style?: 'list' | 'kanban'; layout?: 'columns' | 'tabs' }) => void;
  selectProject?: (projectId: string) => void;
  listSkills?: () => WorkspaceSkill[];
  createSkill?: (data: Omit<WorkspaceSkill, 'id' | 'createdAt' | 'updatedAt' | 'isBuiltIn'>) => WorkspaceSkill;
  updateSkill?: (id: string, patch: Partial<WorkspaceSkill>) => WorkspaceSkill | null;
  deleteSkill?: (id: string) => boolean;
  getRules?: () => {
    global: WorkspaceBridgeScopeConfig;
    lanes: Record<string, WorkspaceBridgeScopeConfig>;
  };
  saveGlobalRules?: (next: WorkspaceBridgeScopeConfig) => Promise<void> | void;
  saveLaneRules?: (laneId: string, next: WorkspaceBridgeScopeConfig) => Promise<void> | void;
  searchMemory?: (
    query: string,
    topK?: number
  ) => Promise<Array<{ id: string; text: string; kind?: string; similarity?: number }>>;
}

// Module-level bridge holding the latest live app context
let activeBridge: WorkspaceActionBridge | null = null;

export function registerWorkspaceActionBridge(bridge: WorkspaceActionBridge): () => void {
  activeBridge = bridge;
  return () => {
    if (activeBridge === bridge) {
      activeBridge = null;
    }
  };
}

export function getActiveWorkspaceBridge(): WorkspaceActionBridge | null {
  return activeBridge;
}

// ── Pure Resolution & ID Helpers ────────────────────────

export function generateAnchorId(taken: Set<string>): string {
  for (;;) {
    const id = Math.random().toString(36).slice(2, 8).padEnd(6, '0');
    if (!taken.has(id)) {
      taken.add(id);
      return id;
    }
  }
}

export function buildAnchoredTaskId(laneId: string, anchorId: string): string {
  return `${laneId}_${anchorId}`;
}

export function resolveTask(
  tasks: TaskItem[],
  rawTaskId: unknown
): { task: TaskItem; index: number } | null {
  const normalized = String(rawTaskId ?? '').trim().replace(/^#/, '');
  if (!normalized) return null;

  const exactIdx = tasks.findIndex((t) => String(t.id) === normalized);
  if (exactIdx !== -1) return { task: tasks[exactIdx], index: exactIdx };

  const anchorIdx = tasks.findIndex((t) => t.anchorId && t.anchorId === normalized);
  if (anchorIdx !== -1) return { task: tasks[anchorIdx], index: anchorIdx };

  if (/^\d+$/.test(normalized)) {
    const oneBased = Number(normalized);
    if (oneBased >= 1 && oneBased <= tasks.length) {
      return { task: tasks[oneBased - 1], index: oneBased - 1 };
    }
  }

  return null;
}

export function resolveSwimLane(
  swimLanes: SwimLaneDoc[],
  rawLaneIdOrTitle: unknown
): SwimLaneDoc | undefined {
  const q = String(rawLaneIdOrTitle ?? '').trim();
  if (!q) return undefined;
  const byId = swimLanes.find((l) => l.id === q);
  if (byId) return byId;
  const lower = q.toLowerCase();
  return swimLanes.find((l) => l.title.trim().toLowerCase() === lower);
}

function collectTakenAnchors(tasks: TaskItem[]): Set<string> {
  const taken = new Set<string>();
  for (const t of tasks) {
    if (t.anchorId) taken.add(t.anchorId);
  }
  return taken;
}

function normalizeTaskStatus(rawStatus: unknown, fallback: TaskStatus): TaskStatus {
  if (rawStatus === 'working') return 'in_progress';
  if (rawStatus === 'not_started' || rawStatus === 'in_progress' || rawStatus === 'partly_done' || rawStatus === 'done') {
    return rawStatus;
  }
  return fallback;
}

function buildSubtasksFromInput(taskId: string | number, rawSubtasks: unknown[]): Subtask[] {
  return rawSubtasks
    .map((entry, idx): Subtask | null => {
      if (typeof entry === 'string') {
        const text = entry.trim();
        if (!text) return null;
        return { id: `${taskId}-${idx + 1}`, text, isDone: false };
      }
      if (entry && typeof entry === 'object') {
        const text = String((entry as any).text ?? (entry as any).title ?? '').trim();
        if (!text) return null;
        return {
          id: `${taskId}-${idx + 1}`,
          text,
          isDone: Boolean((entry as any).isDone),
          ...((entry as any).isHumanReview ? { isHumanReview: true } : {})
        };
      }
      return null;
    })
    .filter((s): s is Subtask => s !== null);
}

function isReadOnlyWorkspaceToolName(name: string): boolean {
  return (
    name.startsWith('workspace_list') ||
    name.startsWith('workspace_get') ||
    name.startsWith('workspace_read') ||
    name.startsWith('workspace_search')
  );
}

export { isReadOnlyWorkspaceToolName };

/**
 * Built-in Ergo Workspace MCP Tools specifications
 */
export const WORKSPACE_MCP_TOOLS: MCPTool[] = [
  // ── 1. Tasks & Subtasks CRUD ────────────────────────
  {
    id: 'tool-workspace-list-tasks',
    name: 'workspace_list_tasks',
    description: 'List workspace tasks with optional filters by swim lane, status, category, completion, or search query.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        swimLaneId: { type: 'string', description: 'Optional swim lane ID or title to filter by' },
        status: { type: 'string', description: 'Optional status filter: "not_started", "in_progress", "partly_done", "done"' },
        category: { type: 'string', description: 'Optional category name filter (case-insensitive)' },
        query: { type: 'string', description: 'Optional substring to match in task title or subtasks' },
        includeDone: { type: 'boolean', description: 'Whether to include completed tasks (default true)' }
      },
      required: []
    }
  },
  {
    id: 'tool-workspace-get-task',
    name: 'workspace_get_task',
    description: 'Get complete details for one task (subtasks, linked AI brief, running/queued state, and scheduled job).',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Task ID, anchor ID, or 1-based task number (e.g. "3" or "#3")' }
      },
      required: ['taskId']
    }
  },
  {
    id: 'tool-workspace-create-task',
    name: 'workspace_create_task',
    description: 'Create a new task with optional subtasks, category, swim lane, and required MCP tools.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'The task title or action headline' },
        subtasks: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional list of subtask strings'
        },
        swimLaneId: { type: 'string', description: 'ID or title of destination swim lane (defaults to first lane)' },
        category: { type: 'string', description: 'Optional task category/heading, e.g. "Tasks", "Bugfix", "Feature"' },
        mcpRequired: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional list of MCP tool or server names attached to this task'
        },
        isDone: { type: 'boolean', description: 'Whether the task starts marked done (default false)' }
      },
      required: ['title']
    }
  },
  {
    id: 'tool-workspace-create-tasks-bulk',
    name: 'workspace_create_tasks_bulk',
    description: 'Create multiple tasks with subtasks atomically in one batch.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        tasks: {
          type: 'array',
          description: 'Array of task objects to create',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string', description: 'Task title' },
              subtasks: { type: 'array', items: { type: 'string' }, description: 'Optional subtask checklist strings' },
              swimLaneId: { type: 'string', description: 'Optional swim lane ID or title' },
              category: { type: 'string', description: 'Optional category/heading' },
              mcpRequired: { type: 'array', items: { type: 'string' }, description: 'Optional MCP tool names' }
            },
            required: ['title']
          }
        }
      },
      required: ['tasks']
    }
  },
  {
    id: 'tool-workspace-update-task',
    name: 'workspace_update_task',
    description: 'Update or rewrite an existing task: title, category, completion state, status, subtasks list, or MCP tools.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Task ID, anchor ID, or 1-based task number' },
        title: { type: 'string', description: 'New task title (optional)' },
        category: { type: 'string', description: 'New category/heading (optional)' },
        isDone: { type: 'boolean', description: 'Whether the task is marked completed' },
        status: { type: 'string', description: 'Status string: "not_started", "in_progress", "partly_done", or "done"' },
        subtasks: {
          type: 'array',
          description: 'Optional replacement list of subtasks ({ text, isDone?, isHumanReview? })',
          items: {
            type: 'object',
            properties: {
              text: { type: 'string', description: 'Subtask checklist text' },
              isDone: { type: 'boolean', description: 'Whether the subtask is checked off' },
              isHumanReview: { type: 'boolean', description: 'Optional human review flag' }
            },
            required: ['text']
          }
        },
        mcpRequired: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional replacement list of required MCP tool names'
        }
      },
      required: ['taskId']
    }
  },
  {
    id: 'tool-workspace-delete-task',
    name: 'workspace_delete_task',
    description: 'Permanently delete a task (and its linked AI brief) from the workspace.',
    autoApprove: false,
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Task ID, anchor ID, or 1-based task number to delete' }
      },
      required: ['taskId']
    }
  },
  {
    id: 'tool-workspace-create-subtask',
    name: 'workspace_create_subtask',
    description: 'Add a new subtask item under an existing task.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Parent task ID, anchor ID, or 1-based number' },
        text: { type: 'string', description: 'Subtask description or checklist text' },
        isHumanReview: { type: 'boolean', description: 'Optional human review flag' }
      },
      required: ['taskId', 'text']
    }
  },
  {
    id: 'tool-workspace-update-subtask',
    name: 'workspace_update_subtask',
    description: 'Update or check off a specific subtask under a task.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Parent task ID, anchor ID, or 1-based number' },
        subtaskIndex: { type: 'number', description: '0-based index of the subtask under the parent' },
        text: { type: 'string', description: 'New text for the subtask (optional)' },
        isDone: { type: 'boolean', description: 'Whether the subtask is checked' },
        isHumanReview: { type: 'boolean', description: 'Optional human review flag' }
      },
      required: ['taskId', 'subtaskIndex']
    }
  },
  {
    id: 'tool-workspace-delete-subtask',
    name: 'workspace_delete_subtask',
    description: 'Remove a subtask from a parent task.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Parent task ID, anchor ID, or 1-based number' },
        subtaskIndex: { type: 'number', description: '0-based index of the subtask to delete' }
      },
      required: ['taskId', 'subtaskIndex']
    }
  },
  {
    id: 'tool-workspace-reorder-tasks',
    name: 'workspace_reorder_tasks',
    description: 'Move a task to a new 0-based position within its current swim lane.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Task ID, anchor ID, or 1-based task number' },
        targetIndex: { type: 'number', description: '0-based target index within the task swim lane' }
      },
      required: ['taskId', 'targetIndex']
    }
  },
  {
    id: 'tool-workspace-archive-task',
    name: 'workspace_archive_task',
    description: 'Archive a task (and/or its AI execution card) into Archives & Learnings memory.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Task ID, anchor ID, or 1-based task number' },
        scope: { type: 'string', enum: ['both', 'ai'], description: 'Archive both human task & AI card ("both", default) or only the AI card ("ai")' }
      },
      required: ['taskId']
    }
  },
  {
    id: 'tool-workspace-set-task-mcp-tools',
    name: 'workspace_set_task_mcp_tools',
    description: 'Attach or update the required MCP tool names on a specific task.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Task ID, anchor ID, or 1-based task number' },
        toolNames: {
          type: 'array',
          items: { type: 'string' },
          description: 'List of MCP tool names to attach to this task'
        }
      },
      required: ['taskId', 'toolNames']
    }
  },

  // ── 2. Swim Lane CRUD & Task Movement ────────────────
  {
    id: 'tool-workspace-list-swim-lanes',
    name: 'workspace_list_swim_lanes',
    description: 'List all swim lanes in the active project with IDs, titles, file paths, and task counts.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {},
      required: []
    }
  },
  {
    id: 'tool-workspace-create-swim-lane',
    name: 'workspace_create_swim_lane',
    description: 'Create a new swim lane list/column in the active project.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Title of the new swim lane, e.g. "Sprint 2", "Review"' }
      },
      required: ['title']
    }
  },
  {
    id: 'tool-workspace-update-swim-lane',
    name: 'workspace_update_swim_lane',
    description: 'Rename an existing swim lane column.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        laneId: { type: 'string', description: 'ID or current title of the swim lane to rename' },
        title: { type: 'string', description: 'New title for the swim lane' }
      },
      required: ['laneId', 'title']
    }
  },
  {
    id: 'tool-workspace-delete-swim-lane',
    name: 'workspace_delete_swim_lane',
    description: 'Delete a swim lane column (minimum 1 swim lane must remain; tasks migrate to the primary lane).',
    autoApprove: false,
    inputSchema: {
      type: 'object',
      properties: {
        laneId: { type: 'string', description: 'ID or title of the swim lane to remove' }
      },
      required: ['laneId']
    }
  },
  {
    id: 'tool-workspace-move-task-lane',
    name: 'workspace_move_task_lane',
    description: 'Move a task from one swim lane to another (e.g. from Backlog to In Progress).',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'ID, anchor ID, or 1-based number of the task to move' },
        targetLaneId: { type: 'string', description: 'Destination swim lane ID or title' },
        targetIndex: { type: 'number', description: 'Optional 0-based target index within the workspace' }
      },
      required: ['taskId', 'targetLaneId']
    }
  },

  // ── 3. Connecting / Reading External MCPs ──────────
  {
    id: 'tool-workspace-list-mcp-servers',
    name: 'workspace_list_mcp_servers',
    description: 'List all registered MCP servers, connection statuses, and tool counts.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {},
      required: []
    }
  },
  {
    id: 'tool-workspace-read-mcp-server',
    name: 'workspace_read_mcp_server',
    description: 'Inspect configuration, connection status, and tool summaries of a specific MCP server.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        serverId: { type: 'string', description: 'ID of the MCP server' }
      },
      required: ['serverId']
    }
  },
  {
    id: 'tool-workspace-read-mcp-tools',
    name: 'workspace_read_mcp_tools',
    description: 'Inspect all available tool schemas for a registered MCP server.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        serverId: { type: 'string', description: 'ID of the MCP server' }
      },
      required: ['serverId']
    }
  },

  // ── 4. Task Executions & Scheduler ──────────────────
  {
    id: 'tool-workspace-execute-ai-task',
    name: 'workspace_execute_ai_task',
    description: 'Start an AI agent run on a specified workspace task (with optional steering notes).',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Task ID, anchor ID, or 1-based number of the task to execute' },
        notes: { type: 'string', description: 'Optional run notes or instructions for this run' }
      },
      required: ['taskId']
    }
  },
  {
    id: 'tool-workspace-stop-ai-task',
    name: 'workspace_stop_ai_task',
    description: 'Stop/terminate a currently running AI agent execution for a task.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Task ID, anchor ID, or 1-based number of the running task to stop' }
      },
      required: ['taskId']
    }
  },
  {
    id: 'tool-workspace-run-tasks-sequence',
    name: 'workspace_run_tasks_sequence',
    description: 'Run multiple tasks sequentially in the exact order specified by taskIds.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        taskIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Ordered array of task IDs (or 1-based task numbers) to run one after another'
        },
        laneId: { type: 'string', description: 'Optional swim lane ID or title containing the tasks' }
      },
      required: ['taskIds']
    }
  },
  {
    id: 'tool-workspace-run-tasks-parallel',
    name: 'workspace_run_tasks_parallel',
    description: 'Run multiple independent tasks concurrently in parallel.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        taskIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Array of task IDs (or 1-based task numbers) to run in parallel'
        },
        laneId: { type: 'string', description: 'Optional swim lane ID or title' }
      },
      required: ['taskIds']
    }
  },
  {
    id: 'tool-workspace-list-scheduled-tasks',
    name: 'workspace_list_scheduled_tasks',
    description: 'List all scheduled (pending, due, executing, completed, cancelled) task jobs.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {},
      required: []
    }
  },
  {
    id: 'tool-workspace-schedule-task',
    name: 'workspace_schedule_task',
    description: 'Schedule a task to run automatically at a specific ISO 8601 time or recurring cron expression.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Task ID, anchor ID, or 1-based number of the task to schedule' },
        scheduledIso: { type: 'string', description: 'ISO 8601 timestamp for execution (e.g. "2026-12-03T15:00:00Z")' },
        cronExpr: { type: 'string', description: 'Optional standard 5-part cron expression (e.g. "0 9 * * *")' }
      },
      required: ['taskId', 'scheduledIso']
    }
  },
  {
    id: 'tool-workspace-cancel-scheduled-task',
    name: 'workspace_cancel_scheduled_task',
    description: 'Cancel a pending scheduled task execution.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Task ID, anchor ID, or 1-based number whose schedule to cancel' }
      },
      required: ['taskId']
    }
  },

  // ── 5. AI Briefs ─────────────────────────────────────
  {
    id: 'tool-workspace-list-ai-briefs',
    name: 'workspace_list_ai_briefs',
    description: 'List all AI task briefs in the active project with their sourceTaskId, status, overview, and completion summary.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {},
      required: []
    }
  },
  {
    id: 'tool-workspace-create-ai-brief',
    name: 'workspace_create_ai_brief',
    description: 'Create or replace the AI workspace brief document for a task.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Task ID, anchor ID, or 1-based number associated with this brief' },
        overview: { type: 'string', description: 'Overview goals and plan' },
        brief: { type: 'string', description: 'Working brief text (Goal / Scope / Known context / Constraints / Done when)' }
      },
      required: ['taskId', 'overview']
    }
  },
  {
    id: 'tool-workspace-update-ai-brief',
    name: 'workspace_update_ai_brief',
    description: 'Update an existing AI task brief document in the AI workspace.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        briefId: { type: 'string', description: 'Brief ID or source task ID' },
        overview: { type: 'string', description: 'Updated overview' },
        brief: { type: 'string', description: 'Updated working brief text' },
        buildAndVerification: { type: 'string', description: 'Verification steps or logs' },
        completion: { type: 'string', description: 'Completion summary' }
      },
      required: ['briefId']
    }
  },

  // ── 6. Workspace Skills & Scoped Rules ───────────────
  {
    id: 'tool-workspace-list-skills',
    name: 'workspace_list_skills',
    description: 'List all built-in and custom workspace skills with IDs, descriptions, trigger keywords, and enabled state.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {},
      required: []
    }
  },
  {
    id: 'tool-workspace-create-skill',
    name: 'workspace_create_skill',
    description: 'Create a new custom workspace skill with instructions, optional rules, and trigger keywords.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Human-readable skill name' },
        description: { type: 'string', description: 'Short summary of when and why this skill is used' },
        instructions: { type: 'string', description: 'Detailed step-by-step instructions for agents using this skill' },
        rules: { type: 'string', description: 'Optional constraints or guardrails for this skill' },
        triggerKeywords: {
          type: 'array',
          items: { type: 'string' },
          description: 'Keywords or slash triggers that activate this skill'
        },
        enabled: { type: 'boolean', description: 'Whether the skill is enabled immediately (default true)' }
      },
      required: ['name', 'description', 'instructions']
    }
  },
  {
    id: 'tool-workspace-update-skill',
    name: 'workspace_update_skill',
    description: 'Update an existing workspace skill (name, description, rules, instructions, triggerKeywords, or enabled flag).',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        skillId: { type: 'string', description: 'ID of the skill to update' },
        name: { type: 'string', description: 'Updated skill name' },
        description: { type: 'string', description: 'Updated description' },
        rules: { type: 'string', description: 'Updated rules/constraints' },
        instructions: { type: 'string', description: 'Updated instructions' },
        triggerKeywords: { type: 'array', items: { type: 'string' }, description: 'Updated trigger keywords' },
        enabled: { type: 'boolean', description: 'Updated enabled state' }
      },
      required: ['skillId']
    }
  },
  {
    id: 'tool-workspace-delete-skill',
    name: 'workspace_delete_skill',
    description: 'Delete a custom workspace skill by ID (built-in skills cannot be deleted).',
    autoApprove: false,
    inputSchema: {
      type: 'object',
      properties: {
        skillId: { type: 'string', description: 'ID of the custom skill to delete' }
      },
      required: ['skillId']
    }
  },
  {
    id: 'tool-workspace-list-rules',
    name: 'workspace_list_rules',
    description: 'List global rules/skills (applied to all tasks) and per-swim-lane rules/skills.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {},
      required: []
    }
  },
  {
    id: 'tool-workspace-set-rules',
    name: 'workspace_set_rules',
    description: 'Add, remove, or replace rules and attached skill IDs for either the global scope or a specific swim lane.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        scope: { type: 'string', enum: ['global', 'lane'], description: '"global" for every task, or "lane" for one swim lane' },
        laneId: { type: 'string', description: 'Swim lane ID or title (required when scope is "lane")' },
        addRules: { type: 'array', items: { type: 'string' }, description: 'Rule texts to append' },
        removeRuleIds: { type: 'array', items: { type: 'string' }, description: 'Rule IDs to remove' },
        replaceRules: { type: 'array', items: { type: 'string' }, description: 'Replace all rules in this scope with these texts' },
        addSkillIds: { type: 'array', items: { type: 'string' }, description: 'Skill IDs to attach to this scope' },
        removeSkillIds: { type: 'array', items: { type: 'string' }, description: 'Skill IDs to detach from this scope' }
      },
      required: ['scope']
    }
  },

  // ── 7. Project, View & Memory ────────────────────────
  {
    id: 'tool-workspace-get-project-info',
    name: 'workspace_get_project_info',
    description: 'Get active project metadata, available projects, current view mode, task/lane/skill/MCP counts, and selected/running task IDs.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {},
      required: []
    }
  },
  {
    id: 'tool-workspace-set-project-view',
    name: 'workspace_set_project_view',
    description: 'Switch the workspace view style ("list" or "kanban") and/or lane layout ("columns" or "tabs").',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        style: { type: 'string', enum: ['list', 'kanban'], description: 'Show tasks as Document ("list") or Kanban board ("kanban")' },
        layout: { type: 'string', enum: ['columns', 'tabs'], description: 'Show lists side by side ("columns") or behind tabs ("tabs")' }
      },
      required: []
    }
  },
  {
    id: 'tool-workspace-switch-project',
    name: 'workspace_switch_project',
    description: 'Switch the active Ergo project by project ID or name.',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        projectIdOrName: { type: 'string', description: 'ID or name of the project to switch to' }
      },
      required: ['projectIdOrName']
    }
  },
  {
    id: 'tool-workspace-search-memory',
    name: 'workspace_search_memory',
    description: 'Search the active project vector memory (archived tasks, past learnings, notes).',
    autoApprove: true,
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Semantic search query' },
        topK: { type: 'number', description: 'Max number of memory matches to return (default 5)' }
      },
      required: ['query']
    }
  }
];

/**
 * Built-in Ergo Workspace MCP Server
 */
export const WORKSPACE_MCP_SERVER: MCPServer = {
  id: 'mcp-ergo-workspace',
  name: 'Ergo Workspace Actions',
  description: 'Built-in MCP server for direct workspace manipulation: Tasks, Swim Lanes, Skills, Rules, Executions, Scheduler, View, and Memory.',
  serverType: 'bundled_harness',
  category: 'productivity',
  transport: 'Local Stdio',
  endpoint: 'stdio://ergo-internal-workspace',
  status: 'connected',
  iconName: 'Folder',
  tools: WORKSPACE_MCP_TOOLS,
  lastSyncedAt: new Date().toISOString()
};

/**
 * Execute an Ergo Workspace action directly against the live project bridge.
 */
export async function executeWorkspaceToolAction(
  actionName: string,
  args: Record<string, any> = {}
): Promise<McpToolExecutionResult> {
  const bridge = getActiveWorkspaceBridge();
  if (!bridge) {
    return {
      success: false,
      error: 'Workspace bridge is not active. Unable to execute workspace action.'
    };
  }

  const state = bridge.getState();
  const tasks = [...state.tasks];
  const briefs = [...state.briefs];
  const swimLanes =
    state.swimLanes && state.swimLanes.length > 0
      ? [...state.swimLanes]
      : [
          {
            id: 'lane-default',
            title: 'Human Workspace',
            filePath: state.project?.folderPath ? `${state.project.folderPath}/TODO.md` : 'TODO.md',
            markdown: ''
          }
        ];

  const defaultLaneId = swimLanes[0]?.id || 'lane-default';
  const runningSet = new Set((state.runningTaskIds || []).map(String));
  const queuedSet = new Set((state.queuedTaskIds || []).map(String));

  try {
    switch (actionName) {
      // ── 1. List Tasks ──
      case 'workspace_list_tasks': {
        let laneFilterId: string | undefined;
        if (args.swimLaneId !== undefined && String(args.swimLaneId).trim()) {
          const lane = resolveSwimLane(swimLanes, args.swimLaneId);
          if (!lane) return { success: false, error: `Swim lane "${args.swimLaneId}" not found.` };
          laneFilterId = lane.id;
        }
        const statusFilter = args.status ? normalizeTaskStatus(args.status, 'not_started') : undefined;
        const catFilter = args.category ? String(args.category).trim().toLowerCase() : undefined;
        const query = args.query ? String(args.query).trim().toLowerCase() : undefined;
        const includeDone = args.includeDone !== false;

        const filtered = tasks
          .map((t, idx) => ({ task: t, index: idx + 1 }))
          .filter(({ task: t }) => {
            if (!includeDone && t.isDone) return false;
            if (laneFilterId && (t.swimLaneId || defaultLaneId) !== laneFilterId) return false;
            if (statusFilter && t.status !== statusFilter) return false;
            if (catFilter && (t.category || '').trim().toLowerCase() !== catFilter) return false;
            if (query) {
              const hay = `${t.title} ${(t.subtasks || []).map((s) => s.text).join(' ')}`.toLowerCase();
              if (!hay.includes(query)) return false;
            }
            return true;
          })
          .map(({ task: t, index }) => ({
            id: t.id,
            index,
            title: t.title,
            category: t.category,
            swimLaneId: t.swimLaneId || defaultLaneId,
            status: t.status,
            isDone: t.isDone,
            isRunning: runningSet.has(String(t.id)),
            isQueued: queuedSet.has(String(t.id)),
            mcpRequired: t.mcpRequired || [],
            subtasks: (t.subtasks || []).map((s, sIdx) => ({
              index: sIdx,
              text: s.text,
              isDone: s.isDone,
              ...(s.isHumanReview ? { isHumanReview: true } : {})
            }))
          }));

        return {
          success: true,
          data: {
            total: filtered.length,
            tasks: filtered
          }
        };
      }

      // ── 2. Get Task ──
      case 'workspace_get_task': {
        const resolved = resolveTask(tasks, args.taskId);
        if (!resolved) return { success: false, error: `Task "${args.taskId}" not found.` };
        const t = resolved.task;
        const brief = briefs.find(
          (b) => String(b.sourceTaskId) === String(t.id) || String(b.id) === String(t.id)
        );
        const scheduledJob = (bridge.listScheduledJobs?.() || []).find(
          (j) => String(j.taskId) === String(t.id) && (j.status === 'pending' || j.status === 'due')
        );

        return {
          success: true,
          data: {
            index: resolved.index + 1,
            task: t,
            isRunning: runningSet.has(String(t.id)),
            isQueued: queuedSet.has(String(t.id)),
            brief: brief || null,
            scheduledJob: scheduledJob || null
          }
        };
      }

      // ── 3. Create Task ──
      case 'workspace_create_task': {
        const title = String(args.title || '').trim();
        if (!title) return { success: false, error: 'Task title is required.' };

        let laneId = defaultLaneId;
        if (args.swimLaneId !== undefined && String(args.swimLaneId).trim()) {
          const lane = resolveSwimLane(swimLanes, args.swimLaneId);
          if (!lane) return { success: false, error: `Swim lane "${args.swimLaneId}" not found.` };
          laneId = lane.id;
        }

        const taken = collectTakenAnchors(tasks);
        const anchorId = generateAnchorId(taken);
        const newId = buildAnchoredTaskId(laneId, anchorId);
        const subtaskList = Array.isArray(args.subtasks) ? buildSubtasksFromInput(newId, args.subtasks) : [];
        const isDone = Boolean(args.isDone);

        const newTask: TaskItem = {
          id: newId,
          anchorId,
          title,
          category: String(args.category || 'Tasks').trim() || 'Tasks',
          status: isDone ? 'done' : 'not_started',
          isDone,
          swimLaneId: laneId,
          subtasks: subtaskList,
          ...(Array.isArray(args.mcpRequired) && args.mcpRequired.length > 0
            ? { mcpRequired: args.mcpRequired.map(String) }
            : {})
        };

        const nextTasks = [...tasks, newTask];
        bridge.saveProject(nextTasks, briefs, swimLanes);

        return {
          success: true,
          data: {
            message: `Created task "${title}" (${newId}) in swim lane "${laneId}".`,
            task: newTask
          }
        };
      }

      // ── 4. Create Tasks Bulk ──
      case 'workspace_create_tasks_bulk': {
        const items = Array.isArray(args.tasks) ? args.tasks : [];
        if (items.length === 0) return { success: false, error: 'tasks array must not be empty.' };

        const taken = collectTakenAnchors(tasks);
        const created: TaskItem[] = [];

        for (const raw of items) {
          const title = String(raw?.title || '').trim();
          if (!title) return { success: false, error: 'Every task in tasks array must have a non-empty title.' };

          let laneId = defaultLaneId;
          if (raw?.swimLaneId !== undefined && String(raw.swimLaneId).trim()) {
            const lane = resolveSwimLane(swimLanes, raw.swimLaneId);
            if (!lane) return { success: false, error: `Swim lane "${raw.swimLaneId}" not found.` };
            laneId = lane.id;
          }

          const anchorId = generateAnchorId(taken);
          const newId = buildAnchoredTaskId(laneId, anchorId);
          const subtasks = Array.isArray(raw?.subtasks) ? buildSubtasksFromInput(newId, raw.subtasks) : [];

          created.push({
            id: newId,
            anchorId,
            title,
            category: String(raw?.category || 'Tasks').trim() || 'Tasks',
            status: 'not_started',
            isDone: false,
            swimLaneId: laneId,
            subtasks,
            ...(Array.isArray(raw?.mcpRequired) && raw.mcpRequired.length > 0
              ? { mcpRequired: raw.mcpRequired.map(String) }
              : {})
          });
        }

        const nextTasks = [...tasks, ...created];
        bridge.saveProject(nextTasks, briefs, swimLanes);

        return {
          success: true,
          data: {
            message: `Created ${created.length} tasks.`,
            count: created.length,
            tasks: created.map((t) => ({ id: t.id, title: t.title, category: t.category, swimLaneId: t.swimLaneId, subtasksCount: t.subtasks.length }))
          }
        };
      }

      // ── 5. Update Task ──
      case 'workspace_update_task': {
        const resolved = resolveTask(tasks, args.taskId);
        if (!resolved) return { success: false, error: `Task "${args.taskId}" not found.` };

        const target = resolved.task;
        const nextIsDone =
          args.isDone !== undefined
            ? Boolean(args.isDone)
            : args.status !== undefined
              ? normalizeTaskStatus(args.status, target.status) === 'done'
              : target.isDone;
        const nextStatus: TaskStatus =
          args.status !== undefined
            ? normalizeTaskStatus(args.status, target.status)
            : args.isDone !== undefined
              ? args.isDone
                ? 'done'
                : target.status === 'done'
                  ? 'not_started'
                  : target.status
              : target.status;

        const nextSubtasks = Array.isArray(args.subtasks)
          ? buildSubtasksFromInput(target.id, args.subtasks)
          : target.subtasks;

        const nextMcp = Array.isArray(args.mcpRequired)
          ? args.mcpRequired.map(String)
          : target.mcpRequired;

        const updatedTask: TaskItem = {
          ...target,
          title: args.title !== undefined ? String(args.title).trim() || target.title : target.title,
          category: args.category !== undefined ? String(args.category).trim() || target.category : target.category,
          isDone: nextIsDone,
          status: nextStatus,
          subtasks: nextSubtasks,
          ...(nextMcp !== undefined ? { mcpRequired: nextMcp } : {})
        };

        tasks[resolved.index] = updatedTask;
        bridge.saveProject(tasks, briefs, swimLanes);

        return {
          success: true,
          data: {
            message: `Updated task "${updatedTask.title}" (${updatedTask.id}).`,
            task: updatedTask
          }
        };
      }

      // ── 6. Delete Task ──
      case 'workspace_delete_task': {
        const resolved = resolveTask(tasks, args.taskId);
        if (!resolved) return { success: false, error: `Task "${args.taskId}" not found.` };

        const targetIdStr = String(resolved.task.id);
        const nextTasks = tasks.filter((_, idx) => idx !== resolved.index);
        const nextBriefs = briefs.filter(
          (b) => String(b.sourceTaskId) !== targetIdStr && String(b.id) !== targetIdStr
        );

        bridge.saveProject(nextTasks, nextBriefs, swimLanes);
        return {
          success: true,
          data: { message: `Deleted task "${resolved.task.title}" (${targetIdStr}) from workspace.` }
        };
      }

      // ── 7. Create Subtask ──
      case 'workspace_create_subtask': {
        const resolved = resolveTask(tasks, args.taskId);
        if (!resolved) return { success: false, error: `Task "${args.taskId}" not found.` };

        const text = String(args.text || '').trim();
        if (!text) return { success: false, error: 'Subtask text is required.' };

        const target = resolved.task;
        const existingSubtasks = target.subtasks || [];
        const nextSubtasks: Subtask[] = [
          ...existingSubtasks,
          {
            id: `${target.id}-${existingSubtasks.length + 1}`,
            text,
            isDone: false,
            ...(args.isHumanReview ? { isHumanReview: true } : {})
          }
        ];

        tasks[resolved.index] = { ...target, subtasks: nextSubtasks };
        bridge.saveProject(tasks, briefs, swimLanes);

        return {
          success: true,
          data: {
            message: `Added subtask "${text}" to task "${target.title}".`,
            subtasksCount: nextSubtasks.length
          }
        };
      }

      // ── 8. Update Subtask ──
      case 'workspace_update_subtask': {
        const resolved = resolveTask(tasks, args.taskId);
        if (!resolved) return { success: false, error: `Task "${args.taskId}" not found.` };

        const target = resolved.task;
        const subIndex = Number(args.subtaskIndex);
        if (isNaN(subIndex) || !target.subtasks || subIndex < 0 || subIndex >= target.subtasks.length) {
          return { success: false, error: `Invalid subtask index ${args.subtaskIndex} for task "${target.id}".` };
        }

        const updatedSubtasks = [...target.subtasks];
        const curSub = updatedSubtasks[subIndex];
        updatedSubtasks[subIndex] = {
          ...curSub,
          text: args.text !== undefined ? String(args.text).trim() || curSub.text : curSub.text,
          isDone: args.isDone !== undefined ? Boolean(args.isDone) : curSub.isDone,
          ...(args.isHumanReview !== undefined ? { isHumanReview: Boolean(args.isHumanReview) } : {})
        };

        tasks[resolved.index] = { ...target, subtasks: updatedSubtasks };
        bridge.saveProject(tasks, briefs, swimLanes);

        return {
          success: true,
          data: {
            message: `Updated subtask [${subIndex}] for task "${target.title}".`,
            subtask: updatedSubtasks[subIndex]
          }
        };
      }

      // ── 9. Delete Subtask ──
      case 'workspace_delete_subtask': {
        const resolved = resolveTask(tasks, args.taskId);
        if (!resolved) return { success: false, error: `Task "${args.taskId}" not found.` };

        const target = resolved.task;
        const subIndex = Number(args.subtaskIndex);
        if (isNaN(subIndex) || !target.subtasks || subIndex < 0 || subIndex >= target.subtasks.length) {
          return { success: false, error: `Invalid subtask index ${args.subtaskIndex} for task "${target.id}".` };
        }

        const updatedSubtasks = target.subtasks.filter((_, i) => i !== subIndex);
        tasks[resolved.index] = { ...target, subtasks: updatedSubtasks };
        bridge.saveProject(tasks, briefs, swimLanes);

        return {
          success: true,
          data: {
            message: `Removed subtask [${subIndex}] from task "${target.title}".`,
            remainingCount: updatedSubtasks.length
          }
        };
      }

      // ── 10. Reorder Tasks ──
      case 'workspace_reorder_tasks': {
        const resolved = resolveTask(tasks, args.taskId);
        if (!resolved) return { success: false, error: `Task "${args.taskId}" not found.` };
        const rawIdx = Number(args.targetIndex);
        if (isNaN(rawIdx)) return { success: false, error: 'targetIndex must be a number.' };

        const target = resolved.task;
        const laneId = target.swimLaneId || defaultLaneId;
        const laneIndices: number[] = [];
        const laneTasks: TaskItem[] = [];
        tasks.forEach((t, i) => {
          if ((t.swimLaneId || defaultLaneId) === laneId) {
            laneIndices.push(i);
            laneTasks.push(t);
          }
        });

        const currentPos = laneTasks.findIndex((t) => String(t.id) === String(target.id));
        if (currentPos === -1) return { success: false, error: `Task "${target.id}" not found in lane "${laneId}".` };

        const clampedIdx = Math.max(0, Math.min(Math.floor(rawIdx), laneTasks.length - 1));
        const [moved] = laneTasks.splice(currentPos, 1);
        laneTasks.splice(clampedIdx, 0, moved);

        const nextTasks = [...tasks];
        laneIndices.forEach((globalIdx, slot) => {
          nextTasks[globalIdx] = laneTasks[slot];
        });

        bridge.saveProject(nextTasks, briefs, swimLanes);
        return {
          success: true,
          data: {
            message: `Moved task "${target.title}" to position ${clampedIdx} in lane "${laneId}".`,
            taskId: target.id,
            targetIndex: clampedIdx
          }
        };
      }

      // ── 11. Archive Task ──
      case 'workspace_archive_task': {
        const resolved = resolveTask(tasks, args.taskId);
        if (!resolved) return { success: false, error: `Task "${args.taskId}" not found.` };
        const scope: 'both' | 'ai' = args.scope === 'ai' ? 'ai' : 'both';

        if (bridge.archiveTask) {
          bridge.archiveTask(resolved.task.id, scope);
        } else {
          const targetIdStr = String(resolved.task.id);
          const nextTasks = scope === 'both' ? tasks.filter((_, idx) => idx !== resolved.index) : tasks;
          const nextBriefs = briefs.filter(
            (b) => String(b.sourceTaskId) !== targetIdStr && String(b.id) !== targetIdStr
          );
          bridge.saveProject(nextTasks, nextBriefs, swimLanes);
        }

        return {
          success: true,
          data: {
            message:
              scope === 'ai'
                ? `Archived AI execution card for "${resolved.task.title}".`
                : `Archived task "${resolved.task.title}" to Archives & Learnings.`
          }
        };
      }

      // ── 12. Set Task MCP Tools ──
      case 'workspace_set_task_mcp_tools': {
        const resolved = resolveTask(tasks, args.taskId);
        if (!resolved) return { success: false, error: `Task "${args.taskId}" not found.` };
        const toolNames = Array.isArray(args.toolNames) ? args.toolNames.map(String).filter(Boolean) : [];

        if (bridge.updateTaskMcpTools) {
          bridge.updateTaskMcpTools(resolved.task.id, toolNames);
        } else {
          tasks[resolved.index] = { ...resolved.task, mcpRequired: toolNames };
          bridge.saveProject(tasks, briefs, swimLanes);
        }

        return {
          success: true,
          data: {
            message: `Attached ${toolNames.length} MCP tool(s) to "${resolved.task.title}".`,
            taskId: resolved.task.id,
            toolNames
          }
        };
      }

      // ── 13. List Swim Lanes ──
      case 'workspace_list_swim_lanes': {
        const laneDetails = swimLanes.map((lane) => {
          const laneTasks = tasks.filter(
            (t) => (t.swimLaneId && t.swimLaneId === lane.id) || (!t.swimLaneId && lane.id === defaultLaneId)
          );
          return {
            id: lane.id,
            title: lane.title,
            filePath: lane.filePath,
            taskCount: laneTasks.length,
            completedTaskCount: laneTasks.filter((t) => t.isDone).length
          };
        });

        return {
          success: true,
          data: {
            totalLanes: swimLanes.length,
            swimLanes: laneDetails
          }
        };
      }

      // ── 14. Create Swim Lane ──
      case 'workspace_create_swim_lane': {
        const title = String(args.title || '').trim();
        if (!title) return { success: false, error: 'Swim lane title is required.' };

        const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'swim_lane';
        const takenIds = new Set(swimLanes.map((l) => l.id));
        const takenFiles = new Set(swimLanes.map((l) => (l.filePath.split('/').pop() || '').toUpperCase()));

        let fileName = `${slug.toUpperCase()}.md`;
        let newLaneId = `lane-${slug}`;
        let suffix = 2;
        while (takenIds.has(newLaneId) || takenFiles.has(fileName)) {
          fileName = `${slug.toUpperCase()}_${suffix}.md`;
          newLaneId = `lane-${slug}_${suffix}`;
          suffix++;
        }

        const folderPrefix = state.project?.folderPath ? `${state.project.folderPath}/` : '';
        const newLane: SwimLaneDoc = {
          id: newLaneId,
          title,
          filePath: `${folderPrefix}${fileName}`,
          markdown: `<!-- Swimlane Title: ${title} -->\n\n`
        };

        const nextLanes = [...swimLanes, newLane];
        bridge.saveProject(tasks, briefs, nextLanes);

        return {
          success: true,
          data: {
            message: `Created swim lane "${title}" (ID: ${newLaneId}).`,
            swimLane: newLane
          }
        };
      }

      // ── 15. Update Swim Lane ──
      case 'workspace_update_swim_lane': {
        const lane = resolveSwimLane(swimLanes, args.laneId);
        if (!lane) return { success: false, error: `Swim lane "${args.laneId}" not found.` };
        const title = String(args.title || '').trim();
        if (!title) return { success: false, error: 'Swim lane title is required.' };

        if (bridge.renameSwimLane) {
          bridge.renameSwimLane(lane.id, title);
        } else {
          const idx = swimLanes.findIndex((l) => l.id === lane.id);
          const updatedMd = lane.markdown.includes('<!-- Swimlane Title:')
            ? lane.markdown.replace(/<!--\s*Swimlane Title:\s*.*?\s*-->/i, `<!-- Swimlane Title: ${title} -->`)
            : `<!-- Swimlane Title: ${title} -->\n${lane.markdown}`;
          swimLanes[idx] = { ...swimLanes[idx], title, markdown: updatedMd };
          bridge.saveProject(tasks, briefs, swimLanes);
        }

        return {
          success: true,
          data: { message: `Renamed swim lane to "${title}".`, laneId: lane.id }
        };
      }

      // ── 16. Delete Swim Lane (Enforcing minimum 1 lane) ──
      case 'workspace_delete_swim_lane': {
        if (swimLanes.length <= 1) {
          return {
            success: false,
            error: 'Cannot delete swim lane. The workspace requires a minimum of 1 swim lane.'
          };
        }

        const lane = resolveSwimLane(swimLanes, args.laneId);
        if (!lane) return { success: false, error: `Swim lane "${args.laneId}" not found.` };

        const nextLanes = swimLanes.filter((l) => l.id !== lane.id);
        const primaryLaneId = nextLanes[0].id;
        const nextTasks = tasks.map((t) =>
          t.swimLaneId === lane.id ? { ...t, swimLaneId: primaryLaneId } : t
        );

        bridge.saveProject(nextTasks, briefs, nextLanes);
        return {
          success: true,
          data: {
            message: `Deleted swim lane "${lane.title}". Tasks moved to "${nextLanes[0].title}".`,
            remainingLanes: nextLanes.length
          }
        };
      }

      // ── 17. Move Task Lane ──
      case 'workspace_move_task_lane': {
        const resolved = resolveTask(tasks, args.taskId);
        if (!resolved) return { success: false, error: `Task "${args.taskId}" not found.` };

        const targetLane = resolveSwimLane(swimLanes, args.targetLaneId);
        if (!targetLane) {
          return { success: false, error: `Target swim lane "${args.targetLaneId}" does not exist.` };
        }

        const taskId = resolved.task.id;
        if (args.targetIndex === undefined && bridge.moveTaskToLane) {
          const moved = bridge.moveTaskToLane(taskId, targetLane.id, null);
          if (moved) {
            return {
              success: true,
              data: {
                message: `Moved task "${resolved.task.title}" to "${targetLane.title}".`,
                taskId,
                targetLaneId: targetLane.id
              }
            };
          }
        }

        const targetTask = { ...tasks[resolved.index], swimLaneId: targetLane.id };
        tasks[resolved.index] = targetTask;

        if (typeof args.targetIndex === 'number' && args.targetIndex >= 0) {
          const removed = tasks.splice(resolved.index, 1)[0];
          const newIdx = Math.min(Math.floor(args.targetIndex), tasks.length);
          tasks.splice(newIdx, 0, removed);
        }

        bridge.saveProject(tasks, briefs, swimLanes);
        return {
          success: true,
          data: {
            message: `Moved task "${resolved.task.title}" to "${targetLane.title}".`,
            taskId,
            targetLaneId: targetLane.id
          }
        };
      }

      // ── 18. List MCP Servers ──
      case 'workspace_list_mcp_servers': {
        const servers = state.mcpServers.map((s) => ({
          id: s.id,
          name: s.name,
          status: s.status,
          serverType: s.serverType,
          toolsCount: s.tools.length,
          lastSyncedAt: s.lastSyncedAt
        }));

        return {
          success: true,
          data: {
            totalServers: servers.length,
            servers
          }
        };
      }

      // ── 19. Read MCP Server ──
      case 'workspace_read_mcp_server': {
        const serverId = String(args.serverId || '');
        const s = state.mcpServers.find((server) => server.id === serverId);
        if (!s) return { success: false, error: `MCP server "${serverId}" not found.` };

        return {
          success: true,
          data: {
            id: s.id,
            name: s.name,
            description: s.description,
            status: s.status,
            serverType: s.serverType,
            toolsCount: s.tools.length,
            tools: s.tools.map((t) => ({ name: t.name, description: t.description, autoApprove: t.autoApprove })),
            lastSyncedAt: s.lastSyncedAt
          }
        };
      }

      // ── 20. Read MCP Tools ──
      case 'workspace_read_mcp_tools': {
        const serverId = String(args.serverId || '');
        const s = state.mcpServers.find((server) => server.id === serverId);
        if (!s) return { success: false, error: `MCP server "${serverId}" not found.` };

        return {
          success: true,
          data: {
            serverId: s.id,
            serverName: s.name,
            tools: s.tools
          }
        };
      }

      // ── 21. Execute AI Task ──
      case 'workspace_execute_ai_task': {
        const resolved = resolveTask(tasks, args.taskId);
        if (!resolved) return { success: false, error: `Task "${args.taskId}" not found.` };

        if (bridge.executeAiTask) {
          const notes = typeof args.notes === 'string' && args.notes.trim() ? args.notes.trim() : undefined;
          bridge.executeAiTask(resolved.task.id, notes);
          return {
            success: true,
            data: { message: `Started AI execution for task "${resolved.task.title}" (${resolved.task.id}).` }
          };
        }
        return { success: false, error: 'AI task execution handler not available.' };
      }

      // ── 22. Stop AI Task ──
      case 'workspace_stop_ai_task': {
        const resolved = resolveTask(tasks, args.taskId);
        if (!resolved) return { success: false, error: `Task "${args.taskId}" not found.` };

        if (bridge.stopAiTask) {
          await bridge.stopAiTask(resolved.task.id);
          return {
            success: true,
            data: { message: `Stopped AI execution for task "${resolved.task.title}" (${resolved.task.id}).` }
          };
        }
        return { success: false, error: 'Stop AI task handler not available.' };
      }

      // ── 23. Run Tasks Sequence ──
      case 'workspace_run_tasks_sequence': {
        const rawIds: unknown[] = Array.isArray(args.taskIds) ? args.taskIds : [];
        if (rawIds.length === 0) return { success: false, error: 'taskIds array is required.' };

        const matchedTasks: TaskItem[] = [];
        for (const rawId of rawIds) {
          const resolved = resolveTask(tasks, rawId);
          if (resolved) matchedTasks.push(resolved.task);
        }
        if (matchedTasks.length === 0) return { success: false, error: 'No matching tasks found.' };

        const requestedLane = args.laneId ? resolveSwimLane(swimLanes, args.laneId) : undefined;
        const lane = requestedLane || swimLanes.find((l) => l.id === matchedTasks[0].swimLaneId) || swimLanes[0];

        if (bridge.runTasksSequence) {
          bridge.runTasksSequence(matchedTasks, lane.id, lane.title);
          return {
            success: true,
            data: {
              message: `Queued ${matchedTasks.length} tasks in sequence.`,
              count: matchedTasks.length,
              orderedTaskIds: matchedTasks.map((t) => t.id)
            }
          };
        }
        return { success: false, error: 'Batch runner not available.' };
      }

      // ── 24. Run Tasks Parallel ──
      case 'workspace_run_tasks_parallel': {
        const rawIds: unknown[] = Array.isArray(args.taskIds) ? args.taskIds : [];
        if (rawIds.length === 0) return { success: false, error: 'taskIds array is required.' };

        const matchedTasks: TaskItem[] = [];
        for (const rawId of rawIds) {
          const resolved = resolveTask(tasks, rawId);
          if (resolved) matchedTasks.push(resolved.task);
        }
        if (matchedTasks.length === 0) return { success: false, error: 'No matching tasks found.' };

        const requestedLane = args.laneId ? resolveSwimLane(swimLanes, args.laneId) : undefined;
        const lane = requestedLane || swimLanes.find((l) => l.id === matchedTasks[0].swimLaneId) || swimLanes[0];

        if (bridge.runTasksParallel) {
          bridge.runTasksParallel(matchedTasks, lane.id, lane.title);
          return {
            success: true,
            data: {
              message: `Started ${matchedTasks.length} tasks in parallel.`,
              count: matchedTasks.length,
              taskIds: matchedTasks.map((t) => t.id)
            }
          };
        }
        return { success: false, error: 'Parallel runner not available.' };
      }

      // ── 25. List Scheduled Tasks ──
      case 'workspace_list_scheduled_tasks': {
        const jobs = bridge.listScheduledJobs ? bridge.listScheduledJobs() : [];
        return {
          success: true,
          data: {
            total: jobs.length,
            jobs
          }
        };
      }

      // ── 26. Schedule Task ──
      case 'workspace_schedule_task': {
        const resolved = resolveTask(tasks, args.taskId);
        if (!resolved) return { success: false, error: `Task "${args.taskId}" not found.` };
        const iso = String(args.scheduledIso || '').trim();
        if (!iso) return { success: false, error: 'scheduledIso timestamp is required.' };

        if (bridge.scheduleTask) {
          bridge.scheduleTask(resolved.task.id, iso, args.cronExpr);
          return {
            success: true,
            data: {
              message: `Scheduled "${resolved.task.title}" for ${iso}${args.cronExpr ? ` (${args.cronExpr})` : ''}.`,
              taskId: resolved.task.id,
              scheduledIso: iso,
              cronExpr: args.cronExpr
            }
          };
        }
        return { success: false, error: 'Scheduler handler not available.' };
      }

      // ── 27. Cancel Scheduled Task ──
      case 'workspace_cancel_scheduled_task': {
        const resolved = resolveTask(tasks, args.taskId);
        const taskId = resolved ? resolved.task.id : String(args.taskId || '').replace(/^#/, '').trim();
        if (!taskId) return { success: false, error: 'taskId is required.' };

        if (bridge.cancelScheduledTask) {
          bridge.cancelScheduledTask(taskId);
          return {
            success: true,
            data: { message: `Cancelled schedule for task "${taskId}".` }
          };
        }
        return { success: false, error: 'Scheduler cancellation handler not available.' };
      }

      // ── 28. List AI Briefs ──
      case 'workspace_list_ai_briefs': {
        return {
          success: true,
          data: {
            total: briefs.length,
            briefs: briefs.map((b) => ({
              id: b.id,
              sourceTaskId: b.sourceTaskId,
              title: b.title,
              status: b.status,
              overview: b.overview,
              completion: b.completion
            }))
          }
        };
      }

      // ── 29. Create AI Brief ──
      case 'workspace_create_ai_brief': {
        const resolved = resolveTask(tasks, args.taskId);
        const targetTask = resolved?.task;
        const taskId = targetTask ? String(targetTask.id) : String(args.taskId || '').replace(/^#/, '').trim();
        if (!taskId) return { success: false, error: 'taskId is required.' };
        const overview = String(args.overview || '').trim();
        if (!overview) return { success: false, error: 'Overview text is required.' };

        const nextBrief: AgentContextItem = {
          id: `brief_${taskId}`,
          sourceTaskId: targetTask?.id || taskId,
          title: targetTask?.title || `Task #${taskId}`,
          status: 'not_started',
          overview,
          brief: args.brief || overview,
          buildAndVerification: '',
          completion: ''
        };

        const existingIdx = briefs.findIndex(
          (b) => String(b.sourceTaskId) === taskId || String(b.id) === taskId
        );

        let nextBriefs: AgentContextItem[];
        if (existingIdx >= 0) {
          nextBriefs = [...briefs];
          nextBriefs[existingIdx] = { ...nextBriefs[existingIdx], ...nextBrief };
        } else {
          nextBriefs = [...briefs, { ...nextBrief, addedAt: new Date().toISOString() }];
        }

        bridge.saveProject(tasks, nextBriefs, swimLanes);
        return {
          success: true,
          data: { message: `Created AI brief for task "${nextBrief.title}".`, brief: nextBrief }
        };
      }

      // ── 30. Update AI Brief ──
      case 'workspace_update_ai_brief': {
        const briefId = String(args.briefId || '').replace(/^#/, '').trim();
        const idx = briefs.findIndex(
          (b) => String(b.id) === briefId || String(b.sourceTaskId) === briefId
        );
        if (idx === -1) return { success: false, error: `AI brief "${briefId}" not found.` };

        const cur = briefs[idx];
        briefs[idx] = {
          ...cur,
          overview: args.overview !== undefined ? String(args.overview) : cur.overview,
          brief: args.brief !== undefined ? String(args.brief) : cur.brief,
          buildAndVerification: args.buildAndVerification !== undefined ? String(args.buildAndVerification) : cur.buildAndVerification,
          completion: args.completion !== undefined ? String(args.completion) : cur.completion
        };

        bridge.saveProject(tasks, briefs, swimLanes);
        return {
          success: true,
          data: { message: `Updated AI brief "${briefId}".`, brief: briefs[idx] }
        };
      }

      // ── 31. List Skills ──
      case 'workspace_list_skills': {
        if (!bridge.listSkills) return { success: false, error: 'Skills manager is not connected.' };
        const skills = bridge.listSkills();
        return {
          success: true,
          data: {
            total: skills.length,
            skills: skills.map((s) => ({
              id: s.id,
              name: s.name,
              description: s.description,
              enabled: s.enabled,
              isBuiltIn: Boolean(s.isBuiltIn),
              triggerKeywords: s.triggerKeywords
            }))
          }
        };
      }

      // ── 32. Create Skill ──
      case 'workspace_create_skill': {
        if (!bridge.createSkill) return { success: false, error: 'Skills creation is not connected.' };
        const name = String(args.name || '').trim();
        const description = String(args.description || '').trim();
        const instructions = String(args.instructions || '').trim();
        if (!name || !description || !instructions) {
          return { success: false, error: 'name, description, and instructions are required.' };
        }
        const created = bridge.createSkill({
          name,
          description,
          instructions,
          ...(typeof args.rules === 'string' && args.rules.trim() ? { rules: args.rules.trim() } : {}),
          triggerKeywords: Array.isArray(args.triggerKeywords) ? args.triggerKeywords.map(String).filter(Boolean) : [],
          enabled: args.enabled !== false
        });
        return {
          success: true,
          data: {
            message: `Created skill "${created.name}" (${created.id}).`,
            skill: created
          }
        };
      }

      // ── 33. Update Skill ──
      case 'workspace_update_skill': {
        if (!bridge.updateSkill) return { success: false, error: 'Skills update is not connected.' };
        const skillId = String(args.skillId || '').trim();
        if (!skillId) return { success: false, error: 'skillId is required.' };

        const patch: Partial<WorkspaceSkill> = {};
        if (args.name !== undefined) patch.name = String(args.name).trim();
        if (args.description !== undefined) patch.description = String(args.description).trim();
        if (args.rules !== undefined) patch.rules = String(args.rules);
        if (args.instructions !== undefined) patch.instructions = String(args.instructions);
        if (Array.isArray(args.triggerKeywords)) patch.triggerKeywords = args.triggerKeywords.map(String);
        if (args.enabled !== undefined) patch.enabled = Boolean(args.enabled);

        const updated = bridge.updateSkill(skillId, patch);
        if (!updated) return { success: false, error: `Skill "${skillId}" not found.` };
        return {
          success: true,
          data: { message: `Updated skill "${updated.name}" (${updated.id}).`, skill: updated }
        };
      }

      // ── 34. Delete Skill ──
      case 'workspace_delete_skill': {
        if (!bridge.deleteSkill) return { success: false, error: 'Skills deletion is not connected.' };
        const skillId = String(args.skillId || '').trim();
        if (!skillId) return { success: false, error: 'skillId is required.' };

        const existing = bridge.listSkills?.().find((s) => s.id === skillId);
        if (!existing) return { success: false, error: `Skill "${skillId}" not found.` };
        if (existing.isBuiltIn) return { success: false, error: `Skill "${skillId}" is built-in and cannot be deleted (you can disable it instead).` };

        const deleted = bridge.deleteSkill(skillId);
        if (!deleted) return { success: false, error: `Could not delete skill "${skillId}".` };
        return {
          success: true,
          data: { message: `Deleted skill "${existing.name}" (${skillId}).` }
        };
      }

      // ── 35. List Rules ──
      case 'workspace_list_rules': {
        if (!bridge.getRules) return { success: false, error: 'Scoped rules handler is not connected.' };
        return {
          success: true,
          data: bridge.getRules()
        };
      }

      // ── 36. Set Rules ──
      case 'workspace_set_rules': {
        if (!bridge.getRules) return { success: false, error: 'Scoped rules handler is not connected.' };
        const scope = args.scope === 'lane' ? 'lane' : args.scope === 'global' ? 'global' : null;
        if (!scope) return { success: false, error: 'scope must be "global" or "lane".' };

        let targetLane: SwimLaneDoc | undefined;
        if (scope === 'lane') {
          targetLane = resolveSwimLane(swimLanes, args.laneId);
          if (!targetLane) return { success: false, error: `Swim lane "${args.laneId}" not found.` };
        }

        const currentAll = bridge.getRules();
        const current: WorkspaceBridgeScopeConfig =
          scope === 'global'
            ? currentAll.global
            : currentAll.lanes[targetLane!.id] || { rules: [], skillIds: [] };

        let nextRules = [...current.rules];
        if (Array.isArray(args.replaceRules)) {
          nextRules = args.replaceRules
            .map(String)
            .map((t) => t.trim())
            .filter(Boolean)
            .map((text, idx) => ({ id: `rule-${Date.now().toString(36)}-${idx}`, text }));
        } else {
          if (Array.isArray(args.removeRuleIds) && args.removeRuleIds.length > 0) {
            const removeSet = new Set(args.removeRuleIds.map(String));
            nextRules = nextRules.filter((r) => !removeSet.has(r.id));
          }
          if (Array.isArray(args.addRules)) {
            for (const rawText of args.addRules) {
              const text = String(rawText || '').trim();
              if (!text) continue;
              nextRules.push({ id: `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, text });
            }
          }
        }

        const skillSet = new Set(current.skillIds);
        if (Array.isArray(args.addSkillIds)) {
          for (const id of args.addSkillIds) {
            const s = String(id || '').trim();
            if (s) skillSet.add(s);
          }
        }
        if (Array.isArray(args.removeSkillIds)) {
          for (const id of args.removeSkillIds) {
            skillSet.delete(String(id || '').trim());
          }
        }

        const nextScope: WorkspaceBridgeScopeConfig = {
          rules: nextRules,
          skillIds: Array.from(skillSet)
        };

        if (scope === 'global') {
          if (!bridge.saveGlobalRules) return { success: false, error: 'Global rules saver is not connected.' };
          await bridge.saveGlobalRules(nextScope);
        } else {
          if (!bridge.saveLaneRules) return { success: false, error: 'Lane rules saver is not connected.' };
          await bridge.saveLaneRules(targetLane!.id, nextScope);
        }

        return {
          success: true,
          data: {
            message:
              scope === 'global'
                ? `Updated global rules (${nextScope.rules.length} rules, ${nextScope.skillIds.length} skills).`
                : `Updated rules for "${targetLane!.title}" (${nextScope.rules.length} rules, ${nextScope.skillIds.length} skills).`,
            scope,
            ...(targetLane ? { laneId: targetLane.id } : {}),
            config: nextScope
          }
        };
      }

      // ── 37. Get Project Info ──
      case 'workspace_get_project_info': {
        const skillsCount = bridge.listSkills ? bridge.listSkills().length : 0;
        return {
          success: true,
          data: {
            project: state.project || null,
            projects: state.projects || [],
            view: state.projectView || null,
            counts: {
              tasks: tasks.length,
              completedTasks: tasks.filter((t) => t.isDone).length,
              swimLanes: swimLanes.length,
              briefs: briefs.length,
              skills: skillsCount,
              connectedMcpServers: state.mcpServers.filter((s) => s.status === 'connected').length
            },
            selectedTaskId: state.selectedTaskId ?? null,
            runningTaskIds: state.runningTaskIds || [],
            queuedTaskIds: state.queuedTaskIds || []
          }
        };
      }

      // ── 38. Set Project View ──
      case 'workspace_set_project_view': {
        if (!bridge.setProjectView) return { success: false, error: 'Project view handler is not connected.' };
        const patch: { style?: 'list' | 'kanban'; layout?: 'columns' | 'tabs' } = {};
        if (args.style === 'list' || args.style === 'kanban') patch.style = args.style;
        if (args.layout === 'columns' || args.layout === 'tabs') patch.layout = args.layout;
        if (!patch.style && !patch.layout) {
          return { success: false, error: 'Provide style ("list"|"kanban") and/or layout ("columns"|"tabs").' };
        }
        bridge.setProjectView(patch);
        return {
          success: true,
          data: {
            message: `Updated project view (${Object.entries(patch).map(([k, v]) => `${k}=${v}`).join(', ')}).`,
            view: patch
          }
        };
      }

      // ── 39. Switch Project ──
      case 'workspace_switch_project': {
        if (!bridge.selectProject) return { success: false, error: 'Project switching is not connected.' };
        const query = String(args.projectIdOrName || '').trim();
        if (!query) return { success: false, error: 'projectIdOrName is required.' };

        const available = state.projects || [];
        const match =
          available.find((p) => p.id === query) ||
          available.find((p) => p.name.trim().toLowerCase() === query.toLowerCase());
        if (!match) return { success: false, error: `Project "${query}" not found.` };

        bridge.selectProject(match.id);
        return {
          success: true,
          data: { message: `Switched active project to "${match.name}" (${match.id}).`, project: match }
        };
      }

      // ── 40. Search Memory ──
      case 'workspace_search_memory': {
        if (!bridge.searchMemory) return { success: false, error: 'Memory search is not connected.' };
        const query = String(args.query || '').trim();
        if (!query) return { success: false, error: 'query is required.' };
        const topK = typeof args.topK === 'number' && args.topK > 0 ? Math.min(20, Math.floor(args.topK)) : 5;
        const hits = await bridge.searchMemory(query, topK);
        return {
          success: true,
          data: {
            total: hits.length,
            hits
          }
        };
      }

      default:
        return {
          success: false,
          error: `Unknown workspace MCP action "${actionName}".`
        };
    }
  } catch (err: any) {
    return {
      success: false,
      error: `Error executing workspace tool "${actionName}": ${err?.message || String(err)}`
    };
  }
}
