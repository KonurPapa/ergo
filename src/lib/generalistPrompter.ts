import {
  type AIProviderConfig,
  type MCPServer,
  type McpToolExecutionResult,
  type TokenUsage,
  type WorkspaceSkill
} from '../types';
import {
  emptyUsage,
  type PromptImageAttachment,
  type ToolCallRequest,
  type ToolCallResult,
  type ToolDefinition
} from './agentPipeline/contracts';
import { runToolLoop } from './agentPipeline/providerLoop';
import { bundledToolDefinitions } from './agentPipeline/toolSchemas';
import { callMcpTool } from './mcpClient';
import {
  WORKSPACE_MCP_SERVER,
  executeWorkspaceToolAction,
  getActiveWorkspaceBridge,
  isReadOnlyWorkspaceToolName
} from './workspaceMcp';

export interface PrompterActionEvent {
  id: string;
  toolName: string;
  label: string;
  args: Record<string, any>;
  status: 'pending_approval' | 'running' | 'done' | 'error' | 'denied';
  summary?: string;
  resultText?: string;
  isDestructive?: boolean;
}

export interface PrompterAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: 'image' | 'text' | 'binary';
  dataUrl?: string;
  textContent?: string;
  savedPath?: string;
}

export interface PrompterSelectedTaskSummary {
  id: string | number;
  title: string;
  isDone?: boolean;
  status?: string;
  category?: string;
  subtasks?: Array<{ text: string; isDone: boolean }>;
}

export interface PrompterSelectedItem {
  id: string;
  kind: 'task' | 'heading' | 'lane';
  label: string;
  taskId?: string | number;
  heading?: string;
  laneId?: string;
  /** All tasks contained in this item (for headings/lists, every task in that group). */
  tasks?: PrompterSelectedTaskSummary[];
}

export interface PrompterTurn {
  id: string;
  userPrompt: string;
  actions: PrompterActionEvent[];
  reply: string;
  error?: string;
  stopReason?: string;
  mutated: boolean;
  attachmentNames?: string[];
  skillNames?: string[];
}

export type PrompterConfirmDecision = 'allow' | 'allow_all' | 'deny';

export interface RunGeneralistPrompterOptions {
  prompt: string;
  history?: PrompterTurn[];
  includeSelectedTask?: boolean;
  selectedItems?: PrompterSelectedItem[];
  attachments?: PrompterAttachment[];
  attachedSkills?: WorkspaceSkill[];
  aiConfig: AIProviderConfig;
  mcpServers: MCPServer[];
  signal?: AbortSignal;
  maxRounds?: number;
  onToolEvent?: (event: PrompterActionEvent) => void;
  onConfirmTool?: (call: ToolCallRequest, description: string) => Promise<PrompterConfirmDecision>;
  onBeforeMutate?: () => void;
  onUsage?: (delta: TokenUsage) => void;
  executeToolOverride?: (toolDef: ToolDefinition, args: Record<string, any>) => Promise<McpToolExecutionResult>;
}

export interface RunGeneralistPrompterResult {
  text: string;
  actions: PrompterActionEvent[];
  mutated: boolean;
  usage: TokenUsage;
  stopReason: string;
  error?: string;
}

const READ_ONLY_BUNDLED_INSPECTION_TOOLS = [
  'read_file',
  'list_directory',
  'search_files',
  'code_search',
  'get_file_info',
  'git_status',
  'git_diff',
  'git_log',
  'fetch_markdown',
  'fetch_url'
] as const;

const EXCLUDED_DIRECT_MUTATION_TOOLS = new Set([
  'write_file',
  'edit_file',
  'create_directory',
  'run_command',
  'git_commit'
]);

const BUNDLED_INSPECTION_SERVER_IDS = new Set([
  'mcp-filesystem',
  'mcp-git',
  'mcp-fetch'
]);

const TOOL_OUTPUT_CHAR_CAP = 8_000;

/**
 * Builds the deterministic tool catalog exposed to the generalist prompter:
 * 1. All built-in Ergo Workspace MCP tools.
 * 2. Read-only inspection tools from connected filesystem/git/fetch servers (never file/shell mutators).
 * 3. Tools from any other connected external MCP servers.
 */
