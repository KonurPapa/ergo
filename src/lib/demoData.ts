import { type ProjectData, type MCPServer } from '../types';
import { GITHUB_MCP_TOOLS } from './githubMcpTools';

export function createSlug(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'new-project';
}

export function createNewProjectData(
  name: string,
  customFolder?: string,
  description?: string,
  initialTodoMarkdown?: string
): ProjectData {
  const slug = createSlug(customFolder || name);
  const id = `project-${Date.now()}`;
  const folderPath = `projects/${slug}`;
  const todoFilePath = `${folderPath}/TODO.md`;

  const defaultTodoMarkdown = `<!-- Project: ${name} | Folder: ${folderPath} -->

## ${name} Tasks

1. Initial Task Setup
    - Define project scope and task list
    - Verify AI task execution and vector memory context`;

  const todoMd = initialTodoMarkdown || defaultTodoMarkdown;

  return {
    id,
    name,
    description: description || `Project folder and markdown storage for ${name}.`,
    folderPath,
    todoFilePath,
    todoMarkdown: todoMd,
    connectedMcps: ['mcp-filesystem', 'mcp-fetch', 'mcp-git'],
    swimLanes: [
      {
        id: `lane-${slug || 'default'}`,
        title: 'Human Workspace',
        filePath: todoFilePath,
        markdown: todoMd
      }
    ],
    runningJobsDoc: {
      version: 1,
      projectId: id,
      updatedAt: new Date().toISOString(),
      tasks: [],
      runningJobs: [],
      queuedTaskIds: [],
      taskExecutionSteps: {}
    }
  };
}

export const INITIAL_PROJECTS: ProjectData[] = [
  {
    id: 'default-workspace',
    name: 'Default Workspace',
    description: 'Main project folder storing workspace markdown and vector memory',
    folderPath: 'projects/default-workspace',
    todoFilePath: 'projects/default-workspace/TODO.md',
    connectedMcps: ['mcp-filesystem', 'mcp-fetch', 'mcp-git'],
    todoMarkdown: `<!-- Project: Default Workspace | Folder: projects/default-workspace -->

## Core Tasks

1. Initial Task Setup
    - Define project scope and task list
    - Verify AI task execution and vector memory context`,
    swimLanes: [
      {
        id: 'lane-default',
        title: 'Human Workspace',
        filePath: 'projects/default-workspace/TODO.md',
        markdown: `<!-- Project: Default Workspace | Folder: projects/default-workspace -->
<!-- Linked Context: Local Vector Storage (ergo-vector-memory) -->

## Core Tasks

1. Initial Task Setup
    - Define project scope and task list
    - Verify zero-token context retrieval with vector memory`
      }
    ],
    runningJobsDoc: {
      version: 1,
      projectId: 'default-workspace',
      updatedAt: new Date().toISOString(),
      tasks: [],
      runningJobs: [],
      queuedTaskIds: [],
      taskExecutionSteps: {}
    }
  }
];

export const DEMO_PROJECTS = INITIAL_PROJECTS;

/** Bundled MCP servers that were removed from Ergo (the Laya decision engine); dropped from saved server lists. */
export const RETIRED_MCP_SERVER_IDS: ReadonlySet<string> = new Set(['mcp-laya']);

/**
 * A saved MCP server list (config/mcp-servers.json) without retired servers, so existing users lose
 * them cleanly instead of keeping them as "custom" servers. Anything that isn't an array is returned unchanged.
 */
export function removeRetiredMcpServers<T>(saved: T): T {
  if (!Array.isArray(saved)) return saved;
  return saved.filter((s) => !(s && typeof s === 'object' && RETIRED_MCP_SERVER_IDS.has(String((s as { id?: unknown }).id)))) as T;
}

