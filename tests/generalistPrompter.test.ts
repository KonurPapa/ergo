import assert from 'node:assert/strict';
import test from 'node:test';

import type {
  AIProviderConfig,
  AgentContextItem,
  MCPServer,
  SwimLaneDoc,
  TaskItem,
  WorkspaceSkill
} from '../src/types/index.ts';
import {
  WORKSPACE_MCP_SERVER,
  WORKSPACE_MCP_TOOLS,
  executeWorkspaceToolAction,
  registerWorkspaceActionBridge,
  type WorkspaceBridgeScheduledJob,
  type WorkspaceBridgeScopeConfig
} from '../src/lib/workspaceMcp.ts';
import {
  buildPrompterTools,
  buildWorkspaceSnapshot,
  runGeneralistPrompter,
  type PrompterActionEvent,
  type PrompterTurn
} from '../src/lib/generalistPrompter.ts';
import { toAnthropicTools, toGeminiTools, toOpenAiTools } from '../src/lib/agentPipeline/toolSchemas.ts';

interface MockHarness {
  cleanup: () => void;
  getTasks: () => TaskItem[];
  getBriefs: () => AgentContextItem[];
  getSwimLanes: () => SwimLaneDoc[];
  getSkills: () => WorkspaceSkill[];
  getView: () => { style: 'list' | 'kanban'; layout: 'columns' | 'tabs' };
  getActiveProjectId: () => string;
  calls: {
    executed: Array<{ taskId: string | number; notes?: string }>;
    stopped: Array<string | number>;
    sequences: Array<{ taskIds: Array<string | number>; laneId: string }>;
    parallels: Array<{ taskIds: Array<string | number>; laneId: string }>;
    scheduled: Array<{ taskId: string | number; iso: string; cron?: string }>;
    cancelledSchedules: Array<string | number>;
    archived: Array<{ taskId: string | number; scope?: string }>;
    updatedMcp: Array<{ taskId: string | number; toolNames: string[] }>;
  };
}