export function buildPrompterTools(connectedMcps: MCPServer[]): ToolDefinition[] {
  const defs: ToolDefinition[] = [];
  const seen = new Set<string>();

  for (const tool of WORKSPACE_MCP_SERVER.tools) {
    if (seen.has(tool.name)) continue;
    seen.add(tool.name);
    defs.push({
      name: tool.name,
      description: `[Ergo Workspace] ${tool.description}`,
      inputSchema: tool.inputSchema || { type: 'object', properties: {}, required: [] },
      serverId: WORKSPACE_MCP_SERVER.id,
      serverName: WORKSPACE_MCP_SERVER.name,
      readOnly: isReadOnlyWorkspaceToolName(tool.name),
      autoApprove: tool.autoApprove !== false
    });
  }

  const connected = (connectedMcps || []).filter((s) => s.status === 'connected');
  const bundledSpecsByName = new Map(
    bundledToolDefinitions([...READ_ONLY_BUNDLED_INSPECTION_TOOLS]).map((d) => [d.name, d])
  );

  for (const server of connected) {
    if (server.id === WORKSPACE_MCP_SERVER.id) continue;

    if (BUNDLED_INSPECTION_SERVER_IDS.has(server.id)) {
      const serverToolNames = new Set(server.tools.map((t) => t.name));
      // code_search ships with the filesystem harness alongside read_file
      if (server.id === 'mcp-filesystem' && serverToolNames.has('read_file')) {
        serverToolNames.add('code_search');
      }
      for (const toolName of serverToolNames) {
        if (seen.has(toolName) || EXCLUDED_DIRECT_MUTATION_TOOLS.has(toolName)) continue;
        const spec = bundledSpecsByName.get(toolName);
        if (!spec) continue;
        seen.add(toolName);
        defs.push({
          ...spec,
          serverId: server.id,
          serverName: server.name,
          endpoint: server.endpoint,
          authHeader: server.authHeader
        });
      }
      continue;
    }

    for (const tool of server.tools) {
      if (seen.has(tool.name) || EXCLUDED_DIRECT_MUTATION_TOOLS.has(tool.name)) continue;
      seen.add(tool.name);
      const spec = bundledSpecsByName.get(tool.name);
      defs.push({
        name: tool.name,
        description: spec ? spec.description : `[${server.name}] ${tool.description}`,
        inputSchema: spec
          ? spec.inputSchema
          : tool.inputSchema || {
              type: 'object',
              properties: { args: { type: 'object', description: 'Tool arguments as a JSON object.' } },
              required: []
            },
        serverId: server.id,
        serverName: server.name,
        readOnly: spec ? spec.readOnly : false,
        autoApprove: Boolean(tool.autoApprove),
        endpoint: server.endpoint,
        authHeader: server.authHeader
      });
    }
  }

  defs.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return defs;
}

export function isMutatingWorkspaceTool(toolName: string): boolean {
  if (!toolName.startsWith('workspace_')) return false;
  if (isReadOnlyWorkspaceToolName(toolName)) return false;
  // Executing/scheduling/switching/view tools don't alter task markdown/brief structure directly in the same undo bucket,
  // whereas task/subtask/lane/brief mutations alter board state.
  if (
    toolName === 'workspace_execute_ai_task' ||
    toolName === 'workspace_stop_ai_task' ||
    toolName === 'workspace_run_tasks_sequence' ||
    toolName === 'workspace_run_tasks_parallel' ||
    toolName === 'workspace_schedule_task' ||
    toolName === 'workspace_cancel_scheduled_task' ||
    toolName === 'workspace_set_project_view' ||
    toolName === 'workspace_switch_project'
  ) {
    return false;
  }
  return true;
}