export const INITIAL_MCP_SERVERS: MCPServer[] = [
  {
    id: 'mcp-filesystem',
    name: 'Filesystem MCP',
    description: 'Official MCP Filesystem server (server-filesystem) providing safe, root-sandboxed file reading, writing, directory navigation, and file search.',
    iconName: 'Folder',
    category: 'developer',
    status: 'connected',
    transport: 'Local Stdio',
    endpoint: 'stdio://ergo-mcp-filesystem',
    serverType: 'bundled_harness',
    lastSyncedAt: new Date().toISOString(),
    tools: [
      { id: 'fs_read_file', name: 'read_file', description: 'Read a file within allowed directory roots; supports offset/limit line paging for large files', autoApprove: true, serverId: 'mcp-filesystem' },
      { id: 'fs_write_file', name: 'write_file', description: 'Create or overwrite a file on disk within allowed roots', autoApprove: false, serverId: 'mcp-filesystem' },
      { id: 'fs_edit_file', name: 'edit_file', description: 'Replace an exact text span in an existing file (diff-style edit; cheaper than rewriting the whole file)', autoApprove: false, serverId: 'mcp-filesystem' },
      { id: 'fs_list_directory', name: 'list_directory', description: 'List files and subdirectories inside an allowed path', autoApprove: true, serverId: 'mcp-filesystem' },
      { id: 'fs_create_directory', name: 'create_directory', description: 'Create a new directory recursively', autoApprove: true, serverId: 'mcp-filesystem' },
      { id: 'fs_code_search', name: 'code_search', description: 'Semantic + keyword search over the indexed project code (use first to locate code)', autoApprove: true, serverId: 'mcp-filesystem' },
      { id: 'fs_search_files', name: 'search_files', description: 'Search files by filename substring and/or grep file contents with a regex (contentPattern)', autoApprove: true, serverId: 'mcp-filesystem' },
      { id: 'fs_get_file_info', name: 'get_file_info', description: 'Retrieve file metadata (size, modified date, permissions)', autoApprove: true, serverId: 'mcp-filesystem' },
      { id: 'fs_read_document', name: 'read_document', description: 'Extract readable text from .pdf, .docx, .xlsx, .csv documents inside allowed roots', autoApprove: true, serverId: 'mcp-filesystem' },
      { id: 'fs_read_spreadsheet', name: 'read_spreadsheet', description: 'Parse .xlsx, .xls, .csv, .tsv sheets into structured columns and rows', autoApprove: true, serverId: 'mcp-filesystem' },
      { id: 'fs_run_command', name: 'run_command', description: 'Run a shell command (tests, lint, build, scripts) inside an allowed folder; returns exit code, stdout and stderr', autoApprove: false, serverId: 'mcp-filesystem' }
    ]
  },
  {
    id: 'mcp-fetch',
    name: 'Web Fetcher MCP',
    description: 'Official MCP Fetch server (server-fetch) that retrieves web pages, APIs, and online docs, automatically converting HTML to clean markdown.',
    iconName: 'Cloud',
    category: 'productivity',
    status: 'connected',
    transport: 'Local Stdio',
    endpoint: 'stdio://ergo-mcp-fetch',
    serverType: 'bundled_harness',
    lastSyncedAt: new Date().toISOString(),
    tools: [
      { id: 'fetch_markdown', name: 'fetch_markdown', description: 'Fetch a web page or API and convert content to clean markdown for the AI', autoApprove: true, serverId: 'mcp-fetch' },
      { id: 'fetch_url', name: 'fetch_url', description: 'Fetch raw HTTP response content and headers from a target URL', autoApprove: true, serverId: 'mcp-fetch' }
    ]
  },
  {
    id: 'mcp-git',
    name: 'Git Operations MCP',
    description: 'Reference MCP Git server (mcp-server-git) for inspecting repository status, file diffs, commits, branches, and logs.',
    iconName: 'Code',
    category: 'developer',
    status: 'connected',
    transport: 'Local Stdio',
    endpoint: 'stdio://ergo-mcp-git',
    serverType: 'bundled_harness',
    lastSyncedAt: new Date().toISOString(),
    tools: [
      { id: 'git_status', name: 'git_status', description: 'Show working tree status and modified files', autoApprove: true, serverId: 'mcp-git' },
      { id: 'git_diff', name: 'git_diff', description: 'Show changes between commits or working tree', autoApprove: true, serverId: 'mcp-git' },
      { id: 'git_log', name: 'git_log', description: 'Show commit history logs and author metadata', autoApprove: true, serverId: 'mcp-git' },
      { id: 'git_commit', name: 'git_commit', description: 'Record changes to the repository with a commit message', autoApprove: false, serverId: 'mcp-git' }
    ]
  },
  {
    id: 'mcp-github',
    name: 'GitHub',
    description: 'Access repositories, pull requests, issue tracking, code commits, branch inspection, and CI workflows via the official Model Context Protocol server.',
    iconName: 'Github',
    iconUrl: '/icons/github.svg',
    category: 'developer',
    status: 'disconnected',
    transport: 'Local Stdio',
    endpoint: 'stdio://@modelcontextprotocol/server-github',
    serverType: 'external_oauth',
    tools: GITHUB_MCP_TOOLS
  },
  {
    id: 'mcp-gcal',
    name: 'Google Calendar',
    description: 'Schedule meetings, check team availability, manage timeline events, and synchronize milestones.',
    iconName: 'Calendar',
    iconUrl: '/icons/googlecalendar.svg',
    category: 'productivity',
    status: 'disconnected',
    transport: 'OAuth 2.1',
    endpoint: '',
    serverType: 'external_oauth',
    tools: [
      { id: 'gcal_list_events', name: 'list_calendar_events', description: 'Query upcoming calendar schedule and availability', autoApprove: true, serverId: 'mcp-gcal' },
      { id: 'gcal_create_event', name: 'schedule_meeting_event', description: 'Create calendar event with attendees and conference link', autoApprove: false, serverId: 'mcp-gcal' },
      { id: 'gcal_update_event', name: 'reschedule_event', description: 'Modify meeting timing, attendees, or details', autoApprove: false, serverId: 'mcp-gcal' }
    ]
  },
  {
    id: 'mcp-salesforce',
    name: 'Salesforce',
    description: 'Sync CRM records, query leads and opportunities, update pipeline stages, and trigger workflow automations.',
    iconName: 'Cloud',
    iconUrl: '/icons/salesforce.svg',
    category: 'productivity',
    status: 'disconnected',
    transport: 'OAuth 2.1',
    endpoint: '',
    serverType: 'external_oauth',
    tools: [
      { id: 'sf_query_records', name: 'query_salesforce_records', description: 'Run SOQL queries to search accounts, leads, and opportunities', autoApprove: true, serverId: 'mcp-salesforce' },
      { id: 'sf_update_opportunity', name: 'update_opportunity_stage', description: 'Update pipeline stage, deal size, or close dates', autoApprove: false, serverId: 'mcp-salesforce' },
      { id: 'sf_create_lead', name: 'create_crm_lead', description: 'Create and assign new sales leads in CRM', autoApprove: false, serverId: 'mcp-salesforce' }
    ]
  },
  {
    id: 'mcp-slack',
    name: 'Slack',
    description: 'Send channel broadcasts, draft messages, trigger workflows, and post automated status digests.',
    iconName: 'MessageSquare',
    iconUrl: '/icons/slack.svg',
    category: 'productivity',
    status: 'disconnected',
    transport: 'Local Stdio',
    endpoint: 'stdio://@modelcontextprotocol/server-slack',
    serverType: 'external_oauth',
    tools: [
      { id: 'slack_send_msg', name: 'send_channel_message', description: 'Send message or announcement to a Slack channel', autoApprove: false, serverId: 'mcp-slack' },
      { id: 'slack_draft', name: 'render_message_composer', description: 'Render interactive message composer widget', autoApprove: true, serverId: 'mcp-slack' },
      { id: 'slack_list_channels', name: 'list_slack_channels', description: 'List public and private Slack channels for notifications', autoApprove: true, serverId: 'mcp-slack' }
    ]
  },
  {
    id: 'mcp-notion',
    name: 'Notion',
    description: 'Search databases, create workspace pages, sync documentation briefs, and update roadmap tasks.',
    iconName: 'BookOpen',
    iconUrl: '/icons/notion.svg',
    category: 'productivity',
    status: 'disconnected',
    transport: 'OAuth 2.1',
    endpoint: '',
    serverType: 'external_oauth',
    tools: [
      { id: 'notion_query_database', name: 'query_database_entries', description: 'Query and filter Notion workspace database records', autoApprove: true, serverId: 'mcp-notion' },
      { id: 'notion_create_page', name: 'create_notion_page', description: 'Create rich documentation pages and database entries', autoApprove: false, serverId: 'mcp-notion' },
      { id: 'notion_append_block', name: 'append_page_content', description: 'Append markdown blocks and task checklists to Notion pages', autoApprove: false, serverId: 'mcp-notion' }
    ]
  },
  {
    id: 'mcp-zapier',
    name: 'Zapier',
    description: 'Trigger automated multi-app Zaps, trigger webhooks, and orchestrate third-party SaaS integrations.',
    iconName: 'Zap',
    iconUrl: '/icons/zapier.svg',
    category: 'productivity',
    status: 'disconnected',
    transport: 'OAuth 2.1',
    endpoint: 'https://mcp.zapier.com/actions/v1',
    serverType: 'external_oauth',
    tools: [
      { id: 'zapier_list_actions', name: 'list_available_zaps', description: 'List connected Zapier AI action triggers and recipes', autoApprove: true, serverId: 'mcp-zapier' },
      { id: 'zapier_run_action', name: 'execute_zap_action', description: 'Trigger automated Zap with custom payload fields', autoApprove: false, serverId: 'mcp-zapier' }
    ]
  },
  {
    id: 'mcp-linear',
    name: 'Linear',
    description: 'List issues, inspect issue details, create tickets, and transition workflow states in Linear.',
    iconName: 'Kanban',
    category: 'productivity',
    status: 'disconnected',
    transport: 'OAuth 2.0 / API Key',
    endpoint: 'https://api.linear.app/graphql',
    serverType: 'external_oauth',
    tools: [
      { id: 'linear_list_issues', name: 'list_issues', description: 'List recent Linear issues with optional state or team filter', autoApprove: true, serverId: 'mcp-linear' },
      { id: 'linear_get_issue', name: 'get_issue', description: 'Get full Linear issue details and comments by ID or identifier', autoApprove: true, serverId: 'mcp-linear' },
      { id: 'linear_create_issue', name: 'create_issue', description: 'Create a new Linear issue (teamId, title, description)', autoApprove: false, serverId: 'mcp-linear' },
      { id: 'linear_update_state', name: 'update_issue_state', description: 'Update the workflow stateId of an existing Linear issue', autoApprove: false, serverId: 'mcp-linear' }
    ]
  },
  {
    id: 'mcp-jira',
    name: 'Jira Cloud',
    description: 'Search Jira issues with JQL, inspect tickets, create issues, and post comments.',
    iconName: 'Briefcase',
    category: 'productivity',
    status: 'disconnected',
    transport: 'REST API / OAuth',
    endpoint: '',
    serverType: 'external_oauth',
    tools: [
      { id: 'jira_search_issues', name: 'search_issues', description: 'Search Jira issues using a JQL query string', autoApprove: true, serverId: 'mcp-jira' },
      { id: 'jira_get_issue', name: 'get_issue', description: 'Fetch a Jira issue by key (e.g. ENG-123)', autoApprove: true, serverId: 'mcp-jira' },
      { id: 'jira_create_issue', name: 'create_issue', description: 'Create a Jira issue in a project (projectKey, summary, description)', autoApprove: false, serverId: 'mcp-jira' },
      { id: 'jira_add_comment', name: 'add_comment', description: 'Add a plain-text comment to a Jira issue', autoApprove: false, serverId: 'mcp-jira' }
    ]
  },
  {
    id: 'mcp-figma',
    name: 'Figma',
    description: 'Inspect Figma files, nodes, design comments, and rendered asset exports.',
    iconName: 'Layers',
    category: 'productivity',
    status: 'disconnected',
    transport: 'REST API / OAuth 2.0',
    endpoint: 'https://api.figma.com/v1',
    serverType: 'external_oauth',
    tools: [
      { id: 'figma_get_file', name: 'get_file', description: 'Fetch Figma file structure and metadata by fileKey', autoApprove: true, serverId: 'mcp-figma' },
      { id: 'figma_get_file_nodes', name: 'get_file_nodes', description: 'Fetch specific Figma node trees by fileKey and ids', autoApprove: true, serverId: 'mcp-figma' },
      { id: 'figma_get_comments', name: 'get_comments', description: 'List design review comments on a Figma file', autoApprove: true, serverId: 'mcp-figma' },
      { id: 'figma_get_images', name: 'get_images', description: 'Render SVG/PNG export URLs for specified Figma node ids', autoApprove: true, serverId: 'mcp-figma' }
    ]
  },
  {
    id: 'mcp-gsheets',
    name: 'Google Sheets',
    description: 'Inspect spreadsheet metadata, read ranges, and append rows via Google Sheets API.',
    iconName: 'Table2',
    category: 'productivity',
    status: 'disconnected',
    transport: 'PKCE OAuth 2.0',
    endpoint: 'https://sheets.googleapis.com/v4',
    serverType: 'external_oauth',
    tools: [
      { id: 'gsheets_get_spreadsheet', name: 'get_spreadsheet', description: 'Get sheet titles and properties for a spreadsheetId', autoApprove: true, serverId: 'mcp-gsheets' },
      { id: 'gsheets_read_range', name: 'read_range', description: 'Read cell values from a spreadsheet range (e.g. Sheet1!A1:D50)', autoApprove: true, serverId: 'mcp-gsheets' },
      { id: 'gsheets_append_rows', name: 'append_rows', description: 'Append 2D values array to a Google Sheet range', autoApprove: false, serverId: 'mcp-gsheets' }
    ]
  }
];