function createStatefulMockBridge(): MockHarness {
  let activeProjectId = 'proj-alpha';
  const projects = [
    { id: 'proj-alpha', name: 'Alpha App', folderPath: 'projects/alpha-app' },
    { id: 'proj-beta', name: 'Beta Docs', folderPath: 'projects/beta-docs' }
  ];
  let projectView: { style: 'list' | 'kanban'; layout: 'columns' | 'tabs' } = {
    style: 'list',
    layout: 'columns'
  };
  let swimLanes: SwimLaneDoc[] = [
    { id: 'lane-todo', title: 'Human Workspace', filePath: 'projects/alpha-app/TODO.md', markdown: '# Alpha\n' },
    { id: 'lane-backlog', title: 'Backlog', filePath: 'projects/alpha-app/BACKLOG.md', markdown: '<!-- Swimlane Title: Backlog -->\n' }
  ];
  let tasks: TaskItem[] = [
    {
      id: 'lane-todo_aaa111',
      anchorId: 'aaa111',
      title: 'Fix login redirect',
      category: 'Auth',
      status: 'not_started',
      isDone: false,
      swimLaneId: 'lane-todo',
      subtasks: [
        { id: 'lane-todo_aaa111-1', text: 'Inspect callback URL', isDone: false },
        { id: 'lane-todo_aaa111-2', text: 'Add regression test', isDone: true }
      ]
    },
    {
      id: 'lane-backlog_bbb222',
      anchorId: 'bbb222',
      title: 'Polish dark theme',
      category: 'UI',
      status: 'done',
      isDone: true,
      swimLaneId: 'lane-backlog',
      subtasks: []
    }
  ];
  let briefs: AgentContextItem[] = [
    {
      id: 'brief_lane-todo_aaa111',
      sourceTaskId: 'lane-todo_aaa111',
      title: 'Fix login redirect',
      status: 'not_started',
      overview: 'Investigate OAuth redirect mismatch.',
      buildAndVerification: '',
      completion: ''
    }
  ];
  let skills: WorkspaceSkill[] = [
    {
      id: 'skill-task-triage-refactor',
      name: 'Task Triage & Refactor',
      description: 'Built-in triage skill',
      instructions: 'Refine tasks',
      triggerKeywords: ['triage'],
      enabled: true,
      isBuiltIn: true
    }
  ];
  let globalRules: WorkspaceBridgeScopeConfig = { rules: [], skillIds: [] };
  const laneRules: Record<string, WorkspaceBridgeScopeConfig> = {};
  const scheduledJobs: WorkspaceBridgeScheduledJob[] = [];

  const mcpServers: MCPServer[] = [
    WORKSPACE_MCP_SERVER,
    {
      id: 'mcp-filesystem',
      name: 'Filesystem',
      description: 'Read/write files',
      serverType: 'bundled_harness',
      category: 'filesystem',
      transport: 'Local Stdio',
      endpoint: 'stdio://fs',
      status: 'connected',
      iconName: 'Folder',
      tools: [
        { id: 't-read', name: 'read_file', description: 'Read file', autoApprove: true },
        { id: 't-write', name: 'write_file', description: 'Write file', autoApprove: false },
        { id: 't-edit', name: 'edit_file', description: 'Edit file', autoApprove: false },
        { id: 't-cmd', name: 'run_command', description: 'Run command', autoApprove: false },
        { id: 't-search', name: 'search_files', description: 'Search files', autoApprove: true }
      ]
    },
    {
      id: 'mcp-git',
      name: 'Git',
      description: 'Git inspection & commit',
      serverType: 'bundled_harness',
      category: 'developer',
      transport: 'Local Stdio',
      endpoint: 'stdio://git',
      status: 'connected',
      iconName: 'Code',
      tools: [
        { id: 't-gst', name: 'git_status', description: 'Git status', autoApprove: true },
        { id: 't-gcommit', name: 'git_commit', description: 'Git commit', autoApprove: false }
      ]
    },
    {
      id: 'mcp-linear',
      name: 'Linear',
      description: 'Issue tracker',
      serverType: 'remote_sse',
      category: 'productivity',
      transport: 'SSE',
      endpoint: 'https://linear.example/mcp',
      status: 'connected',
      iconName: 'Zap',
      tools: [
        {
          id: 't-linear-list',
          name: 'linear_list_issues',
          description: 'List Linear issues',
          autoApprove: true,
          inputSchema: { type: 'object', properties: { team: { type: 'string' } }, required: [] }
        }
      ]
    }
  ];

  const calls: MockHarness['calls'] = {
    executed: [],
    stopped: [],
    sequences: [],
    parallels: [],
    scheduled: [],
    cancelledSchedules: [],
    archived: [],
    updatedMcp: []
  };

  const unregister = registerWorkspaceActionBridge({
    getState: () => ({
      tasks,
      briefs,
      swimLanes,
      mcpServers,
      project: projects.find((p) => p.id === activeProjectId),
      projects,
      projectView,
      runningTaskIds: [],
      queuedTaskIds: [],
      selectedTaskId: tasks[0]?.id ?? null
    }),
    saveProject: (nextTasks, nextBriefs, nextLanes) => {
      tasks = nextTasks;
      briefs = nextBriefs;
      if (nextLanes) swimLanes = nextLanes;
    },
    executeAiTask: (taskId, notes) => {
      calls.executed.push({ taskId, notes });
    },
    stopAiTask: (taskId) => {
      calls.stopped.push(taskId);
    },
    runTasksSequence: (taskList, laneId) => {
      calls.sequences.push({ taskIds: taskList.map((t) => t.id), laneId });
    },
    runTasksParallel: (taskList, laneId) => {
      calls.parallels.push({ taskIds: taskList.map((t) => t.id), laneId });
    },
    scheduleTask: (taskId, iso, cron) => {
      calls.scheduled.push({ taskId, iso, cron });
      scheduledJobs.push({
        id: `sched_${scheduledJobs.length + 1}`,
        taskId,
        taskTitle: tasks.find((t) => String(t.id) === String(taskId))?.title || String(taskId),
        scheduledTime: iso,
        cronExpression: cron,
        status: 'pending'
      });
    },
    cancelScheduledTask: (taskId) => {
      calls.cancelledSchedules.push(taskId);
      for (const job of scheduledJobs) {
        if (String(job.taskId) === String(taskId) && job.status === 'pending') {
          job.status = 'cancelled';
        }
      }
    },
    listScheduledJobs: () => scheduledJobs,
    archiveTask: (taskId, scope) => {
      calls.archived.push({ taskId, scope });
      if (scope !== 'ai') {
        tasks = tasks.filter((t) => String(t.id) !== String(taskId));
      }
      briefs = briefs.filter((b) => String(b.sourceTaskId) !== String(taskId) && String(b.id) !== String(taskId));
    },
    updateTaskMcpTools: (taskId, toolNames) => {
      calls.updatedMcp.push({ taskId, toolNames });
      tasks = tasks.map((t) => (String(t.id) === String(taskId) ? { ...t, mcpRequired: toolNames } : t));
    },
    renameSwimLane: (laneId, newTitle) => {
      swimLanes = swimLanes.map((l) => (l.id === laneId ? { ...l, title: newTitle } : l));
    },
    setProjectView: (patch) => {
      projectView = { ...projectView, ...patch };
    },
    selectProject: (projectId) => {
      activeProjectId = projectId;
    },
    listSkills: () => skills,
    createSkill: (data) => {
      const created: WorkspaceSkill = {
        ...data,
        id: `skill-custom-${skills.length + 1}`,
        isBuiltIn: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      skills = [...skills, created];
      return created;
    },
    updateSkill: (id, patch) => {
      const idx = skills.findIndex((s) => s.id === id);
      if (idx === -1) return null;
      const updated = { ...skills[idx], ...patch, updatedAt: new Date().toISOString() };
      skills = skills.map((s, i) => (i === idx ? updated : s));
      return updated;
    },
    deleteSkill: (id) => {
      const target = skills.find((s) => s.id === id);
      if (!target || target.isBuiltIn) return false;
      skills = skills.filter((s) => s.id !== id);
      return true;
    },
    getRules: () => ({ global: globalRules, lanes: laneRules }),
    saveGlobalRules: (next) => {
      globalRules = next;
    },
    saveLaneRules: (laneId, next) => {
      laneRules[laneId] = next;
    },
    searchMemory: async (query, topK = 5) => [
      { id: 'mem-1', text: `Past finding matching "${query}"`, kind: 'insight', similarity: 0.91 }
    ].slice(0, topK)
  });

  return {
    cleanup: unregister,
    getTasks: () => tasks,
    getBriefs: () => briefs,
    getSwimLanes: () => swimLanes,
    getSkills: () => skills,
    getView: () => projectView,
    getActiveProjectId: () => activeProjectId,
    calls
  };
}

const TEST_AI_CONFIG: AIProviderConfig = {
  provider: 'openai',
  apiKey: 'sk-test-1234',
  model: 'gpt-5.4',
  generalModel: 'gpt-5.4'
};

test('WORKSPACE_MCP_TOOLS schemas are unique, valid across all providers, and destructive tools require confirmation', async () => {
  const ids = new Set<string>();
  const names = new Set<string>();

  for (const tool of WORKSPACE_MCP_TOOLS) {
    assert.ok(!ids.has(tool.id), `Duplicate tool id: ${tool.id}`);
    assert.ok(!names.has(tool.name), `Duplicate tool name: ${tool.name}`);
    ids.add(tool.id);
    names.add(tool.name);

    const schema = tool.inputSchema;
    assert.ok(schema && schema.type === 'object', `${tool.name} must have object inputSchema`);
    assert.ok(schema.properties && typeof schema.properties === 'object', `${tool.name} must define properties`);
    if (Array.isArray(schema.required)) {
      for (const reqKey of schema.required) {
        assert.ok(reqKey in schema.properties, `${tool.name} required key "${reqKey}" missing from properties`);
      }
    }
  }

  assert.equal(WORKSPACE_MCP_TOOLS.find((t) => t.name === 'workspace_delete_task')?.autoApprove, false);
  assert.equal(WORKSPACE_MCP_TOOLS.find((t) => t.name === 'workspace_delete_swim_lane')?.autoApprove, false);
  assert.equal(WORKSPACE_MCP_TOOLS.find((t) => t.name === 'workspace_delete_skill')?.autoApprove, false);

  const harness = createStatefulMockBridge();
  try {
    const prompterTools = buildPrompterTools(harness ? [WORKSPACE_MCP_SERVER] : []);
    // Ensure provider converters run cleanly without throwing or dropping fields
    const openai = toOpenAiTools(prompterTools);
    const anthropic = toAnthropicTools(prompterTools);
    const gemini = toGeminiTools(prompterTools);
    assert.equal(openai.length, prompterTools.length);
    assert.equal(anthropic.length, prompterTools.length);
    assert.equal(gemini.length, prompterTools.length);

    // Ensure every single tool in WORKSPACE_MCP_TOOLS is handled (never hits default "Unknown workspace MCP action")
    for (const tool of WORKSPACE_MCP_TOOLS) {
      const res = await executeWorkspaceToolAction(tool.name, {});
      assert.ok(
        !(res.error || '').includes('Unknown workspace MCP action'),
        `Unhandled workspace action: ${tool.name}`
      );
    }
  } finally {
    harness.cleanup();
  }
});

test('All 40 built-in Ergo MCP actions execute accurately against stateful WorkspaceActionBridge', async () => {
  const harness = createStatefulMockBridge();
  try {
    // 1. Project & View
    const projInfo = await executeWorkspaceToolAction('workspace_get_project_info', {});
    assert.equal(projInfo.success, true);
    assert.equal(projInfo.data.project.id, 'proj-alpha');
    assert.equal(projInfo.data.counts.tasks, 2);

    const viewRes = await executeWorkspaceToolAction('workspace_set_project_view', { style: 'kanban', layout: 'tabs' });
    assert.equal(viewRes.success, true);
    assert.deepEqual(harness.getView(), { style: 'kanban', layout: 'tabs' });

    const switchRes = await executeWorkspaceToolAction('workspace_switch_project', { projectIdOrName: 'Beta Docs' });
    assert.equal(switchRes.success, true);
    assert.equal(harness.getActiveProjectId(), 'proj-beta');
    await executeWorkspaceToolAction('workspace_switch_project', { projectIdOrName: 'proj-alpha' });

    const memRes = await executeWorkspaceToolAction('workspace_search_memory', { query: 'oauth', topK: 3 });
    assert.equal(memRes.success, true);
    assert.equal(memRes.data.hits.length, 1);

    // 2. Tasks & Subtasks
    const listFiltered = await executeWorkspaceToolAction('workspace_list_tasks', { includeDone: false });
    assert.equal(listFiltered.success, true);
    assert.equal(listFiltered.data.total, 1);

    const getByHash = await executeWorkspaceToolAction('workspace_get_task', { taskId: '#1' });
    assert.equal(getByHash.success, true);
    assert.equal(getByHash.data.task.id, 'lane-todo_aaa111');
    assert.ok(getByHash.data.brief);

    // 3 sequential creates produce 3 unique anchored IDs
    const c1 = await executeWorkspaceToolAction('workspace_create_task', { title: 'Task One', subtasks: ['Step A'] });
    const c2 = await executeWorkspaceToolAction('workspace_create_task', { title: 'Task Two' });
    const c3 = await executeWorkspaceToolAction('workspace_create_task', { title: 'Task Three' });
    assert.equal(c1.success && c2.success && c3.success, true);
    const createdIds = new Set([c1.data.task.id, c2.data.task.id, c3.data.task.id]);
    assert.equal(createdIds.size, 3);
    assert.ok(String(c1.data.task.id).startsWith('lane-todo_'));

    // Bulk creation adds 5 tasks atomically
    const bulkRes = await executeWorkspaceToolAction('workspace_create_tasks_bulk', {
      tasks: [
        { title: 'Bulk 1', category: 'API', subtasks: ['Define route'] },
        { title: 'Bulk 2', category: 'API' },
        { title: 'Bulk 3', swimLaneId: 'Backlog' },
        { title: 'Bulk 4' },
        { title: 'Bulk 5' }
      ]
    });
    assert.equal(bulkRes.success, true);
    assert.equal(bulkRes.data.count, 5);
    assert.equal(harness.getTasks().length, 10);

    // Rewrite task preserving ID & anchorId
    const updRes = await executeWorkspaceToolAction('workspace_update_task', {
      taskId: 'aaa111',
      title: 'Fix OAuth callback redirect',
      category: 'Security',
      status: 'in_progress',
      subtasks: [{ text: 'Check state param', isDone: false }, { text: 'Verify PKCE', isDone: true }]
    });
    assert.equal(updRes.success, true);
    assert.equal(updRes.data.task.id, 'lane-todo_aaa111');
    assert.equal(updRes.data.task.anchorId, 'aaa111');
    assert.equal(updRes.data.task.subtasks.length, 2);

    // Subtasks CRUD
    const subAdd = await executeWorkspaceToolAction('workspace_create_subtask', { taskId: c2.data.task.id, text: 'Sub 1' });
    assert.equal(subAdd.success, true);
    const subUpd = await executeWorkspaceToolAction('workspace_update_subtask', { taskId: c2.data.task.id, subtaskIndex: 0, isDone: true });
    assert.equal(subUpd.success, true);
    assert.equal(subUpd.data.subtask.isDone, true);
    const subDel = await executeWorkspaceToolAction('workspace_delete_subtask', { taskId: c2.data.task.id, subtaskIndex: 0 });
    assert.equal(subDel.success, true);
    assert.equal(subDel.data.remainingCount, 0);

    // Reorder & MCP tools & Archive & Delete
    const reorderRes = await executeWorkspaceToolAction('workspace_reorder_tasks', { taskId: c3.data.task.id, targetIndex: 0 });
    assert.equal(reorderRes.success, true);
    assert.equal(harness.getTasks()[0].id, c3.data.task.id);

    const mcpSet = await executeWorkspaceToolAction('workspace_set_task_mcp_tools', {
      taskId: c1.data.task.id,
      toolNames: ['read_file', 'git_status']
    });
    assert.equal(mcpSet.success, true);
    assert.deepEqual(harness.calls.updatedMcp[0].toolNames, ['read_file', 'git_status']);

    const archiveRes = await executeWorkspaceToolAction('workspace_archive_task', { taskId: 'lane-backlog_bbb222', scope: 'both' });
    assert.equal(archiveRes.success, true);
    assert.equal(harness.getTasks().some((t) => t.id === 'lane-backlog_bbb222'), false);

    const delTaskRes = await executeWorkspaceToolAction('workspace_delete_task', { taskId: c3.data.task.id });
    assert.equal(delTaskRes.success, true);
    assert.equal(harness.getTasks().some((t) => t.id === c3.data.task.id), false);

    // 3. Swim Lanes
    const lanesList = await executeWorkspaceToolAction('workspace_list_swim_lanes', {});
    assert.equal(lanesList.success, true);
    assert.equal(lanesList.data.totalLanes, 2);

    const createLane = await executeWorkspaceToolAction('workspace_create_swim_lane', { title: 'Sprint Review' });
    assert.equal(createLane.success, true);
    assert.equal(createLane.data.swimLane.filePath, 'projects/alpha-app/SPRINT_REVIEW.md');
    const reviewLaneId = createLane.data.swimLane.id;

    const renameLane = await executeWorkspaceToolAction('workspace_update_swim_lane', { laneId: reviewLaneId, title: 'QA Review' });
    assert.equal(renameLane.success, true);

    const moveRes = await executeWorkspaceToolAction('workspace_move_task_lane', { taskId: c1.data.task.id, targetLaneId: 'QA Review' });
    assert.equal(moveRes.success, true);
    assert.equal(harness.getTasks().find((t) => t.id === c1.data.task.id)?.swimLaneId, reviewLaneId);

    const delLaneRes = await executeWorkspaceToolAction('workspace_delete_swim_lane', { laneId: reviewLaneId });
    assert.equal(delLaneRes.success, true);
    // Task from deleted lane migrated to primary lane
    assert.equal(harness.getTasks().find((t) => t.id === c1.data.task.id)?.swimLaneId, 'lane-todo');

    // Delete until 1 lane left, then verify rejection
    await executeWorkspaceToolAction('workspace_delete_swim_lane', { laneId: 'lane-backlog' });
    const rejectLast = await executeWorkspaceToolAction('workspace_delete_swim_lane', { laneId: 'lane-todo' });
    assert.equal(rejectLast.success, false);

    // 4. Executions & Scheduler
    const execRes = await executeWorkspaceToolAction('workspace_execute_ai_task', { taskId: c1.data.task.id, notes: 'Focus on tests' });
    assert.equal(execRes.success, true);
    assert.deepEqual(harness.calls.executed[0], { taskId: c1.data.task.id, notes: 'Focus on tests' });

    const stopRes = await executeWorkspaceToolAction('workspace_stop_ai_task', { taskId: c1.data.task.id });
    assert.equal(stopRes.success, true);
    assert.equal(harness.calls.stopped[0], c1.data.task.id);

    // Sequence preserves EXACT requested order (c2 before c1 even if c1 was earlier)
    const seqRes = await executeWorkspaceToolAction('workspace_run_tasks_sequence', {
      taskIds: [c2.data.task.id, c1.data.task.id]
    });
    assert.equal(seqRes.success, true);
    assert.deepEqual(harness.calls.sequences[0].taskIds, [c2.data.task.id, c1.data.task.id]);

    const parRes = await executeWorkspaceToolAction('workspace_run_tasks_parallel', {
      taskIds: [c1.data.task.id, c2.data.task.id]
    });
    assert.equal(parRes.success, true);
    assert.equal(harness.calls.parallels[0].taskIds.length, 2);

    const schedRes = await executeWorkspaceToolAction('workspace_schedule_task', {
      taskId: c1.data.task.id,
      scheduledIso: '2026-12-04T09:00:00Z',
      cronExpr: '0 9 * * *'
    });
    assert.equal(schedRes.success, true);
    const listSched = await executeWorkspaceToolAction('workspace_list_scheduled_tasks', {});
    assert.equal(listSched.success, true);
    assert.equal(listSched.data.total, 1);
    const cancelSched = await executeWorkspaceToolAction('workspace_cancel_scheduled_task', { taskId: c1.data.task.id });
    assert.equal(cancelSched.success, true);

    // 5. AI Briefs
    const briefCreate = await executeWorkspaceToolAction('workspace_create_ai_brief', {
      taskId: c1.data.task.id,
      overview: 'Build Task One end-to-end'
    });
    assert.equal(briefCreate.success, true);
    const briefList = await executeWorkspaceToolAction('workspace_list_ai_briefs', {});
    assert.equal(briefList.success, true);
    assert.ok(briefList.data.total >= 2);
    const briefUpd = await executeWorkspaceToolAction('workspace_update_ai_brief', {
      briefId: c1.data.task.id,
      completion: 'Verified all tests pass.'
    });
    assert.equal(briefUpd.success, true);
    assert.equal(briefUpd.data.brief.completion, 'Verified all tests pass.');

    // 6. Skills & Rules
    const skillCreate = await executeWorkspaceToolAction('workspace_create_skill', {
      name: 'Release Checklist',
      description: 'Verify build and changelog before tagging a release.',
      instructions: '1. Run tests\n2. Update CHANGELOG.md',
      rules: 'Never tag on failing tests.',
      triggerKeywords: ['release', 'changelog']
    });
    assert.equal(skillCreate.success, true);
    const customSkillId = skillCreate.data.skill.id;

    const skillList = await executeWorkspaceToolAction('workspace_list_skills', {});
    assert.equal(skillList.success, true);
    assert.equal(skillList.data.total, 2);

    const skillUpd = await executeWorkspaceToolAction('workspace_update_skill', {
      skillId: customSkillId,
      enabled: false
    });
    assert.equal(skillUpd.success, true);
    assert.equal(skillUpd.data.skill.enabled, false);

    // Built-in skill deletion is rejected; custom skill deletion succeeds
    const delBuiltin = await executeWorkspaceToolAction('workspace_delete_skill', { skillId: 'skill-task-triage-refactor' });
    assert.equal(delBuiltin.success, false);
    const delCustom = await executeWorkspaceToolAction('workspace_delete_skill', { skillId: customSkillId });
    assert.equal(delCustom.success, true);

    const setGlobalRules = await executeWorkspaceToolAction('workspace_set_rules', {
      scope: 'global',
      addRules: ['Always run npm run build'],
      addSkillIds: ['skill-task-triage-refactor']
    });
    assert.equal(setGlobalRules.success, true);
    const setLaneRules = await executeWorkspaceToolAction('workspace_set_rules', {
      scope: 'lane',
      laneId: 'lane-todo',
      addRules: ['Keep tasks concise']
    });
    assert.equal(setLaneRules.success, true);
    const listRules = await executeWorkspaceToolAction('workspace_list_rules', {});
    assert.equal(listRules.success, true);
    assert.equal(listRules.data.global.rules.length, 1);
    assert.equal(listRules.data.lanes['lane-todo'].rules.length, 1);

    // 7. External MCP Inspection
    const mcpList = await executeWorkspaceToolAction('workspace_list_mcp_servers', {});
    assert.equal(mcpList.success, true);
    assert.equal(mcpList.data.totalServers, 4);
    const mcpReadServer = await executeWorkspaceToolAction('workspace_read_mcp_server', { serverId: 'mcp-linear' });
    assert.equal(mcpReadServer.success, true);
    const mcpReadTools = await executeWorkspaceToolAction('workspace_read_mcp_tools', { serverId: 'mcp-linear' });
    assert.equal(mcpReadTools.success, true);
    assert.equal(mcpReadTools.data.tools[0].name, 'linear_list_issues');
  } finally {
    harness.cleanup();
  }
});

test('buildPrompterTools exposes workspace + read-only fs/git + external MCP tools while excluding direct code mutators', () => {
  const harness = createStatefulMockBridge();
  try {
    const tools = buildPrompterTools(
      (WORKSPACE_MCP_SERVER ? [WORKSPACE_MCP_SERVER] : []).concat([
        {
          id: 'mcp-filesystem',
          name: 'Filesystem',
          description: 'FS',
          serverType: 'bundled_harness',
          category: 'filesystem',
          transport: 'Local Stdio',
          endpoint: 'stdio://fs',
          status: 'connected',
          iconName: 'Folder',
          tools: [
            { id: 'r', name: 'read_file', description: 'read', autoApprove: true },
            { id: 's', name: 'search_files', description: 'search', autoApprove: true },
            { id: 'w', name: 'write_file', description: 'write', autoApprove: false },
            { id: 'e', name: 'edit_file', description: 'edit', autoApprove: false },
            { id: 'd', name: 'create_directory', description: 'mkdir', autoApprove: false },
            { id: 'x', name: 'run_command', description: 'exec', autoApprove: false }
          ]
        },
        {
          id: 'mcp-git',
          name: 'Git',
          description: 'Git',
          serverType: 'bundled_harness',
          category: 'developer',
          transport: 'Local Stdio',
          endpoint: 'stdio://git',
          status: 'connected',
          iconName: 'Code',
          tools: [
            { id: 'gs', name: 'git_status', description: 'status', autoApprove: true },
            { id: 'gc', name: 'git_commit', description: 'commit', autoApprove: false }
          ]
        },
        {
          id: 'mcp-linear',
          name: 'Linear',
          description: 'Linear',
          serverType: 'remote_sse',
          category: 'productivity',
          transport: 'SSE',
          endpoint: 'https://linear.example/mcp',
          status: 'connected',
          iconName: 'Zap',
          tools: [{ id: 'lin', name: 'linear_list_issues', description: 'list', autoApprove: true }]
        }
      ])
    );

    const names = new Set(tools.map((t) => t.name));
    // All 40 workspace tools present
    for (const wt of WORKSPACE_MCP_TOOLS) {
      assert.ok(names.has(wt.name), `Missing workspace tool ${wt.name}`);
    }
    // Read-only inspection tools included
    assert.ok(names.has('read_file'));
    assert.ok(names.has('code_search'));
    assert.ok(names.has('search_files'));
    assert.ok(names.has('git_status'));
    // External server tool included
    assert.ok(names.has('linear_list_issues'));
    // Mutating file/shell tools excluded
    assert.ok(!names.has('write_file'));
    assert.ok(!names.has('edit_file'));
    assert.ok(!names.has('create_directory'));
    assert.ok(!names.has('run_command'));
    assert.ok(!names.has('git_commit'));
  } finally {
    harness.cleanup();
  }
});

/** Mock OpenAI /chat/completions helper returning canned assistant turns in sequence. */
function withMockedFetch(
  responder: (body: any, callIndex: number) => any,
  fn: () => Promise<void>
): Promise<void> {
  const originalFetch = globalThis.fetch;
  let callIndex = 0;
  globalThis.fetch = (async (_url: any, init?: any) => {
    const parsedBody = init?.body ? JSON.parse(init.body) : {};
    const payload = responder(parsedBody, callIndex++);
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  }) as typeof fetch;
  return fn().finally(() => {
    globalThis.fetch = originalFetch;
  });
}

function openAiToolTurn(calls: Array<{ id: string; name: string; args: Record<string, any> }>) {
  return {
    choices: [
      {
        message: {
          role: 'assistant',
          content: null,
          tool_calls: calls.map((c) => ({
            id: c.id,
            type: 'function',
            function: { name: c.name, arguments: JSON.stringify(c.args) }
          }))
        }
      }
    ],
    usage: { prompt_tokens: 100, completion_tokens: 40 }
  };
}

function openAiTextTurn(text: string) {
  return {
    choices: [{ message: { role: 'assistant', content: text } }],
    usage: { prompt_tokens: 120, completion_tokens: 30 }
  };
}

test('runGeneralistPrompter handles bulk creation, task rewrite, skill+rules, and chained lane→tasks→sequence run', async () => {
  const harness = createStatefulMockBridge();
  try {
    // 1. Bulk task creation
    let mutateCount = 0;
    const events1: PrompterActionEvent[] = [];
    await withMockedFetch(
      (_body, idx) =>
        idx === 0
          ? openAiToolTurn([
              {
                id: 'c1',
                name: 'workspace_create_tasks_bulk',
                args: {
                  tasks: [
                    { title: 'Design schema', subtasks: ['Define tables'] },
                    { title: 'Build API' },
                    { title: 'Create UI' },
                    { title: 'Write E2E tests' }
                  ]
                }
              }
            ])
          : openAiTextTurn('Created 4 billing tasks.'),
      async () => {
        const res = await runGeneralistPrompter({
          prompt: 'Create 4 tasks for billing',
          aiConfig: TEST_AI_CONFIG,
          mcpServers: [],
          onBeforeMutate: () => {
            mutateCount++;
          },
          onToolEvent: (ev) => events1.push(ev)
        });
        assert.equal(res.mutated, true);
        assert.equal(mutateCount, 1);
        assert.equal(res.text, 'Created 4 billing tasks.');
        assert.equal(harness.getTasks().length, 6);
        assert.ok(events1.some((e) => e.toolName === 'workspace_create_tasks_bulk' && e.status === 'done'));
      }
    );

    // 2. Rewrite selected task in place
    await withMockedFetch(
      (_body, idx) => {
        if (idx === 0) return openAiToolTurn([{ id: 'g1', name: 'workspace_get_task', args: { taskId: 'lane-todo_aaa111' } }]);
        if (idx === 1) {
          return openAiToolTurn([
            {
              id: 'u1',
              name: 'workspace_update_task',
              args: {
                taskId: 'lane-todo_aaa111',
                title: 'Fix OAuth redirect URI validation',
                subtasks: [{ text: 'Whitelist callback paths' }, { text: 'Verify PKCE state' }]
              }
            }
          ]);
        }
        return openAiTextTurn('Rewrote selected task.');
      },
      async () => {
        const res = await runGeneralistPrompter({
          prompt: 'Rewrite the selected task',
          aiConfig: TEST_AI_CONFIG,
          mcpServers: []
        });
        assert.equal(res.mutated, true);
        const rewritten = harness.getTasks().find((t) => t.id === 'lane-todo_aaa111');
        assert.equal(rewritten?.title, 'Fix OAuth redirect URI validation');
        assert.equal(rewritten?.subtasks.length, 2);
      }
    );

    // 3. Generate skill + attach to lane scope
    await withMockedFetch(
      (_body, idx) => {
        if (idx === 0) {
          return openAiToolTurn([
            {
              id: 's1',
              name: 'workspace_create_skill',
              args: {
                name: 'QA Reviewer',
                description: 'Review PRs and verify tests',
                instructions: 'Run tests and verify edge cases.',
                triggerKeywords: ['qa']
              }
            }
          ]);
        }
        if (idx === 1) {
          const skillId = harness.getSkills().find((s) => s.name === 'QA Reviewer')?.id;
          return openAiToolTurn([
            {
              id: 'r1',
              name: 'workspace_set_rules',
              args: { scope: 'lane', laneId: 'lane-todo', addSkillIds: [skillId] }
            }
          ]);
        }
        return openAiTextTurn('Created QA Reviewer skill and attached to Human Workspace.');
      },
      async () => {
        const res = await runGeneralistPrompter({
          prompt: 'Generate a QA Reviewer skill and attach it to Human Workspace',
          aiConfig: TEST_AI_CONFIG,
          mcpServers: []
        });
        assert.equal(res.mutated, true);
        assert.ok(harness.getSkills().some((s) => s.name === 'QA Reviewer'));
      }
    );

    // 4. Chained multi-round action: create lane -> bulk create tasks in new lane -> run in sequence
    await withMockedFetch(
      (_body, idx) => {
        if (idx === 0) {
          return openAiToolTurn([{ id: 'l1', name: 'workspace_create_swim_lane', args: { title: 'Release' } }]);
        }
        if (idx === 1) {
          return openAiToolTurn([
            {
              id: 'b1',
              name: 'workspace_create_tasks_bulk',
              args: {
                tasks: [
                  { title: 'Tag v1.0', swimLaneId: 'Release' },
                  { title: 'Publish notes', swimLaneId: 'Release' }
                ]
              }
            }
          ]);
        }
        if (idx === 2) {
          const releaseTasks = harness.getTasks().filter((t) => t.swimLaneId === 'lane-release');
          return openAiToolTurn([
            {
              id: 'run1',
              name: 'workspace_run_tasks_sequence',
              args: { taskIds: [releaseTasks[1].id, releaseTasks[0].id] }
            }
          ]);
        }
        return openAiTextTurn('Created Release list, added 2 tasks, and queued them in sequence.');
      },
      async () => {
        const res = await runGeneralistPrompter({
          prompt: 'Create a Release list, add 2 tasks, and run them in reverse order',
          aiConfig: TEST_AI_CONFIG,
          mcpServers: []
        });
        assert.equal(res.mutated, true);
        const releaseTasks = harness.getTasks().filter((t) => t.swimLaneId === 'lane-release');
        assert.equal(releaseTasks.length, 2);
        assert.deepEqual(harness.calls.sequences[0].taskIds, [releaseTasks[1].id, releaseTasks[0].id]);
      }
    );
  } finally {
    harness.cleanup();
  }
});

test('runGeneralistPrompter gates destructive actions (deny / allow / allow_all), injects history, guards missing provider, and respects AbortSignal', async () => {
  const harness = createStatefulMockBridge();
  try {
    // 1. Missing provider guard
    const noProvider = await runGeneralistPrompter({
      prompt: 'List tasks',
      aiConfig: { provider: 'none', apiKey: '', model: '' },
      mcpServers: []
    });
    assert.equal(noProvider.stopReason, 'error');
    assert.ok(noProvider.error?.includes('No AI provider'));

    // 2. Deny destructive delete
    const targetId = harness.getTasks()[0].id;
    let seenToolFeedback = '';
    await withMockedFetch(
      (body, idx) => {
        if (idx === 0) return openAiToolTurn([{ id: 'd1', name: 'workspace_delete_task', args: { taskId: targetId } }]);
        seenToolFeedback = body.messages[body.messages.length - 1].content;
        return openAiTextTurn('Kept the task as requested.');
      },
      async () => {
        const res = await runGeneralistPrompter({
          prompt: 'Delete task 1',
          aiConfig: TEST_AI_CONFIG,
          mcpServers: [],
          onConfirmTool: async () => 'deny'
        });
        assert.equal(seenToolFeedback, 'User declined this action.');
        assert.ok(res.actions.some((a) => a.status === 'denied'));
        assert.ok(harness.getTasks().some((t) => t.id === targetId));
      }
    );

    // 3. Allow_all approves multiple deletions with only one prompt
    let promptCount = 0;
    const t1 = harness.getTasks()[0].id;
    const t2 = harness.getTasks()[1].id;
    await withMockedFetch(
      (_body, idx) =>
        idx === 0
          ? openAiToolTurn([
              { id: 'da1', name: 'workspace_delete_task', args: { taskId: t1 } },
              { id: 'da2', name: 'workspace_delete_task', args: { taskId: t2 } }
            ])
          : openAiTextTurn('Deleted both tasks.'),
      async () => {
        const res = await runGeneralistPrompter({
          prompt: 'Delete both tasks',
          aiConfig: TEST_AI_CONFIG,
          mcpServers: [],
          onConfirmTool: async () => {
            promptCount++;
            return 'allow_all';
          }
        });
        assert.equal(promptCount, 1);
        assert.equal(harness.getTasks().length, 0);
        assert.equal(res.actions.filter((a) => a.status === 'done').length, 2);
      }
    );

    // 4. Multi-turn history + live snapshot injection + AbortSignal
    const priorTurns: PrompterTurn[] = [
      { id: 't0', userPrompt: 'Create Alpha', actions: [], reply: 'Done.', mutated: true }
    ];
    let capturedBody: any = null;
    await withMockedFetch(
      (body) => {
        capturedBody = body;
        return openAiTextTurn('Followed up. STATUS: DONE');
      },
      async () => {
        const res = await runGeneralistPrompter({
          prompt: 'What next?',
          history: priorTurns,
          aiConfig: TEST_AI_CONFIG,
          mcpServers: []
        });
        // Trailing STATUS: DONE stripped cleanly
        assert.equal(res.text, 'Followed up.');
        const systemMsg = capturedBody.messages.find((m: any) => m.role === 'system')?.content || '';
        const userMsg = capturedBody.messages.find((m: any) => m.role === 'user')?.content || '';
        assert.ok(systemMsg.includes('LIVE WORKSPACE SNAPSHOT:'));
        assert.ok(systemMsg.includes('Alpha App'));
        assert.ok(userMsg.includes('Create Alpha'));
      }
    );

    // 5. AbortSignal cancellation
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(
      () =>
        runGeneralistPrompter({
          prompt: 'List tasks',
          aiConfig: TEST_AI_CONFIG,
          mcpServers: [],
          signal: controller.signal
        }),
      (err: any) => err?.name === 'AbortError'
    );

  } finally {
    harness.cleanup();
  }
});

test('buildWorkspaceSnapshot and runGeneralistPrompter respect includeSelectedTask toggle', async () => {
  const harness = createStatefulMockBridge();
  try {
    const snapWithSelected = buildWorkspaceSnapshot();
    assert.ok(snapWithSelected.includes('Active project: "Alpha App"'));
    assert.ok(snapWithSelected.includes('Selected task:'));

    const snapWithoutSelected = buildWorkspaceSnapshot({ includeSelectedTask: false });
    assert.ok(snapWithoutSelected.includes('Active project: "Alpha App"'));
    assert.ok(!snapWithoutSelected.includes('Selected task:'));

    let systemWithSelected = '';
    await withMockedFetch(
      (body) => {
        systemWithSelected = body.messages.find((m: any) => m.role === 'system')?.content || '';
        return openAiTextTurn('Done.');
      },
      async () => {
        await runGeneralistPrompter({
          prompt: 'Default includes selected task',
          aiConfig: TEST_AI_CONFIG,
          mcpServers: []
        });
        assert.ok(systemWithSelected.includes('Selected task:'));
      }
    );

    let systemWithoutSelected = '';
    await withMockedFetch(
      (body) => {
        systemWithoutSelected = body.messages.find((m: any) => m.role === 'system')?.content || '';
        return openAiTextTurn('Done.');
      },
      async () => {
        await runGeneralistPrompter({
          prompt: 'Unrelated request',
          includeSelectedTask: false,
          aiConfig: TEST_AI_CONFIG,
          mcpServers: []
        });
        assert.ok(!systemWithoutSelected.includes('Selected task:'));
      }
    );
  } finally {
    harness.cleanup();
  }
});

test('runGeneralistPrompter injects selectedItems (expanding headings/lanes to all tasks), attachedSkills, text attachments, and multimodal image blocks', async () => {
  const harness = createStatefulMockBridge();
  try {
    const snap = buildWorkspaceSnapshot({
      includeSelectedTask: false,
      selectedItems: [
        { id: 'task:lane-todo_aaa111', kind: 'task', label: 'Fix login redirect', taskId: 'lane-todo_aaa111' },
        { id: 'heading:Auth', kind: 'heading', label: 'Auth', heading: 'Auth', laneId: 'lane-todo' },
        { id: 'lane:lane-backlog', kind: 'lane', label: 'Backlog', laneId: 'lane-backlog' }
      ]
    });
    assert.ok(!snap.includes('Selected task:'));
    assert.ok(snap.includes('User-selected items in command panel (3):'));
    assert.ok(snap.includes('#1 [id=lane-todo_aaa111] [todo] "Fix login redirect"'));
    assert.ok(snap.includes('subtasks: [ ] Inspect callback URL; [x] Add regression test'));
    assert.ok(snap.includes('[heading] "Auth" (lane=lane-todo) — 1 task(s):'));
    assert.ok(snap.includes('[list/swimlane] "Backlog" (lane=lane-backlog) — 1 task(s):'));
    assert.ok(snap.includes('#2 [id=lane-backlog_bbb222] [done] "Polish dark theme"'));

    let capturedBody: any = null;
    await withMockedFetch(
      (body) => {
        capturedBody = body;
        return openAiTextTurn('Processed attachments and skill.');
      },
      async () => {
        const res = await runGeneralistPrompter({
          prompt: 'Inspect screenshot and notes',
          includeSelectedTask: false,
          selectedItems: [
            { id: 'lane:lane-backlog', kind: 'lane', label: 'Backlog', laneId: 'lane-backlog' }
          ],
          attachedSkills: [
            {
              id: 'skill-custom-qa',
              name: 'UI Audit',
              description: 'Audit visual contrast and spacing.',
              rules: 'Always verify dark mode.',
              instructions: '1. Inspect screenshot\n2. List fixes',
              triggerKeywords: ['audit'],
              enabled: true
            }
          ],
          attachments: [
            {
              id: 'att-txt',
              name: 'notes.md',
              mimeType: 'text/markdown',
              size: 24,
              kind: 'text',
              textContent: '# Checklist\n- Verify button'
            },
            {
              id: 'att-img',
              name: 'screen.png',
              mimeType: 'image/png',
              size: 68,
              kind: 'image',
              dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
            }
          ],
          aiConfig: TEST_AI_CONFIG,
          mcpServers: []
        });

        assert.equal(res.text, 'Processed attachments and skill.');
        const systemMsg = capturedBody.messages.find((m: any) => m.role === 'system')?.content || '';
        assert.ok(!systemMsg.includes('Selected task:'));
        assert.ok(systemMsg.includes('User-selected items in command panel (1):'));
        assert.ok(systemMsg.includes('[list/swimlane] "Backlog" (lane=lane-backlog) — 1 task(s):'));
        assert.ok(systemMsg.includes('[id=lane-backlog_bbb222] [done] "Polish dark theme"'));
        assert.ok(systemMsg.includes('ATTACHED SKILLS (follow these explicitly for this request):'));
        assert.ok(systemMsg.includes('UI Audit'));
        assert.ok(systemMsg.includes('Always verify dark mode.'));

        const userMsg = capturedBody.messages.find((m: any) => m.role === 'user');
        assert.ok(Array.isArray(userMsg.content), 'Expected multimodal content array for user message');
        assert.equal(userMsg.content[0].type, 'text');
        assert.ok(userMsg.content[0].text.includes('<attached_file name="notes.md"'));
        assert.ok(userMsg.content[0].text.includes('- Verify button'));
        assert.equal(userMsg.content[1].type, 'image_url');
        assert.ok(userMsg.content[1].image_url.url.startsWith('data:image/png;base64,iVBOR'));
      }
    );
  } finally {
    harness.cleanup();
  }
});