export function describePrompterToolCall(toolName: string, args: Record<string, any> = {}): string {
  switch (toolName) {
    case 'workspace_list_tasks':
      return 'Listing tasks';
    case 'workspace_get_task':
      return `Inspecting task ${args.taskId ?? ''}`.trim();
    case 'workspace_create_task':
      return args.title ? `Creating task "${args.title}"` : 'Creating task';
    case 'workspace_create_tasks_bulk':
      return `Creating ${Array.isArray(args.tasks) ? args.tasks.length : 0} tasks`;
    case 'workspace_update_task':
      return `Updating task ${args.taskId ?? ''}`.trim();
    case 'workspace_delete_task':
      return `Delete task ${args.taskId ?? ''}`.trim();
    case 'workspace_create_subtask':
      return `Adding subtask to task ${args.taskId ?? ''}`.trim();
    case 'workspace_update_subtask':
      return `Updating subtask on task ${args.taskId ?? ''}`.trim();
    case 'workspace_delete_subtask':
      return `Removing subtask from task ${args.taskId ?? ''}`.trim();
    case 'workspace_reorder_tasks':
      return `Reordering task ${args.taskId ?? ''}`.trim();
    case 'workspace_archive_task':
      return `Archiving task ${args.taskId ?? ''}`.trim();
    case 'workspace_set_task_mcp_tools':
      return `Updating MCP tools for task ${args.taskId ?? ''}`.trim();
    case 'workspace_list_swim_lanes':
      return 'Listing swim lanes';
    case 'workspace_create_swim_lane':
      return args.title ? `Creating list "${args.title}"` : 'Creating swim lane';
    case 'workspace_update_swim_lane':
      return args.title ? `Renaming list to "${args.title}"` : 'Renaming swim lane';
    case 'workspace_delete_swim_lane':
      return `Delete swim lane ${args.laneId ?? ''}`.trim();
    case 'workspace_move_task_lane':
      return `Moving task ${args.taskId ?? ''} to ${args.targetLaneId ?? 'lane'}`.trim();
    case 'workspace_list_mcp_servers':
      return 'Listing MCP servers';
    case 'workspace_read_mcp_server':
      return `Inspecting MCP server ${args.serverId ?? ''}`.trim();
    case 'workspace_read_mcp_tools':
      return `Reading tools for ${args.serverId ?? 'MCP server'}`;
    case 'workspace_execute_ai_task':
      return `Starting task ${args.taskId ?? ''}`.trim();
    case 'workspace_stop_ai_task':
      return `Stopping task ${args.taskId ?? ''}`.trim();
    case 'workspace_run_tasks_sequence':
      return `Running ${Array.isArray(args.taskIds) ? args.taskIds.length : 0} tasks in sequence`;
    case 'workspace_run_tasks_parallel':
      return `Running ${Array.isArray(args.taskIds) ? args.taskIds.length : 0} tasks in parallel`;
    case 'workspace_list_scheduled_tasks':
      return 'Listing scheduled tasks';
    case 'workspace_schedule_task':
      return `Scheduling task ${args.taskId ?? ''}`.trim();
    case 'workspace_cancel_scheduled_task':
      return `Cancelling schedule for task ${args.taskId ?? ''}`.trim();
    case 'workspace_list_ai_briefs':
      return 'Listing AI briefs';
    case 'workspace_create_ai_brief':
      return `Creating brief for task ${args.taskId ?? ''}`.trim();
    case 'workspace_update_ai_brief':
      return `Updating brief ${args.briefId ?? ''}`.trim();
    case 'workspace_list_skills':
      return 'Listing workspace skills';
    case 'workspace_create_skill':
      return args.name ? `Creating skill "${args.name}"` : 'Creating workspace skill';
    case 'workspace_update_skill':
      return `Updating skill ${args.skillId ?? ''}`.trim();
    case 'workspace_delete_skill':
      return `Delete skill ${args.skillId ?? ''}`.trim();
    case 'workspace_list_rules':
      return 'Reading scoped rules';
    case 'workspace_set_rules':
      return args.scope === 'lane'
        ? `Updating rules for lane ${args.laneId ?? ''}`.trim()
        : 'Updating global rules';
    case 'workspace_get_project_info':
      return 'Inspecting project info';
    case 'workspace_set_project_view':
      return 'Updating workspace view';
    case 'workspace_switch_project':
      return args.projectIdOrName ? `Switching to "${args.projectIdOrName}"` : 'Switching project';
    case 'workspace_search_memory':
      return args.query ? `Searching memory for "${args.query}"` : 'Searching project memory';
    case 'read_file':
      return args.path ? `Reading ${args.path}` : 'Reading file';
    case 'list_directory':
      return args.path ? `Listing ${args.path}` : 'Listing directory';
    case 'search_files':
      return args.query || args.contentPattern ? `Searching files (${args.query || args.contentPattern})` : 'Searching files';
    case 'code_search':
      return args.query ? `Searching code for "${args.query}"` : 'Searching code';
    case 'git_status':
      return 'Checking git status';
    case 'git_diff':
      return 'Inspecting git diff';
    case 'git_log':
      return 'Reading recent commits';
    default:
      return `Calling ${toolName}`;
  }
}

/**
 * Produces a concise, live snapshot of the active Ergo workspace for the prompter's volatile system prompt.
 */
export function buildWorkspaceSnapshot(opts?: {
  includeSelectedTask?: boolean;
  selectedItems?: PrompterSelectedItem[];
}): string {
  const now = new Date();
  const lines: string[] = [
    `Current time: ${now.toISOString()} (local: ${now.toLocaleString()})`
  ];

  const bridge = getActiveWorkspaceBridge();
  if (!bridge) {
    lines.push('Workspace bridge: not connected (no active project loaded).');
    return lines.join('\n');
  }

  const state = bridge.getState();
  const tasks = state.tasks || [];
  const lanes = state.swimLanes || [];
  const runningSet = new Set((state.runningTaskIds || []).map(String));
  const queuedSet = new Set((state.queuedTaskIds || []).map(String));
  const defaultLaneId = lanes[0]?.id || 'lane-default';

  if (state.project) {
    lines.push(`Active project: "${state.project.name}" (id=${state.project.id}, folder=${state.project.folderPath})`);
  }
  if (state.projects && state.projects.length > 1) {
    lines.push(
      `Other projects: ${state.projects
        .filter((p) => p.id !== state.project?.id)
        .map((p) => `"${p.name}" (${p.id})`)
        .join(', ')}`
    );
  }
  if (state.projectView) {
    lines.push(`View: style=${state.projectView.style}, layout=${state.projectView.layout}`);
  }

  if (opts?.includeSelectedTask !== false && state.selectedTaskId != null) {
    const selIdx = tasks.findIndex((t) => String(t.id) === String(state.selectedTaskId));
    const sel = selIdx >= 0 ? tasks[selIdx] : undefined;
    if (sel) {
      lines.push(`Selected task: #${selIdx + 1} [id=${sel.id}] "${sel.title}"`);
    }
  }

  if (opts?.selectedItems && opts.selectedItems.length > 0) {
    const formatTaskDetail = (t: PrompterSelectedTaskSummary, indent: string): string => {
      const idx = tasks.findIndex((x) => String(x.id) === String(t.id));
      const idxLabel = idx >= 0 ? `#${idx + 1} ` : '';
      const flags: string[] = [];
      if (t.isDone) flags.push('done');
      else if (t.status && t.status !== 'not_started') flags.push(t.status);
      else flags.push('todo');
      if (runningSet.has(String(t.id))) flags.push('RUNNING');
      if (queuedSet.has(String(t.id))) flags.push('QUEUED');
      const subs = t.subtasks || [];
      const subText =
        subs.length > 0
          ? ` | subtasks: ${subs.map((s) => `${s.isDone ? '[x]' : '[ ]'} ${s.text}`).join('; ')}`
          : '';
      return `${indent}- ${idxLabel}[id=${t.id}] [${flags.join(', ')}] "${t.title}"${subText}`;
    };

    const itemLines: string[] = [];
    for (const item of opts.selectedItems) {
      if (item.kind === 'task') {
        const liveTask = item.taskId != null ? tasks.find((t) => String(t.id) === String(item.taskId)) : undefined;
        const summary: PrompterSelectedTaskSummary = liveTask ??
          item.tasks?.[0] ?? { id: item.taskId ?? item.id, title: item.label };
        itemLines.push(formatTaskDetail(summary, '  '));
        continue;
      }

      if (item.kind === 'heading') {
        const wantHeading = (item.heading || item.label).trim();
        const matchingLive = tasks.filter((t) => {
          if (t.isArchived) return false;
          if ((t.category?.trim() || '') !== wantHeading) return false;
          if (item.laneId && (t.swimLaneId || defaultLaneId) !== item.laneId) return false;
          return true;
        });
        const groupTasks: PrompterSelectedTaskSummary[] =
          matchingLive.length > 0 ? matchingLive : item.tasks || [];
        itemLines.push(
          `  - [heading] "${item.heading || item.label}"${item.laneId ? ` (lane=${item.laneId})` : ''} — ${groupTasks.length} task(s):`
        );
        for (const gt of groupTasks) {
          itemLines.push(formatTaskDetail(gt, '      '));
        }
        continue;
      }

      // kind === 'lane'
      const matchingLive = tasks.filter(
        (t) => !t.isArchived && (!item.laneId || (t.swimLaneId || defaultLaneId) === item.laneId)
      );
      const laneTasks: PrompterSelectedTaskSummary[] =
        matchingLive.length > 0 ? matchingLive : item.tasks || [];
      itemLines.push(
        `  - [list/swimlane] "${item.label}"${item.laneId ? ` (lane=${item.laneId})` : ''} — ${laneTasks.length} task(s):`
      );
      for (const lt of laneTasks) {
        itemLines.push(formatTaskDetail(lt, '      '));
      }
    }
    lines.push(`User-selected items in command panel (${opts.selectedItems.length}):\n${itemLines.join('\n')}`);
  }

  if (lanes.length > 0) {
    const laneLines = lanes.map((l) => {
      const count = tasks.filter((t) => (t.swimLaneId || defaultLaneId) === l.id).length;
      return `  - ${l.title} (id=${l.id}, tasks=${count})`;
    });
    lines.push(`Swim lanes (${lanes.length}):\n${laneLines.join('\n')}`);
  }

  if (tasks.length === 0) {
    lines.push('Tasks: none in the workspace yet.');
  } else {
    const cap = 60;
    const shown = tasks.slice(0, cap).map((t, idx) => {
      const laneId = t.swimLaneId || defaultLaneId;
      const flags: string[] = [];
      if (t.isDone) flags.push('done');
      else if (t.status && t.status !== 'not_started') flags.push(t.status);
      else flags.push('todo');
      if (runningSet.has(String(t.id))) flags.push('RUNNING');
      if (queuedSet.has(String(t.id))) flags.push('QUEUED');
      const subCount = (t.subtasks || []).length;
      const doneSub = (t.subtasks || []).filter((s) => s.isDone).length;
      const subInfo = subCount > 0 ? ` (${doneSub}/${subCount} subtasks)` : '';
      return `  #${idx + 1} [id=${t.id}] [lane=${laneId}] [cat=${t.category || 'Tasks'}] [${flags.join(', ')}] ${t.title}${subInfo}`;
    });
    if (tasks.length > cap) {
      shown.push(`  …(${tasks.length - cap} more tasks — call workspace_list_tasks to inspect all)`);
    }
    lines.push(`Tasks (${tasks.length} total):\n${shown.join('\n')}`);
  }

  if (bridge.listSkills) {
    const skills = bridge.listSkills();
    if (skills.length > 0) {
      lines.push(
        `Skills (${skills.length}): ${skills
          .map((s) => `${s.name} (id=${s.id}, ${s.enabled ? 'on' : 'off'}${s.isBuiltIn ? ', built-in' : ''})`)
          .join('; ')}`
      );
    }
  }

  if (bridge.getRules) {
    const rules = bridge.getRules();
    const laneRuleCount = Object.values(rules.lanes || {}).reduce((acc, c) => acc + c.rules.length, 0);
    lines.push(
      `Rules: ${rules.global.rules.length} global rule(s), ${rules.global.skillIds.length} global skill(s), ${laneRuleCount} lane rule(s)`
    );
  }

  const connectedExternal = (state.mcpServers || []).filter(
    (s) => s.status === 'connected' && s.id !== WORKSPACE_MCP_SERVER.id
  );
  if (connectedExternal.length > 0) {
    lines.push(
      `Connected MCP servers: ${connectedExternal
        .map((s) => `${s.name} (id=${s.id}, tools=${s.tools.length})`)
        .join(', ')}`
    );
  }

  return lines.join('\n');
}

const STABLE_PROMPTER_SYSTEM = `You are Ask Ergo, the generalist project assistant built into Ergo.
You help the user accomplish anything across their Ergo project using your tools:
- Creating tasks (single or bulk via \`workspace_create_tasks_bulk\`), rewriting or breaking down tasks and subtasks (\`workspace_update_task\`), reordering, archiving, and deleting tasks.
- Managing swim lanes/lists (\`workspace_create_swim_lane\`, \`workspace_update_swim_lane\`, \`workspace_move_task_lane\`, \`workspace_delete_swim_lane\`).
- Generating, updating, or toggling workspace skills (\`workspace_create_skill\`, \`workspace_update_skill\`) and attaching rules or skills globally or per-lane (\`workspace_set_rules\`).
- Running tasks individually, sequentially, or in parallel (\`workspace_execute_ai_task\`, \`workspace_run_tasks_sequence\`, \`workspace_run_tasks_parallel\`), stopping runs, and scheduling or cancelling runs (\`workspace_schedule_task\`, \`workspace_cancel_scheduled_task\`).
- Inspecting AI briefs, searching project vector memory (\`workspace_search_memory\`), switching views/projects, and reading project files/git history (read-only) or external MCP tools when helpful.

Guidelines:
1. Act directly via tools whenever the user asks you to make changes, run/schedule work, or inspect project data. Do not pretend you performed an action without calling the tool.
2. Prefer \`workspace_create_tasks_bulk\` when creating 2 or more tasks so they are added cleanly in one batch.
3. When asked to rewrite, clarify, or expand "this task" or a named task, inspect it if needed with \`workspace_get_task\` and update it in place using \`workspace_update_task\` (preserving its task ID).
4. For code edits to files on disk, you do NOT edit source files directly here — instead create or run an Ergo task so Ergo's execution agents perform and verify the code changes.
5. Keep your final reply concise, factual, and grounded only in the tool outputs you observed. Clearly state what was created, updated, started, or declined.`;

function isProviderConfigured(aiConfig: AIProviderConfig): { ok: boolean; reason?: string } {
  if (!aiConfig || aiConfig.provider === 'none' || aiConfig.provider === 'mock') {
    return {
      ok: false,
      reason: 'No AI provider is configured. Open Settings → AI & Models to connect an API key, local Ollama, or a CLI subscription.'
    };
  }
  const isSubscription =
    aiConfig.provider === 'cli_subscription' ||
    aiConfig.authMode === 'cli_subscription' ||
    aiConfig.apiKey === 'cli_subscription_active';
  if (isSubscription || aiConfig.provider === 'ollama') {
    return { ok: true };
  }
  if (aiConfig.provider === 'cursor' && !aiConfig.apiKey) {
    return { ok: true };
  }
  if (!aiConfig.apiKey || !aiConfig.apiKey.trim()) {
    return {
      ok: false,
      reason: `API key is missing for ${aiConfig.provider}. Open Settings → AI & Models to add your key.`
    };
  }
  return { ok: true };
}

const ATTACHMENT_TEXT_CHAR_CAP = 24_000;

export function formatAttachedSkills(skills?: WorkspaceSkill[]): string {
  if (!skills || skills.length === 0) return '';
  const blocks = skills.map((s, idx) => {
    const rulesPart = s.rules?.trim() ? `\n  Rules: ${s.rules.trim()}` : '';
    const instrPart = s.instructions?.trim() ? `\n  Instructions:\n${s.instructions.trim().split('\n').map((l) => `    ${l}`).join('\n')}` : '';
    return `${idx + 1}. ${s.name} (id=${s.id})\n  Description: ${s.description}${rulesPart}${instrPart}`;
  });
  return `ATTACHED SKILLS (follow these explicitly for this request):\n${blocks.join('\n\n')}`;
}

export function formatAttachmentsForPrompt(attachments?: PrompterAttachment[]): string {
  if (!attachments || attachments.length === 0) return '';
  const blocks: string[] = [];
  for (const att of attachments) {
    if (att.kind === 'text' && typeof att.textContent === 'string') {
      const clipped =
        att.textContent.length > ATTACHMENT_TEXT_CHAR_CAP
          ? `${att.textContent.slice(0, ATTACHMENT_TEXT_CHAR_CAP)}\n…[truncated at ${ATTACHMENT_TEXT_CHAR_CAP} chars]`
          : att.textContent;
      const pathAttr = att.savedPath ? ` path="${att.savedPath}"` : '';
      blocks.push(`<attached_file name="${att.name}" mime="${att.mimeType}" size="${att.size}"${pathAttr}>\n${clipped}\n</attached_file>`);
    } else if (att.kind === 'image') {
      const pathNote = att.savedPath ? ` (saved at ${att.savedPath})` : '';
      blocks.push(`[Attached image: ${att.name}, ${att.mimeType}, ${att.size} bytes${pathNote}]`);
    } else {
      const pathNote = att.savedPath
        ? ` (saved at ${att.savedPath} — if read_document or read_spreadsheet is available, you can inspect it)`
        : '';
      blocks.push(`[Attached file: ${att.name}, ${att.mimeType || 'application/octet-stream'}, ${att.size} bytes${pathNote}]`);
    }
  }
  return blocks.join('\n\n');
}

export function extractPromptImages(attachments?: PrompterAttachment[]): PromptImageAttachment[] {
  if (!attachments || attachments.length === 0) return [];
  const images: PromptImageAttachment[] = [];
  for (const att of attachments) {
    if (att.kind !== 'image' || !att.dataUrl) continue;
    const match = /^data:([^;]+);base64,(.+)$/s.exec(att.dataUrl);
    if (!match) continue;
    images.push({
      mimeType: match[1] || att.mimeType || 'image/png',
      base64Data: match[2],
      name: att.name
    });
  }
  return images;
}

function formatHistoryAndPrompt(history: PrompterTurn[] | undefined, prompt: string, attachments?: PrompterAttachment[]): string {
  const recent = (history || []).slice(-6);
  const attachmentText = formatAttachmentsForPrompt(attachments);
  const fullPrompt = attachmentText ? `${prompt}\n\n${attachmentText}` : prompt;
  if (recent.length === 0) return fullPrompt;

  const historyLines: string[] = ['Previous conversation turns in this session:'];
  for (const turn of recent) {
    historyLines.push(`User: ${turn.userPrompt}`);
    if (turn.actions.length > 0) {
      const actionSummary = turn.actions
        .map((a) => `  - [${a.status}] ${a.label}${a.summary ? `: ${a.summary}` : ''}`)
        .join('\n');
      historyLines.push(`Actions taken:\n${actionSummary}`);
    }
    if (turn.reply) {
      historyLines.push(`Assistant: ${turn.reply}`);
    }
  }
  historyLines.push('---', `Current request:\n${fullPrompt}`);
  return historyLines.join('\n\n');
}

function summarizeToolOutput(raw: unknown): { text: string; summary: string } {
  if (raw === undefined || raw === null) {
    return { text: 'OK', summary: 'Done' };
  }
  if (typeof raw === 'string') {
    const clipped = raw.length > TOOL_OUTPUT_CHAR_CAP ? `${raw.slice(0, TOOL_OUTPUT_CHAR_CAP)}\n…[truncated]` : raw;
    const firstLine = clipped.split('\n').find((l) => l.trim())?.trim() || 'Done';
    return { text: clipped, summary: firstLine.slice(0, 140) };
  }
  const obj = raw as Record<string, any>;
  const msg = typeof obj.message === 'string' && obj.message.trim() ? obj.message.trim() : '';
  const serialized = JSON.stringify(raw, null, 2);
  const clipped =
    serialized.length > TOOL_OUTPUT_CHAR_CAP
      ? `${serialized.slice(0, TOOL_OUTPUT_CHAR_CAP)}\n…[truncated]`
      : serialized;
  if (msg) return { text: clipped, summary: msg.slice(0, 160) };
  if (typeof obj.total === 'number') return { text: clipped, summary: `${obj.total} item(s)` };
  if (typeof obj.totalLanes === 'number') return { text: clipped, summary: `${obj.totalLanes} swim lane(s)` };
  if (typeof obj.totalServers === 'number') return { text: clipped, summary: `${obj.totalServers} MCP server(s)` };
  return { text: clipped, summary: 'Completed' };
}

function stripCliStatusDone(text: string): string {
  return text.replace(/\n*\s*STATUS:\s*DONE\s*$/i, '').trim();
}

export async function runGeneralistPrompter(
  options: RunGeneralistPrompterOptions
): Promise<RunGeneralistPrompterResult> {
  const { prompt, history, aiConfig, mcpServers, signal } = options;
  const trimmed = prompt.trim();
  if (!trimmed) {
    return {
      text: '',
      actions: [],
      mutated: false,
      usage: emptyUsage(),
      stopReason: 'error',
      error: 'Please enter a prompt.'
    };
  }

  const providerCheck = isProviderConfigured(aiConfig);
  if (!providerCheck.ok) {
    return {
      text: '',
      actions: [],
      mutated: false,
      usage: emptyUsage(),
      stopReason: 'error',
      error: providerCheck.reason
    };
  }

  const tools = buildPrompterTools(mcpServers);
  const toolsByName = new Map(tools.map((t) => [t.name, t]));
  const actions: PrompterActionEvent[] = [];
  let allowAllDestructive = false;
  let mutated = false;

  const emitAction = (ev: PrompterActionEvent) => {
    const idx = actions.findIndex((a) => a.id === ev.id);
    if (idx >= 0) actions[idx] = ev;
    else actions.push(ev);
    options.onToolEvent?.({ ...ev });
  };

  const targetModel = aiConfig.generalModel || aiConfig.model || '';
  const snapshot = buildWorkspaceSnapshot({
    includeSelectedTask: options.includeSelectedTask,
    selectedItems: options.selectedItems
  });
  const attachedSkillsBlock = formatAttachedSkills(options.attachedSkills);
  const volatileSystem = [
    `LIVE WORKSPACE SNAPSHOT:\n${snapshot}`,
    attachedSkillsBlock
  ]
    .filter(Boolean)
    .join('\n\n');
  const initialUserImages = extractPromptImages(options.attachments);

  const loopResult = await runToolLoop({
    provider: aiConfig.provider,
    model: targetModel,
    apiKey: aiConfig.apiKey || '',
    baseUrl: aiConfig.baseUrl,
    authMode: aiConfig.authMode,
    cliAgentId: aiConfig.cliAgentId,
    cliCustomCommand: aiConfig.cliCustomCommand,
    effort: 'medium',
    compaction: aiConfig.contextCompaction,
    sharedContext: '',
    stableSystem: STABLE_PROMPTER_SYSTEM,
    volatileSystem,
    initialUserMessage: formatHistoryAndPrompt(history, trimmed, options.attachments),
    ...(initialUserImages.length > 0 ? { initialUserImages } : {}),
    tools,
    maxRounds: options.maxRounds ?? 12,
    maxTokens: 4096,
    responseFormat: 'text',
    signal,
    onUsage: options.onUsage,
    onToolCalls: async (calls: ToolCallRequest[]): Promise<ToolCallResult[]> => {
      const results: ToolCallResult[] = [];

      // Execute sequentially so chained workspace mutations always observe prior tool results.
      for (const call of calls) {
        if (signal?.aborted) {
          throw new DOMException('Cancelled by user.', 'AbortError');
        }

        const toolDef = toolsByName.get(call.name);
        const args = call.args && typeof call.args === 'object' ? call.args : {};
        const label = describePrompterToolCall(call.name, args);
        const isDestructive = toolDef ? !toolDef.autoApprove : true;

        if (!toolDef) {
          const errEv: PrompterActionEvent = {
            id: call.id,
            toolName: call.name,
            label,
            args,
            status: 'error',
            summary: `Unknown or unavailable tool "${call.name}"`,
            resultText: `Tool "${call.name}" is not available.`,
            isDestructive
          };
          emitAction(errEv);
          results.push({
            id: call.id,
            name: call.name,
            isError: true,
            content: `ERROR: Tool "${call.name}" is not available.`
          });
          continue;
        }

        if (!toolDef.autoApprove && !allowAllDestructive) {
          emitAction({
            id: call.id,
            toolName: call.name,
            label,
            args,
            status: 'pending_approval',
            isDestructive: true
          });

          const decision: PrompterConfirmDecision = options.onConfirmTool
            ? await options.onConfirmTool(call, label)
            : 'deny';

          if (decision === 'allow_all') {
            allowAllDestructive = true;
          } else if (decision === 'deny') {
            emitAction({
              id: call.id,
              toolName: call.name,
              label,
              args,
              status: 'denied',
              summary: 'Declined by user',
              resultText: 'User declined this action.',
              isDestructive: true
            });
            results.push({
              id: call.id,
              name: call.name,
              isError: true,
              content: 'User declined this action.'
            });
            continue;
          }
        }

        if (isMutatingWorkspaceTool(call.name) && !mutated) {
          mutated = true;
          options.onBeforeMutate?.();
        }

        emitAction({
          id: call.id,
          toolName: call.name,
          label,
          args,
          status: 'running',
          isDestructive
        });

        let execRes: McpToolExecutionResult;
        try {
          if (toolDef.serverId === WORKSPACE_MCP_SERVER.id || call.name.startsWith('workspace_')) {
            execRes = await executeWorkspaceToolAction(call.name, args);
          } else if (options.executeToolOverride) {
            execRes = await options.executeToolOverride(toolDef, args);
          } else {
            execRes = await callMcpTool(toolDef.serverId, call.name, args, {
              endpoint: toolDef.endpoint,
              authHeader: toolDef.authHeader
            });
          }
        } catch (err: any) {
          execRes = {
            success: false,
            error: err?.message || String(err)
          };
        }

        if (execRes.success) {
          const { text, summary } = summarizeToolOutput(execRes.data);
          emitAction({
            id: call.id,
            toolName: call.name,
            label,
            args,
            status: 'done',
            summary,
            resultText: text,
            isDestructive
          });
          results.push({
            id: call.id,
            name: call.name,
            isError: false,
            content: text
          });
        } else {
          const errMsg = execRes.error || 'Tool execution failed.';
          emitAction({
            id: call.id,
            toolName: call.name,
            label,
            args,
            status: 'error',
            summary: errMsg.slice(0, 160),
            resultText: errMsg,
            isDestructive
          });
          results.push({
            id: call.id,
            name: call.name,
            isError: true,
            content: `ERROR: ${errMsg}`
          });
        }
      }

      return results;
    }
  });

  const cleanText = stripCliStatusDone(loopResult.text || '');

  return {
    text: cleanText,
    actions,
    mutated,
    usage: loopResult.usage,
    stopReason: loopResult.stopReason,
    ...(loopResult.error ? { error: loopResult.error } : {})
  };
}
