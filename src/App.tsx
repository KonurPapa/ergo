import { parseSavedJson } from './lib/legacyVerifier';
import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  type ProjectData,
  type TaskItem,
  type AgentContextItem,
  type MCPServer,
  type AIProviderConfig,
  type UserApiKey,
  type FolderMetadata,
  type CliAgentConfig,
  type CliAgentSetup,
  type ExecutionStep,
  type McpToolPermissionPrompt,
  type HumanInputPrompt,
  type OllamaFallbackChoice,
  type OllamaFallbackPrompt,
  type SwimLaneDoc,
  type AgentPipelineOptions,
  type PermissionDecision,
  type TaskStatus,
  type McpSecretEntry,
  type RunningJobInfo,
  type RunningJobsDoc,
  type OverviewDocument,
  type PermissionLevel,
  type AssembledBaselineContext,
  type TaskRating,
  type ModelDataSettings,
  type TokenUsage
} from './types';

import {
  createDefaultRunningJobsDoc,
  parseRunningJobsDoc,
  serializeRunningJobsDoc
} from './lib/runningJobsStorage';

import { INITIAL_PROJECTS, createNewProjectData, INITIAL_MCP_SERVERS } from './lib/demoData';
import { GITHUB_MCP_TOOLS } from './lib/githubMcpTools';
import {
  serializeTodoMarkdown,
  serializeTodoMarkdownPreserving,
  withHeaderComments,
  parseSwimLaneMarkdown,
  cleanAndUnescapeMarkdown
} from './lib/parser';
import { readFilesFromDisk, writeFilesToDisk, createProjectOnDisk } from './lib/fileSystem';
import { storageManager } from './lib/storageManager';
import {
  preWarmEmbeddings,
  archiveTaskToVectorMemory,
  removeChunksByTaskId,
  removeChunksById,
  getChunksByNamespace,
  clearProjectMemory,
  clearAllMemory,
  type MemoryChunk
} from './lib/memory';
import { useAutosave } from './hooks/useAutosave';
import { SUPPORTED_AI_PROVIDERS } from './lib/aiProviders';
import { getEffectiveCliAgent } from './lib/cliAgents';
import { isOverviewReusable, overviewDocumentFor, stampOverview } from './lib/overviewUtils';
import { FILE_MUTATING_TOOL_NAMES } from './lib/agentPipeline/toolSchemas';
import { reevaluatePendingPermission } from './lib/agentPipeline/toolExecutor';
import { isAirGapMode, registerAirGapBridgeSync } from './lib/airGap';
import { smallModelCallConfig } from './lib/autocompleteService';
import { useCliAgentRuns, makeCliRunId, isWorkingAgentSession, type CliLaunchConfig, type CliAgentRunsApi } from './hooks/useCliAgentRuns';
import { Navbar } from './components/Navbar';
import { TaskPane } from './components/TaskPane';
import { BriefPane } from './components/BriefPane';
import { RawMarkdownModal } from './components/RawMarkdownModal';
import { CreateProjectModal } from './components/CreateProjectModal';
import { BridgeUpdateBanner } from './components/BridgeUpdateBanner';
import { loadMcpServers, markMcpServerToggled, saveMcpServers } from './lib/mcpConfigStore';
import { getPref, loadPrefs, removeProjectPrefs, subscribePrefs } from './lib/userPrefs';
import { workspaceGitSync } from './lib/ideLinks';
import { withDisplayNames } from './lib/projectNames';
import { ensureAnchors, taskIdFor } from './lib/taskAnchors';
import { ExportProjectModal } from './components/ExportProjectModal';
import { applyReviewMode } from './lib/reviewMode';
import { FolderPickerModal } from './components/FolderPickerModal';
import { OnboardingScreen } from './components/OnboardingScreen';
import { ToastContainer, type ToastMessage } from './components/Toast';
import { executeTaskWithAi, syncTaskOverviewWithAi } from './lib/ai';
import { continueTaskWithAi } from './lib/agentPipeline/continuation';
import { nextCycleNumber, withCycleEnded, withCycleStarted } from './lib/taskThread';
import { SteeringQueue } from './lib/agentPipeline/steeringQueue';
import { recordSteeringMessage } from './lib/agentPipeline/steeringLog';
import { pipelineRunKey, recallPipelineRun } from './lib/agentPipeline/runRegistry';
import type { TaskMessageOptions, TaskMessageResult } from './lib/taskMessages';
import { setRootsProject, startMcpRoutineUpdateChecker } from './lib/mcpClient';
import { DEFAULT_AGENT_PIPELINE_OPTIONS, mergeAgentPipelineOptions } from './lib/agentPipeline/contracts';
import { formatOverviewDocToMarkdown, validateRelatedTaskIds } from './lib/agentPipeline/summary';
import { buildRelatedTasksRequest, describeRelatedSearch, findRelatedTasksSoft } from './lib/agentPipeline/context';
import {
  formatRelatedCandidatesForPrompt,
  formatRelatedSourcesLine,
  formatSelectedRelatedContext,
  relatedSelectionPool,
  resolveSavedRelatedIds,
  savedRelatedSelection,
  strictRelatedFallback,
} from './lib/memory/relatedTasks';
import { formatPriorKnowledge, prefetchPromptMemory, taskMemoryQuery } from './lib/memory/promptMemory';
import type { RelatedTasksResponse } from './lib/memory/types';
import { useWorkspaceMemorySync } from './hooks/useWorkspaceMemorySync';
import { routeModelsForRun, tinyCloudModelLabelFor, tinyCloudCallConfig, describeRouting, cliModelForPin, EFFORT_LABELS, type RoutingResult } from './lib/agentPipeline/modelRouter';
import { rateTask } from './lib/agentPipeline/taskRating';
import { recordRunCalibration, startSteeringCalibration } from './lib/agentPipeline/calibrationStore';
import { describeProjectRules, formatProjectRules, startInsightCapture, undoInsightChanges, type InsightChange } from './lib/memory/insights';
import { rerunEscalation, workEscalation, describeRerunEscalation } from './lib/agentPipeline/escalation';
import { isSubscriptionTarget, resolveCliBinary } from './lib/agentPipeline/contracts';
import { extractTaskTokenSummary, type TaskBilling } from './components/BvTokenCounterCard';
import { getModelCatalog, setArtificialAnalysisKey } from './lib/modelCatalog/catalog';
import { decideRunShape, describeRunShape, type RunShapeDecision } from './lib/localModel/decisions';
import { setLocalModelMode, type LocalModelMode } from './lib/localModel/preference';
import { getLocalModelStatus } from './lib/localModel/client';
import {
  type ScheduledJob,
  getScheduledJobs,
  saveScheduledJobs,
  addScheduledJob,
  cancelScheduledJob,
  markJobCompleted,
  syncSchedulesFromBridge,
  upsertScheduledJobRemote,
  cancelScheduledJobRemote,
  ackScheduledJobRemote,
  computeNextRunLocally
} from './lib/taskScheduler';
import { registerWorkspaceActionBridge } from './lib/workspaceMcp';
import { addCustomSkill, deleteSkill, getWorkspaceSkills, loadWorkspaceSkills, updateSkill } from './lib/skillsManager';
import type { ImportedLane } from './lib/markdownImport';
import { getGlobalScope, getLaneScope, loadScopedRules, renameLaneScope, saveGlobalScope, saveLaneScope, setScopedLanes, withScopedRules } from './lib/scopedRules';
import { DEFAULT_PROJECT_VIEW, defaultLaneTitles, laneFileForTitle, laneFileName, loadProjectView, orderLanes, sameLaneOrder, saveProjectView, type ProjectViewSettings, type NewProjectView } from './lib/projectView';
import { moveTaskAcrossLanes } from './lib/laneTaskOps';
import { describeTaskReferences, formatReferenceNoteForBrief, projectWorkingFolder, resolveTaskReferences } from './lib/taskReferences';
import { bridgeClient, type BridgeStatus } from './lib/bridgeClient';
import { Circle, CircleCheck, CornerDownRight, Download, FileCode, FileText, FolderGit2, FolderMinus, Heading2, Layers, LayoutList, Moon, PanelRight, Play, Plus, RefreshCw, Save, Settings, Sparkles, Sun, Undo2 } from 'lucide-react';
import { StatusBar } from './components/StatusBar';
import { CommandPalette, type PaletteItem, type UnifiedPaletteMode } from './components/CommandPalette';
import type { BatchRunMode } from './components/BatchRunModal';
import { AskDialogHost, askConfirm } from './components/ui/askDialogs';
import { RunTaskDialog, type RunDialogRequest, type RunLane, type RunStartOverrides } from './components/RunTaskDialog';
import { SETTINGS_PAGES, type SettingsPage } from './lib/settingsPages';
import { SettingsScreen } from './components/SettingsScreen';
import { ShortcutsDialog } from './components/ShortcutsDialog';
import { MOD, SHIFT, matches } from './lib/shortcuts';
import { ArchiveConfirmModal, type ArchiveConfirmRequest, type ArchiveScope } from './components/ArchiveConfirmModal';
import { type ArchiveRestorePlan } from './components/ArchivedTasksModal';

/** The token total a task's steps carry (what its token card shows), or undefined when they have none. */
function stepsTokenTotal(steps: ExecutionStep[] | undefined): TokenUsage | undefined {
  if (!steps || steps.length === 0) return undefined;
  const summary = extractTaskTokenSummary(undefined, undefined, steps);
  return summary.hasUsage ? summary.totalUsage : undefined;
}

/**
 * A run's returned task (built from the task as it was at launch), keeping the subtasks its agents checked off on the
 * board while it ran (workspace_update_subtask): a stopped or failed run must not uncheck them again.
 */
function keepCheckedSubtasks(returned: TaskItem, latest: TaskItem | undefined): TaskItem {
  const checked = new Set((latest?.subtasks || []).filter((s) => s.isDone).map((s) => s.text.trim().toLowerCase()));
  if (checked.size === 0) return returned;
  let changed = false;
  const subtasks = returned.subtasks.map((s) => {
    if (s.isDone || !checked.has(s.text.trim().toLowerCase())) return s;
    changed = true;
    return { ...s, isDone: true };
  });
  return changed ? { ...returned, subtasks } : returned;
}

/** One-line description of what a pipeline permission prompt is asking for: the command, the path, or the summary. */
function describePermissionRequest(prompt: McpToolPermissionPrompt): string {
  const args = prompt.args || {};
  let text = '';
  if (typeof args.command === 'string' && args.command.trim()) {
    text = `$ ${args.command.trim()}${typeof args.cwd === 'string' && args.cwd ? `  (in ${args.cwd})` : ''}`;
  } else if (typeof args.path === 'string' && args.path.trim()) {
    text = prompt.summary && prompt.summary.includes(args.path) ? prompt.summary : `${prompt.toolName}: ${args.path}`;
  } else {
    text = prompt.summary || `${prompt.serverName} / ${prompt.toolName}()`;
  }
  text = text.replace(/\s*\n\s*/g, ' ⏎ ').trim();
  return text.length > 280 ? `${text.slice(0, 279)}…` : text;
}

export /** Stable empty lane list (a fresh [] each render would look like a workspace change). */
  const EMPTY_SWIM_LANES: SwimLaneDoc[] = [];

/** handleExecuteTask's options: a follow-up continues the last run; startOver relaunches; runNotes are one-time notes. */
type ExecuteTaskOpts = { followUp?: string; startOver?: boolean; runNotes?: string; maxTaskCostUsd?: number; useWorktree?: boolean };

function App() {
  // Folder & Local Storage State
  const [folderMetadata, setFolderMetadata] = useState<FolderMetadata>(() => storageManager.getMetadata());
  const [isFolderPickerOpen, setIsFolderPickerOpen] = useState(false);

  // Projects State - Purges old legacy dummy data and defaults to clean projects main folder structure
  const [projects, setProjects] = useState<ProjectData[]>(() => {
    const saved = localStorage.getItem('ergo_projects');
    if (saved) {
      try {
        const parsed: ProjectData[] = parseSavedJson(saved);
        const cleaned = parsed.filter(
          (p) =>
            p.folderPath &&
            p.id !== 'ergo-takeoff-demo' &&
            p.id !== 'q3-marketing-campaign' &&
            p.id !== 'nextjs-saas-refactor'
        );
        if (cleaned.length > 0) return cleaned;
      } catch {
        // Fallthrough to INITIAL_PROJECTS
      }
    }
    return INITIAL_PROJECTS;
  });

  const [activeProjectId, setActiveProjectId] = useState<string>(() => {
    return projects[0]?.id || 'default-workspace';
  });
  // Settings must not be saved before the stored ones are loaded, or the initial first-project default overwrites the last-used project.
  const [settingsLoaded, setSettingsLoaded] = useState(false);

  // Display names (Settings › General) load with the preferences file and may change at any time.
  const [projectNamesVersion, setProjectNamesVersion] = useState(0);
  useEffect(() => subscribePrefs(() => setProjectNamesVersion((n) => n + 1)), []);
  const namedProjects = useMemo(
    () => withDisplayNames(projects),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projects, projectNamesVersion]
  );
  const activeProject = useMemo(
    () => namedProjects.find((p) => p.id === activeProjectId) || namedProjects[0],
    [namedProjects, activeProjectId]
  );

  // Parsed Tasks & Briefs State
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [archivedTasks, setArchivedTasks] = useState<TaskItem[]>([]);
  const [briefs, setBriefs] = useState<AgentContextItem[]>([]);
  const [archivedBriefs, setArchivedBriefs] = useState<AgentContextItem[]>([]);
  const [archiveConfirm, setArchiveConfirm] = useState<ArchiveConfirmRequest | null>(null);
  // The Archives & Learnings screen: the tab it is open on, or null when closed.
  const [headerComments, setHeaderComments] = useState<string>('');
  const [selectedTaskId, setSelectedTaskId] = useState<string | number | null>(null);
  const [scheduledJobs, setScheduledJobs] = useState<ScheduledJob[]>(() => getScheduledJobs());
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);

  // Autosave Hook (defaults to 5 seconds inactivity timeout, writes directly to workspace files)
  const autosave = useAutosave({
    defaultDelaySec: 5,
  });

  // MCP servers & tool permissions: the bundled defaults until the user's own are loaded from their machine
  // (mcpConfigStore.ts), then saved back there on every change.
  const [mcpServers, setMcpServers] = useState<MCPServer[]>(INITIAL_MCP_SERVERS);
  const mcpServersLoadedRef = useRef(false);

  // User API Keys State (Loaded from config/secrets.json or fallback)
  const [userApiKeys, setUserApiKeys] = useState<UserApiKey[]>(() => {
    const saved = localStorage.getItem('ergo_user_api_keys');
    if (saved) {
      try {
        const parsed = parseSavedJson(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch { }
    }
    // Migration check: check for legacy credentialsMap
    const legacyCreds = localStorage.getItem('ergo_ai_credentials');
    if (legacyCreds) {
      try {
        const parsedMap = parseSavedJson(legacyCreds);
        const migrated: UserApiKey[] = [];
        Object.keys(parsedMap).forEach((pid) => {
          if (pid !== 'mock' && parsedMap[pid]?.apiKey) {
            const meta = SUPPORTED_AI_PROVIDERS.find((p) => p.id === pid);
            migrated.push({
              id: `key_${pid}_${Date.now()}`,
              name: `${meta?.shortName || pid} Key`,
              provider: pid as any,
              apiKey: parsedMap[pid].apiKey,
              baseUrl: parsedMap[pid].baseUrl,
              model: parsedMap[pid].model || meta?.defaultModel,
              isConnected: true
            });
          }
        });
        if (migrated.length > 0) return migrated;
      } catch { }
    }
    return [];
  });

  // Restored from the user's config/settings.json on load.
  const [activeKeyId, setActiveKeyId] = useState<string | null>(() => userApiKeys[0]?.id ?? null);


  // Toast Notifications State
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const showToast = useCallback((toast: Omit<ToastMessage, 'id'> & { id?: string }) => {
    const id = toast.id || `toast-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    setToasts((prev) => {
      const existingIdx = prev.findIndex((t) => t.id === id);
      if (existingIdx !== -1) {
        return prev.map((t, idx) => (idx === existingIdx ? { ...toast, id } : t));
      }
      return [...prev, { ...toast, id }];
    });
  }, []);

  const handleDismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Toasts from components without access to showToast (e.g. a file link whose file isn't there): `ergo:toast` events.
  useEffect(() => {
    const onToast = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail && typeof detail.title === 'string') showToast(detail);
    };
    window.addEventListener('ergo:toast', onToast);
    return () => window.removeEventListener('ergo:toast', onToast);
  }, [showToast]);

  // ─── CLI Agent Terminal State ───────────────────────────────────────────────────────
  // CLI agent config (command + flags), persisted to config/secrets.json
  const [cliAgentConfig, setCliAgentConfig] = useState<CliAgentConfig | null>(null);
  const [cliAgents, setCliAgents] = useState<CliAgentSetup[]>([]);
  const [activeCliAgentId, setActiveCliAgentId] = useState<string | null>(null);
  // Agent terminal sessions (one per agent of a CLI run) live in useCliAgentRuns, wired in below.


  // Theme State (Default: 'dark', the design's primary theme)
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('ergo_theme');
    if (saved === 'dark' || saved === 'light') return saved;
    return 'dark';
  });

  // Agent Execution Pipeline tuning (concurrency, verifier retries, tool rounds, cleaner/verifier gates)
  const [agentPipelineOptions, setAgentPipelineOptions] = useState<AgentPipelineOptions>(DEFAULT_AGENT_PIPELINE_OPTIONS);
  // Synchronous mirror: runs read the live settings (e.g. the permission level) from here, never from a closure.
  const agentPipelineOptionsRef = useRef<AgentPipelineOptions>(DEFAULT_AGENT_PIPELINE_OPTIONS);
  // Set below once the permission-change handler exists (it needs the CLI run controller and pipeline prompts).
  const onPermissionLevelChangeRef = useRef<(level: PermissionLevel) => void>(() => { });
  const updateAgentPipelineOptions = useCallback((next: AgentPipelineOptions) => {
    const prev = agentPipelineOptionsRef.current;
    agentPipelineOptionsRef.current = next;
    setAgentPipelineOptions(next);
    if (prev.permissionLevel !== next.permissionLevel) onPermissionLevelChangeRef.current(next.permissionLevel);
  }, []);

  // Apply theme attribute to root HTML document element
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('ergo_theme', theme);
    } catch { }
  }, [theme]);

  // Track onboarding completion state
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState<boolean>(false);

  // Autocomplete Settings state (persisted in config/settings.json)
  const [autocompleteSettings, setAutocompleteSettings] = useState<import('./types').AutocompleteSettings>({ enabled: true, keybinding: 'Tab' });

  // Local AI model mode (config/settings.json → localModel): which engine makes the small background decisions
  // (CLI run shape, autocomplete). 'unset' until the user picks one in onboarding or Settings (= tiny cloud model).
  // Library code (decisions, autocomplete) reads it from the module-level store, which is set alongside the state.
  const [localModelMode, setLocalModelModeState] = useState<LocalModelMode>(() => {
    let mode: LocalModelMode = 'unset';
    try {
      const saved = JSON.parse(localStorage.getItem('ergo_app_settings') || 'null');
      if (saved?.localModel?.mode === 'local' || saved?.localModel?.mode === 'cloud') mode = saved.localModel.mode;
    } catch { }
    setLocalModelMode(mode);
    return mode;
  });
  const handleSetLocalModelMode = useCallback((mode: LocalModelMode) => {
    setLocalModelMode(mode);
    setLocalModelModeState(mode);
  }, []);

  // Model data for Auto model selection (config/secrets.json → modelData): the optional Artificial Analysis key.
  // Library code (routing) reads the key from the catalog module, which is set alongside the state. Until the stored
  // value is loaded (or the user sets one), secrets saves leave the stored value alone.
  const [modelData, setModelDataState] = useState<ModelDataSettings>({});
  const modelDataReadyRef = useRef(false);
  const handleSetModelData = useCallback((next: ModelDataSettings) => {
    const key = next.artificialAnalysisKey?.trim() || '';
    modelDataReadyRef.current = true;
    setArtificialAnalysisKey(key);
    setModelDataState(key ? { artificialAnalysisKey: key } : {});
  }, []);
  // Warm the model catalog (prices) so Settings and the tiny-model choice have it before the first run.
  useEffect(() => {
    void getModelCatalog();
  }, []);

  // Initialize Storage Layer on mount (IndexedDB handle & config loading)
  useEffect(() => {
    async function initStorage() {
      try {
        const res = await storageManager.init();
        setFolderMetadata(res.metadata);

        const loadedKeys = res.secrets && Array.isArray(res.secrets.userApiKeys) ? res.secrets.userApiKeys : [];
        if (loadedKeys.length > 0) {
          setUserApiKeys(loadedKeys);
        }
        if (res.secrets?.cliAgent) {
          setCliAgentConfig(res.secrets.cliAgent);
        }
        if (res.secrets?.cliAgents && Array.isArray(res.secrets.cliAgents)) {
          setCliAgents(res.secrets.cliAgents);
        }
        if (res.secrets?.activeCliAgentId !== undefined) {
          setActiveCliAgentId(res.secrets.activeCliAgentId);
        }
        // The key used to live in settings.json; it moves to secrets.json on the next save.
        const storedModelData = res.secrets?.modelData || res.settings?.modelData;
        handleSetModelData(storedModelData && typeof storedModelData === 'object' ? storedModelData : {});

        if (res.projects && res.projects.length > 0) {
          setProjects(res.projects);
        }

        // Restore the last-worked-on project; fall back to the first one if it no longer exists.
        const storedProjectId = res.settings?.activeProjectId;
        if (res.projects && res.projects.length > 0) {
          setActiveProjectId(
            storedProjectId && res.projects.some((p: any) => p.id === storedProjectId) ? storedProjectId : res.projects[0].id
          );
        }

        let effectiveActiveKeyId: string | null = null;
        let onboarded = false;

        if (res.settings) {
          if (res.settings.activeKeyId) {
            setActiveKeyId(res.settings.activeKeyId);
            effectiveActiveKeyId = res.settings.activeKeyId;
          }
          if (typeof res.settings.hasCompletedOnboarding === 'boolean') {
            onboarded = res.settings.hasCompletedOnboarding;
            setHasCompletedOnboarding(res.settings.hasCompletedOnboarding);
          }
          if (typeof res.settings.autosaveDelaySec === 'number') {
            autosave.setDelaySec(res.settings.autosaveDelaySec);
          }
          if (typeof res.settings.autosaveEnabled === 'boolean') {
            autosave.setIsEnabled(res.settings.autosaveEnabled);
          }
          if (res.settings.theme === 'light' || res.settings.theme === 'dark') {
            setTheme(res.settings.theme);
          }
          if (res.settings.agentPipeline) {
            const merged = mergeAgentPipelineOptions(agentPipelineOptionsRef.current, res.settings.agentPipeline);
            agentPipelineOptionsRef.current = merged;
            setAgentPipelineOptions(merged);
          }
          if (res.settings.autocomplete) {
            setAutocompleteSettings(res.settings.autocomplete);
          }
          const savedLocalModelMode = res.settings.localModel?.mode;
          if (savedLocalModelMode === 'local' || savedLocalModelMode === 'cloud') {
            handleSetLocalModelMode(savedLocalModelMode);
          }
        }

        // Onboarding Check on Startup:
        // If there is no active key, no API keys in secrets, and onboarding has not yet been completed,
        // display the Welcome & AI Account Onboarding screen
        const hasValidUserOrKey = loadedKeys.length > 0 || (effectiveActiveKeyId !== null && effectiveActiveKeyId !== undefined);
        if (!hasValidUserOrKey && !onboarded) {
          setIsOnboardingOpen(true);
        }
      } catch (err) {
        console.warn('[App] Error initializing storage layer:', err);
      } finally {
        setSettingsLoaded(true);
      }
    }
    // Settings, keys and projects come from the user's machine: read them again whenever the bridge connects after
    // a load that ran without it (the app then showed the browser's copy or Ergo's defaults).
    let loadedWithBridge = bridgeClient.getStatus().isConnected;
    let wasConnected = loadedWithBridge;
    const unsubscribeBridge = bridgeClient.subscribe((status) => {
      if (status.isConnected && !wasConnected && !loadedWithBridge) {
        loadedWithBridge = true;
        void initStorage();
      }
      wasConnected = status.isConnected;
    });
    void initStorage();

    // Ask the local bridge to load its embedding model in the background (non-blocking, 0 API tokens), and
    // move any vector memory the old in-browser engine left in IndexedDB to the bridge (once).
    preWarmEmbeddings();
    return unsubscribeBridge;
  }, []);

  // Sync settings (config/settings.json)
  useEffect(() => {
    if (activeProjectId && settingsLoaded) {
      storageManager.saveSettings({
        version: 1,
        activeProjectId,
        activeKeyId,
        autosaveDelaySec: autosave.delaySec,
        autosaveEnabled: autosave.isEnabled,
        theme,
        hasCompletedOnboarding,
        agentPipeline: agentPipelineOptions,
        autocomplete: autocompleteSettings,
        ...(localModelMode !== 'unset' ? { localModel: { mode: localModelMode } } : {}),
        lastOpenedAt: new Date().toISOString()
      });
    }
  }, [activeProjectId, activeKeyId, autosave.delaySec, autosave.isEnabled, theme, hasCompletedOnboarding, agentPipelineOptions, autocompleteSettings, localModelMode, settingsLoaded]);

  // MCP Secrets State (config/secrets.json)
  const [mcpSecrets, setMcpSecrets] = useState<Record<string, McpSecretEntry>>({});

  useEffect(() => {
    storageManager.loadSecrets().then((sec) => {
      if (sec?.mcpSecrets) {
        setMcpSecrets(sec.mcpSecrets);
      }
    }).catch(() => { });
  }, []);

  // Sync OAuth provider MCP statuses on startup
  useEffect(() => {
    bridgeClient.fetch('/api/mcp/providers/status')
      .then((res) => res.json())
      .then((data) => {
        if (data && data.providers) {
          setMcpServers((prev) =>
            prev.map((s) => {
              const pInfo = data.providers[s.id];
              if (!pInfo || !pInfo.configured) return s;
              return {
                ...s,
                status: 'connected',
                authUsername: pInfo.username,
                authAvatarUrl: pInfo.avatarUrl,
                authEmail: pInfo.email,
                tools: (s.id === 'mcp-github' && (!s.tools || s.tools.length < 26)) ? GITHUB_MCP_TOOLS : s.tools
              };
            })
          );
        }
      })
      .catch(() => { });
  }, []);

  // Sync secrets (config/secrets.json). Not before they were read from disk: this browser's copy (empty in a new
  // browser) would overwrite the user's saved AI profiles.
  useEffect(() => {
    if (!settingsLoaded) return;
    storageManager.saveSecrets({
      version: 1,
      updatedAt: new Date().toISOString(),
      userApiKeys,
      mcpSecrets,
      cliAgent: cliAgentConfig ?? undefined,
      cliAgents,
      activeCliAgentId,
      modelData: modelDataReadyRef.current ? modelData : undefined,
    });
  }, [userApiKeys, mcpSecrets, cliAgentConfig, cliAgents, activeCliAgentId, modelData, settingsLoaded]);


  // Active AI Provider Config
  const [aiConfig, setAiConfig] = useState<AIProviderConfig>(() => {
    const activeKey = userApiKeys.find((k) => k.id === activeKeyId);
    if (activeKey) {
      const pMeta = SUPPORTED_AI_PROVIDERS.find((p) => p.id === activeKey.provider);
      return {
        provider: activeKey.provider,
        model: activeKey.generalModel || activeKey.model || pMeta?.defaultGeneralModel || 'gpt-4o',
        summaryModel: activeKey.summaryModel || pMeta?.defaultSummaryModel || activeKey.generalModel || activeKey.model || 'gpt-4o',
        generalModel: activeKey.generalModel || activeKey.model || pMeta?.defaultGeneralModel || 'gpt-4o',
        workerModel: activeKey.workerModel || undefined,
        autocompleteModel: activeKey.autocompleteModel || undefined,
        authMode: activeKey.authMode || (activeKey.apiKey === 'cli_subscription_active' ? 'cli_subscription' : 'api_key'),
        cliAgentId: activeKey.cliAgentId,
        cliCustomCommand: activeKey.cliCustomCommand,
        cliExecutionMode: activeKey.cliExecutionMode,
        contextCompaction: activeKey.contextCompaction,
        apiKey: activeKey.apiKey,
        baseUrl: activeKey.baseUrl,
        isConnected: true
      };
    }
    return {
      provider: 'none',
      model: '',
      isConnected: false
    };
  });

  // Latest aiConfig for handlers that may run from a stale closure (e.g. sequence runs).
  const aiConfigRef = useRef<AIProviderConfig>(aiConfig);
  aiConfigRef.current = aiConfig;
  // What the tiny cloud model is called in UI copy ("Skip — use Claude Haiku instead").
  const tinyCloudModelLabel = useMemo(() => tinyCloudModelLabelFor(aiConfig), [aiConfig]);

  // Sync activeKeyId & userApiKeys to aiConfig and cliAgentConfig
  useEffect(() => {
    const activeKey = userApiKeys.find((k) => k.id === activeKeyId);
    if (activeKey) {
      const pMeta = SUPPORTED_AI_PROVIDERS.find((p) => p.id === activeKey.provider);
      setAiConfig({
        provider: activeKey.provider,
        model: activeKey.generalModel || activeKey.model || pMeta?.defaultGeneralModel || pMeta?.defaultModel || 'gpt-4o',
        summaryModel: activeKey.summaryModel || pMeta?.defaultSummaryModel || activeKey.generalModel || activeKey.model || 'gpt-4o',
        generalModel: activeKey.generalModel || activeKey.model || pMeta?.defaultGeneralModel || pMeta?.defaultModel || 'gpt-4o',
        workerModel: activeKey.workerModel || undefined,
        cleanerModel: activeKey.cleanerModel || undefined,
        verifierModel: activeKey.verifierModel || undefined,
        loggerModel: activeKey.loggerModel || undefined,
        autocompleteModel: activeKey.autocompleteModel || undefined,
        roleConfigs: activeKey.roleConfigs || undefined,
        providerKeys: activeKey.providerKeys || undefined,
        authMode: activeKey.authMode || (activeKey.apiKey === 'cli_subscription_active' ? 'cli_subscription' : 'api_key'),
        cliAgentId: activeKey.cliAgentId,
        cliPresetId: activeKey.cliPresetId,
        cliCustomCommand: activeKey.cliCustomCommand,
        cliExtraArgs: activeKey.cliExtraArgs,
        cliExecutionMode: activeKey.cliExecutionMode,
        contextCompaction: activeKey.contextCompaction,
        apiKey: activeKey.apiKey,
        baseUrl: activeKey.baseUrl,
        isConnected: true
      });

      // Synchronize CLI agent config to the effective agent for this profile
      const effective = getEffectiveCliAgent(activeKey, cliAgentConfig);
      if (effective) {
        setCliAgentConfig(effective);
      }
    } else {
      setAiConfig({
        provider: 'none',
        model: '',
        isConnected: false
      });
    }
  }, [activeKeyId, userApiKeys]);

  // Persist keys to localStorage ONLY when Bridge is offline; when connected, keys live in the encrypted Bridge vault.
  useEffect(() => {
    if (bridgeClient.getStatus().isConnected) {
      localStorage.removeItem('ergo_user_api_keys');
      return;
    }
    localStorage.setItem('ergo_user_api_keys', JSON.stringify(userApiKeys));
  }, [userApiKeys]);

  // Load the user's MCP servers and preferences whenever the bridge (re)connects; save changes once they are loaded
  // (never before, or the bundled defaults would overwrite the user's files).
  useEffect(() => {
    let wasConnected = false;
    return bridgeClient.subscribe((status) => {
      if (status.isConnected && !wasConnected) {
        void loadPrefs();
        void loadMcpServers().then((servers) => {
          if (!servers) return;
          mcpServersLoadedRef.current = true;
          setMcpServers(servers);
        });
      }
      wasConnected = status.isConnected;
    });
  }, []);
  useEffect(() => {
    if (mcpServersLoadedRef.current) saveMcpServers(mcpServers);
  }, [mcpServers]);

  // Routine update checker for connected MCP servers (checks every 60s and on window focus)
  const mcpServersRef = useRef(mcpServers);
  mcpServersRef.current = mcpServers;

  useEffect(() => {
    const cleanup = startMcpRoutineUpdateChecker(
      () => mcpServersRef.current,
      (result) => {
        if (result.hasChanges) {
          setMcpServers(result.updatedServers);
          showToast({
            type: 'info',
            title: 'MCP tools updated',
            message: result.summaryMessage || 'New or updated tools were discovered from your connected MCP servers.',
            duration: 5000
          });
        }
      },
      60000
    );
    return cleanup;
  }, [showToast]);

  // Modal Open States
  const [paletteMode, setPaletteMode] = useState<UnifiedPaletteMode | null>(null);
  const [isRawMarkdownOpen, setIsRawMarkdownOpen] = useState(false);
  const [isCreateProjectModalOpen, setIsCreateProjectModalOpen] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [executingTaskId, setExecutingTaskId] = useState<string | number | null>(null);
  const [taskExecutionSteps, setTaskExecutionSteps] = useState<Record<string | number, ExecutionStep[]>>({});
  const [pendingPermissions, setPendingPermissions] = useState<Record<string | number, { prompt: McpToolPermissionPrompt; resolve: (decision: PermissionDecision) => void }>>({});
  const [pendingHumanInputs, setPendingHumanInputs] = useState<Record<string | number, { prompt: HumanInputPrompt; resolve: (answer: string) => void }>>({});
  const [pendingOllamaFallbacks, setPendingOllamaFallbacks] = useState<Record<string | number, { prompt: OllamaFallbackPrompt; resolve: (choice: OllamaFallbackChoice) => void }>>({});

  // Synchronous refs to prevent React state closure races when toasts or buttons fire
  const pendingPermissionsRef = useRef<Record<string | number, { prompt: McpToolPermissionPrompt; resolve: (decision: PermissionDecision) => void }>>({});
  const pendingHumanInputsRef = useRef<Record<string | number, { prompt: HumanInputPrompt; resolve: (answer: string) => void }>>({});
  const pendingOllamaFallbacksRef = useRef<Record<string | number, { prompt: OllamaFallbackPrompt; resolve: (choice: OllamaFallbackChoice) => void }>>({});

  // AbortController map — one controller per active execution (keyed by taskId)
  const abortControllersRef = useRef<Map<string | number, AbortController>>(new Map());

  // Task prompt box. In-app pipeline runs: one steering queue per running task (agent loops take its messages at their
  // next round boundary), and each queued message's delivery callbacks. CLI runs still being prepared (overview, model
  // routing): their messages wait here and go to the manager once it has started.
  const pipelineSteeringRef = useRef<Map<string, SteeringQueue>>(new Map());
  const steeringCallbacksRef = useRef<Map<string, TaskMessageOptions>>(new Map());
  const cliLaunchingRef = useRef<Set<string>>(new Set());
  const preLaunchMessagesRef = useRef<Map<string, Array<{ text: string; opts: TaskMessageOptions }>>>(new Map());
  // The Run dialog's one-time notes of each task waiting in the queue, given to its run when its turn comes.
  const queuedRunNotesRef = useRef<Map<string, string>>(new Map());

  // Running Jobs & Queued Tasks State (Persisted in RUNNING_JOBS.json)
  const [queuedTaskIds, setQueuedTaskIds] = useState<(string | number)[]>([]);
  const [runningJobs, setRunningJobs] = useState<RunningJobInfo[]>([]);

  const queuedTaskIdsRef = useRef<(string | number)[]>([]);
  /** Tasks the user stopped (Stop button): a run queue halts when the task it waits on was stopped. */
  const stoppedByUserRef = useRef<Set<string>>(new Set());
  queuedTaskIdsRef.current = queuedTaskIds;

  const runningJobsRef = useRef<RunningJobInfo[]>([]);
  runningJobsRef.current = runningJobs;

  const briefsRef = useRef<AgentContextItem[]>([]);
  briefsRef.current = briefs;

  // Latest tasks for async continuations (also updated synchronously by syncAndSaveProject).
  const tasksRef = useRef<TaskItem[]>(tasks);
  tasksRef.current = tasks;

  const archivedTasksRef = useRef<TaskItem[]>(archivedTasks);
  archivedTasksRef.current = archivedTasks;

  const archivedBriefsRef = useRef<AgentContextItem[]>(archivedBriefs);
  archivedBriefsRef.current = archivedBriefs;

  const projectsRef = useRef<ProjectData[]>(namedProjects);
  projectsRef.current = namedProjects;

  const swimLanesRef = useRef<SwimLaneDoc[]>(activeProject?.swimLanes || []);
  swimLanesRef.current = activeProject?.swimLanes || [];

  const runningTaskIdsRef = useRef<(string | number)[]>([]);
  const activeViewRef = useRef<ProjectViewSettings>(DEFAULT_PROJECT_VIEW);

  // CLI run controller (stable API from useCliAgentRuns, assigned where the hook is wired in below).
  const cliRunsRef = useRef<CliAgentRunsApi>(null as unknown as CliAgentRunsApi);
  /** Project whose tasks/briefs the refs hold right now (null while a newly opened project loads). */
  const loadedProjectIdRef = useRef<string | null>(null);

  const taskExecutionStepsRef = useRef<Record<string | number, ExecutionStep[]>>({});
  taskExecutionStepsRef.current = taskExecutionSteps;

  const stepSaveTimerRef = useRef<any>(null);




  // Folder management handlers
  const handleUpdateStorageDirectory = useCallback(async (newPath: string) => {
    const res = await storageManager.setStorageDirectory(newPath);
    if (res.success) {
      const refreshed = await storageManager.init();
      setFolderMetadata(refreshed.metadata);
      if (refreshed.projects && refreshed.projects.length > 0) {
        setProjects(refreshed.projects);
        setActiveProjectId(refreshed.projects[0].id);
      }
      if (refreshed.secrets && Array.isArray(refreshed.secrets.userApiKeys)) {
        setUserApiKeys(refreshed.secrets.userApiKeys);
      }
      if (refreshed.settings) {
        if (refreshed.settings.activeProjectId) setActiveProjectId(refreshed.settings.activeProjectId);
        if (refreshed.settings.activeKeyId) setActiveKeyId(refreshed.settings.activeKeyId);
      }
    }
  }, []);

  // Onboarding completion handler: persists active account & settings locally into ~/.ergo
  const handleCompleteOnboarding = async (newKey?: UserApiKey) => {
    setIsOnboardingOpen(false);
    setHasCompletedOnboarding(true);

    let nextActiveKeyId = activeKeyId;
    if (newKey) {
      setUserApiKeys((prev) => {
        const next = [...prev.filter((k) => k.id !== newKey.id), newKey];
        return next;
      });
      setActiveKeyId(newKey.id);
      nextActiveKeyId = newKey.id;
      showToast({
        type: 'success',
        title: 'Account connected',
        message: `Successfully connected ${newKey.name}. Welcome to Ergo!`,
        duration: 4500
      });
    }

    try {
      await storageManager.saveSettings({
        version: 1,
        activeProjectId: activeProjectId || 'default-workspace',
        activeKeyId: nextActiveKeyId,
        autosaveDelaySec: autosave.delaySec || 5,
        autosaveEnabled: autosave.isEnabled,
        theme,
        hasCompletedOnboarding: true,
        ...(localModelMode !== 'unset' ? { localModel: { mode: localModelMode } } : {}),
        lastOpenedAt: new Date().toISOString()
      });
    } catch (err) {
      console.warn('[App] Failed to persist onboarding completion to .ergo:', err);
    }
  };

  const handleSelectRootFolder = useCallback(async () => {
    const res = await storageManager.pickRootDirectory();
    if (res.success) {
      setFolderMetadata(res.metadata);
      if (res.projects && res.projects.length > 0) {
        setProjects(res.projects);
        setActiveProjectId(res.projects[0].id);
      }
      if (res.secrets && Array.isArray(res.secrets.userApiKeys)) {
        setUserApiKeys(res.secrets.userApiKeys);
      }
      if (res.settings) {
        if (res.settings.activeProjectId) setActiveProjectId(res.settings.activeProjectId);
        if (res.settings.activeKeyId) setActiveKeyId(res.settings.activeKeyId);
      }
    } else if (res.error && res.error !== 'Directory selection was cancelled.') {
      throw new Error(res.error);
    }
  }, []);

  const handleRequestHandlePermission = useCallback(async () => {
    const granted = await storageManager.requestHandlePermission();
    if (granted) {
      setFolderMetadata(storageManager.getMetadata());
      const projects = await storageManager.scanProjects();
      if (projects.length > 0) {
        setProjects(projects);
      }
      const secrets = await storageManager.loadSecrets();
      if (secrets?.userApiKeys) {
        setUserApiKeys(secrets.userApiKeys);
      }
    }
  }, []);

  const handleRescanProjects = useCallback(async () => {
    const scanned = await storageManager.scanProjects();
    if (scanned.length > 0) {
      setProjects(scanned);
    }
  }, []);

  const handleUseServerFallback = useCallback(() => {
    storageManager.disconnectRootDirectory();
    setFolderMetadata(storageManager.getMetadata());
  }, []);

  // Handlers for API Keys
  const handleSaveUserKey = (keyData: Omit<UserApiKey, 'id'> & { id?: string }) => {
    let savedId = keyData.id;
    if (savedId) {
      // Edit existing key
      setUserApiKeys((prev) =>
        prev.map((k) => (k.id === savedId ? { ...k, ...keyData, id: savedId! } : k))
      );
    } else {
      // Add new key
      savedId = `key_${Date.now()}`;
      const newKey: UserApiKey = {
        ...keyData,
        id: savedId,
        createdAt: new Date().toISOString()
      };
      setUserApiKeys((prev) => [...prev, newKey]);
    }
    setActiveKeyId(savedId);
  };

  const handleDeleteUserKey = (id: string) => {
    setUserApiKeys((prev) => prev.filter((k) => k.id !== id));
    if (activeKeyId === id) {
      const remaining = userApiKeys.filter((k) => k.id !== id);
      setActiveKeyId(remaining[0]?.id || null);
    }
  };

  const handleResetSubscription = (cliAgentId: string) => {
    setUserApiKeys((prev) => {
      const remaining = prev.filter(
        (k) => !(k.provider === 'cli_subscription' && (k.cliAgentId === cliAgentId || k.model === cliAgentId))
      );
      if (activeKeyId && !remaining.some((k) => k.id === activeKeyId)) {
        setActiveKeyId(remaining[0]?.id || null);
      }
      return remaining;
    });
  };

  const handleSelectUserKey = (keyId: string | null) => {
    setActiveKeyId(keyId);
  };

  const handleSelectModel = (modelId: string) => {
    if (!activeKeyId) return;
    setUserApiKeys((prev) =>
      prev.map((k) =>
        k.id === activeKeyId ? { ...k, model: modelId, generalModel: modelId } : k
      )
    );
  };

  // Popout AI Workspace Panel State (default: open)
  const [isAiPanelOpen, setIsAiPanelOpen] = useState<boolean>(() => {
    const saved = localStorage.getItem('ergo_ai_panel_open');
    return saved !== null ? saved === 'true' : true;
  });

  const handleToggleAiPanel = useCallback(() => {
    setIsAiPanelOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('ergo_ai_panel_open', String(next));
      } catch { }
      return next;
    });
  }, []);

  // Local Device Bridge State & Auto-Reconnect
  const [bridgeStatus, setBridgeStatus] = useState<BridgeStatus>(() => bridgeClient.getStatus());
  const [isReconnectingBridge, setIsReconnectingBridge] = useState(false);

  useEffect(() => {
    // Start background heartbeat to detect and keep bridge connection alive
    bridgeClient.startHeartbeat(10000);
    const unsub = bridgeClient.subscribe((status) => {
      setBridgeStatus(status);
    });
    return () => {
      unsub();
      bridgeClient.stopHeartbeat();
    };
  }, []);

  // Sync Air-Gap Mode and active local model tier/capabilities when Desktop Helper connects
  useEffect(() => {
    const syncToBridge = (enabled: boolean) => {
      void bridgeClient
        .fetch('/api/config/air-gap', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled }),
        })
        .catch(() => { });
    };
    registerAirGapBridgeSync(syncToBridge);
    syncToBridge(isAirGapMode());
    if (bridgeStatus.isConnected) {
      void getLocalModelStatus().catch(() => { });
    }
  }, [bridgeStatus.isConnected]);

  const handleManualReconnectBridge = useCallback(async () => {
    setIsReconnectingBridge(true);
    try {
      const res = await bridgeClient.checkConnection();
      if (res.success) {
        showToast({
          type: 'success',
          title: 'Ergo Desktop Helper connected',
          message: `Connected to local environment at ${bridgeClient.getBridgeUrl()}`,
          duration: 3500
        });
        // Rescan projects on reconnect
        const scanned = await storageManager.scanProjects();
        if (scanned.length > 0) {
          setProjects(scanned);
        }
      } else {
        showToast({
          type: 'error',
          title: 'Connection failed',
          message: `${res.error || 'Could not reach Ergo Desktop Helper on this computer.'} Open Settings to download Ergo Desktop Helper.`,
          actionLabel: 'Open Settings',
          onAction: () => setSettingsPage('bridge'),
          duration: 10000
        });
      }
    } finally {
      setIsReconnectingBridge(false);
    }
  }, [showToast]);

  // Detail pane width (design: 480px default, resizable 380–720px), remembered across sessions.
  const [detailWidth, setDetailWidth] = useState<number>(() => {
    const saved = Number(localStorage.getItem('ergo_detail_width'));
    return Number.isFinite(saved) && saved >= 380 && saved <= 720 ? saved : 480;
  });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const workspaceRef = useRef<HTMLDivElement>(null);

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  useEffect(() => {
    if (!isDragging) return;
    const handleMouseMove = (e: MouseEvent) => {
      if (!workspaceRef.current) return;
      const rect = workspaceRef.current.getBoundingClientRect();
      setDetailWidth(Math.round(Math.min(720, Math.max(380, rect.right - e.clientX))));
    };
    const handleMouseUp = () => setIsDragging(false);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging]);

  useEffect(() => {
    if (isDragging) return;
    try {
      localStorage.setItem('ergo_detail_width', String(detailWidth));
    } catch { }
  }, [detailWidth, isDragging]);

  // Allowed Folders and file tool calls follow the open project (it may have folders of its own).
  // Keyed by the project's folder in storage (projects/<name>), which is its id once listed from disk; a project
  // created this session has a temporary id until then.
  const projectStorageId = activeProject?.folderPath?.split('/').pop() || null;
  useEffect(() => {
    setRootsProject(projectStorageId);
  }, [projectStorageId]);

  // Load active project markdown from disk or local state into structured state
  useEffect(() => {
    let isMounted = true;
    // Until this project's data is in tasksRef/briefsRef, CLI runs must not finalize into them.
    if (loadedProjectIdRef.current !== activeProjectId) loadedProjectIdRef.current = null;

    async function loadActiveProjectContent() {
      if (!activeProject) return;

      const currentLanes: SwimLaneDoc[] = activeProject.swimLanes && activeProject.swimLanes.length > 0
        ? activeProject.swimLanes
        : [{
          id: 'lane-default',
          title: 'Human Workspace',
          filePath: activeProject.todoFilePath || `${activeProject.folderPath}/TODO.md`,
          markdown: activeProject.todoMarkdown || ''
        }];

      const runningJobsPath = activeProject.folderPath ? `${activeProject.folderPath}/RUNNING_JOBS.json` : '';
      const allPathsToRead = [
        ...currentLanes.map((l) => l.filePath),
        ...(runningJobsPath ? [runningJobsPath] : [])
      ];

      // Try reading latest live files directly from disk
      const diskFiles = await readFilesFromDisk(allPathsToRead);
      if (!isMounted) return;

      // Parse or initialize RUNNING_JOBS.json
      let runningJobsDoc: RunningJobsDoc | null = null;
      if (runningJobsPath && diskFiles[runningJobsPath] !== null && diskFiles[runningJobsPath] !== undefined) {
        runningJobsDoc = parseRunningJobsDoc(diskFiles[runningJobsPath]!, activeProject.id);
      } else if (activeProject.runningJobsDoc) {
        runningJobsDoc = activeProject.runningJobsDoc;
      }

      if (!runningJobsDoc) {
        runningJobsDoc = createDefaultRunningJobsDoc(activeProject.id);
        if (runningJobsPath) {
          writeFilesToDisk([{ filePath: runningJobsPath, content: serializeRunningJobsDoc(runningJobsDoc) }]);
        }
      }

      const diskLanes = currentLanes.map((lane) => {
        if (diskFiles[lane.filePath] !== null && diskFiles[lane.filePath] !== undefined) {
          return { ...lane, markdown: diskFiles[lane.filePath]! };
        }
        return lane;
      });

      // Task anchors: every task line carries a hidden <!-- ergo:id --> its id is built from (taskAnchors.ts). Lines
      // without one (a file from before anchors, or one edited outside Ergo) get one now, and anything that pointed at
      // the task's old positional id — its brief, its place in the queue, its run steps, its schedule — moves to the
      // new id before anything reads it.
      const anchorIdMap = new Map<string, string>();
      const effectiveSwimLanes = diskLanes.map((lane) => {
        const anchored = ensureAnchors(lane.markdown);
        if (!anchored.changed) return lane;
        for (const { index, legacyIndex, id } of anchored.assigned) {
          if (legacyIndex != null) anchorIdMap.set(`${lane.id}_task_${legacyIndex + 1}`, taskIdFor(lane.id, id, index));
        }
        return { ...lane, markdown: anchored.markdown };
      });
      if (effectiveSwimLanes.some((lane, i) => lane !== diskLanes[i])) {
        const remap = <T extends string | number | undefined | null>(id: T): T =>
          (id != null && anchorIdMap.has(String(id)) ? anchorIdMap.get(String(id)) : id) as T;
        if (anchorIdMap.size > 0) {
          runningJobsDoc = {
            ...runningJobsDoc,
            tasks: (runningJobsDoc.tasks || []).map((b) => ({ ...b, sourceTaskId: remap(b.sourceTaskId) })),
            queuedTaskIds: (runningJobsDoc.queuedTaskIds || []).map((id) => remap(id)),
            runningJobs: (runningJobsDoc.runningJobs || []).map((j) => ({ ...j, taskId: remap(j.taskId) })),
            taskExecutionSteps: Object.fromEntries(
              Object.entries(runningJobsDoc.taskExecutionSteps || {}).map(([k, v]) => [String(remap(k)), v])
            ),
          };
          const jobs = getScheduledJobs();
          if (jobs.some((j) => anchorIdMap.has(String(j.taskId)))) {
            saveScheduledJobs(jobs.map((j) => ({ ...j, taskId: remap(j.taskId) })));
            setScheduledJobs(getScheduledJobs());
          }
        }
        const changedLanes = effectiveSwimLanes.filter((lane, i) => lane !== diskLanes[i]);
        // A superseded load (project switched, or React's dev double-run) leaves the writing to the current one.
        if (!isMounted) return;
        writeFilesToDisk([
          ...changedLanes.map((l) => ({ filePath: l.filePath, content: l.markdown })),
          ...(runningJobsPath && anchorIdMap.size > 0 ? [{ filePath: runningJobsPath, content: serializeRunningJobsDoc(runningJobsDoc) }] : []),
        ]);
        const loadedId = activeProject.id;
        setProjects((prev) =>
          prev.map((p) =>
            p.id !== loadedId
              ? p
              : {
                ...p,
                swimLanes: p.swimLanes?.map((l) => effectiveSwimLanes.find((e) => e.id === l.id) ?? l),
                todoMarkdown: effectiveSwimLanes[0]?.markdown ?? p.todoMarkdown,
              }
          )
        );
      }

      let allActiveTasks: TaskItem[] = [];
      let allArchivedTasks: TaskItem[] = [];
      let firstHeaderComments = '';

      for (const lane of effectiveSwimLanes) {
        const parsed = parseSwimLaneMarkdown(lane);
        allActiveTasks = [...allActiveTasks, ...parsed.items];
        allArchivedTasks = [...allArchivedTasks, ...parsed.archivedItems];
        if (!firstHeaderComments && parsed.headerComments) {
          firstHeaderComments = parsed.headerComments;
        }
      }

      // If any legacy archived tasks were found in markdown, archive them to vector storage and clean up markdown!
      if (allArchivedTasks.length > 0) {
        for (const at of allArchivedTasks) {
          void archiveTaskToVectorMemory({
            taskId: at.id,
            taskTitle: at.title,
            category: at.category,
            status: at.status,
            subtasks: at.subtasks,
            projectId: activeProjectId,
          });
        }
        // Write clean swimlanes without archived blocks
        const cleanedLanes = effectiveSwimLanes.map((l) => ({
          ...l,
          markdown: serializeTodoMarkdown(
            allActiveTasks.filter((t) => (t.swimLaneId || 'lane-default') === l.id),
            firstHeaderComments
          ),
        }));
        writeFilesToDisk(cleanedLanes.map((l) => ({ filePath: l.filePath, content: l.markdown })));
      }

      let activeBriefs: AgentContextItem[] = runningJobsDoc && Array.isArray(runningJobsDoc.tasks) ? runningJobsDoc.tasks : [];

      // A brief whose task id matches no task (its line was re-anchored, or edited outside Ergo) goes back to the task
      // with the same title, when exactly one has it.
      {
        const ids = new Set(allActiveTasks.map((t) => String(t.id)));
        const norm = (t: string) => cleanAndUnescapeMarkdown(t).replace(/^~~|~~$/g, '').trim().toLowerCase();
        const byTitle = new Map<string, TaskItem[]>();
        for (const t of allActiveTasks) byTitle.set(norm(t.title), [...(byTitle.get(norm(t.title)) ?? []), t]);
        let relinked = 0;
        activeBriefs = activeBriefs.map((b) => {
          if (b.sourceTaskId == null || ids.has(String(b.sourceTaskId))) return b;
          const match = byTitle.get(norm(b.title));
          if (!match || match.length !== 1) return b;
          relinked++;
          return { ...b, sourceTaskId: match[0].id };
        });
        if (relinked > 0 && isMounted) {
          runningJobsDoc = { ...runningJobsDoc, tasks: activeBriefs };
          if (runningJobsPath) writeFilesToDisk([{ filePath: runningJobsPath, content: serializeRunningJobsDoc(runningJobsDoc) }]);
          console.info(`[Ergo] Relinked ${relinked} brief${relinked === 1 ? '' : 's'} to their tasks by title.`);
        }
      }

      setTasks(allActiveTasks);
      setArchivedTasks([]);
      setHeaderComments(firstHeaderComments);
      setBriefs(activeBriefs);
      setArchivedBriefs([]);
      setRunningJobs(
        (runningJobsDoc.runningJobs || []).map((j) =>
          j.status === 'in_progress' ? { ...j, status: 'cancelled' as const } : j
        )
      );
      setQueuedTaskIds(runningJobsDoc.queuedTaskIds || []);
      queuedTaskIdsRef.current = runningJobsDoc.queuedTaskIds || [];
      if (runningJobsDoc.taskExecutionSteps && Object.keys(runningJobsDoc.taskExecutionSteps).length > 0) {
        setTaskExecutionSteps(runningJobsDoc.taskExecutionSteps);
      }

      // Re-attach to agent sessions still running on the bridge for this project's tasks. Refs are set first so
      // the restore (and any run it finalizes) reads this project's data, not the previous render's.
      tasksRef.current = allActiveTasks;
      briefsRef.current = activeBriefs;
      loadedProjectIdRef.current = activeProjectId;
      if (runningJobsDoc.taskExecutionSteps && Object.keys(runningJobsDoc.taskExecutionSteps).length > 0) {
        taskExecutionStepsRef.current = runningJobsDoc.taskExecutionSteps;
      }
      runningJobsRef.current = (runningJobsDoc.runningJobs || []).map((j) =>
        j.status === 'in_progress' ? { ...j, status: 'cancelled' as const } : j
      );
      try {
        const projectTaskIds = new Set<string>([
          ...allActiveTasks.map((t) => String(t.id)),
          ...activeBriefs.map((b) => String(b.sourceTaskId ?? b.id ?? b.itemNumber)),
        ]);
        await cliRunsRef.current.restoreAgentSessions(projectTaskIds);
      } catch (ptyErr) {
        console.warn('[Ergo] Failed to restore agent sessions on load:', ptyErr);
      }
      if (!isMounted) return;
      // Tasks left queued (the page reloaded mid-line) carry on, after the run they were waiting on if it's still going.
      if (queuedTaskIdsRef.current.length > 0) void runQueueRef.current();

      if (activeBriefs.length > 0) {
        const firstBrief = activeBriefs[0];
        const defaultId = firstBrief.sourceTaskId || firstBrief.id || firstBrief.itemNumber || null;
        setSelectedTaskId((prev) =>
          prev !== null &&
            activeBriefs.some(
              (b) => b.id === prev || b.sourceTaskId === prev || b.itemNumber === prev
            )
            ? prev
            : defaultId
        );
      } else if (allActiveTasks.length > 0) {
        setSelectedTaskId((prev) => (prev !== null && allActiveTasks.some((t) => t.id === prev) ? prev : allActiveTasks[0].id));
      } else {
        setSelectedTaskId(null);
      }

      // Update project state if disk files had more recent changes or swimLanes need sync
      const primaryTodoMd = effectiveSwimLanes[0]?.markdown || activeProject.todoMarkdown;
      setProjects((prev) =>
        prev.map((p) =>
          p.id === activeProjectId
            ? {
              ...p,
              todoMarkdown: primaryTodoMd,
              swimLanes: effectiveSwimLanes,
              runningJobsDoc: runningJobsDoc || p.runningJobsDoc,
            }
            : p
        )
      );
    }

    loadActiveProjectContent();

    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProjectId]);

  // Real-time disk file watcher subscription (SSE): updates UI instantly when markdown files change externally
  const activeProjectRef = useRef<ProjectData | undefined>(activeProject);
  activeProjectRef.current = activeProject;

  useEffect(() => {
    let eventSource: EventSource | null = null;

    try {
      eventSource = new EventSource(bridgeClient.getAuthenticatedUrl('/api/files/events'));

      eventSource.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (!data || data.type === 'connected') return;

          const { projectId, fileType, content, relativePath } = data;
          if (!fileType || typeof content !== 'string') return;

          // If RUNNING_JOBS.json was changed on disk, update the project runningJobsDoc and active briefs
          if (relativePath?.endsWith('RUNNING_JOBS.json')) {
            const parsedJobsDoc = parseRunningJobsDoc(content, projectId);
            setProjects((prevProjects) =>
              prevProjects.map((p) =>
                p.id === projectId || p.folderPath === `projects/${projectId}`
                  ? { ...p, runningJobsDoc: parsedJobsDoc }
                  : p
              )
            );

            const ap = activeProjectRef.current;
            if (ap && (ap.id === projectId || ap.folderPath === `projects/${projectId}`)) {
              if (Array.isArray(parsedJobsDoc.tasks)) setBriefs(parsedJobsDoc.tasks);
              if (Array.isArray(parsedJobsDoc.runningJobs)) setRunningJobs(parsedJobsDoc.runningJobs);
              if (Array.isArray(parsedJobsDoc.queuedTaskIds)) setQueuedTaskIds(parsedJobsDoc.queuedTaskIds);
              if (parsedJobsDoc.taskExecutionSteps) setTaskExecutionSteps(parsedJobsDoc.taskExecutionSteps);
            }
            return;
          }

          // Update projects state array for the changed project
          setProjects((prevProjects) =>
            prevProjects.map((p) => {
              const isMatch =
                p.id === projectId ||
                p.folderPath === `projects/${projectId}` ||
                p.todoFilePath === relativePath ||
                (p.swimLanes && p.swimLanes.some((l) => l.filePath === relativePath));

              if (!isMatch) return p;

              const updatedLanes = (p.swimLanes || []).map((l) =>
                l.filePath === relativePath ? { ...l, markdown: content } : l
              );
              return {
                ...p,
                todoMarkdown: updatedLanes[0]?.markdown || (p.todoFilePath === relativePath ? content : p.todoMarkdown),
                swimLanes: updatedLanes
              };
            })
          );

          // Use refs to avoid stale closure — reads current activeProject and tasks without triggering reconnect
          const ap = activeProjectRef.current;
          const isActiveProject =
            ap &&
            (ap.id === projectId ||
              ap.folderPath === `projects/${projectId}` ||
              ap.todoFilePath === relativePath ||
              (ap.swimLanes && ap.swimLanes.some((l) => l.filePath === relativePath)));

          if (isActiveProject) {
            const currentLanes: SwimLaneDoc[] = ap.swimLanes && ap.swimLanes.length > 0
              ? ap.swimLanes
              : [{
                id: 'lane-default',
                title: 'Human Workspace',
                filePath: ap.todoFilePath || `${ap.folderPath}/TODO.md`,
                markdown: ap.todoMarkdown || ''
              }];

            const updatedLanes = currentLanes.map((l) =>
              l.filePath === relativePath ? { ...l, markdown: content } : l
            );

            let allActiveTasks: TaskItem[] = [];
            let allArchivedTasks: TaskItem[] = [];

            for (const lane of updatedLanes) {
              const parsed = parseSwimLaneMarkdown(lane);
              allActiveTasks = [...allActiveTasks, ...parsed.items];
              allArchivedTasks = [...allArchivedTasks, ...parsed.archivedItems];
            }

            setTasks(allActiveTasks);
            setArchivedTasks(allArchivedTasks);
          }
        } catch (err) {
          console.warn('[App SSE] Error handling file change event:', err);
        }
      };

      eventSource.onerror = () => {
        // EventSource will automatically retry connecting
      };
    } catch (err) {
      console.warn('[App SSE] Failed to initialize SSE EventSource:', err);
    }

    return () => {
      if (eventSource) {
        eventSource.close();
      }
    };
    // Empty dep array: EventSource is created once and stays alive for the component lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Save projects to localStorage on change
  useEffect(() => {
    localStorage.setItem('ergo_projects', JSON.stringify(projects));
  }, [projects]);

  // Helper to persist updated tasks & briefs back into active project's raw markdown and disk
  const syncAndSaveProject = (
    newTasks: TaskItem[],
    newBriefs: AgentContextItem[],
    immediateDiskSave = true,
    currentArchivedTasks = archivedTasksRef.current,
    currentArchivedBriefs = archivedBriefsRef.current,
    currentSwimLanes = swimLanesRef.current
  ) => {
    // Keep the refs in step so async flows and chained workspace MCP calls that run before the next render see these values.
    tasksRef.current = newTasks;
    briefsRef.current = newBriefs;
    archivedTasksRef.current = currentArchivedTasks;
    archivedBriefsRef.current = currentArchivedBriefs;
    setTasks(newTasks);
    setBriefs(newBriefs);
    setArchivedTasks(currentArchivedTasks);
    setArchivedBriefs(currentArchivedBriefs);

    const proj = activeProjectRef.current || activeProject;
    const effectiveLanes: SwimLaneDoc[] = currentSwimLanes && currentSwimLanes.length > 0
      ? currentSwimLanes
      : [{
        id: 'lane-default',
        title: 'Human Workspace',
        filePath: proj?.todoFilePath || `${proj?.folderPath}/TODO.md`,
        markdown: proj?.todoMarkdown || ''
      }];

    const firstLaneId = effectiveLanes[0]?.id || 'lane-default';

    // Re-serialize each swimlane markdown ensuring only active tasks are placed
    const updatedLanes: SwimLaneDoc[] = effectiveLanes.map((lane, idx) => {
      const laneActive = newTasks.filter(
        (t) => (t.swimLaneId || firstLaneId) === lane.id
      );

      // Extract existing header comments for this lane
      let laneHeader = idx === 0 ? headerComments : '';
      if (!laneHeader && lane.markdown) {
        try {
          const parsed = parseSwimLaneMarkdown(lane);
          if (parsed.headerComments) {
            laneHeader = parsed.headerComments;
          }
        } catch { }
      }

      const serialized = serializeTodoMarkdownPreserving(laneActive, laneHeader, lane.markdown);
      return {
        ...lane,
        markdown: serialized,
      };
    });

    const primaryTodoMd = updatedLanes[0]?.markdown || serializeTodoMarkdown(newTasks, headerComments);
    swimLanesRef.current = updatedLanes;

    // Save swimlane markdown files (e.g. TODO.md) and RUNNING_JOBS.json
    const filesToSave = updatedLanes.map((l) => ({ filePath: l.filePath, content: l.markdown }));

    const runningJobsPath = proj?.folderPath ? `${proj.folderPath}/RUNNING_JOBS.json` : '';
    let currentRunningJobsDoc: RunningJobsDoc | undefined;
    if (runningJobsPath) {
      currentRunningJobsDoc = {
        version: 1,
        projectId: activeProjectId,
        updatedAt: new Date().toISOString(),
        tasks: newBriefs,
        runningJobs: runningJobsRef.current,
        queuedTaskIds: queuedTaskIdsRef.current,
        taskExecutionSteps: taskExecutionStepsRef.current as Record<string, ExecutionStep[]>,
      };
      filesToSave.push({
        filePath: runningJobsPath,
        content: serializeRunningJobsDoc(currentRunningJobsDoc),
      });
    }

    if (activeProjectRef.current && activeProjectRef.current.id === activeProjectId) {
      activeProjectRef.current = {
        ...activeProjectRef.current,
        todoMarkdown: primaryTodoMd,
        swimLanes: updatedLanes,
        runningJobsDoc: currentRunningJobsDoc || activeProjectRef.current.runningJobsDoc,
      };
    }

    setProjects((prev) =>
      prev.map((p) =>
        p.id === activeProjectId
          ? {
            ...p,
            todoMarkdown: primaryTodoMd,
            swimLanes: updatedLanes,
            runningJobsDoc: currentRunningJobsDoc || p.runningJobsDoc,
          }
          : p
      )
    );

    if (immediateDiskSave) {
      autosave.saveImmediately(filesToSave);
    } else {
      autosave.queueSave(filesToSave);
    }
  };

  // Helper to persist RUNNING_JOBS.json directly when running jobs or queued states update
  const persistRunningJobsDoc = useCallback((
    jobsToPersist: RunningJobInfo[] = runningJobsRef.current,
    queuedToPersist: (string | number)[] = queuedTaskIdsRef.current,
    briefsToPersist: AgentContextItem[] = briefsRef.current,
    stepsToPersist: Record<string | number, ExecutionStep[]> = taskExecutionStepsRef.current
  ) => {
    if (!activeProject?.folderPath) return;
    const runningJobsPath = `${activeProject.folderPath}/RUNNING_JOBS.json`;
    const doc: RunningJobsDoc = {
      version: 1,
      projectId: activeProjectId,
      updatedAt: new Date().toISOString(),
      tasks: briefsToPersist,
      runningJobs: jobsToPersist,
      queuedTaskIds: queuedToPersist,
      taskExecutionSteps: stepsToPersist as Record<string, ExecutionStep[]>,
    };
    writeFilesToDisk([{ filePath: runningJobsPath, content: serializeRunningJobsDoc(doc) }]);
    setProjects((prev) =>
      prev.map((p) => (p.id === activeProjectId ? { ...p, runningJobsDoc: doc } : p))
    );
  }, [activeProject?.folderPath, activeProjectId]);

  /** Working directory CLI agents run in: the project folder under the storage root. */
  const resolveProjectCwd = (): string => projectWorkingFolder(activeProject);

  /**
   * Resolve how CLI agents of a run are launched: command + extra args of the active profile, API keys to forward,
   * and the model / effort for each agent role. Auto model selection picks the models for the task's rating (given,
   * else the one saved with the brief's overview); Manual uses the AI profile's per-stage models. Returns null when
   * the active profile has no CLI agent. `onRouting` receives the routing (for the run's "Model routing" step).
   */
  const prepareCliLaunch = async (
    _task: TaskItem,
    brief: AgentContextItem | undefined,
    opts: {
      rating?: TaskRating;
      onRouting?: (routing: RoutingResult) => void;
      signal?: AbortSignal;
      /** A follow-up / restored run reuses the models it launched with: no routing (no catalog or model calls). */
      skipRouting?: boolean;
    } = {}
  ): Promise<CliLaunchConfig | null> => {
    const activeKey = userApiKeys.find((k) => k.id === activeKeyId);
    const effectiveCli = getEffectiveCliAgent(activeKey, cliAgentConfig);
    if (!effectiveCli?.command) return null;

    // Collect API keys to pass to the spawned CLI agent process environment
    const env: Record<string, string> = {};
    if (activeKey?.apiKey && activeKey.apiKey !== 'cli_subscription_active') {
      if (activeKey.provider === 'anthropic' || effectiveCli.command.includes('claude')) {
        env.ANTHROPIC_API_KEY = activeKey.apiKey.trim();
      } else if (activeKey.provider === 'openai' || effectiveCli.command.includes('codex')) {
        env.OPENAI_API_KEY = activeKey.apiKey.trim();
      } else if (activeKey.provider === 'gemini' || effectiveCli.command.includes('agy')) {
        env.GEMINI_API_KEY = activeKey.apiKey.trim();
      } else if (activeKey.provider === 'grok' || effectiveCli.command.includes('grok')) {
        env.XAI_API_KEY = activeKey.apiKey.trim();
      }
    }
    if (activeKey?.providerKeys) {
      if (activeKey.providerKeys.anthropic?.apiKey) env.ANTHROPIC_API_KEY = activeKey.providerKeys.anthropic.apiKey.trim();
      if (activeKey.providerKeys.openai?.apiKey) env.OPENAI_API_KEY = activeKey.providerKeys.openai.apiKey.trim();
      if (activeKey.providerKeys.gemini?.apiKey) env.GEMINI_API_KEY = activeKey.providerKeys.gemini.apiKey.trim();
      if (activeKey.providerKeys.grok?.apiKey) env.XAI_API_KEY = activeKey.providerKeys.grok.apiKey.trim();
    }

    // Check all configured userApiKeys for any provider keys not yet filled
    for (const k of userApiKeys) {
      if (k.apiKey && k.apiKey !== 'cli_subscription_active') {
        if (k.provider === 'anthropic' && !env.ANTHROPIC_API_KEY) {
          env.ANTHROPIC_API_KEY = k.apiKey.trim();
        } else if (k.provider === 'openai' && !env.OPENAI_API_KEY) {
          env.OPENAI_API_KEY = k.apiKey.trim();
        } else if (k.provider === 'gemini' && !env.GEMINI_API_KEY) {
          env.GEMINI_API_KEY = k.apiKey.trim();
        } else if (k.provider === 'grok' && !env.XAI_API_KEY) {
          env.XAI_API_KEY = k.apiKey.trim();
        }
      }
      if (k.providerKeys) {
        if (k.providerKeys.anthropic?.apiKey && !env.ANTHROPIC_API_KEY) env.ANTHROPIC_API_KEY = k.providerKeys.anthropic.apiKey.trim();
        if (k.providerKeys.openai?.apiKey && !env.OPENAI_API_KEY) env.OPENAI_API_KEY = k.providerKeys.openai.apiKey.trim();
        if (k.providerKeys.gemini?.apiKey && !env.GEMINI_API_KEY) env.GEMINI_API_KEY = k.providerKeys.gemini.apiKey.trim();
        if (k.providerKeys.grok?.apiKey && !env.XAI_API_KEY) env.XAI_API_KEY = k.providerKeys.grok.apiKey.trim();
      }
    }

    // A subscription profile must sign in as the user: an API key in the env makes the CLI bill (and fail) on that key instead.
    if (activeKey && isSubscriptionTarget(activeKey)) {
      const cmd = effectiveCli.command;
      if (cmd.includes('claude')) delete env.ANTHROPIC_API_KEY;
      else if (cmd.includes('codex')) delete env.OPENAI_API_KEY;
      else if (cmd.includes('agy')) delete env.GEMINI_API_KEY;
      else if (cmd.includes('grok')) delete env.XAI_API_KEY;
    }

    const hasApiKeyForCli = Boolean(
      (effectiveCli.command.includes('claude') && env.ANTHROPIC_API_KEY) ||
      (effectiveCli.command.includes('codex') && env.OPENAI_API_KEY) ||
      (effectiveCli.command.includes('agy') && env.GEMINI_API_KEY) ||
      (effectiveCli.command.includes('grok') && env.XAI_API_KEY)
    );

    // Pick each agent's model + effort (manager, workers, verifier).
    const options = agentPipelineOptionsRef.current;
    const mode = options.modelSelection;
    const roles: CliLaunchConfig['roles'] = {
      manager: { effort: options.effortLevel },
      worker: { effort: options.effortLevel },
      verifier: { effort: options.effortLevel },
    };
    // A rerun after a failed / stopped run starts the manager and workers a rung up; each verifier retry climbs one more.
    const startEscalation = rerunEscalation(brief);
    const retryRoles: NonNullable<CliLaunchConfig['retryRoles']> = [];
    const routingConfig: AIProviderConfig = { ...aiConfig, authMode: 'cli_subscription', cliCustomCommand: effectiveCli.command };
    const rating = opts.rating ?? brief?.overviewDocument?.taskRating;
    if (opts.skipRouting) {
      return {
        cmd: effectiveCli.command,
        cliName: effectiveCli.name || effectiveCli.command,
        extraArgs: effectiveCli.extraArgs || '',
        env,
        hasApiKey: hasApiKeyForCli,
        smallModel: smallModelCallConfig(aiConfig),
        cwd: resolveProjectCwd(),
        roles,
        startEscalation,
        compaction: activeKey?.contextCompaction ?? aiConfig.contextCompaction,
      };
    }
    const cliRolesFrom = (decisions: RoutingResult['decisions']) => {
      const out: Partial<CliLaunchConfig['roles']> = {};
      for (const decision of decisions) {
        const role = decision.role === 'verifier' || decision.role === 'worker' || decision.role === 'manager' ? decision.role : null;
        if (!role) continue;
        out[role] = {
          // Auto picks are in the CLI's own vocabulary; a profile model is passed only when this CLI accepts it.
          model: decision.via === 'auto' ? decision.model : decision.via === 'pinned' ? cliModelForPin(effectiveCli.command, decision.model) : undefined,
          effort: decision.effort || options.effortLevel,
          // Kept for the learning table (set even when absent, so a verifier-retry step-up replaces the earlier pick's).
          tier: decision.tier,
          calibrated: decision.calibrated,
        };
      }
      return out;
    };
    try {
      const routing = await routeModelsForRun({
        config: routingConfig,
        effort: options.effortLevel,
        mode,
        roles: ['manager', 'worker', 'verifier'],
        rating,
        escalation: workEscalation(startEscalation),
        signal: opts.signal,
      });
      Object.assign(roles, cliRolesFrom(routing.decisions));
      const maxRetries = Math.max(0, Math.floor(options.maxVerifierRetries || 0));
      for (let retry = 1; retry <= maxRetries; retry++) {
        const stepped = await routeModelsForRun({
          config: routingConfig,
          effort: options.effortLevel,
          mode,
          roles: ['manager', 'worker'],
          rating,
          escalation: workEscalation(startEscalation + retry),
          signal: opts.signal,
        });
        retryRoles.push(cliRolesFrom(stepped.decisions));
      }
      opts.onRouting?.(routing);
    } catch (err) {
      console.warn('[Ergo CLI Task] Model routing failed; launching with CLI defaults:', err);
    }

    return {
      cmd: effectiveCli.command,
      cliName: effectiveCli.name || effectiveCli.command,
      extraArgs: effectiveCli.extraArgs || '',
      env,
      hasApiKey: hasApiKeyForCli,
      smallModel: smallModelCallConfig(aiConfig),
      cwd: resolveProjectCwd(),
      roles,
      compaction: activeKey?.contextCompaction ?? aiConfig.contextCompaction,
      ...(retryRoles.length ? { retryRoles } : {}),
      startEscalation,
    };
  };

  // ─── CLI agent runs (manager / workers / verifier PTYs, completion log) ───
  const { terminalSessions, api: cliRuns } = useCliAgentRuns({
    tasksRef,
    briefsRef,
    taskExecutionStepsRef,
    setTaskExecutionSteps,
    runningJobsRef,
    setRunningJobs,
    setExecutingTaskId,
    agentPipelineOptionsRef,
    syncAndSaveProject: (newTasks, newBriefs, immediate) => syncAndSaveProject(newTasks, newBriefs, immediate ?? true),
    persistRunningJobsDoc: () => persistRunningJobsDoc(),
    showToast,
    dismissToast: handleDismissToast,
    openTask: (taskId) => {
      setSelectedTaskId(taskId);
      setIsAiPanelOpen(true);
    },
    prepareLaunch: prepareCliLaunch,
    projectId: activeProjectId,
    dataProjectIdRef: loadedProjectIdRef,
    // A CLI manager's question.md uses the same question card as the in-app pipeline's ask_human.
    requestHumanInput: (taskId, prompt) =>
      new Promise<string>((resolve) => {
        const wrappedResolve = (answer: string) => {
          if (pendingHumanInputsRef.current[taskId]?.resolve === wrappedResolve) delete pendingHumanInputsRef.current[taskId];
          resolve(answer);
        };
        pendingHumanInputsRef.current[taskId] = { prompt, resolve: wrappedResolve };
        setPendingHumanInputs((prev) => ({ ...prev, [taskId]: { prompt, resolve: wrappedResolve } }));
      }),
    cancelHumanInput: (taskId) => {
      const drop = <T,>(rec: Record<string | number, T>) => {
        const next = { ...rec };
        for (const k of Object.keys(next)) if (String(k) === String(taskId)) delete next[k];
        return next;
      };
      pendingHumanInputsRef.current = drop(pendingHumanInputsRef.current);
      setPendingHumanInputs(drop);
    },
  });
  cliRunsRef.current = cliRuns;

  // Related-task search index: the bridge keeps a vector index of the open project's workspace (tasks, subtasks,
  // freeform text), synced after edits. No project id while a newly opened project's data is still loading, so
  // the previous project's tasks are never indexed under the new id.
  const workspaceSwimLanes = activeProject?.swimLanes;
  // How the active profile pays, for the task cost card: API key → real cost; subscription CLI → API-equivalent value
  // plus the plan's usage limits; Ollama → tokens only.
  const taskBilling = useMemo<TaskBilling>(() => {
    if (aiConfig.provider === 'ollama') return { kind: 'local' };
    if (isSubscriptionTarget(aiConfig)) {
      const cli = resolveCliBinary(aiConfig).toLowerCase().replace(/^.*[\\/]/, '');
      const label = cli === 'claude' ? 'Claude' : cli === 'codex' ? 'ChatGPT' : cli === 'agy' ? 'Gemini' : cli;
      return { kind: 'subscription', cli, label };
    }
    return { kind: 'api' };
  }, [aiConfig]);

  // Auto mode learning (config/model-calibration.json): each run's outcome record, written onto its brief when the
  // run ends (or a follow-up ends), feeds the table once; prompt-box messages that judge the model are classified.
  const appStartedAtRef = useRef(new Date().toISOString());
  const calibratedRunsRef = useRef(new Set<string>());
  useEffect(() => startSteeringCalibration(() => aiConfigRef.current), []);
  // Learned rules: feedback that states a lasting requirement becomes a project rule, saved right away and shown with
  // Undo (a reinforced rule needs no toast). Runs get the rules through the related-tasks call.
  useEffect(
    () =>
      startInsightCapture({
        getAiConfig: () => aiConfigRef.current,
        resolve: (message) => {
          const projectId = message.projectId || loadedProjectIdRef.current || '';
          if (!projectId) return null;
          // The task's data is only at hand while its project is the loaded one.
          const loaded = projectId === loadedProjectIdRef.current;
          const task = loaded ? tasksRef.current.find((t) => String(t.id) === message.taskId) : undefined;
          const brief = loaded
            ? briefsRef.current.find((b) => b.sourceTaskId != null && String(b.sourceTaskId) === message.taskId)
            : undefined;
          const taskTitle = message.taskTitle || task?.title || `Task #${message.taskId}`;
          // Mid-run, the saved completion record belongs to an earlier run: not what this feedback is about.
          const summary = message.phase === 'post-run' ? brief?.completion || '' : '';
          return { projectId, taskTitle, ...(summary ? { summary } : {}) };
        },
        onLearned: (projectId, result) => {
          const shown = result.changes.filter((c) => c.kind !== 'confirmed');
          if (shown.length === 0) return;
          const line = (c: InsightChange) =>
            `${c.kind === 'added' ? 'New' : c.kind === 'deleted' ? 'Dropped' : 'Updated'}: ${c.insight.text}`;
          showToast({
            type: 'info',
            title: shown.length === 1 ? 'Ergo learned a project rule' : `Ergo changed ${shown.length} project rules`,
            message: shown.map(line).join('\n'),
            duration: 15000,
            actions: [
              {
                label: 'Undo',
                variant: 'secondary',
                icon: <Undo2 size={13} />,
                onClick: () => {
                  void undoInsightChanges(projectId, result.changes).catch((err) =>
                    showToast({ type: 'error', title: 'Could not undo', message: err instanceof Error ? err.message : String(err), duration: 6000 })
                  );
                },
              },
              {
                label: 'Edit rules',
                variant: 'secondary',
                onClick: () => setSettingsPage('rules'),
              },
            ],
          });
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  useEffect(() => {
    for (const b of briefs) {
      const rec = b.lastRunOutcome;
      // Records from before this session were already counted (or predate calibration).
      if (!rec || rec.at < appStartedAtRef.current) continue;
      const key = `${rec.runId}|${rec.at}`;
      if (calibratedRunsRef.current.has(key)) continue;
      calibratedRunsRef.current.add(key);
      recordRunCalibration({
        runId: rec.runId,
        taskId: String(b.sourceTaskId ?? b.id),
        projectId: activeProjectId,
        family: rec.family,
        rating: rec.rating,
        outcome: rec.outcome,
        start: rec.startModels ?? rec.models,
        end: rec.models,
        usage: b.totalUsage,
      });
    }
  }, [briefs, activeProjectId]);

  useWorkspaceMemorySync({
    projectId: loadedProjectIdRef.current === activeProjectId ? activeProjectId : null,
    tasks,
    briefs,
    swimLanes: workspaceSwimLanes || EMPTY_SWIM_LANES,
  });

  // AI Assistant Undo Snapshot State (Supports Ctrl+Z & Ask Ergo Undo)
  const [aiUndoSnapshot, setAiUndoSnapshot] = useState<{
    tasks: TaskItem[];
    briefs: AgentContextItem[];
    swimLanes?: SwimLaneDoc[];
  } | null>(null);

  const handleCapturePrompterUndoSnapshot = useCallback(() => {
    setAiUndoSnapshot({
      tasks: [...tasksRef.current],
      briefs: [...briefsRef.current],
      swimLanes: swimLanesRef.current ? [...swimLanesRef.current] : undefined,
    });
  }, []);

  const handleUndoAiChanges = useCallback(() => {
    if (!aiUndoSnapshot) return;
    const { tasks: restoredTasks, briefs: restoredBriefs, swimLanes: restoredLanes } = aiUndoSnapshot;
    syncAndSaveProjectRef.current(
      restoredTasks,
      restoredBriefs,
      true,
      archivedTasksRef.current,
      archivedBriefsRef.current,
      restoredLanes ?? swimLanesRef.current
    );
    setAiUndoSnapshot(null);
    showToast({
      type: 'info',
      title: 'Changes undone',
      message: 'Reverted previous Ask Ergo changes to your workspace.'
    });
  }, [aiUndoSnapshot, showToast]);

  // Global key listener for Ctrl+Z AI Undo when outside text inputs
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        const activeEl = document.activeElement;
        const isInput =
          activeEl instanceof HTMLInputElement ||
          activeEl instanceof HTMLTextAreaElement ||
          (activeEl && activeEl.getAttribute('contenteditable') === 'true');

        if (!isInput && aiUndoSnapshot) {
          e.preventDefault();
          handleUndoAiChanges();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [aiUndoSnapshot, handleUndoAiChanges]);

  // Backspace outside a text field is "Back" in some browsers, which left the workspace. It never navigates here.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Backspace') return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (target && (target.isContentEditable || target.closest('input, textarea, select'))) return;
      e.preventDefault();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Handler for creating a task in the AI side from a human task card or freeform text selection in a human swim lane
  const handleCreateTaskFromSelection = (
    selectedText: string,
    laneId: string,
    laneTitle: string,
    sourceTask?: TaskItem
  ) => {
    if (!selectedText || !selectedText.trim()) return;

    const cleanText = selectedText.trim();
    // Compute next unique item number for the AI brief
    const nextItemNumber = briefs.length > 0 ? Math.max(...briefs.map((b) => b.itemNumber || 0)) + 1 : 1;

    // Extract a concise, clean task title from the selection or source task
    let taskTitle = sourceTask?.title;
    if (!taskTitle) {
      const firstLine = cleanText.split('\n')[0].replace(/^[-*#\d.]+\s*/, '').replace(/^[~~`*_]+|[~~`*_]+$/g, '').trim();
      taskTitle = firstLine.length > 70 ? firstLine.slice(0, 67) + '...' : firstLine || `AI Task #${nextItemNumber}`;
    }

    const newId = sourceTask ? `brief_${sourceTask.id}` : `brief_freeform_${Date.now()}`;

    // Create the new AgentContextItem on the AI side with user context = cleanText and unique linkages
    const newBrief: AgentContextItem = {
      id: newId,
      sourceTaskId: sourceTask?.id,
      sourceLaneId: laneId,
      sourceLaneTitle: laneTitle,
      sourceContent: sourceTask ? undefined : cleanText,
      itemNumber: nextItemNumber,
      addedAt: new Date().toISOString(),
      title: taskTitle,
      status: sourceTask?.status || 'not_started',
      // Empty until a run's Summary step generates it. A freeform selection's text is kept in sourceContent.
      overview: '',
      buildAndVerification: '',
      completion: '',
      brief: '',
      built: '',
      validation: '',
      requiredMcps: sourceTask?.mcpRequired,
      selectedMcpTools: sourceTask?.mcpRequired,
    };

    // If a brief already exists for this exact sourceTaskId, update it instead of adding a duplicate
    const existingIndex = sourceTask?.id
      ? briefs.findIndex(
        (b) =>
          (b.sourceTaskId != null && b.sourceTaskId === sourceTask.id) ||
          b.title.trim().toLowerCase() === sourceTask.title.trim().toLowerCase()
      )
      : -1;

    let nextBriefs: AgentContextItem[];
    if (existingIndex >= 0) {
      nextBriefs = [...briefs];
      nextBriefs[existingIndex] = {
        ...nextBriefs[existingIndex],
        ...newBrief,
        id: nextBriefs[existingIndex].id || newBrief.id,
      };
    } else {
      nextBriefs = [...briefs, newBrief];
    }

    const selectId = sourceTask ? sourceTask.id : (newBrief.id || null);
    setSelectedTaskId(selectId);

    // Persist to state and workspace immediately
    syncAndSaveProject(tasks, nextBriefs, true);

    showToast({
      type: 'success',
      title: 'AI task added',
      message: `Added "${taskTitle}" to AI Workspace (${laneTitle}).`,
      duration: 3500,
    });
  };

  // Handler for explicitly updating configured MCP tools on a specific task / brief
  const handleUpdateTaskMcpTools = useCallback((taskId: string | number, toolNames: string[]) => {
    const nextTasks = tasksRef.current.map((t) => (String(t.id) === String(taskId) ? { ...t, mcpRequired: toolNames } : t));
    const nextBriefs = briefsRef.current.map((b) =>
      String(b.sourceTaskId) === String(taskId) || String(b.id) === String(taskId)
        ? { ...b, requiredMcps: toolNames, selectedMcpTools: toolNames }
        : b
    );
    syncAndSaveProjectRef.current(nextTasks, nextBriefs, true);
    showToast({
      type: 'success',
      title: 'MCP tools updated',
      message: toolNames.length === 0
        ? 'Cleared MCP tool constraints for task.'
        : `Assigned ${toolNames.length} MCP tool${toolNames.length === 1 ? '' : 's'} to this task.`,
      duration: 3000
    });
  }, [showToast]);

  // Terminate a running agent execution for a given task ID (in-place agent execution, tool loop, and embedded CLI agents)
  const syncAndSaveProjectRef = useRef(syncAndSaveProject);
  syncAndSaveProjectRef.current = syncAndSaveProject;
  const handleTerminateAgent = useCallback(async (taskId: string | number) => {
    stoppedByUserRef.current.add(String(taskId));
    // 1. Abort controller (exact match or stringified match) — also cancels a CLI launch still preparing its overview
    let foundController: AbortController | undefined;
    for (const [key, ctrl] of abortControllersRef.current.entries()) {
      if (String(key) === String(taskId)) {
        foundController = ctrl;
        abortControllersRef.current.delete(key);
        break;
      }
    }
    if (foundController) {
      try {
        foundController.abort();
      } catch { }
    }

    // 2. If there is any pending permission request waiting for approval, reject it explicitly so it never resolves true
    for (const [key, pending] of Object.entries(pendingPermissionsRef.current)) {
      if (String(key) === String(taskId)) {
        try {
          pending.resolve(false);
        } catch { }
        delete pendingPermissionsRef.current[key];
      }
    }

    // 3. If there is any pending Ollama fallback waiting, resolve it to terminate immediately
    for (const [key, pending] of Object.entries(pendingOllamaFallbacksRef.current)) {
      if (String(key) === String(taskId)) {
        try {
          pending.resolve('terminate');
        } catch { }
        delete pendingOllamaFallbacksRef.current[key];
      }
    }

    // 4. If there is any pending human input waiting, reject/cancel it
    for (const [key, pending] of Object.entries(pendingHumanInputsRef.current)) {
      if (String(key) === String(taskId)) {
        try {
          pending.resolve('');
        } catch { }
        delete pendingHumanInputsRef.current[key];
      }
    }

    // 5. Kill every CLI agent of the task. A CLI run that hasn't finished is paused by the run controller exactly
    //    where it was (steps, running job, task status; no completion log) so Resume can pick it up — nothing more
    //    to do for it here.
    const cliOutcome = cliRunsRef.current.stopCliRun(taskId);

    // 6. Remove from queue
    setQueuedTaskIds((prev) => prev.filter((id) => String(id) !== String(taskId)));
    queuedTaskIdsRef.current = queuedTaskIdsRef.current.filter((id) => String(id) !== String(taskId));

    // 7. Clean up pending UI prompts and toasts
    handleDismissToast(`perm-toast-${taskId}`);
    handleDismissToast(`ollama-toast-${taskId}`);
    const dropKey = <T,>(prev: Record<string | number, T>) => {
      const next = { ...prev };
      for (const k of Object.keys(next)) {
        if (String(k) === String(taskId)) delete next[k];
      }
      return next;
    };
    setPendingOllamaFallbacks(dropKey);
    setPendingPermissions(dropKey);
    setPendingHumanInputs(dropKey);

    // 'finalized' refers to a previous, finished run. If Stop just aborted a launch that was still preparing
    // (overview synthesis / model routing), fall through so executingTaskId and its running steps are cleaned up.
    if (cliOutcome === 'stopping' || (cliOutcome === 'finalized' && !foundController)) {
      persistRunningJobsDoc(runningJobsRef.current, queuedTaskIdsRef.current, briefsRef.current, taskExecutionStepsRef.current);
      return;
    }

    // In-app pipeline (or a CLI launch stopped before its agents started)
    setExecutingTaskId((cur) => (cur !== null && String(cur) === String(taskId) ? null : cur));

    const completedAt = new Date().toISOString();
    const cancelJob = (jobs: RunningJobInfo[]) =>
      jobs.map((j) =>
        String(j.taskId) === String(taskId) && (j.status === 'in_progress' || j.status === 'queued')
          ? { ...j, status: 'cancelled' as const, completedAt }
          : j
      );
    runningJobsRef.current = cancelJob(runningJobsRef.current);
    setRunningJobs((prev) => {
      const updated = cancelJob(prev);
      runningJobsRef.current = updated;
      return updated;
    });

    // Cancel running steps
    const cancelSteps = (rec: Record<string | number, ExecutionStep[]>) => {
      const steps = rec[taskId] || rec[String(taskId)] || [];
      return {
        ...rec,
        [taskId]: steps.map((s) =>
          s.status === 'running'
            ? { ...s, status: 'cancelled' as const, detail: 'Task execution terminated by user.' }
            : s
        ),
      };
    };
    taskExecutionStepsRef.current = cancelSteps(taskExecutionStepsRef.current);
    setTaskExecutionSteps((prev) => {
      const nextRecord = cancelSteps(prev);
      taskExecutionStepsRef.current = nextRecord;
      return nextRecord;
    });

    // 8. Update task status from in_progress back to partly_done (latest state, not a render closure). The token
    //    total so far is saved on the brief right away, so a Stop never drops it (the aborted run's result follows).
    const stoppedUsage = stepsTokenTotal(taskExecutionStepsRef.current[taskId] || taskExecutionStepsRef.current[String(taskId)]);
    const updatedTasks = tasksRef.current.map((t) =>
      String(t.id) === String(taskId)
        ? { ...t, status: 'partly_done' as TaskStatus, isDone: false }
        : t
    );
    const updatedBriefs = briefsRef.current.map((b) =>
      (b.sourceTaskId != null && String(b.sourceTaskId) === String(taskId)) ||
        (b.id != null && String(b.id) === String(taskId))
        ? { ...b, status: 'partly_done' as TaskStatus, ...(stoppedUsage ? { totalUsage: stoppedUsage } : {}) }
        : b
    );
    syncAndSaveProjectRef.current(updatedTasks, updatedBriefs, true);
  }, [handleDismissToast, persistRunningJobsDoc]);

  const handlePermissionChoice = (taskId: string | number, approved: PermissionDecision) => {
    handleDismissToast(`perm-toast-${taskId}`);

    let pending: { prompt: McpToolPermissionPrompt; resolve: (decision: PermissionDecision) => void } | undefined;
    for (const [key, val] of Object.entries(pendingPermissionsRef.current)) {
      if (String(key) === String(taskId)) {
        pending = val;
        delete pendingPermissionsRef.current[key];
        break;
      }
    }
    if (!pending) {
      for (const [key, val] of Object.entries(pendingPermissions)) {
        if (String(key) === String(taskId)) {
          pending = val;
          break;
        }
      }
    }

    if (pending) {
      pending.resolve(approved);
    }

    setPendingPermissions((prev) => {
      const next = { ...prev };
      for (const k of Object.keys(next)) {
        if (String(k) === String(taskId)) delete next[k];
      }
      return next;
    });
  };

  const handleHumanInputChoice = (taskId: string | number, answer: string) => {
    let pending: { prompt: HumanInputPrompt; resolve: (answer: string) => void } | undefined;
    for (const [key, val] of Object.entries(pendingHumanInputsRef.current)) {
      if (String(key) === String(taskId)) {
        pending = val;
        delete pendingHumanInputsRef.current[key];
        break;
      }
    }
    if (!pending) {
      for (const [key, val] of Object.entries(pendingHumanInputs)) {
        if (String(key) === String(taskId)) {
          pending = val;
          break;
        }
      }
    }

    if (pending) {
      pending.resolve(answer);
    }

    setPendingHumanInputs((prev) => {
      const next = { ...prev };
      for (const k of Object.keys(next)) {
        if (String(k) === String(taskId)) delete next[k];
      }
      return next;
    });
  };

  const handleOllamaFallbackChoice = (taskId: string | number, choice: OllamaFallbackChoice) => {
    handleDismissToast(`ollama-toast-${taskId}`);

    // If terminate, abort agent execution immediately
    if (choice === 'terminate') {
      handleTerminateAgent(taskId);
      return;
    }

    let pending: { prompt: OllamaFallbackPrompt; resolve: (choice: OllamaFallbackChoice) => void } | undefined;
    for (const [key, val] of Object.entries(pendingOllamaFallbacksRef.current)) {
      if (String(key) === String(taskId)) {
        pending = val;
        delete pendingOllamaFallbacksRef.current[key];
        break;
      }
    }
    if (!pending) {
      for (const [key, val] of Object.entries(pendingOllamaFallbacks)) {
        if (String(key) === String(taskId)) {
          pending = val;
          break;
        }
      }
    }

    if (pending) {
      // Find existing cloud key if available
      const cloudKey = userApiKeys.find((k) => k.provider !== 'ollama' && k.provider !== 'none' && k.provider !== 'mock');
      if (cloudKey) {
        handleSelectUserKey(cloudKey.id);
      } else {
        // Open credentials modal so user can configure / connect cloud provider
        setSettingsPage('models');
      }
      pending.resolve('switch_cloud');
    }

    setPendingOllamaFallbacks((prev) => {
      const next = { ...prev };
      for (const k of Object.keys(next)) {
        if (String(k) === String(taskId)) delete next[k];
      }
      return next;
    });
  };

  // Trigger In-Place Task Execution
  // If a CLI agent is configured, spawn a terminal session inside the Build & Verification card.
  // Otherwise, run executeTaskWithAi in place and stream logs directly into Build & Verification and Completion.
  const handleExecuteTask = async (task: TaskItem, execOpts?: ExecuteTaskOpts) => {
    setSelectedTaskId(task.id);
    // A follow-up from the prompt box continues the task's last in-app run instead of starting it over.
    const followUp = typeof execOpts?.followUp === 'string' && execOpts.followUp.trim() ? execOpts.followUp.trim() : '';
    // The user's one-time notes from the Run dialog: every agent of this run gets them; the task and brief don't.
    const runNotes = !followUp && typeof execOpts?.runNotes === 'string' ? execOpts.runNotes.trim() : '';
    const runNotesStep = (runId: string): ExecutionStep => ({
      id: `step-run-notes-${task.id}-${runId}`,
      taskId: task.id,
      time: new Date().toLocaleTimeString(),
      stage: 'human_input',
      agentRole: 'manager',
      title: 'Your notes for this run',
      detail: `You: "${runNotes}"\n\n↳ Every agent of this run gets them. Later runs don't.`,
      status: 'success',
    });

    const activeKey = userApiKeys.find((k) => k.id === activeKeyId);
    const effectiveCli = getEffectiveCliAgent(activeKey, cliAgentConfig);

    // If using in-place AI execution (no CLI agent configured), verify active AI configuration
    if (!effectiveCli?.command) {
      const pMeta = activeKey ? SUPPORTED_AI_PROVIDERS.find((p) => p.id === activeKey.provider) : undefined;
      const requiresKey = pMeta ? pMeta.requiresKey !== false : true;
      const isSubscription =
        activeKey?.authMode === 'cli_subscription' ||
        activeKey?.apiKey === 'cli_subscription_active' ||
        activeKey?.provider === 'cli_subscription';
      const hasValidKey = !!(
        activeKey &&
        (isSubscription || !requiresKey || (activeKey.apiKey && activeKey.apiKey.trim().length > 0))
      );

      if (!hasValidKey) {
        // Runs the user starts are checked before anything is created (ensureAiProfileForRun); this catches the rest
        // (scheduled runs, the assistant's tools).
        // eslint-disable-next-line @typescript-eslint/no-use-before-define
        warnNoAiProfile();
        return false;
      }
    }

    // Brief lookup against the LATEST briefs (this handler may be a stale closure, e.g. from a sequence run).
    const findBriefFor = (t: TaskItem): AgentContextItem | undefined => {
      const list = briefsRef.current;
      return (
        list.find((b) => b.sourceTaskId != null && String(b.sourceTaskId) === String(t.id)) ||
        list.find((b) => b.title.trim().toLowerCase() === t.title.trim().toLowerCase()) ||
        list.find((b) => b.sourceTaskId == null && String(b.itemNumber) === String(t.id))
      );
    };
    const latestTaskFor = (t: TaskItem): TaskItem => tasksRef.current.find((x) => String(x.id) === String(t.id)) || t;

    // A CLI run stopped partway resumes exactly where it stopped (Start over launches a new run instead).
    if (effectiveCli?.command && !execOpts?.startOver && cliRunsRef.current.isCliRunPaused(task.id)) {
      const resumed = await cliRunsRef.current.resumeCliRun(task.id);
      if (!resumed.ok) {
        showToast({ type: 'error', title: 'Could not resume task', message: `"${task.title}": ${resumed.error}`, duration: 8000 });
      } else if (runNotes) {
        // The resumed manager already has its prompt: the notes reach it as a message.
        void cliRunsRef.current.sendUserMessage(task.id, `Notes from the user for the rest of this run: ${runNotes}`);
      }
      return resumed.ok;
    }

    if (effectiveCli?.command) {
      // Prompt-box messages sent while this launch is prepared are delivered to the manager once it has started.
      cliLaunchingRef.current.add(String(task.id));
      let cliLaunched = false;
      try {
        // A Stop of the previous run may still be finalizing; this launch owns the task from here on.
        cliRunsRef.current.supersedeFinishedRun(task.id);
        setExecutingTaskId(task.id);

        // Remove from queued tasks
        setQueuedTaskIds((prev) => prev.filter((id) => String(id) !== String(task.id)));
        queuedTaskIdsRef.current = queuedTaskIdsRef.current.filter((id) => String(id) !== String(task.id));

        // Stop pressed while the overview is still being generated cancels the launch.
        const launchController = new AbortController();
        abortControllersRef.current.set(task.id, launchController);
        const releaseLaunchController = () => {
          if (abortControllersRef.current.get(task.id) === launchController) abortControllersRef.current.delete(task.id);
        };

        const runId = makeCliRunId(task.id);
        const overviewStepId = `step-overview-${task.id}-${runId}`;
        const setTaskSteps = (steps: ExecutionStep[]) => {
          const apply = (rec: Record<string | number, ExecutionStep[]>) => ({ ...rec, [task.id]: steps });
          taskExecutionStepsRef.current = apply(taskExecutionStepsRef.current);
          setTaskExecutionSteps((prev) => {
            const next = apply(prev);
            taskExecutionStepsRef.current = next;
            return next;
          });
        };

        let currentBrief = findBriefFor(task);
        // The overview merge below marks the brief in progress; a launch that fails restores this status.
        const priorBriefStatus = currentBrief ? currentBrief.status : null;
        const existingOverviewText = (currentBrief?.overview || currentBrief?.brief || '').trim();
        // A saved overview (generated by an earlier run, or written by the user) is reused as-is — no new Summary
        // call — unless the task's text changed since it was generated.
        const hasValidOverview = isOverviewReusable(currentBrief, latestTaskFor(task));
        let overviewText = hasValidOverview ? existingOverviewText : '';
        let overviewFailed = false;
        const autoModels = agentPipelineOptionsRef.current.modelSelection !== 'manual';

        // ── Context step: related tasks, stage 1 (local, zero tokens) ──
        const ctxStepBase: ExecutionStep = {
          id: `step-ctx-${task.id}-${runId}`,
          taskId: task.id,
          time: new Date().toLocaleTimeString(),
          stage: 'context',
          title: 'Context Assembly: Related Tasks',
          detail: `Finding related tasks in this project for "${task.title}"…`,
          status: 'running',
        };
        setTaskSteps([ctxStepBase]);
        // A run from the start begins a new timeline (the old follow-ups go with the old run's steps).
        if (currentBrief?.thread?.length) {
          const restarted = { ...currentBrief, thread: withCycleStarted(undefined, { n: 0, runId }) };
          syncAndSaveProjectRef.current(tasksRef.current, briefsRef.current.map((b) => (b === currentBrief ? restarted : b)), true);
          currentBrief = restarted;
        }
        const relatedRequest = buildRelatedTasksRequest(activeProjectId, latestTaskFor(task), currentBrief);
        const related: RelatedTasksResponse = await findRelatedTasksSoft(relatedRequest, { signal: launchController.signal });
        if (launchController.signal.aborted) return;
        // Run shape (one deliverable? verifier?): local model → tiny cloud model → heuristics. Never rejects; runs
        // alongside the overview call and the launch preparation, and is awaited just before launch.
        const runShapePromise: Promise<RunShapeDecision> = decideRunShape(latestTaskFor(task), aiConfigRef.current, {
          signal: launchController.signal,
        });
        const relatedCandidates = related.candidates || [];
        // Notes are selectable like tasks: selection, saving and the agents' context all use this pool.
        const relatedPool = relatedSelectionPool(relatedCandidates, related.notes || []);
        // The project's learned rules (same call) plus the user's rules for every task and this lane: the brief writer
        // and every agent of the run get them.
        const runRules = withScopedRules(related.insights, latestTaskFor(task).swimLaneId ?? currentBrief?.sourceLaneId);
        const projectRules = formatProjectRules(runRules);
        const relatedBaseline: AssembledBaselineContext = {
          query: [relatedRequest.title, ...(relatedRequest.subtasks || [])].join(' · '),
          threshold: 0,
          projectId: activeProjectId,
          memoryHits: [],
          guidelines: [],
          timestamp: new Date().toISOString(),
          relatedCandidates,
          relatedNotes: related.notes || [],
        };
        let ctxStep: ExecutionStep = {
          ...ctxStepBase,
          title: 'Context Assembly & Task Spec',
          detail: [describeRelatedSearch(related), describeProjectRules(runRules)].filter(Boolean).join(' '),
          status: 'success',
          baselineContext: relatedBaseline,
        };
        // The task's /skill and @file commands: the brief writer is told what they are, the manager gets them in full.
        const taskReferences = await resolveTaskReferences(latestTaskFor(task), currentBrief, getWorkspaceSkills(), resolveProjectCwd());
        if (launchController.signal.aborted) return;
        if (taskReferences) ctxStep = { ...ctxStep, detail: `${ctxStep.detail}\n\nTask commands:\n${describeTaskReferences(taskReferences)}` };
        // Stage 2 (selection): made by the overview call below, or the selection saved with a reused overview.
        let selectedRelatedTaskIds: string[] | undefined;
        // The user's prompt-box messages that went into the brief (CLI runs; see absorbBriefMessages).
        const briefDirection: string[] = [];
        if (hasValidOverview) {
          selectedRelatedTaskIds = resolveSavedRelatedIds(currentBrief?.overviewDocument, relatedPool);
        }

        // First run (or the task changed): generate the Overview before launching so the card fills in on start.
        if (!hasValidOverview) {
          setTaskSteps([
            ctxStep,
            {
              id: overviewStepId,
              taskId: task.id,
              time: new Date().toLocaleTimeString(),
              stage: 'overview',
              agentRole: 'summary',
              title: 'Summary AI: Building Task Overview & Acceptance Criteria',
              detail: `Synthesizing task overview, acceptance criteria, and workspace context for "${task.title}"...`,
              status: 'running',
            },
          ]);

          try {
            const relatedCandidatesPrompt =
              relatedCandidates.length > 0 || (related.notes || []).length > 0
                ? formatRelatedCandidatesForPrompt(relatedCandidates, related.notes || [])
                : '';
            // Prior knowledge from memory (earlier runs' notes, completed tasks) goes to the brief writer, never
            // straight to the manager: the brief carries what bears on the task.
            const priorKnowledge = formatPriorKnowledge(await prefetchPromptMemory(activeProjectId, taskMemoryQuery(latestTaskFor(task))));
            if (launchController.signal.aborted) return;
            // Prompt-box messages sent before or while the brief is written go into the brief (instead of waiting for
            // the manager); one that arrives during the call has the brief written again with every message so far.
            const absorbBriefMessages = (): number => {
              const waiting = preLaunchMessagesRef.current.get(String(task.id)) || [];
              preLaunchMessagesRef.current.delete(String(task.id));
              for (const m of waiting) {
                briefDirection.push(m.text);
                recordSteeringMessage({ taskId: String(task.id), runId, role: 'summary', text: m.text, phase: 'mid-run', projectId: activeProjectId, taskTitle: task.title });
                m.opts.onDelivered?.();
              }
              return waiting.length;
            };
            absorbBriefMessages();
            let synced: Awaited<ReturnType<typeof syncTaskOverviewWithAi>>;
            for (let pass = 0; ; pass++) {
              synced = await syncTaskOverviewWithAi(
                latestTaskFor(task),
                // Unstamped text (a draft, or a freeform brief's source text) is still useful input for the Summary.
                existingOverviewText || currentBrief?.sourceContent || '',
                activeProject,
                // Auto model selection writes the overview with the tiny model (it also rates the task for the picks).
                autoModels ? tinyCloudCallConfig(aiConfig) ?? aiConfig : aiConfig,
                mcpServers,
                {
                  relatedCandidatesPrompt,
                  priorKnowledge,
                  referencesNote: formatReferenceNoteForBrief(taskReferences),
                  projectRules,
                  ...(briefDirection.length ? { userDirection: briefDirection.join('\n\n') } : {}),
                }
              );
              if (launchController.signal.aborted) return;
              if (pass >= 2 || absorbBriefMessages() === 0) break;
              setTaskSteps([
                ctxStep,
                {
                  id: overviewStepId,
                  taskId: task.id,
                  time: new Date().toLocaleTimeString(),
                  stage: 'overview',
                  agentRole: 'summary',
                  title: 'Summary AI: Rewriting the Brief with Your Message',
                  detail: 'You sent a message while the brief was being written: writing it again with your direction…',
                  status: 'running',
                },
              ]);
            }
            const syncedOverview = synced.overview;
            // Bridge offline: no selection was possible (undefined, not "none needed"). The model skipped the question:
            // fall back to the candidates that clearly stand out locally.
            selectedRelatedTaskIds = !related.success
              ? undefined
              : synced.relatedSelectionMade
                ? validateRelatedTaskIds(synced.relatedTaskIds, relatedPool)
                : strictRelatedFallback(relatedPool);

            // Merge into the LATEST briefs (by String ids) and persist right away so the card fills in now.
            const latestBriefs = briefsRef.current;
            const latestBrief = findBriefFor(task);
            const updatedBrief: AgentContextItem = {
              ...latestBrief,
              id: latestBrief?.id || `brief_${task.id}`,
              addedAt: latestBrief?.addedAt || new Date().toISOString(),
              sourceTaskId: task.id,
              sourceLaneId: task.swimLaneId || latestBrief?.sourceLaneId,
              itemNumber: latestBrief?.itemNumber,
              title: task.title,
              status: 'in_progress',
              ...stampOverview(latestTaskFor(task), 'generated', syncedOverview, {
                raw: syncedOverview,
                ...(selectedRelatedTaskIds ? savedRelatedSelection(relatedPool, selectedRelatedTaskIds) : {}),
                ...(synced.taskRating ? { taskRating: synced.taskRating } : {}),
              }),
              buildAndVerification: latestBrief?.buildAndVerification || latestBrief?.built || '',
              completion: latestBrief?.completion || '',
              built: latestBrief?.built || '',
              validation: latestBrief?.validation || '',
              humanReview: latestBrief?.humanReview || '',
              followUps: latestBrief?.followUps || '',
            };
            const nextBriefs = latestBrief
              ? latestBriefs.map((b) => (b === latestBrief ? updatedBrief : b))
              : [...latestBriefs, updatedBrief];
            syncAndSaveProjectRef.current(tasksRef.current, nextBriefs, true);
            currentBrief = updatedBrief;
            overviewText = syncedOverview.trim();
          } catch (err) {
            if (launchController.signal.aborted) return;
            overviewFailed = true;
            // The brief never got the user's messages: the manager gets them instead.
            if (briefDirection.length > 0) {
              const key = String(task.id);
              preLaunchMessagesRef.current.set(key, [...briefDirection.map((text) => ({ text, opts: {} })), ...(preLaunchMessagesRef.current.get(key) || [])]);
              briefDirection.length = 0;
            }
            if (related.success) selectedRelatedTaskIds = strictRelatedFallback(relatedPool);
            console.warn('[Ergo CLI Task] Overview generation error, continuing with fallback:', err);
          }
        }
        if (launchController.signal.aborted) return;

        // Auto model selection: the task rating comes with the overview (this run's, or the one saved with it). An
        // overview without one (saved before ratings existed, written by the user, or the line was missing) is rated
        // once by the tiny model (else heuristics) and the rating saved with it, so reruns don't ask again.
        let taskRating: TaskRating | undefined = overviewFailed
          ? undefined
          : findBriefFor(task)?.overviewDocument?.taskRating ?? currentBrief?.overviewDocument?.taskRating;
        if (autoModels && !taskRating) {
          taskRating = await rateTask(latestTaskFor(task), aiConfigRef.current, { signal: launchController.signal, overview: overviewText });
          if (launchController.signal.aborted) return;
          const ratedBrief = findBriefFor(task);
          if (ratedBrief && overviewText) {
            const withRating: AgentContextItem = {
              ...ratedBrief,
              overviewDocument: { ...(ratedBrief.overviewDocument ?? overviewDocumentFor(ratedBrief)), taskRating },
            };
            syncAndSaveProjectRef.current(tasksRef.current, briefsRef.current.map((b) => (b === ratedBrief ? withRating : b)), true);
            currentBrief = withRating;
          }
        }

        const overviewDocument: OverviewDocument | undefined = !overviewText
          ? undefined
          : hasValidOverview && currentBrief
            ? {
              ...overviewDocumentFor(currentBrief),
              // The selection resolved for this run (by title, so it survives task reordering).
              ...(selectedRelatedTaskIds ? savedRelatedSelection(relatedPool, selectedRelatedTaskIds) : {}),
            }
            : currentBrief?.overviewDocument || { raw: overviewText };
        const overviewStep: ExecutionStep = {
          id: overviewStepId,
          taskId: task.id,
          time: new Date().toLocaleTimeString(),
          stage: 'overview',
          agentRole: 'summary',
          title: 'Summary AI: Working Brief for the Manager',
          detail: hasValidOverview
            ? 'Reusing the saved overview from an earlier run (no new Summary call). Edit the task to regenerate it.'
            : overviewFailed || !overviewText
              ? 'Overview generation failed; the agent works from the task title and checklist.'
              : 'Folded the task and its related tasks into a short working brief: the manager works from it.' +
              briefDirection.map((text) => `\n\n↳ You: "${text}" — written into the brief.`).join(''),
          status: overviewText ? 'success' : 'warning',
          ...(overviewDocument ? { overviewDocument } : {}),
        };
        // Undefined (no selection made: failed overview call, bridge offline, or an overview saved before selections
        // existed) shows the candidates only.
        if (selectedRelatedTaskIds) {
          const n = selectedRelatedTaskIds.length;
          ctxStep = {
            ...ctxStep,
            detail: `${ctxStep.detail} ${hasValidOverview ? 'Reused the saved selection' : 'Summary selected'}: ${n} related task${n === 1 ? '' : 's'}.`,
            baselineContext: { ...relatedBaseline, selectedRelatedTaskIds },
          };
        }
        const relatedContext =
          selectedRelatedTaskIds && selectedRelatedTaskIds.length > 0 && relatedPool.length > 0
            ? formatSelectedRelatedContext(relatedPool, selectedRelatedTaskIds).trim()
            : '';
        // A working brief already carries these tasks' facts; its prompts list them by name only.
        const relatedSources = relatedContext ? formatRelatedSourcesLine(relatedPool, selectedRelatedTaskIds || []) : '';
        setTaskSteps([ctxStep, overviewStep]);

        let routingStep: ExecutionStep | null = null;
        const [launch, runShape] = await Promise.all([
          prepareCliLaunch(latestTaskFor(task), findBriefFor(task) || currentBrief, {
            rating: taskRating,
            signal: launchController.signal,
            onRouting: (routing) => {
              routingStep = {
                id: `step-routing-${task.id}-${runId}`,
                taskId: task.id,
                time: new Date().toLocaleTimeString(),
                stage: 'context',
                title: `Models ${routing.mode === 'auto' ? 'Auto' : 'Manual'} · Effort ${EFFORT_LABELS[agentPipelineOptionsRef.current.effortLevel]}`,
                detail: [describeRouting(routing), describeRerunEscalation(findBriefFor(task) || currentBrief)].filter(Boolean).join('\n'),
                status: 'success',
              };
              console.log(`[Ergo CLI Task] Model routing:\n${routingStep.detail}`);
            },
          }),
          runShapePromise,
        ]);
        if (launchController.signal.aborted) return;
        releaseLaunchController();
        if (!launch) {
          setExecutingTaskId((cur) => (cur !== null && String(cur) === String(task.id) ? null : cur));
          showToast({
            type: 'warning',
            title: 'No CLI agent',
            message: 'The active AI profile has no CLI agent configured.',
            duration: 5000,
          });
          return;
        }

        // Verifier runs when the task's menu switch is on (on by default) and the AI determined it is necessary.
        // Settings stay the upper bound for worker delegation: the decision can only reduce it.
        const pipelineOptions = agentPipelineOptionsRef.current;
        const taskNeedsVerifier = runShape.needsVerifier || Boolean((findBriefFor(task) || currentBrief)?.overviewDocument?.requiresVerifier);
        const userVerifierSetting = (findBriefFor(task) || currentBrief)?.verification !== false;
        const verifierEnabled = userVerifierSetting && taskNeedsVerifier;
        const maxWorkers = runShape.single ? 1 : Math.max(1, Math.min(8, Math.floor(pipelineOptions.maxConcurrentAgents || 1)));
        const runPlanNote = describeRunShape(runShape, { verifierEnabled, maxWorkers });
        console.log(`[Ergo CLI Task] ${runPlanNote}`);

        cliLaunched = await cliRuns.launchCliRun({
          task: latestTaskFor(task),
          brief: findBriefFor(task) || currentBrief,
          launch,
          runId,
          preSteps: [ctxStep, ...(runNotes ? [runNotesStep(runId)] : []), overviewStep, ...(routingStep ? [routingStep] : [])],
          priorBriefStatus,
          ...(relatedContext ? { relatedContext } : {}),
          ...(relatedSources ? { relatedSources } : {}),
          ...(projectRules ? { projectRules } : {}),
          ...(runNotes ? { runNotes } : {}),
          ...(taskReferences ? { references: taskReferences } : {}),
          verifierEnabled,
          needsVerifier: taskNeedsVerifier,
          maxWorkers,
          runPlanNote,
        });
      } finally {
        finishCliLaunch(task.id, cliLaunched);
      }
      return cliLaunched;
    } else {
      // In-Place AI Task Execution
      setExecutingTaskId(task.id);

      // Prompt box: messages sent while this run works reach its agent loops at their next round boundary.
      const steeringKey = String(task.id);
      const steering = new SteeringQueue((delivery) => {
        recordSteeringMessage({
          taskId: String(task.id),
          runId: delivery.runId,
          role: delivery.role,
          text: delivery.item.text,
          phase: 'mid-run',
          projectId: activeProjectId,
          taskTitle: task.title,
        });
        const who =
          delivery.role === 'worker'
            ? `worker ${delivery.pieceId || ''}`.trim()
            : delivery.role === 'summary'
              ? 'brief writer (the brief is written with it)'
              : delivery.role === 'verifier'
                ? 'Verifier'
                : 'manager';
        upsertTaskStep(task.id, {
          id: `step-steer-${delivery.item.id}`,
          status: 'success',
          detail: `You: "${delivery.item.text}"\n\n↳ Delivered to the ${who} at its next step.`,
        });
        const callbacks = steeringCallbacksRef.current.get(delivery.item.id);
        steeringCallbacksRef.current.delete(delivery.item.id);
        callbacks?.onDelivered?.();
      });
      pipelineSteeringRef.current.set(steeringKey, steering);
      let pipelineEndedCleanly = false;

      // Remove from queued tasks
      setQueuedTaskIds((prev) => prev.filter((id) => String(id) !== String(task.id)));
      queuedTaskIdsRef.current = queuedTaskIdsRef.current.filter((id) => String(id) !== String(task.id));

      // Register in-place job in running jobs
      const newInPlaceJob: RunningJobInfo = {
        id: `job_ai_${task.id}_${Date.now()}`,
        taskId: task.id,
        taskTitle: task.title,
        type: 'in_place',
        status: 'in_progress',
        startedAt: new Date().toISOString(),
      };

      setRunningJobs((prev) => {
        const filtered = prev.filter((j) => String(j.taskId) !== String(task.id));
        const updated = [...filtered, newInPlaceJob];
        runningJobsRef.current = updated;
        persistRunningJobsDoc(updated, queuedTaskIdsRef.current, briefsRef.current, taskExecutionStepsRef.current);
        return updated;
      });

      const currentTask = latestTaskFor(task);
      const currentBrief = findBriefFor(task);

      const isResuming = !execOpts?.startOver && (currentTask.status === 'partly_done' ||
        (currentBrief && (currentBrief.status === 'partly_done' || Boolean(currentBrief.buildAndVerification && currentBrief.buildAndVerification.trim().length > 0))));
      // A resumed run (its steps are appended to the earlier ones) or a follow-up adds to the task's token total so
      // far instead of counting from 0 again; a fresh run or Start over starts a new count.
      const priorTokens = followUp || isResuming
        ? extractTaskTokenSummary(currentTask, currentBrief, taskExecutionStepsRef.current[task.id] || taskExecutionStepsRef.current[String(task.id)])
        : undefined;
      const baseUsage = priorTokens?.hasUsage ? priorTokens.totalUsage : undefined;
      // The task's timeline: a follow-up is the next cycle, a run from the start (or a resume of one) is cycle 0.
      const cycleStartedAt = new Date().toISOString();
      const cycleN = followUp
        ? nextCycleNumber(currentBrief, taskExecutionStepsRef.current[task.id] || taskExecutionStepsRef.current[String(task.id)] || [])
        : 0;

      setTaskExecutionSteps((prev) => {
        const existing = prev[task.id] || prev[String(task.id)] || [];
        if (followUp) {
          // A follow-up continues the run: its steps are appended after the earlier run's.
          const settled = existing.map((s) => (s.status === 'running' ? { ...s, status: 'cancelled' as const } : s));
          const next = {
            ...prev,
            [task.id]: [
              ...settled,
              {
                id: `step-followup-${Date.now()}`,
                cycle: cycleN,
                stage: 'human_input' as const,
                agentRole: 'manager' as const,
                title: 'Follow-up: continuing the task',
                detail: `You: "${followUp}"\n\nContinuing the last run from where it left off (no new overview or model routing).`,
                status: 'success' as const,
                time: new Date().toLocaleTimeString(),
                taskId: task.id,
              } as ExecutionStep,
            ],
          };
          taskExecutionStepsRef.current = next;
          return next;
        }
        if (isResuming && existing.length > 0) {
          const priorCleaned = existing.map((s) => (s.status === 'running' ? { ...s, status: 'cancelled' as const } : s));
          return {
            ...prev,
            [task.id]: [
              ...priorCleaned,
              {
                id: `step-resume-${Date.now()}`,
                stage: 'context' as const,
                title: 'Resuming task execution',
                detail: 'Picking back up with the task where it was left off…',
                status: 'running' as const,
                time: new Date().toLocaleTimeString(),
                taskId: task.id,
              } as ExecutionStep
            ]
          };
        }
        return { ...prev, [task.id]: [] };
      });

      if (runNotes) upsertTaskStep(task.id, { ...runNotesStep(Date.now().toString(36)), cycle: cycleN });

      // Pre-generate the in-app runId so the timeline can bind git checkpoints/diffs from the start of the run.
      const priorPipelineRunId =
        recallPipelineRun(pipelineRunKey(activeProject, task.id))?.runId ||
        (currentBrief?.lastRunOutcome?.runId && !currentBrief.lastRunOutcome.runId.startsWith(`${task.id}-`)
          ? currentBrief.lastRunOutcome.runId
          : '');
      const inAppRunId =
        followUp && priorPipelineRunId
          ? priorPipelineRunId
          : `${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 5)}`;

      // Set task status to in_progress
      const inProgressTasks = tasksRef.current.map((t) => (String(t.id) === String(task.id) ? { ...t, status: 'in_progress' as const } : t));
      tasksRef.current = inProgressTasks;
      setTasks(inProgressTasks);
      // Open the cycle on the timeline (a resumed run keeps its cycle 0).
      if (currentBrief && (followUp || !isResuming)) {
        const nextBriefs = briefsRef.current.map((b) =>
          b === currentBrief
            ? { ...b, thread: withCycleStarted(b.thread, { n: cycleN, runId: inAppRunId, startedAt: cycleStartedAt, ...(followUp ? { message: followUp } : {}) }) }
            : b
        );
        syncAndSaveProjectRef.current(inProgressTasks, nextBriefs, true);
      }

      let controller: AbortController | null = null;
      try {
        // Create a new AbortController for this execution so the user can terminate it
        controller = new AbortController();
        abortControllersRef.current.set(task.id, controller);

        const runPipeline = followUp
          ? (...args: Parameters<typeof executeTaskWithAi>) =>
            continueTaskWithAi(args[0], args[1], args[2], args[3], args[4], followUp, args[5], args[6], args[7], args[8], args[9], args[10])
          : executeTaskWithAi;
        const res = await runPipeline(
          currentTask,
          currentBrief,
          activeProject,
          aiConfig,
          mcpServers,
          (rawStepUpdate) => {
            const stepUpdate: ExecutionStep = { ...rawStepUpdate, cycle: cycleN };
            setTaskExecutionSteps((prev) => {
              const existing = prev[task.id] || prev[String(task.id)] || [];
              const idx = existing.findIndex((s) => s.id === stepUpdate.id);
              let next: ExecutionStep[];
              if (idx !== -1) {
                next = [...existing];
                next[idx] = stepUpdate;
              } else {
                next = [...existing, stepUpdate];
              }
              // If a resume step was running and this new step started, mark the resume step as success
              if (!stepUpdate.id.startsWith('step-resume-')) {
                next = next.map((s) =>
                  s.id.startsWith('step-resume-') && s.status === 'running'
                    ? { ...s, status: 'success' as const }
                    : s
                );
              }
              if (stepUpdate.status === 'error' || stepUpdate.status === 'cancelled') {
                next = next.map((s) =>
                  s.id !== stepUpdate.id && s.status === 'running'
                    ? { ...s, status: stepUpdate.status === 'cancelled' ? 'cancelled' : 'error' }
                    : s
                );
              }
              const nextRecord = { ...prev, [task.id]: next };
              taskExecutionStepsRef.current = nextRecord;

              // Debounce persisting execution steps to RUNNING_JOBS.json
              if (stepSaveTimerRef.current) {
                clearTimeout(stepSaveTimerRef.current);
              }
              stepSaveTimerRef.current = setTimeout(() => {
                persistRunningJobsDoc(undefined, undefined, undefined, nextRecord);
              }, 600);

              return nextRecord;
            });

            // If Summary AI finished with an overview document, populate the live brief immediately (and persist it)
            if (stepUpdate.stage === 'overview' && stepUpdate.status === 'success' && stepUpdate.overviewDocument) {
              const generatedMarkdown = formatOverviewDocToMarkdown(stepUpdate.overviewDocument);
              const target = findBriefFor(task);
              // The Summary step reused the saved overview: nothing new to store (and a user-written one stays as is).
              const reused = isOverviewReusable(target, latestTaskFor(task));
              if (!reused && generatedMarkdown) {
                const latestBriefs = briefsRef.current;
                const stamped = {
                  ...stampOverview(latestTaskFor(task), 'generated', generatedMarkdown, stepUpdate.overviewDocument),
                  brief: generatedMarkdown,
                };
                const merged: AgentContextItem = target
                  ? { ...target, ...stamped }
                  : {
                    id: `brief_${task.id}`,
                    sourceTaskId: task.id,
                    sourceLaneId: task.swimLaneId,
                    title: task.title,
                    status: 'in_progress',
                    ...stamped,
                    buildAndVerification: '',
                    completion: '',
                    built: '',
                    validation: '',
                  };
                const nextBriefs = target
                  ? latestBriefs.map((b) => (b === target ? merged : b))
                  : [...latestBriefs, merged];
                briefsRef.current = nextBriefs;
                setBriefs(nextBriefs);
                persistRunningJobsDoc(undefined, undefined, nextBriefs, undefined);
              }
            }
          },
          (permissionPrompt) => {
            const toastId = `perm-toast-${task.id}`;
            return new Promise<PermissionDecision>((resolve) => {
              const wrappedResolve = (decision: PermissionDecision) => {
                handleDismissToast(toastId);
                delete pendingPermissionsRef.current[task.id];
                resolve(decision);
              };

              pendingPermissionsRef.current[task.id] = { prompt: permissionPrompt, resolve: wrappedResolve };
              setPendingPermissions((prev) => ({
                ...prev,
                [task.id]: { prompt: permissionPrompt, resolve: wrappedResolve },
              }));

              showToast({
                id: toastId,
                type: 'warning',
                title: `Approve ${permissionPrompt.toolName}? — ${task.title}`,
                message: describePermissionRequest(permissionPrompt),
                duration: 0,
                actions: [
                  {
                    label: 'Open task',
                    variant: 'secondary',
                    onClick: () => {
                      setSelectedTaskId(task.id);
                      setIsAiPanelOpen(true);
                    },
                  },
                  {
                    label: 'Skip / Reject',
                    variant: 'secondary',
                    onClick: () => handlePermissionChoice(task.id, false),
                  },
                  ...(permissionPrompt.rememberLabel
                    ? [{
                      label: 'Allow for task',
                      variant: 'secondary' as const,
                      onClick: () => handlePermissionChoice(task.id, 'always'),
                    }]
                    : []),
                  {
                    label: 'Approve',
                    variant: 'emerald',
                    onClick: () => handlePermissionChoice(task.id, true),
                  },
                ],
              });
            });
          },
          (humanInputPrompt) => {
            return new Promise<string>((resolve) => {
              const wrappedResolve = (answer: string) => {
                delete pendingHumanInputsRef.current[task.id];
                resolve(answer);
              };
              pendingHumanInputsRef.current[task.id] = { prompt: humanInputPrompt, resolve: wrappedResolve };
              setPendingHumanInputs((prev) => ({
                ...prev,
                [task.id]: { prompt: humanInputPrompt, resolve: wrappedResolve },
              }));
            });
          },
          controller.signal,
          {
            ...agentPipelineOptionsRef.current,
            // Read on every tool call, so switching the approval mode mid-run takes effect immediately.
            getPermissionLevel: () => agentPipelineOptionsRef.current.permissionLevel,
            steering,
            runId: inAppRunId,
            ...(execOpts?.maxTaskCostUsd !== undefined ? { maxTaskCostUsd: execOpts.maxTaskCostUsd } : {}),
            ...(execOpts?.useWorktree ? { useWorktree: true } : {}),
            ...(baseUsage ? { baseUsage } : {}),
            ...(runNotes ? { runNotes } : {}),
          },
          (ollamaFallbackPrompt) => {
            const toastId = `ollama-toast-${task.id}`;
            return new Promise<OllamaFallbackChoice>((resolve) => {
              const wrappedResolve = (choice: OllamaFallbackChoice) => {
                handleDismissToast(toastId);
                delete pendingOllamaFallbacksRef.current[task.id];
                resolve(choice);
              };

              pendingOllamaFallbacksRef.current[task.id] = { prompt: ollamaFallbackPrompt, resolve: wrappedResolve };
              setPendingOllamaFallbacks((prev) => ({
                ...prev,
                [task.id]: { prompt: ollamaFallbackPrompt, resolve: wrappedResolve }
              }));

              showToast({
                id: toastId,
                type: 'error',
                title: 'Local Ollama connection failed',
                message: `Task "${task.title}": Ollama connection failed after ${ollamaFallbackPrompt.consecutiveFailures} attempts. You don't seem to be connected locally.`,
                duration: 0,
                actions: [
                  {
                    label: 'Terminate Task',
                    variant: 'danger',
                    onClick: () => handleOllamaFallbackChoice(task.id, 'terminate'),
                  },
                  {
                    label: 'Switch to Cloud Profile',
                    variant: 'emerald',
                    onClick: () => handleOllamaFallbackChoice(task.id, 'switch_cloud'),
                  },
                ],
              });
            });
          }
        );

        // Completed execution: apply results to the LATEST tasks/briefs & persist to TODO.md and vector memory
        const latestTasks = tasksRef.current;
        const nextTasks = latestTasks.some((t) => String(t.id) === String(res.updatedTask.id))
          ? latestTasks.map((t) => (String(t.id) === String(res.updatedTask.id) ? applyReviewMode(loadedProjectIdRef.current, t, keepCheckedSubtasks(res.updatedTask, t)) : t))
          : latestTasks;
        const latestBriefs = briefsRef.current;
        const existingBriefIdx = latestBriefs.findIndex(
          (b) =>
            (b.sourceTaskId != null && res.updatedBrief.sourceTaskId != null && String(b.sourceTaskId) === String(res.updatedBrief.sourceTaskId)) ||
            (b.id && b.id === res.updatedBrief.id) ||
            b.title.trim().toLowerCase() === res.updatedBrief.title.trim().toLowerCase()
        );
        // The cycle closes on the timeline (opened above; a brief made during this run gets its cycle now).
        const threadBefore = existingBriefIdx !== -1 ? latestBriefs[existingBriefIdx].thread : undefined;
        const openThread = threadBefore?.some((c) => c.n === cycleN)
          ? threadBefore
          : withCycleStarted(threadBefore, { n: cycleN, startedAt: cycleStartedAt, ...(followUp ? { message: followUp } : {}) });
        const finishedBrief: AgentContextItem = {
          ...res.updatedBrief,
          thread: withCycleEnded(openThread, cycleN, res.updatedBrief.lastRunOutcome?.outcome),
        };
        let nextBriefs: AgentContextItem[];
        if (existingBriefIdx !== -1) {
          nextBriefs = latestBriefs.map((b, idx) => (idx === existingBriefIdx ? finishedBrief : b));
        } else {
          nextBriefs = [...latestBriefs, finishedBrief];
        }

        // Update running job to completed
        const completedAt = new Date().toISOString();
        const completeJob = (jobs: RunningJobInfo[]) =>
          jobs.map((j) =>
            String(j.taskId) === String(task.id) && j.status === 'in_progress'
              ? { ...j, status: 'completed' as const, completedAt }
              : j
          );
        runningJobsRef.current = completeJob(runningJobsRef.current);
        setRunningJobs((prev) => {
          const updated = completeJob(prev);
          runningJobsRef.current = updated;
          return updated;
        });

        syncAndSaveProjectRef.current(nextTasks, nextBriefs, true);
        pipelineEndedCleanly = !controller?.signal?.aborted;
      } catch (err) {
        console.error('Task execution error:', err);
        const isAborted = (err as any)?.name === 'AbortError' || !!controller?.signal?.aborted;

        // Update running job to cancelled or failed
        const endedAt = new Date().toISOString();
        const endJob = (jobs: RunningJobInfo[]) =>
          jobs.map((j) =>
            String(j.taskId) === String(task.id) && (j.status === 'in_progress' || j.status === 'cancelled')
              ? { ...j, status: isAborted ? ('cancelled' as const) : ('failed' as const), completedAt: j.completedAt || endedAt }
              : j
          );
        runningJobsRef.current = endJob(runningJobsRef.current);
        setRunningJobs((prev) => {
          const updated = endJob(prev);
          runningJobsRef.current = updated;
          return updated;
        });
        if (isAborted) {
          // Latest state (refs), so edits made during the run — e.g. the overview — are kept, and the token total the
          // steps reached is saved on the brief.
          const stoppedUsage = stepsTokenTotal(taskExecutionStepsRef.current[task.id] || taskExecutionStepsRef.current[String(task.id)]);
          const nextTasks = tasksRef.current.map((t) =>
            String(t.id) === String(task.id)
              ? { ...t, status: 'partly_done' as TaskStatus, isDone: false }
              : t
          );
          const nextBriefs = briefsRef.current.map((b) =>
            (b.sourceTaskId != null && String(b.sourceTaskId) === String(task.id)) ||
              (b.id != null && String(b.id) === String(task.id))
              ? { ...b, status: 'partly_done' as TaskStatus, ...(stoppedUsage ? { totalUsage: stoppedUsage } : {}) }
              : b
          );
          const cancelSteps = (rec: Record<string | number, ExecutionStep[]>) => ({
            ...rec,
            [task.id]: (rec[task.id] || []).map((s) =>
              s.status === 'running'
                ? { ...s, status: 'cancelled' as const, detail: 'Task execution terminated by user.' }
                : s
            ),
          });
          taskExecutionStepsRef.current = cancelSteps(taskExecutionStepsRef.current);
          setTaskExecutionSteps((prev) => {
            const next = cancelSteps(prev);
            taskExecutionStepsRef.current = next;
            return next;
          });
          syncAndSaveProjectRef.current(nextTasks, nextBriefs, true);
        } else {
          persistRunningJobsDoc();
        }
      } finally {
        // Messages no agent loop took before the run ended continue it as a follow-up (dropped when it was stopped).
        if (pipelineSteeringRef.current.get(steeringKey) === steering) pipelineSteeringRef.current.delete(steeringKey);
        const leftover = steering.close();
        for (const item of leftover) {
          const callbacks = steeringCallbacksRef.current.get(item.id);
          steeringCallbacksRef.current.delete(item.id);
          upsertTaskStep(task.id, {
            id: `step-steer-${item.id}`,
            status: pipelineEndedCleanly ? 'success' : 'cancelled',
            detail: `You: "${item.text}"\n\n${pipelineEndedCleanly ? '↳ The run finished first: this continues the task as a follow-up.' : '↳ Not delivered: the run ended first.'}`,
          });
          if (pipelineEndedCleanly) callbacks?.onDelivered?.();
          else callbacks?.onDropped?.();
        }
        if (pipelineEndedCleanly && leftover.length > 0) {
          const text = leftover.map((i) => i.text).join('\n\n');
          const latest = tasksRef.current.find((t) => String(t.id) === String(task.id)) || task;
          recordSteeringMessage({
            taskId: String(task.id),
            runId: recallPipelineRun(pipelineRunKey(activeProject, task.id))?.runId || '',
            role: 'manager',
            text,
            phase: 'post-run',
            projectId: activeProjectId,
            taskTitle: task.title,
          });
          setTimeout(() => void handleExecuteTask(latest, { followUp: text }), 0);
        }
        handleDismissToast(`perm-toast-${task.id}`);
        handleDismissToast(`ollama-toast-${task.id}`);
        abortControllersRef.current.delete(task.id);
        delete pendingPermissionsRef.current[task.id];
        delete pendingHumanInputsRef.current[task.id];
        delete pendingOllamaFallbacksRef.current[task.id];
        setExecutingTaskId((cur) => (cur !== null && String(cur) === String(task.id) ? null : cur));
        setPendingHumanInputs((prev) => {
          const next = { ...prev };
          delete next[task.id];
          return next;
        });
        setPendingOllamaFallbacks((prev) => {
          const next = { ...prev };
          delete next[task.id];
          return next;
        });
        setPendingPermissions((prev) => {
          const next = { ...prev };
          delete next[task.id];
          return next;
        });
      }
      return true;
    }
  };
  const handleExecuteTaskRef = useRef(handleExecuteTask);
  handleExecuteTaskRef.current = handleExecuteTask;

  /** Add a step to a task's run, or merge into the one with the same id (latest state, persisted with the jobs doc). */
  const upsertTaskStep = (taskId: string | number, step: Partial<ExecutionStep> & { id: string }) => {
    const apply = (rec: Record<string | number, ExecutionStep[]>) => {
      const list = rec[taskId] || rec[String(taskId)] || [];
      const idx = list.findIndex((s) => s.id === step.id);
      const next =
        idx === -1
          ? [...list, { time: new Date().toLocaleTimeString(), taskId, stage: 'human_input', title: '', detail: '', status: 'success', ...step } as ExecutionStep]
          : list.map((s, i) => (i === idx ? { ...s, ...step } : s));
      return { ...rec, [taskId]: next };
    };
    taskExecutionStepsRef.current = apply(taskExecutionStepsRef.current);
    setTaskExecutionSteps((prev) => {
      const next = apply(prev);
      taskExecutionStepsRef.current = next;
      return next;
    });
  };

  /** A CLI launch finished preparing: messages sent meanwhile go to its manager (or are dropped when it didn't start). */
  const finishCliLaunch = (taskId: string | number, launched: boolean) => {
    const key = String(taskId);
    cliLaunchingRef.current.delete(key);
    const waiting = preLaunchMessagesRef.current.get(key) || [];
    preLaunchMessagesRef.current.delete(key);
    if (waiting.length === 0) return;
    if (!launched) {
      waiting.forEach((m) => m.opts.onDropped?.());
      return;
    }
    // Give the CLI a moment to draw its UI before typing (the initial prompt went in as an argument).
    setTimeout(() => {
      for (const m of waiting) {
        void cliRunsRef.current.sendUserMessage(taskId, m.text, m.opts).then((r) => {
          if (!r.ok) m.opts.onDropped?.();
          else if (r.delivery !== 'queued') m.opts.onDelivered?.();
        });
      }
    }, 4000);
  };

  /**
   * The task prompt box. While a run works, the message steers it (CLI: typed into the agent the user is looking at,
   * held while a permission prompt is open; in-app pipeline: taken by the agent loop at its next round). After the
   * run finished, it continues that run from where it left off — never a restart of the task.
   */
  const handleSendTaskMessage = async (task: TaskItem, text: string, opts: TaskMessageOptions = {}): Promise<TaskMessageResult> => {
    const message = String(text || '').trim();
    if (!message) return { ok: false, error: 'Type a message first.' };
    const key = String(task.id);
    const latestTask = tasksRef.current.find((t) => String(t.id) === key) || task;

    // 1. A CLI run is working (or a follow-up reopened it): its agents.
    if (cliRunsRef.current.hasActiveCliRun(task.id)) return cliRunsRef.current.sendUserMessage(task.id, message, opts);

    // 2. A CLI run is still being prepared: while the brief is written it goes into the brief, after that the manager
    //    gets it once it has started.
    if (cliLaunchingRef.current.has(key)) {
      preLaunchMessagesRef.current.set(key, [...(preLaunchMessagesRef.current.get(key) || []), { text: message, opts }]);
      return { ok: true, delivery: 'queued', target: 'the brief / Manager' };
    }

    // 3. An in-app pipeline run is working: its agent loops take the message at their next round boundary.
    const queue = pipelineSteeringRef.current.get(key);
    if (queue?.isOpen()) {
      const item = queue.push(message, opts.pieceId);
      if (item) {
        steeringCallbacksRef.current.set(item.id, opts);
        upsertTaskStep(task.id, {
          id: `step-steer-${item.id}`,
          stage: 'human_input',
          agentRole: opts.pieceId ? 'worker' : 'manager',
          ...(opts.pieceId ? { pieceId: opts.pieceId } : {}),
          title: opts.pieceId ? `You → Worker ${opts.pieceId}` : 'You → Manager',
          detail: `You: "${message}"\n\n↳ Queued: the agent reads it at its next step.`,
          status: 'running',
        });
        return { ok: true, delivery: 'queued', target: opts.pieceId ? `Worker ${opts.pieceId}` : 'Manager' };
      }
    }

    // 4. Nothing is running: a follow-up continues the task's last run.
    const activeKey = userApiKeys.find((k) => k.id === activeKeyId);
    if (getEffectiveCliAgent(activeKey, cliAgentConfig)?.command) {
      const res = await cliRunsRef.current.sendUserMessage(task.id, message, opts);
      return res.error === 'no-run' ? { ok: false, error: 'This task has not run yet — press Run to start it.' } : res;
    }
    const brief = briefsRef.current.find(
      (b) => (b.sourceTaskId != null && String(b.sourceTaskId) === key) || b.title.trim().toLowerCase() === latestTask.title.trim().toLowerCase()
    );
    const hasRun = Boolean(brief?.completion?.trim()) || (taskExecutionStepsRef.current[task.id] || []).length > 0;
    if (!hasRun) return { ok: false, error: 'This task has not run yet — press Run to start it.' };
    if (abortControllersRef.current.has(task.id)) return { ok: false, error: 'The task is still starting — try again in a moment.' };
    recordSteeringMessage({
      taskId: key,
      runId: recallPipelineRun(pipelineRunKey(activeProject, task.id))?.runId || brief?.lastRunOutcome?.runId || '',
      role: 'manager',
      text: message,
      phase: 'post-run',
      projectId: activeProjectId,
      taskTitle: latestTask.title,
    });
    void handleExecuteTask(latestTask, { followUp: message });
    return { ok: true, delivery: 'continued', target: 'Manager' };
  };

  const handleKillSession = async (taskId: string | number) => {
    await handleTerminateAgent(taskId);
  };

  // Stop one agent: the manager stops the whole run; a worker / verifier stops just that agent.
  const handleKillAgentSession = (ptySessionId: string) => {
    const session = terminalSessions.find((s) => s.ptySessionId === ptySessionId);
    if (session?.role === 'manager') {
      void handleTerminateAgent(session.session.taskId);
      return;
    }
    cliRuns.killAgentSession(ptySessionId);
  };

  // Approval mode changed: apply it to everything already running, right now.
  onPermissionLevelChangeRef.current = (level: PermissionLevel) => {
    // In-app pipeline: tool calls read the live level; prompts already waiting are re-evaluated under the new
    // mode with the executor's own permission rules (allow → approve, block → reject with the plan-mode reason).
    for (const [taskKey, pending] of Object.entries(pendingPermissionsRef.current)) {
      const toolName = pending.prompt.toolName;
      const verdict = reevaluatePendingPermission(pending.prompt)
        // Prompts from outside the tool executor: settle by level alone.
        ?? (level === 'bypass' || (level === 'acceptEdits' && FILE_MUTATING_TOOL_NAMES.has(toolName)) ? 'allow' : level === 'plan' ? 'block' : 'prompt');
      if (verdict === 'allow') handlePermissionChoice(taskKey, true);
      else if (verdict === 'block') handlePermissionChoice(taskKey, false);
    }
    // CLI agents: live mode switch / auto-approve on the bridge (warns for CLIs that need a restart).
    void cliRuns.applyPermissionLevel(level);
  };

  // Immediate Save Brief Edits
  const handleSaveBrief = (updatedBrief: AgentContextItem) => {
    const existingIdx = briefs.findIndex(
      (b) =>
        (b.id && b.id === updatedBrief.id) ||
        (b.sourceTaskId && updatedBrief.sourceTaskId && b.sourceTaskId === updatedBrief.sourceTaskId) ||
        b.title.trim().toLowerCase() === updatedBrief.title.trim().toLowerCase()
    );
    let nextBriefs: AgentContextItem[];
    if (existingIdx !== -1) {
      nextBriefs = briefs.map((b, idx) => (idx === existingIdx ? updatedBrief : b));
    } else {
      nextBriefs = [...briefs, updatedBrief];
    }
    syncAndSaveProject(tasks, nextBriefs, true);

    // If a CLI run is active for this task, dynamically sync the Verification setting:
    if (updatedBrief.sourceTaskId) {
      cliRunsRef.current.updateRunVerification(updatedBrief.sourceTaskId, updatedBrief.verification !== false);
    }
  };

  // Helper to ensure an array of tasks have AI execution cards / briefs in AI Workspace
  const ensureBriefsForTasks = (
    taskList: TaskItem[],
    laneId: string,
    laneTitle: string
  ): AgentContextItem[] => {
    let currentBriefsList = [...briefs];
    let maxNumber = currentBriefsList.length > 0 ? Math.max(...currentBriefsList.map((b) => b.itemNumber || 0)) : 0;

    for (const item of taskList) {
      const existingIdx = currentBriefsList.findIndex(
        (b) =>
          (b.sourceTaskId != null && b.sourceTaskId === item.id) ||
          b.title.trim().toLowerCase() === item.title.trim().toLowerCase()
      );

      if (existingIdx === -1) {
        maxNumber += 1;
        const matchedLane = item.swimLaneId
          ? activeProject?.swimLanes?.find((l) => l.id === item.swimLaneId)
          : undefined;
        const itemLaneId = matchedLane?.id || laneId;
        const itemLaneTitle = matchedLane?.title || laneTitle;
        const newBrief: AgentContextItem = {
          id: `brief_${item.id}`,
          sourceTaskId: item.id,
          sourceLaneId: itemLaneId,
          sourceLaneTitle: itemLaneTitle,
          itemNumber: maxNumber,
          addedAt: new Date().toISOString(),
          title: item.title,
          status: item.status || 'not_started',
          // Empty until a run's Summary step generates it (the task's own text lives on the task).
          overview: '',
          buildAndVerification: '',
          completion: '',
          brief: '',
          built: '',
          validation: '',
        };
        currentBriefsList.push(newBrief);
      }
    }

    syncAndSaveProject(tasks, currentBriefsList, true);
    return currentBriefsList;
  };

  // ── Running several tasks ("Several tasks…" in a task's run menu, the lane header's Run) ──
  // One after another, queuedTaskIds is the line: saved with the project, shown as "Queued" on the cards, and worked
  // through in order by runQueue. Taking a card out of the line (Stop, archive, remove, running it now) drops its id.
  const queueBusyRef = useRef(false);
  const batchBudgetRef = useRef<{ maxUsd?: number; stopOnFailure?: boolean; useWorktree?: boolean; spentUsd: number }>({ spentUsd: 0 });
  const persistRunningJobsDocRef = useRef(persistRunningJobsDoc);
  persistRunningJobsDocRef.current = persistRunningJobsDoc;

  const setQueue = (ids: (string | number)[]) => {
    queuedTaskIdsRef.current = ids;
    setQueuedTaskIds(ids);
    persistRunningJobsDocRef.current(runningJobsRef.current, ids);
  };

  /** The task a queued id stands for: its human-workspace task, or its AI card when it has none. */
  const queuedTaskFor = (id: string | number): TaskItem | null => {
    const task = tasksRef.current.find((t) => String(t.id) === String(id));
    if (task) return task;
    const brief = briefsRef.current.find((b) => String(b.sourceTaskId ?? b.id) === String(id));
    if (!brief) return null;
    return { id, title: brief.title, category: brief.sourceLaneTitle || 'AI Workspace', status: 'not_started', isDone: false, subtasks: [], swimLaneId: brief.sourceLaneId } as TaskItem;
  };

  /** Works through the line, one task at a time, until it's empty, or a task is stopped or can't start. */
  const runQueue = async () => {
    if (queueBusyRef.current) return;
    queueBusyRef.current = true;
    const projectId = loadedProjectIdRef.current;
    try {
      // After a reload: the task the line was waiting on may still be running on the bridge.
      for (const t of tasksRef.current) {
        if (cliRunsRef.current.hasActiveCliRun(t.id)) await cliRunsRef.current.waitForCliRun(t.id);
      }
      while (queuedTaskIdsRef.current.length > 0 && loadedProjectIdRef.current === projectId) {
        const batchCap = batchBudgetRef.current.maxUsd ?? agentPipelineOptionsRef.current.maxBatchCostUsd;
        if (batchCap && batchCap > 0 && batchBudgetRef.current.spentUsd >= batchCap) {
          const left = queuedTaskIdsRef.current.length;
          setQueue([]);
          showToast({
            type: 'warning',
            title: 'Batch spend cap reached',
            message: `Stopped batch after spending $${batchBudgetRef.current.spentUsd.toFixed(2)} (cap $${batchCap.toFixed(2)}). ${left} remaining task(s) skipped.`,
            duration: 7000,
          });
          break;
        }
        const [nextId, ...rest] = queuedTaskIdsRef.current;
        setQueue(rest);
        const task = queuedTaskFor(nextId);
        const notes = queuedRunNotesRef.current.get(String(nextId));
        queuedRunNotesRef.current.delete(String(nextId));
        if (!task) continue;
        stoppedByUserRef.current.delete(String(task.id));
        const beforeCost = tasksRef.current.find((x) => String(x.id) === String(task.id))?.totalUsage?.costUsd ?? 0;
        const started = await handleExecuteTaskRef.current(task, {
          ...(notes ? { runNotes: notes } : {}),
          ...(batchBudgetRef.current.useWorktree ? { useWorktree: true } : {}),
        });
        if (started) await cliRunsRef.current.waitForCliRun(task.id);
        const afterCost = tasksRef.current.find((x) => String(x.id) === String(task.id))?.totalUsage?.costUsd ?? 0;
        if (afterCost > beforeCost) batchBudgetRef.current.spentUsd += afterCost - beforeCost;
        const stopped = stoppedByUserRef.current.has(String(task.id));
        const failedOutcome = briefsRef.current.find((b) => String(b.sourceTaskId) === String(task.id))?.lastRunOutcome?.outcome;
        const taskFailed = batchBudgetRef.current.stopOnFailure && (failedOutcome === 'failed' || failedOutcome === 'verifier_failed');
        if (loadedProjectIdRef.current !== projectId || (started && !stopped && !taskFailed)) continue;
        // Stopped by the user, failed, or couldn't start: the rest of the line waits for the user.
        const left = queuedTaskIdsRef.current.length;
        if (left === 0) break;
        setQueue([]);
        showToast({
          type: 'info',
          title: 'Queue stopped',
          message: `"${task.title}" ${stopped ? 'was stopped' : taskFailed ? 'failed' : "couldn't start"}, so the ${left === 1 ? 'task' : `${left} tasks`} queued after it ${left === 1 ? 'was' : 'were'} taken out of the queue.`,
          duration: 6000,
        });
        break;
      }
    } finally {
      queueBusyRef.current = false;
    }
  };
  const runQueueRef = useRef(runQueue);
  runQueueRef.current = runQueue;

  // ── Runs need an AI profile ──
  // Checked up front by every run the user starts (Run, Queue, Run now, the Run screen, batch runs, the palette,
  // ⇧⌘↵): with no usable profile nothing starts (no brief, no run card, no queue entry) and a toast says what to do.
  // Refs, so callers holding an older closure (the assistant's tools) still see the current profiles.
  const aiProfileStateRef = useRef({ userApiKeys, activeKeyId, cliAgentConfig });
  aiProfileStateRef.current = { userApiKeys, activeKeyId, cliAgentConfig };
  /** The profile runs would use names a CLI agent, or is a provider with its key (the in-place path). */
  const hasUsableAiProfile = (): boolean => {
    const { userApiKeys: keys, activeKeyId: keyId, cliAgentConfig: cliCfg } = aiProfileStateRef.current;
    const activeKey = keys.find((k) => k.id === keyId);
    if (getEffectiveCliAgent(activeKey, cliCfg)?.command) return true;
    if (!activeKey) return false;
    const pMeta = SUPPORTED_AI_PROVIDERS.find((p) => p.id === activeKey.provider);
    const requiresKey = pMeta ? pMeta.requiresKey !== false : true;
    const isSubscription =
      activeKey.authMode === 'cli_subscription' || activeKey.apiKey === 'cli_subscription_active' || activeKey.provider === 'cli_subscription';
    return isSubscription || !requiresKey || Boolean(activeKey.apiKey && activeKey.apiKey.trim().length > 0);
  };
  /** Says why nothing started and opens Settings → Models, where AI profiles are added and chosen. */
  const warnNoAiProfile = () => {
    const hasProfiles = aiProfileStateRef.current.userApiKeys.length > 0;
    showToast({
      id: 'no-ai-profile',
      type: 'warning',
      title: hasProfiles ? 'Choose an AI profile to run tasks' : 'Add an AI profile to run tasks',
      message: hasProfiles
        ? "No AI profile is selected, so nothing was started. Pick one in Settings → Models, then run the task again."
        : 'Runs need an AI profile (Claude Code, Codex, Gemini or a local model). Nothing was started.',
      actionLabel: hasProfiles ? 'Choose profile' : 'Add profile',
      onAction: () => setSettingsPage('models'),
      duration: 8000,
    });
  };
  /** True when a run may start; otherwise warns and returns false. */
  const ensureAiProfileForRun = (): boolean => {
    if (hasUsableAiProfile()) return true;
    warnNoAiProfile();
    return false;
  };

  /**
   * Runs several tasks: one after another (the rest wait as Queued), or all at once. `notes` (the Run dialog's
   * one-time notes) go to every one of these runs; a queued task keeps its notes until its turn.
   */
  const handleRunTasks = (
    taskList: TaskItem[],
    laneId: string,
    laneTitle: string,
    mode: 'sequence' | 'parallel',
    notes?: string,
    overrides?: RunStartOverrides
  ) => {
    if (!ensureAiProfileForRun()) return;
    // A task already running keeps going; it isn't started again.
    const runnable = taskList.filter((t) => !cliRunsRef.current.hasActiveCliRun(t.id) && String(executingTaskId) !== String(t.id));
    if (runnable.length === 0) return;
    setIsAiPanelOpen(true);
    ensureBriefsForTasks(runnable, laneId, laneTitle);
    const runNotes = (notes || '').trim();
    for (const t of runnable) {
      if (runNotes && mode === 'sequence') queuedRunNotesRef.current.set(String(t.id), runNotes);
      else queuedRunNotesRef.current.delete(String(t.id));
    }

    batchBudgetRef.current = {
      maxUsd: overrides?.maxBatchCostUsd,
      stopOnFailure: overrides?.stopOnFailure,
      useWorktree: overrides?.useWorktree ?? (mode === 'parallel' && runnable.length > 1),
      spentUsd: 0,
    };

    if (mode === 'parallel') {
      const chosen = new Set(runnable.map((t) => String(t.id)));
      setQueue(queuedTaskIdsRef.current.filter((id) => !chosen.has(String(id))));
      const batchCap = batchBudgetRef.current.maxUsd ?? agentPipelineOptionsRef.current.maxBatchCostUsd;
      const perTaskCap =
        batchCap && batchCap > 0
          ? Math.max(0.01, Number((batchCap / runnable.length).toFixed(4)))
          : undefined;
      const isolateWorktree = batchBudgetRef.current.useWorktree;
      let halted = false;

      const haltSiblings = (exceptId: string | number, reasonTitle: string, reasonMessage: string) => {
        if (halted) return;
        halted = true;
        for (const other of runnable) {
          if (String(other.id) === String(exceptId)) continue;
          abortControllersRef.current.get(other.id)?.abort();
          if (cliRunsRef.current.hasActiveCliRun(other.id)) {
            void cliRunsRef.current.stopCliRun(other.id);
          }
        }
        showToast({ type: 'warning', title: reasonTitle, message: reasonMessage, duration: 6000 });
      };

      for (const task of runnable) {
        const beforeCost = tasksRef.current.find((x) => String(x.id) === String(task.id))?.totalUsage?.costUsd ?? 0;
        void (async () => {
          const started = await handleExecuteTaskRef.current(task, {
            ...(runNotes ? { runNotes } : {}),
            ...(isolateWorktree ? { useWorktree: true } : {}),
            ...(perTaskCap !== undefined ? { maxTaskCostUsd: perTaskCap } : {}),
          });
          if (started && cliRunsRef.current.hasActiveCliRun(task.id)) {
            await cliRunsRef.current.waitForCliRun(task.id);
          }
          const afterCost = tasksRef.current.find((x) => String(x.id) === String(task.id))?.totalUsage?.costUsd ?? 0;
          if (afterCost > beforeCost) batchBudgetRef.current.spentUsd += afterCost - beforeCost;
          if (batchCap && batchCap > 0 && batchBudgetRef.current.spentUsd >= batchCap) {
            haltSiblings(
              task.id,
              'Batch spend cap reached',
              `Stopped remaining sibling runs after spending $${batchBudgetRef.current.spentUsd.toFixed(2)} (cap $${batchCap.toFixed(2)}).`
            );
            return;
          }
          const failedOutcome = briefsRef.current.find((b) => String(b.sourceTaskId) === String(task.id))?.lastRunOutcome?.outcome;
          const taskFailed = !started || failedOutcome === 'failed' || failedOutcome === 'verifier_failed';
          if (batchBudgetRef.current.stopOnFailure && taskFailed) {
            haltSiblings(
              task.id,
              'Batch halted',
              `"${task.title}" failed, so remaining sibling runs were stopped.`
            );
          }
        })();
      }
      showToast({ type: 'info', title: 'Tasks started', message: `Running ${runnable.length} tasks at once.`, duration: 3500 });
      return;
    }

    // They join the end of the line; a task already in it keeps its place.
    const inLine = new Set(queuedTaskIdsRef.current.map(String));
    setQueue([...queuedTaskIdsRef.current, ...runnable.map((t) => t.id).filter((id) => !inLine.has(String(id)))]);
    showToast({
      type: 'info',
      title: 'Tasks queued',
      message: `${runnable.length} tasks will run one after another. The ones waiting show as Queued.`,
      duration: 3500,
    });
    void runQueue();
  };

  /** A queued card's button: run it now, alongside whatever is running, instead of waiting its turn. */
  const handleRunQueuedTaskNow = (taskId: string | number, notes?: string) => {
    setQueue(queuedTaskIdsRef.current.filter((id) => String(id) !== String(taskId)));
    const runNotes = (notes || '').trim() || queuedRunNotesRef.current.get(String(taskId)) || '';
    queuedRunNotesRef.current.delete(String(taskId));
    const task = queuedTaskFor(taskId);
    if (task) void handleExecuteTaskRef.current(task, runNotes ? { runNotes } : undefined);
  };

  // ── Confirm before run (RunTaskDialog) ──
  // Every run the user starts (a Run button, the palette, ⇧⌘↵, Queue, the top bar's Run screen) asks first: Confirm
  // runs it as it is, and the notes box adds one-time context for that run. Scheduled runs and runs the in-app
  // assistant starts don't ask.
  const [runDialog, setRunDialog] = useState<RunDialogRequest | null>(null);
  const runDialogOpenRef = useRef(false);
  runDialogOpenRef.current = runDialog !== null;

  const laneOfTask = (t: TaskItem) => {
    const id = t.swimLaneId || activeProject?.swimLanes?.[0]?.id || 'lane-default';
    return { id, title: activeProject?.swimLanes?.find((l) => l.id === id)?.title || 'TODO.md' };
  };

  /** Asks before running one task; on Confirm it runs (startOver relaunches a run stopped partway). */
  const requestRunTask = (task: TaskItem, opts: { startOver?: boolean; restart?: boolean; ensureBrief?: boolean } = {}) => {
    if (!ensureAiProfileForRun()) return;
    const key = String(task.id);
    if (queuedTaskIdsRef.current.some((id) => String(id) === key)) {
      requestRunQueuedTaskNow(task.id);
      return;
    }
    const paused = !opts.startOver && !opts.restart && cliRunsRef.current.isCliRunPaused(task.id);
    const hasRun = (taskExecutionStepsRef.current[task.id] || taskExecutionStepsRef.current[key] || []).length > 0;
    const [title, confirmLabel, description] = opts.restart
      ? ['Restart the run?', 'Restart', 'Stops the agents working on this task and launches a new run.']
      : opts.startOver
        ? ['Start the task over?', 'Start over', 'Launches a new run from the beginning instead of resuming the stopped one.']
        : paused
          ? ['Resume the task?', 'Resume', 'The run picks up where it stopped. Notes reach its manager as a message.']
          : hasRun
            ? ['Run the task again?', 'Run again', undefined]
            : ['Run the task?', 'Run task', undefined];
    setRunDialog({
      kind: 'task',
      task,
      title,
      confirmLabel,
      description,
      aiConfig,
      effort: agentPipelineOptions.effortLevel,
      defaultMaxCostUsd: agentPipelineOptions.maxTaskCostUsd,
      onConfirm: (notes, overrides) => {
        queuedRunNotesRef.current.delete(key);
        if (opts.ensureBrief) {
          const lane = laneOfTask(task);
          ensureBriefsForTasks([task], lane.id, lane.title);
        }
        void handleExecuteTaskRef.current(task, {
          ...(opts.startOver || opts.restart ? { startOver: true } : {}),
          ...(notes ? { runNotes: notes } : {}),
          ...(overrides?.maxTaskCostUsd !== undefined ? { maxTaskCostUsd: overrides.maxTaskCostUsd } : {}),
          ...(overrides?.useWorktree ? { useWorktree: true } : {}),
        });
      },
    });
  };

  /** Asks before a queued task runs now instead of waiting its turn. */
  const requestRunQueuedTaskNow = (taskId: string | number) => {
    const task = queuedTaskFor(taskId);
    if (!task) return;
    if (!ensureAiProfileForRun()) return;
    setRunDialog({
      kind: 'task',
      task,
      title: 'Run it now?',
      confirmLabel: 'Run now',
      description: "This task is queued. Running it now starts it alongside the task that's running, and it leaves the queue.",
      onConfirm: (notes) => handleRunQueuedTaskNow(taskId, notes),
    });
  };

  /** Asks before a task joins the end of the queue; its notes wait with it. */
  const requestQueueTask = (task: TaskItem) => {
    if (!ensureAiProfileForRun()) return;
    setRunDialog({
      kind: 'task',
      task,
      title: 'Queue the task?',
      confirmLabel: 'Queue task',
      description: 'It runs after the tasks ahead of it in the queue finish.',
      onConfirm: (notes) => {
        const lane = laneOfTask(task);
        handleRunTasks([task], lane.id, lane.title, 'sequence', notes);
      },
    });
  };
  const requestRunTaskRef = useRef(requestRunTask);
  requestRunTaskRef.current = requestRunTask;
  const requestQueueTaskRef = useRef(requestQueueTask);
  requestQueueTaskRef.current = requestQueueTask;

  /** Unified panel Run handler: single task executes immediately; multiple tasks run via sequence or parallel. */
  const handleRunSelectedTasks = (
    selectedTasks: TaskItem[],
    mode: BatchRunMode,
    notes: string,
    overrides?: RunStartOverrides
  ) => {
    if (!ensureAiProfileForRun() || selectedTasks.length === 0) return;
    if (selectedTasks.length === 1) {
      const task = selectedTasks[0];
      const lane = laneOfTask(task);
      setIsAiPanelOpen(true);
      ensureBriefsForTasks([task], lane.id, lane.title);
      queuedRunNotesRef.current.delete(String(task.id));
      const singleCap = overrides?.maxTaskCostUsd ?? overrides?.maxBatchCostUsd;
      void handleExecuteTaskRef.current(task, {
        ...(notes ? { runNotes: notes } : {}),
        ...(singleCap !== undefined ? { maxTaskCostUsd: singleCap } : {}),
        ...(overrides?.useWorktree ? { useWorktree: true } : {}),
      });
      return;
    }
    const primaryLane = laneOfTask(selectedTasks[0]);
    handleRunTasks(selectedTasks, primaryLane.id, primaryLane.title, mode, notes, overrides);
  };

  // Finds the human task and AI execution card an archive request refers to.
  // Takes the live title string read from the editor node, matching by title is immune to stale indices.
  const resolveArchiveTargets = (taskTitleOrId: string | number) => {
    const rawStr = String(taskTitleOrId).trim();
    const cleanedTitle = cleanAndUnescapeMarkdown(rawStr).toLowerCase();
    const rawLower = rawStr.toLowerCase();
    const currentTasks = tasksRef.current;
    const currentBriefs = briefsRef.current;

    // Match task by id, cleaned title, or raw title
    const taskToArchive = currentTasks.find(
      (t) =>
        String(t.id) === rawStr ||
        t.title.trim().toLowerCase() === cleanedTitle ||
        t.title.trim().toLowerCase() === rawLower ||
        cleanAndUnescapeMarkdown(t.title).trim().toLowerCase() === cleanedTitle
    );

    const matchingBrief = currentBriefs.find(
      (b) =>
        (taskToArchive && (b.sourceTaskId === taskToArchive.id || String(b.sourceTaskId) === String(taskToArchive.id))) ||
        String(b.id) === rawStr ||
        String(b.itemNumber) === rawStr ||
        (taskToArchive && b.title.trim().toLowerCase() === taskToArchive.title.trim().toLowerCase()) ||
        (taskToArchive && cleanAndUnescapeMarkdown(b.title).trim().toLowerCase() === cleanAndUnescapeMarkdown(taskToArchive.title).trim().toLowerCase()) ||
        b.title.trim().toLowerCase() === cleanedTitle ||
        b.title.trim().toLowerCase() === rawLower ||
        cleanAndUnescapeMarkdown(b.title).trim().toLowerCase() === cleanedTitle
    );

    // A card whose title drifted from its task still links back through sourceTaskId
    const linkedTask = taskToArchive || (matchingBrief?.sourceTaskId != null
      ? currentTasks.find((t) => String(t.id) === String(matchingBrief.sourceTaskId))
      : undefined);

    return { rawStr, taskToArchive: linkedTask, matchingBrief };
  };

  // Opens the archive confirmation; the archive itself runs from handleArchiveTask once confirmed.
  const requestArchiveTask = (origin: ArchiveConfirmRequest['origin']) => (taskTitleOrId: string | number) => {
    if (!taskTitleOrId && taskTitleOrId !== 0) return;
    const { taskToArchive, matchingBrief } = resolveArchiveTargets(taskTitleOrId);
    if (!taskToArchive && !matchingBrief) return;
    setArchiveConfirm({
      target: taskTitleOrId,
      origin,
      title: cleanAndUnescapeMarkdown(taskToArchive?.title || matchingBrief?.title || String(taskTitleOrId)),
      hasTask: !!taskToArchive,
      hasBrief: !!matchingBrief,
    });
  };

  // Archive Task Handler: moves the execution card, and with scope 'both' the human task too, into vector memory.
  const handleArchiveTask = (taskTitleOrId: string | number, scope: ArchiveScope = 'both') => {
    if (!taskTitleOrId && taskTitleOrId !== 0) return;
    const currentTasks = tasksRef.current;
    const currentBriefs = briefsRef.current;
    const resolved = resolveArchiveTargets(taskTitleOrId);
    const { rawStr, matchingBrief } = resolved;
    const taskToArchive = scope === 'both' ? resolved.taskToArchive : undefined;
    // The card-only archive still records the human task's details alongside the brief
    const sourceTask = resolved.taskToArchive;

    if (!taskToArchive && !matchingBrief) return;

    const taskTitle = sourceTask?.title || matchingBrief?.title || 'Archived Task';
    const taskIdToStore = sourceTask?.id || matchingBrief?.sourceTaskId || matchingBrief?.id || Date.now();

    // 1. Persist concise summary & notes directly into local vector storage, one record per workspace
    const archiveRecord = {
      taskId: taskIdToStore,
      taskTitle,
      category: sourceTask?.category,
      status: sourceTask?.status || (sourceTask?.isDone ? 'done' : 'archived'),
      overview: matchingBrief?.overview || matchingBrief?.brief,
      completion: matchingBrief?.completion || matchingBrief?.validation,
      subtasks: sourceTask?.subtasks,
      projectId: activeProjectId,
    };
    if (taskToArchive) void archiveTaskToVectorMemory({ ...archiveRecord, side: 'human' });
    if (matchingBrief) void archiveTaskToVectorMemory({ ...archiveRecord, side: 'ai', brief: matchingBrief });

    // 2. Remove task from active human workspace
    const nextActiveTasks = taskToArchive ? currentTasks.filter((t) => t !== taskToArchive) : currentTasks;

    // 3. Remove brief from AI workspace; its agents stop and their saved terminals are deleted
    let nextActiveBriefs = currentBriefs;
    if (matchingBrief) {
      const matchClean = cleanAndUnescapeMarkdown(matchingBrief.title).trim().toLowerCase();
      nextActiveBriefs = currentBriefs.filter(
        (b) => b !== matchingBrief && cleanAndUnescapeMarkdown(b.title).trim().toLowerCase() !== matchClean
      );
      const cardIds = [sourceTask?.id, matchingBrief.sourceTaskId, matchingBrief.id].filter((id) => id != null && id !== '');
      for (const id of new Set(cardIds.map(String))) cliRuns.forgetTask(id, taskTitle);
    }

    if (
      selectedTaskId === taskToArchive?.id ||
      selectedTaskId === matchingBrief?.id ||
      (taskToArchive && selectedTaskId === matchingBrief?.sourceTaskId)
    ) {
      setSelectedTaskId(
        nextActiveTasks.length > 0
          ? nextActiveTasks[0].id
          : nextActiveBriefs.length > 0
            ? nextActiveBriefs[0].sourceTaskId || nextActiveBriefs[0].id || nextActiveBriefs[0].itemNumber || null
            : null
      );
    }

    // Clean up queued and running job records
    setQueuedTaskIds((prev) => prev.filter((id) => String(id) !== String(taskIdToStore) && String(id) !== rawStr));
    queuedTaskIdsRef.current = queuedTaskIdsRef.current.filter((id) => String(id) !== String(taskIdToStore) && String(id) !== rawStr);

    setRunningJobs((prev) => {
      const updated = prev.filter((j) => String(j.taskId) !== String(taskIdToStore) && String(j.taskId) !== rawStr);
      runningJobsRef.current = updated;
      return updated;
    });

    // 4. Save the workspace without <!-- ARCHIVE --> blocks (archived tasks live in vector memory)
    syncAndSaveProjectRef.current(nextActiveTasks, nextActiveBriefs, true);

    showToast({
      type: 'info',
      title: taskToArchive ? 'Task Archived' : 'Execution Card Archived',
      message: taskToArchive
        ? `"${taskTitle}" was moved to Archives & Learnings.`
        : `"${taskTitle}" was moved to Archives & Learnings. The human task is unchanged.`,
      duration: 3500,
    });
  };

  // Rebuilds a human-workspace task from an archive record: its saved checklist, or the checklist lines in its text.
  const taskFromArchiveRecord = (chunk: MemoryChunk, nextId: number, listIndex: number): TaskItem => {
    const title = archiveRecordTitle(chunk);
    const restoredLaneId = activeProject?.swimLanes?.[0]?.id || 'lane-default';

    // Parse subtasks from metadata (direct array or JSON string) or parse checklist from chunk.text
    let restoredSubtasks: Array<{ id: string; text: string; isDone: boolean; isHumanReview?: boolean }> = [];
    if (chunk.metadata.subtasks && Array.isArray(chunk.metadata.subtasks) && chunk.metadata.subtasks.length > 0) {
      restoredSubtasks = chunk.metadata.subtasks.map((st, i) => ({
        id: `${nextId}-${i + 1}`,
        text: st.text,
        isDone: !!st.isDone,
        isHumanReview: !!st.isHumanReview,
      }));
    } else if (chunk.metadata.serializedSubtasks) {
      try {
        const parsed = JSON.parse(chunk.metadata.serializedSubtasks);
        if (Array.isArray(parsed)) {
          restoredSubtasks = parsed.map((st: any, i: number) => ({
            id: `${nextId}-${i + 1}`,
            text: st.text || String(st),
            isDone: !!st.isDone,
            isHumanReview: !!st.isHumanReview,
          }));
        }
      } catch (err) {
        console.warn('[RestoreTask] Failed to parse serializedSubtasks:', err);
      }
    }

    if (restoredSubtasks.length === 0 && chunk.text) {
      // Fallback: extract subtasks from `Checklist:` or bullet lines in chunk.text
      const lines = chunk.text.split('\n');
      let inChecklist = false;
      for (const line of lines) {
        if (/^Checklist:/i.test(line.trim())) {
          inChecklist = true;
          continue;
        }
        if (inChecklist && line.trim().startsWith('##')) {
          break;
        }
        const match = line.match(/^[\s*-]*\[([ xX])\]\s*(.*)$/);
        if (match) {
          const isDone = match[1].toLowerCase() === 'x';
          const subText = match[2].trim();
          if (subText) {
            restoredSubtasks.push({
              id: `${nextId}-${restoredSubtasks.length + 1}`,
              text: subText,
              isDone,
            });
          }
        }
      }
    }

    return {
      id: nextId,
      title,
      category: chunk.metadata.category || 'General',
      listIndex,
      listType: 'ordered',
      status: 'not_started',
      isDone: false,
      subtasks: restoredSubtasks,
      swimLaneId: restoredLaneId,
    };
  };

  const archiveRecordTitle = (chunk: MemoryChunk) =>
    (chunk.metadata.taskTitle || chunk.text.split('\n')[0].replace(/^Task:\s*/i, '').replace(/^Archived Task:\s*/i, '').replace(/[#*`_~"]/g, '').trim()) ||
    'Restored Task';

  // The human-workspace task an AI-workspace archive record was made for, if it is still (or again) in the workspace.
  // Task ids are positional, so the title has to match too.
  const liveTaskForRecord = (chunk: MemoryChunk) => {
    const clean = cleanAndUnescapeMarkdown(archiveRecordTitle(chunk)).trim().toLowerCase();
    const sameTitle = tasks.filter((t) => cleanAndUnescapeMarkdown(t.title).trim().toLowerCase() === clean);
    return sameTitle.find((t) => String(t.id) === String(chunk.metadata.taskId)) || sameTitle[0];
  };

  // What Restore would bring back; the archive screen shows this in its confirmation.
  const planArchiveRestore = (chunk: MemoryChunk): ArchiveRestorePlan => {
    const title = cleanAndUnescapeMarkdown(archiveRecordTitle(chunk));
    if (chunk.metadata.source !== 'ai-archive') return { title, restoresTask: true, restoresCard: false };
    const liveTask = liveTaskForRecord(chunk);
    const cardExists = !!liveTask && briefs.some((b) => String(b.sourceTaskId) === String(liveTask.id));
    return { title, restoresTask: !liveTask, restoresCard: !cardExists };
  };

  // Restores an archive record (and, for an execution card whose task was archived too, that task) and removes the
  // restored records from the archive. Returns whether anything came back.
  const handleRestoreArchive = async (chunk: MemoryChunk): Promise<boolean> => {
    const plan = planArchiveRestore(chunk);
    if (!plan.restoresTask && !plan.restoresCard) return false;

    const nextId = tasks.length > 0 ? Math.max(...tasks.map((t) => (typeof t.id === 'number' ? t.id : 0))) + 1 : 1;
    const consumed = [chunk.id];
    let task = liveTaskForRecord(chunk);
    let nextTasks = tasks;

    if (plan.restoresTask) {
      // An execution card's task comes back from its own archive record when there is one (it has the checklist).
      let source = chunk;
      if (chunk.metadata.source === 'ai-archive') {
        const humanRecord = (await getChunksByNamespace('tasks', activeProjectId)).find(
          (c) => c.metadata.source === 'workspace-archive' && String(c.metadata.taskId) === String(chunk.metadata.taskId)
        );
        if (humanRecord) {
          source = humanRecord;
          consumed.push(humanRecord.id);
        }
      }
      task = taskFromArchiveRecord(source, nextId, tasks.length + 1);
      nextTasks = [...tasks, task];
    }

    let nextBriefs = briefs;
    if (plan.restoresCard && task) {
      let saved: Partial<AgentContextItem> = {};
      try {
        if (chunk.metadata.serializedBrief) saved = JSON.parse(chunk.metadata.serializedBrief);
      } catch (err) {
        console.warn('[RestoreArchive] Failed to parse serializedBrief:', err);
      }
      const restoredBrief: AgentContextItem = {
        buildAndVerification: '',
        completion: '',
        createdFiles: [],
        ...saved,
        // Restoring puts it back on the AI side now.
        addedAt: new Date().toISOString(),
        id: `brief_${task.id}`,
        sourceTaskId: task.id,
        sourceLaneId: task.swimLaneId,
        title: task.title,
        status: saved.status || 'not_started',
        // Records archived before the full card was saved keep only their text.
        overview: saved.overview ?? chunk.text,
      };
      nextBriefs = [...briefs, restoredBrief];
    }

    if (task) setSelectedTaskId(task.id);
    syncAndSaveProject(nextTasks, nextBriefs, true);
    await removeChunksById(consumed);

    const what = plan.restoresTask && plan.restoresCard ? 'The task and its execution card are' : plan.restoresTask ? 'The task is' : 'The execution card is';
    showToast({
      type: 'success',
      title: 'Restored',
      message: `"${plan.title}": ${what.toLowerCase()} back in the workspace.`,
      duration: 3000,
    });
    return true;
  };

  // Remove AI Task Handler (Removes unstarted task from AI workspace without touching human workspace)
  const handleRemoveAiTask = (targetId: string | number) => {
    const briefToRemove = briefs.find(
      (b) =>
        b.id === targetId ||
        b.sourceTaskId === targetId ||
        b.itemNumber === targetId ||
        String(b.sourceTaskId) === String(targetId) ||
        String(b.id) === String(targetId) ||
        String(b.itemNumber) === String(targetId)
    );
    if (!briefToRemove) return;

    const nextBriefs = briefs.filter(
      (b) =>
        b !== briefToRemove &&
        b.id !== targetId &&
        b.sourceTaskId !== targetId &&
        b.itemNumber !== targetId &&
        String(b.sourceTaskId) !== String(targetId) &&
        String(b.id) !== String(targetId) &&
        String(b.itemNumber) !== String(targetId)
    );
    if (
      selectedTaskId === targetId ||
      selectedTaskId === briefToRemove.sourceTaskId ||
      selectedTaskId === briefToRemove.id
    ) {
      setSelectedTaskId(
        nextBriefs.length > 0
          ? nextBriefs[0].sourceTaskId || nextBriefs[0].id || nextBriefs[0].itemNumber || null
          : null
      );
    }
    setQueuedTaskIds((prev) => prev.filter((id) => String(id) !== String(targetId) && (!briefToRemove || String(id) !== String(briefToRemove.sourceTaskId))));
    queuedTaskIdsRef.current = queuedTaskIdsRef.current.filter((id) => String(id) !== String(targetId) && (!briefToRemove || String(id) !== String(briefToRemove.sourceTaskId)));

    setRunningJobs((prev) => {
      const updated = prev.filter((j) => String(j.taskId) !== String(targetId) && (!briefToRemove || String(j.taskId) !== String(briefToRemove.sourceTaskId)));
      runningJobsRef.current = updated;
      return updated;
    });

    setBriefs(nextBriefs);
    syncAndSaveProject(tasks, nextBriefs, true);

    // Its agents stop and their saved terminals are deleted
    const cardIds = [targetId, briefToRemove.sourceTaskId, briefToRemove.id].filter((id) => id != null && id !== '');
    for (const id of new Set(cardIds.map(String))) cliRuns.forgetTask(id, briefToRemove.title);

    showToast({
      type: 'info',
      title: 'Task removed from AI workspace',
      message: `Removed "${briefToRemove.title}" from the AI workspace. You can re-add it anytime from the human workspace.`,
      duration: 3500,
    });
  };

  // Purge Task Handler: Permanently removes task and all execution logs from AI Workspace & Vector DB
  const handlePurgeTaskFromAi = async (targetId: string | number) => {
    const briefToRemove = briefs.find(
      (b) =>
        b.id === targetId ||
        b.sourceTaskId === targetId ||
        b.itemNumber === targetId ||
        String(b.sourceTaskId) === String(targetId) ||
        String(b.id) === String(targetId) ||
        String(b.itemNumber) === String(targetId)
    );
    const targetTitle = briefToRemove?.title || String(targetId);

    // 1. Remove brief from AI workspace state
    const nextBriefs = briefs.filter(
      (b) =>
        b !== briefToRemove &&
        b.id !== targetId &&
        b.sourceTaskId !== targetId &&
        b.itemNumber !== targetId &&
        String(b.sourceTaskId) !== String(targetId) &&
        String(b.id) !== String(targetId) &&
        String(b.itemNumber) !== String(targetId)
    );
    if (
      selectedTaskId === targetId ||
      (briefToRemove && (selectedTaskId === briefToRemove.sourceTaskId || selectedTaskId === briefToRemove.id))
    ) {
      setSelectedTaskId(
        nextBriefs.length > 0
          ? nextBriefs[0].sourceTaskId || nextBriefs[0].id || nextBriefs[0].itemNumber || null
          : null
      );
    }

    setQueuedTaskIds((prev) => prev.filter((id) => String(id) !== String(targetId) && (!briefToRemove || String(id) !== String(briefToRemove.sourceTaskId))));
    queuedTaskIdsRef.current = queuedTaskIdsRef.current.filter((id) => String(id) !== String(targetId) && (!briefToRemove || String(id) !== String(briefToRemove.sourceTaskId)));

    setRunningJobs((prev) => {
      const updated = prev.filter((j) => String(j.taskId) !== String(targetId) && (!briefToRemove || String(j.taskId) !== String(briefToRemove.sourceTaskId)));
      runningJobsRef.current = updated;
      return updated;
    });

    setBriefs(nextBriefs);
    syncAndSaveProject(tasks, nextBriefs, true);

    // 2. Clear in-memory execution logs & steps
    const idKeys = [
      targetId,
      String(targetId),
      briefToRemove?.id,
      briefToRemove?.sourceTaskId,
      briefToRemove?.sourceTaskId ? String(briefToRemove.sourceTaskId) : null,
      briefToRemove?.id ? String(briefToRemove.id) : null,
    ].filter(Boolean) as (string | number)[];

    setTaskExecutionSteps((prev) => {
      const next = { ...prev };
      for (const k of idKeys) {
        delete next[k];
      }
      return next;
    });

    // Stop and forget the task's CLI agents (no completion log for a purged task) and delete their saved terminals
    for (const k of new Set(idKeys.map((k) => String(k)))) cliRuns.forgetTask(k, briefToRemove?.title);

    // 3. Delete completely from local vector DB
    try {
      const taskIdsToPurge = [
        targetId,
        briefToRemove?.sourceTaskId,
        briefToRemove?.id,
      ].filter(Boolean) as (string | number)[];

      for (const tid of taskIdsToPurge) {
        await removeChunksByTaskId(tid, activeProjectId);
      }
    } catch (err) {
      console.warn('[PurgeTask] Failed to delete chunks from vector memory:', err);
    }

    showToast({
      type: 'info',
      title: 'Task removed completely',
      message: `"${targetTitle}" and its execution logs have been permanently deleted from AI Workspace and vector memory.`,
      duration: 3500,
    });
  };

  // Schedule Task Handler
  const handleScheduleTask = (
    taskId: string | number,
    scheduledIso: string,
    cronExpr?: string,
    options?: {
      headless?: boolean;
      alertOn?: 'off' | 'failure' | 'always';
      alertWebhookUrl?: string;
      alertSlackChannel?: string;
    }
  ) => {
    const task = tasks.find((t) => String(t.id) === String(taskId));
    const briefMatch = briefs.find((b) => String(b.sourceTaskId || b.id) === String(taskId));
    const title = task?.title || briefMatch?.title || 'Scheduled Task';
    const subtaskLines = (task?.subtasks || []).map((s) => `- ${s.text}`).join('\n');
    const prompt = subtaskLines ? `${title}\n\nSubtasks:\n${subtaskLines}` : title;
    const created = addScheduledJob({
      taskId,
      taskTitle: title,
      scheduledTime: scheduledIso,
      cronExpression: cronExpr,
      projectId: activeProject?.id,
      folderPath: activeProject?.folderPath,
      prompt,
      headless: options?.headless ?? true,
      ...(options?.alertOn ? { alertOn: options.alertOn } : {}),
      ...(options?.alertWebhookUrl ? { alertWebhookUrl: options.alertWebhookUrl } : {}),
      ...(options?.alertSlackChannel ? { alertSlackChannel: options.alertSlackChannel } : {}),
    });
    setScheduledJobs(getScheduledJobs());
    void upsertScheduledJobRemote(created);

    showToast({
      type: 'info',
      title: 'Task scheduled',
      message: `Scheduled "${title}" for ${new Date(scheduledIso).toLocaleString()}${cronExpr ? ` (${cronExpr})` : ''}`,
      duration: 4000,
    });
  };

  const handleCancelScheduleTask = (taskId: string | number) => {
    cancelScheduledJob(taskId);
    setScheduledJobs(getScheduledJobs());
    void cancelScheduledJobRemote(taskId);

    showToast({
      type: 'info',
      title: 'Schedule removed',
      message: 'Scheduled execution for this task has been cancelled.',
      duration: 3000,
    });
  };

  // Ref to track executing status to prevent duplicate triggers
  const executingTaskIdRef = useRef<string | number | null>(executingTaskId);
  executingTaskIdRef.current = executingTaskId;

  // Sync schedules from persistent Bridge daemon & run due jobs (preserving overdue runs for catch-up)
  useEffect(() => {
    let active = true;
    const syncAndCheck = async () => {
      const remoteJobs = await syncSchedulesFromBridge();
      if (!active) return;
      if (remoteJobs) setScheduledJobs(remoteJobs);

      const jobs = remoteJobs ?? getScheduledJobs();
      const now = Date.now();

      for (const job of jobs) {
        if (job.status !== 'pending' && job.status !== 'due') continue;
        // Headless jobs are executed directly by the Bridge daemon; avoid duplicate client execution.
        if (job.headless) continue;

        const scheduledTime = new Date(job.scheduledTime).getTime();
        if (isNaN(scheduledTime)) {
          markJobCompleted(job.taskId);
          void ackScheduledJobRemote(job.id || job.taskId, 'failed', 'Invalid scheduledTime');
          setScheduledJobs(getScheduledJobs());
          continue;
        }

        if (job.status === 'due' || scheduledTime <= now) {
          if (executingTaskIdRef.current !== null && String(executingTaskIdRef.current) === String(job.taskId)) {
            continue;
          }

          const wasOverdue = now - scheduledTime > 60_000;
          console.log(`[TaskScheduler] Triggering ${wasOverdue ? 'catch-up ' : ''}scheduled job ${job.id} for task "${job.taskTitle}"`);

          if (job.cronExpression) {
            const nextIso = computeNextRunLocally(job.cronExpression, new Date(now)) || new Date(now + 60 * 60 * 1000).toISOString();
            addScheduledJob({
              taskId: job.taskId,
              taskTitle: job.taskTitle,
              scheduledTime: nextIso,
              cronExpression: job.cronExpression,
            });
          } else {
            markJobCompleted(job.taskId);
          }
          void ackScheduledJobRemote(job.id || job.taskId, 'triggered', wasOverdue ? 'Caught up after offline window' : undefined);
          setScheduledJobs(getScheduledJobs());

          // Find task item and trigger execution
          const targetTask = tasks.find((t) => String(t.id) === String(job.taskId));
          if (targetTask) {
            showToast({
              type: 'info',
              title: wasOverdue ? 'Scheduled catch-up running' : 'Scheduled task executing',
              message: `Starting scheduled execution of "${targetTask.title}"…`,
              duration: 5000,
            });
            handleExecuteTask(targetTask);
          } else {
            const matchingBrief = briefs.find(
              (b) => String(b.sourceTaskId) === String(job.taskId) || String(b.id) === String(job.taskId)
            );
            if (matchingBrief) {
              const synthesizedTask: TaskItem = {
                id: matchingBrief.sourceTaskId || matchingBrief.id || job.taskId,
                title: matchingBrief.title,
                category: 'AI Workspace',
                status: 'not_started',
                isDone: false,
                subtasks: [],
              };
              showToast({
                type: 'info',
                title: wasOverdue ? 'Scheduled catch-up running' : 'Scheduled task executing',
                message: `Starting scheduled execution of "${synthesizedTask.title}"…`,
                duration: 5000,
              });
              handleExecuteTask(synthesizedTask);
            }
          }
        }
      }
    };

    void syncAndCheck();
    const intervalId = setInterval(() => void syncAndCheck(), 15000);
    return () => {
      active = false;
      clearInterval(intervalId);
    };
  }, [tasks, briefs]);

  // Handlers used by the Workspace Action Bridge (kept in a ref so the bridge never holds stale closures).
  const workspaceBridgeOpsRef = useRef<{
    stopAiTask: (taskId: string | number) => Promise<void>;
    runTasksSequence: (tasks: TaskItem[], laneId: string, laneTitle: string) => void;
    runTasksParallel: (tasks: TaskItem[], laneId: string, laneTitle: string) => void;
    scheduleTask: (taskId: string | number, iso: string, cron?: string) => void;
    cancelScheduledTask: (taskId: string | number) => void;
    archiveTask: (taskId: string | number, scope?: 'both' | 'ai') => void;
    updateTaskMcpTools: (taskId: string | number, toolNames: string[]) => void;
    renameSwimLane: (laneId: string, newTitle: string) => void;
    moveTaskToLane: (taskId: string | number, targetLaneId: string, beforeAnchorId?: string | null) => boolean;
    setProjectView: (patch: { style?: 'list' | 'kanban'; layout?: 'columns' | 'tabs' }) => void;
    selectProject: (projectId: string) => void;
  }>({} as any);

  // Register live Ergo Workspace Action Bridge for global AI MCP execution
  useEffect(() => {
    const unregister = registerWorkspaceActionBridge({
      getState: () => {
        const proj = activeProjectRef.current;
        const lanes = swimLanesRef.current && swimLanesRef.current.length > 0
          ? swimLanesRef.current
          : [
            {
              id: 'lane-default',
              title: 'Human Workspace',
              filePath: proj?.todoFilePath || `${proj?.folderPath || ''}/TODO.md`,
              markdown: proj?.todoMarkdown || ''
            }
          ];
        return {
          tasks: tasksRef.current,
          briefs: briefsRef.current,
          swimLanes: lanes,
          mcpServers: mcpServersRef.current,
          project: proj ? { id: proj.id, name: proj.name, folderPath: proj.folderPath } : undefined,
          projects: projectsRef.current.map((p) => ({ id: p.id, name: p.name, folderPath: p.folderPath })),
          projectView: activeViewRef.current,
          runningTaskIds: runningTaskIdsRef.current,
          queuedTaskIds: queuedTaskIdsRef.current,
          selectedTaskId: selectedTaskIdRef.current
        };
      },
      saveProject: (newTasks, newBriefs, newLanes) => {
        syncAndSaveProjectRef.current(
          newTasks,
          newBriefs,
          true,
          archivedTasksRef.current,
          archivedBriefsRef.current,
          newLanes ?? swimLanesRef.current
        );
      },
      executeAiTask: (taskId, notes) => {
        const found = tasksRef.current.find((t) => String(t.id) === String(taskId));
        if (found) {
          handleExecuteTaskRef.current(found, notes ? { runNotes: notes } : undefined);
        }
      },
      stopAiTask: (taskId) => workspaceBridgeOpsRef.current.stopAiTask(taskId),
      runTasksSequence: (taskList, laneId, laneTitle) => workspaceBridgeOpsRef.current.runTasksSequence(taskList, laneId, laneTitle),
      runTasksParallel: (taskList, laneId, laneTitle) => workspaceBridgeOpsRef.current.runTasksParallel(taskList, laneId, laneTitle),
      scheduleTask: (taskId, iso, cron) => workspaceBridgeOpsRef.current.scheduleTask(taskId, iso, cron),
      cancelScheduledTask: (taskId) => workspaceBridgeOpsRef.current.cancelScheduledTask(taskId),
      listScheduledJobs: () => getScheduledJobs(),
      archiveTask: (taskId, scope) => workspaceBridgeOpsRef.current.archiveTask(taskId, scope),
      updateTaskMcpTools: (taskId, toolNames) => workspaceBridgeOpsRef.current.updateTaskMcpTools(taskId, toolNames),
      renameSwimLane: (laneId, newTitle) => workspaceBridgeOpsRef.current.renameSwimLane(laneId, newTitle),
      moveTaskToLane: (taskId, targetLaneId, beforeAnchorId) =>
        workspaceBridgeOpsRef.current.moveTaskToLane(taskId, targetLaneId, beforeAnchorId),
      setProjectView: (patch) => workspaceBridgeOpsRef.current.setProjectView(patch),
      selectProject: (projectId) => workspaceBridgeOpsRef.current.selectProject(projectId),
      listSkills: () => getWorkspaceSkills(),
      createSkill: (data) => addCustomSkill(data),
      updateSkill: (id, patch) => updateSkill(id, patch),
      deleteSkill: (id) => deleteSkill(id),
      getRules: () => ({
        global: getGlobalScope(),
        lanes: Object.fromEntries((swimLanesRef.current || []).map((l) => [l.id, getLaneScope(l.id)]))
      }),
      saveGlobalRules: (next) => saveGlobalScope(next),
      saveLaneRules: (laneId, next) => saveLaneScope(laneId, next),
      searchMemory: async (query, topK = 5) => {
        try {
          const res = await bridgeClient.fetch('/api/memory/search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              query,
              topK,
              ...(activeProjectRef.current?.id ? { projectId: activeProjectRef.current.id } : {})
            })
          });
          if (!res.ok) return [];
          const data = await res.json();
          const results = Array.isArray(data?.results) ? data.results : [];
          return results.map((r: any) => ({
            id: String(r?.chunk?.id || ''),
            text: String(r?.chunk?.text || ''),
            kind: r?.chunk?.metadata?.kind || r?.chunk?.namespace,
            similarity: typeof r?.similarity === 'number' ? r.similarity : undefined
          }));
        } catch {
          return [];
        }
      }
    });

    return unregister;
  }, []);

  // Workspace skills live on the user's machine: (re)load them whenever the bridge (re)connects.
  useEffect(() => {
    let wasConnected = false;
    return bridgeClient.subscribe((status) => {
      if (status.isConnected && !wasConnected) void loadWorkspaceSkills();
      wasConnected = status.isConnected;
    });
  }, []);

  // The user's rules and skills for every task and for this project's lanes: on project change and bridge (re)connect.
  const projectFolderPath = activeProject?.folderPath;
  useEffect(() => {
    setScopedLanes(activeProject?.swimLanes || []);
  }, [activeProject?.swimLanes]);
  useEffect(() => {
    let wasConnected = false;
    return bridgeClient.subscribe((status) => {
      if (status.isConnected && !wasConnected) void loadScopedRules(projectFolderPath);
      wasConnected = status.isConnected;
    });
  }, [projectFolderPath]);

  // How the project's workspace is shown (projects/<folder>/project.json `view`): list or board, lanes side by side or
  // behind tabs, and the lanes' order. Loaded on project change and bridge (re)connect; until then, the defaults.
  const [projectView, setProjectView] = useState<{ folder: string; view: ProjectViewSettings } | null>(null);
  const activeView = projectView && projectView.folder === projectFolderPath ? projectView.view : DEFAULT_PROJECT_VIEW;
  activeViewRef.current = activeView;
  useEffect(() => {
    if (!projectFolderPath) return;
    let wasConnected = false;
    let current = true;
    const unsubscribe = bridgeClient.subscribe((status) => {
      if (status.isConnected && !wasConnected) {
        void loadProjectView(projectFolderPath).then((view) => {
          if (current) setProjectView({ folder: projectFolderPath, view });
        });
      }
      wasConnected = status.isConnected;
    });
    return () => {
      current = false;
      unsubscribe();
    };
  }, [projectFolderPath]);
  const handleChangeProjectView = (patch: Partial<ProjectViewSettings>) => {
    if (!projectFolderPath) return;
    const view = { ...activeView, ...patch };
    setProjectView({ folder: projectFolderPath, view });
    void saveProjectView(projectFolderPath, view).catch(() => { });
  };
  // Lanes keep their order across loads (the bridge lists files in no set order): a lane added or renamed takes its
  // place in the saved order, which is written back.
  useEffect(() => {
    const lanes = activeProject?.swimLanes;
    if (!projectFolderPath || !projectView || projectView.folder !== projectFolderPath || !lanes || lanes.length < 2) return;
    if (!lanes.every((l) => l.filePath.startsWith(`${projectFolderPath}/`))) return;
    const ordered = orderLanes(lanes, projectView.view.laneOrder);
    if (sameLaneOrder(ordered, projectView.view.laneOrder)) return;
    const view = { ...projectView.view, laneOrder: ordered.map((l) => laneFileName(l.filePath)) };
    setProjectView({ folder: projectFolderPath, view });
    void saveProjectView(projectFolderPath, view).catch(() => { });
  }, [activeProject?.swimLanes, projectFolderPath, projectView]);

  // Save Archived Brief Edit
  const handleSaveArchivedBrief = (updatedBrief: AgentContextItem) => {
    const nextArchivedBriefs = archivedBriefs.map((b) =>
      (b.id && b.id === updatedBrief.id) ||
        (b.sourceTaskId && updatedBrief.sourceTaskId && b.sourceTaskId === updatedBrief.sourceTaskId) ||
        b.title.trim().toLowerCase() === updatedBrief.title.trim().toLowerCase()
        ? updatedBrief
        : b
    );
    syncAndSaveProject(tasks, briefs, true, archivedTasks, nextArchivedBriefs);
  };

  // Live Typing Handler from BriefPane (Triggers Debounced Autosave to disk)
  const handleLiveBriefChange = (updatedBrief: AgentContextItem) => {
    const existingIdx = briefs.findIndex(
      (b) =>
        (b.id && b.id === updatedBrief.id) ||
        (b.sourceTaskId && updatedBrief.sourceTaskId && b.sourceTaskId === updatedBrief.sourceTaskId) ||
        b.title.trim().toLowerCase() === updatedBrief.title.trim().toLowerCase()
    );
    let nextBriefs: AgentContextItem[];
    if (existingIdx !== -1) {
      nextBriefs = briefs.map((b, idx) => (idx === existingIdx ? updatedBrief : b));
    } else {
      nextBriefs = [...briefs, updatedBrief];
    }
    syncAndSaveProject(tasks, nextBriefs, false);
  };

  // Refine Brief with AI (AI Step 3 Context Syncer & Overview Drafter)
  const handleSyncOverviewWithTask = async (task: TaskItem): Promise<string> => {
    const existingBrief =
      briefs.find((b) => b.title.trim().toLowerCase() === task.title.trim().toLowerCase()) ||
      briefs.find((b) => b.itemNumber === task.id);
    const existingOverview = existingBrief?.overview || existingBrief?.brief || '';

    // Related tasks: the same two-stage selection a run makes, saved with the overview so runs reuse it.
    const [related, memoryHits] = await Promise.all([
      findRelatedTasksSoft(buildRelatedTasksRequest(activeProjectId, task, existingBrief)),
      prefetchPromptMemory(activeProjectId, taskMemoryQuery(task)),
    ]);
    const relatedCandidates = related.candidates || [];
    // Notes are selectable like tasks: selection, saving and the agents' context all use this pool.
    const relatedPool = relatedSelectionPool(relatedCandidates, related.notes || []);
    const relatedNotes = related.notes || [];
    const synced = await syncTaskOverviewWithAi(
      task,
      existingOverview,
      activeProject,
      aiConfig,
      mcpServers,
      {
        relatedCandidatesPrompt:
          relatedCandidates.length > 0 || relatedNotes.length > 0 ? formatRelatedCandidatesForPrompt(relatedCandidates, relatedNotes) : '',
        priorKnowledge: formatPriorKnowledge(memoryHits),
        projectRules: formatProjectRules(withScopedRules(related.insights, task.swimLaneId)),
      }
    );
    const syncedOverview = synced.overview;
    const relatedTaskIds = !related.success
      ? undefined
      : synced.relatedSelectionMade
        ? validateRelatedTaskIds(synced.relatedTaskIds, relatedPool)
        : strictRelatedFallback(relatedPool);

    const updatedBrief: AgentContextItem = {
      ...existingBrief,
      id: existingBrief?.id || `brief_${task.id}`,
      addedAt: existingBrief?.addedAt || new Date().toISOString(),
      sourceTaskId: task.id,
      sourceLaneId: task.swimLaneId || existingBrief?.sourceLaneId,
      itemNumber: existingBrief?.itemNumber,
      title: task.title,
      status: task.status,
      // Generated on request: kept and reused by runs like a run-generated overview.
      ...stampOverview(task, 'generated', syncedOverview, {
        raw: syncedOverview,
        ...(relatedTaskIds ? savedRelatedSelection(relatedPool, relatedTaskIds) : {}),
        ...(synced.taskRating ? { taskRating: synced.taskRating } : {}),
      }),
      buildAndVerification: existingBrief?.buildAndVerification || existingBrief?.built || '',
      completion: existingBrief?.completion || existingBrief?.validation || existingBrief?.humanReview || existingBrief?.followUps || '',
      built: existingBrief?.built || '',
      validation: existingBrief?.validation || '',
      humanReview: existingBrief?.humanReview || '',
      followUps: existingBrief?.followUps || ''
    };
    handleSaveBrief(updatedBrief);
    return syncedOverview;
  };

  const handleUpdateBriefWithAi = (task: TaskItem) => {
    handleSyncOverviewWithTask(task);
  };

  // Live edit handler from individual SwimLane column editor (Triggers Debounced Autosave to disk)
  const handleSwimLaneMarkdownChange = (laneId: string, newBodyMd: string) => {
    if (!activeProject) return;

    const currentLanes: SwimLaneDoc[] = activeProject.swimLanes && activeProject.swimLanes.length > 0
      ? activeProject.swimLanes
      : [{
        id: 'lane-default',
        title: 'Human Workspace',
        filePath: activeProject.todoFilePath || `${activeProject.folderPath}/TODO.md`,
        markdown: activeProject.todoMarkdown || ''
      }];

    // Lines that arrive without their anchor (an AI rewrite) get back the one their title had. The editor edits the
    // body only: the file's leading comments (the lane's saved name) are put back from the lane's markdown.
    const updatedLanes = currentLanes.map((lane) =>
      lane.id === laneId
        ? { ...lane, markdown: ensureAnchors(withHeaderComments(newBodyMd, lane.markdown), lane.markdown).markdown }
        : lane
    );

    // Re-parse all tasks across all swim lanes
    let allActiveTasks: TaskItem[] = [];
    let allArchivedTasks: TaskItem[] = [];
    let globalOffset = 0;
    let firstHeaderComments = '';

    for (const lane of updatedLanes) {
      const parsed = parseSwimLaneMarkdown(lane, globalOffset);
      allActiveTasks = [...allActiveTasks, ...parsed.items];
      allArchivedTasks = [...allArchivedTasks, ...parsed.archivedItems];
      if (!firstHeaderComments && parsed.headerComments) {
        firstHeaderComments = parsed.headerComments;
      }
      globalOffset += parsed.items.length;
    }

    setTasks(allActiveTasks);
    setArchivedTasks(allArchivedTasks);
    if (firstHeaderComments) {
      setHeaderComments(firstHeaderComments);
    }

    const primaryTodoMd = updatedLanes[0]?.markdown || newBodyMd;

    setProjects((prev) =>
      prev.map((p) =>
        p.id === activeProjectId
          ? {
            ...p,
            todoMarkdown: primaryTodoMd,
            swimLanes: updatedLanes
          }
          : p
      )
    );

    const filesToSave = [
      ...updatedLanes.map((l) => ({ filePath: l.filePath, content: l.markdown })),
    ];

    autosave.queueSave(filesToSave);

    // Debounced orphaned-media cleanup: after images are removed from the editor,
    // delete any files in the media folder that are no longer referenced.
    if (activeProject?.folderPath) {
      const folderPath = activeProject.folderPath;
      const allMarkdowns = updatedLanes.map((l) => l.markdown);
      clearTimeout((window as any).__ergoMediaCleanupTimer);
      (window as any).__ergoMediaCleanupTimer = setTimeout(() => {
        storageManager.cleanupOrphanedMedia(folderPath, allMarkdowns).catch(() => { });
      }, 1500);
    }
  };

  // Add new SwimLane column (creates additional markdown file)
  const handleAddSwimLane = (afterLaneId?: string) => {
    if (!activeProject) return;

    const currentLanes: SwimLaneDoc[] = activeProject.swimLanes && activeProject.swimLanes.length > 0
      ? activeProject.swimLanes
      : [{
        id: 'lane-default',
        title: 'Human Workspace',
        filePath: activeProject.todoFilePath || `${activeProject.folderPath}/TODO.md`,
        markdown: activeProject.todoMarkdown || ''
      }];

    // A name and file no other lane uses (after a removal, "Swim Lane <count + 1>" can already exist and would be
    // overwritten).
    const takenFiles = new Set(currentLanes.map((l) => (l.filePath.split('/').pop() || '').toUpperCase()));
    let nextIndex = currentLanes.length + 1;
    const fileFor = (n: number) => `SWIM_LANE_${n}.md`;
    while (takenFiles.has(fileFor(nextIndex))) nextIndex++;
    const title = `Swim Lane ${nextIndex}`;
    const fileName = fileFor(nextIndex);
    const filePath = `${activeProject.folderPath}/${fileName}`;

    const defaultContent = `<!-- Swimlane Title: ${title} -->\n<!-- Project: ${activeProject.name} | Folder: ${activeProject.folderPath} -->\n\n## ${title} Tasks\n\n1. Initial Task in ${title}\n    - Define task scope and subtasks\n`;

    const newLane: SwimLaneDoc = {
      // The id the lane gets when it's loaded from disk (lane-<file name>), so its task ids don't change after a reload.
      id: `lane-${fileName.replace(/\.md$/i, '').toLowerCase()}`,
      title,
      filePath,
      markdown: defaultContent
    };

    let nextLanes: SwimLaneDoc[];
    if (afterLaneId) {
      const targetIdx = currentLanes.findIndex((l) => l.id === afterLaneId);
      if (targetIdx !== -1) {
        nextLanes = [
          ...currentLanes.slice(0, targetIdx + 1),
          newLane,
          ...currentLanes.slice(targetIdx + 1),
        ];
      } else {
        nextLanes = [...currentLanes, newLane];
      }
    } else {
      nextLanes = [...currentLanes, newLane];
    }

    // Re-parse tasks with new lane
    let allActiveTasks: TaskItem[] = [];
    let allArchivedTasks: TaskItem[] = [];
    let globalOffset = 0;

    for (const lane of nextLanes) {
      const parsed = parseSwimLaneMarkdown(lane, globalOffset);
      allActiveTasks = [...allActiveTasks, ...parsed.items];
      allArchivedTasks = [...allArchivedTasks, ...parsed.archivedItems];
      globalOffset += parsed.items.length;
    }

    const primaryTodoMd = nextLanes[0]?.markdown || activeProject.todoMarkdown;

    tasksRef.current = allActiveTasks;
    archivedTasksRef.current = allArchivedTasks;
    swimLanesRef.current = nextLanes;
    if (activeProjectRef.current && activeProjectRef.current.id === activeProjectId) {
      activeProjectRef.current = { ...activeProjectRef.current, todoMarkdown: primaryTodoMd, swimLanes: nextLanes };
    }

    setTasks(allActiveTasks);
    setArchivedTasks(allArchivedTasks);

    setProjects((prev) =>
      prev.map((p) =>
        p.id === activeProjectId
          ? {
            ...p,
            todoMarkdown: primaryTodoMd,
            swimLanes: nextLanes
          }
          : p
      )
    );

    autosave.saveImmediately([
      ...nextLanes.map((l) => ({ filePath: l.filePath, content: l.markdown })),
    ]);

    showToast({
      type: 'success',
      title: 'Swim lane added',
      message: `Created new swim lane "${title}" (${fileName}) with linked context.`
    });
  };

  // Rename a SwimLane column title and sync with markdown file on disk
  /**
   * Task ids changed (a task moved to another list, a list's file was renamed): the briefs, run steps, schedules and
   * selection keyed by each old id follow it to its new one. (Memory chunks and saved terminals keep the old id.)
   */
  const remapTaskIds = (idMap: Map<string, string>) => {
    if (idMap.size === 0) return;
    const to = (id: unknown) => (id != null ? idMap.get(String(id)) : undefined);
    const nextBriefs = briefsRef.current.some((b) => to(b.sourceTaskId) || to(b.id))
      ? briefsRef.current.map((b) => (to(b.sourceTaskId) || to(b.id) ? { ...b, ...(to(b.sourceTaskId) ? { sourceTaskId: to(b.sourceTaskId)! } : {}), ...(to(b.id) ? { id: to(b.id)! } : {}) } : b))
      : briefsRef.current;
    const steps = taskExecutionStepsRef.current;
    const nextSteps = Object.keys(steps).some((k) => to(k)) ? Object.fromEntries(Object.entries(steps).map(([k, v]) => [to(k) ?? k, v])) : steps;
    if (nextBriefs !== briefsRef.current || nextSteps !== steps) {
      briefsRef.current = nextBriefs;
      taskExecutionStepsRef.current = nextSteps;
      setBriefs(nextBriefs);
      setTaskExecutionSteps(nextSteps);
      persistRunningJobsDoc(runningJobsRef.current, queuedTaskIdsRef.current, nextBriefs, nextSteps);
    }
    const jobs = getScheduledJobs();
    if (jobs.some((j) => to(j.taskId))) {
      saveScheduledJobs(jobs.map((j) => (to(j.taskId) ? { ...j, taskId: to(j.taskId)! } : j)));
      setScheduledJobs(getScheduledJobs());
    }
    const selected = to(selectedTaskId);
    if (selected) setSelectedTaskId(selected);
  };

  const handleRenameSwimLane = (laneId: string, newTitle: string) => {
    const proj = activeProjectRef.current || activeProject;
    if (!proj || !newTitle.trim()) return;

    const trimmedTitle = newTitle.trim();
    const lanesNow = swimLanesRef.current;
    const currentLanes: SwimLaneDoc[] = lanesNow && lanesNow.length > 0
      ? lanesNow
      : [{
        id: 'lane-default',
        title: 'Human Workspace',
        filePath: proj.todoFilePath || `${proj.folderPath}/TODO.md`,
        markdown: proj.todoMarkdown || ''
      }];

    const targetLane = currentLanes.find((l) => l.id === laneId);
    if (!targetLane) return;

    const oldFilePath = targetLane.filePath;
    const isPrimaryTodo = oldFilePath.endsWith('/TODO.md') || targetLane.id === 'lane-default' || targetLane.id === 'lane-todo';

    // Calculate new filename for secondary lanes (keep TODO.md as TODO.md so project structure remains standard)
    let newFilePath = oldFilePath;
    if (!isPrimaryTodo) {
      const slug = trimmedTitle.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'swim_lane';
      const newFileName = `${slug.toUpperCase()}.md`;
      const candidate = `${proj.folderPath}/${newFileName}`;
      // Another list already uses that file: keep this list's file (only its title changes) rather than overwrite it.
      const taken = currentLanes.some((l) => l.id !== laneId && l.filePath.toLowerCase() === candidate.toLowerCase());
      if (!taken) newFilePath = candidate;
    }
    // A list's id comes from its file name when it loads (lane-<file>), and its tasks' ids from the list's id. A list
    // with a task running or queued keeps its file (only the title changes), so no live run loses its task.
    const laneTaskIds = new Set(tasksRef.current.filter((t) => t.swimLaneId === laneId).map((t) => String(t.id)));
    const busy = [...runningTaskIdsRef.current, ...queuedTaskIdsRef.current].some((id) => laneTaskIds.has(String(id)));
    if (busy && newFilePath !== oldFilePath) newFilePath = oldFilePath;
    const fileBase = (p: string) => (p.split('/').pop() || '').replace(/\.md$/i, '').toLowerCase();
    const newLaneId = newFilePath !== oldFilePath ? `lane-${fileBase(newFilePath)}` : laneId;

    // Embed or update <!-- Swimlane Title: <title> --> in the lane's markdown
    let updatedMd = targetLane.markdown;
    if (updatedMd.includes('<!-- Swimlane Title:')) {
      updatedMd = updatedMd.replace(/<!--\s*Swimlane Title:\s*.*?\s*-->/i, `<!-- Swimlane Title: ${trimmedTitle} -->`);
    } else {
      updatedMd = `<!-- Swimlane Title: ${trimmedTitle} -->\n${updatedMd}`;
    }

    const nextLanes = currentLanes.map((lane) => {
      if (lane.id === laneId) {
        return {
          ...lane,
          id: newLaneId,
          title: trimmedTitle,
          filePath: newFilePath,
          markdown: updatedMd
        };
      }
      return lane;
    });

    swimLanesRef.current = nextLanes;
    if (activeProjectRef.current && activeProjectRef.current.id === activeProjectId) {
      activeProjectRef.current = { ...activeProjectRef.current, swimLanes: nextLanes };
    }
    setProjects((prev) =>
      prev.map((p) =>
        p.id === activeProjectId
          ? { ...p, swimLanes: nextLanes }
          : p
      )
    );

    // The new file name gives the list a new id now, not only after the next reload, and its tasks' briefs, run
    // steps and schedules move to their new ids with it.
    if (newLaneId !== laneId) {
      const idMap = new Map<string, string>();
      let allActive: TaskItem[] = [];
      let allArchived: TaskItem[] = [];
      let offset = 0;
      for (const lane of nextLanes) {
        const parsed = parseSwimLaneMarkdown(lane, offset);
        if (lane.id === newLaneId) {
          // The same list under its old id, at the same offset: task k there is task k here.
          const before = parseSwimLaneMarkdown({ ...lane, id: laneId }, offset);
          const afterAll = [...parsed.items, ...parsed.archivedItems];
          [...before.items, ...before.archivedItems].forEach((t, k) => {
            if (afterAll[k]) idMap.set(String(t.id), String(afterAll[k].id));
          });
        }
        allActive = [...allActive, ...parsed.items];
        allArchived = [...allArchived, ...parsed.archivedItems];
        offset += parsed.items.length;
      }
      tasksRef.current = allActive;
      archivedTasksRef.current = allArchived;
      setTasks(allActive);
      setArchivedTasks(allArchived);
      remapTaskIds(idMap);
    }

    if (oldFilePath !== newFilePath) {
      void renameLaneScope(oldFilePath, newFilePath); // the lane's skills & rules follow its file
      // Call rename API to move old file to new file on disk
      bridgeClient.fetch('/api/files/rename', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          oldPath: oldFilePath,
          newPath: newFilePath,
          content: updatedMd
        })
      }).catch((err) => {
        console.error('[Ergo] Failed to rename swim lane file on disk:', err);
      });
    }

    autosave.saveImmediately(
      nextLanes.map((l) => ({ filePath: l.filePath, content: l.markdown }))
    );

    showToast({
      type: 'info',
      title: 'Swim lane renamed',
      message: `Renamed swim lane to "${trimmedTitle}".`
    });
  };

  // Delete a SwimLane column
  const handleDeleteSwimLane = (laneId: string) => {
    if (!activeProject) return;

    const currentLanes: SwimLaneDoc[] = activeProject.swimLanes && activeProject.swimLanes.length > 0
      ? activeProject.swimLanes
      : [{
        id: 'lane-default',
        title: 'Human Workspace',
        filePath: activeProject.todoFilePath || `${activeProject.folderPath}/TODO.md`,
        markdown: activeProject.todoMarkdown || ''
      }];

    if (currentLanes.length <= 1) {
      showToast({
        type: 'warning',
        title: 'Cannot delete last swim lane',
        message: 'A workspace must contain at least 1 swim lane.'
      });
      return;
    }

    // The list's file is kept (moved aside below), so its tasks' memory is kept too: restoring the file brings both back.
    const removedLane = currentLanes.find((l) => l.id === laneId);
    const nextLanes = currentLanes.filter((l) => l.id !== laneId);

    // Re-parse remaining tasks
    let allActiveTasks: TaskItem[] = [];
    let allArchivedTasks: TaskItem[] = [];
    let globalOffset = 0;

    for (const lane of nextLanes) {
      const parsed = parseSwimLaneMarkdown(lane, globalOffset);
      allActiveTasks = [...allActiveTasks, ...parsed.items];
      allArchivedTasks = [...allArchivedTasks, ...parsed.archivedItems];
      globalOffset += parsed.items.length;
    }

    const primaryTodoMd = nextLanes[0]?.markdown || activeProject.todoMarkdown;

    tasksRef.current = allActiveTasks;
    archivedTasksRef.current = allArchivedTasks;
    swimLanesRef.current = nextLanes;
    if (activeProjectRef.current && activeProjectRef.current.id === activeProjectId) {
      activeProjectRef.current = { ...activeProjectRef.current, todoMarkdown: primaryTodoMd, swimLanes: nextLanes };
    }

    setTasks(allActiveTasks);
    setArchivedTasks(allArchivedTasks);

    setProjects((prev) =>
      prev.map((p) =>
        p.id === activeProjectId
          ? {
            ...p,
            todoMarkdown: primaryTodoMd,
            swimLanes: nextLanes
          }
          : p
      )
    );

    autosave.saveImmediately([
      ...nextLanes.map((l) => ({ filePath: l.filePath, content: l.markdown })),
    ]);

    // Move the removed list's file into <project>/removed-lists/: the bridge lists only a project's top-level .md files,
    // so the list stays gone after a reload, but nothing is deleted and moving the file back restores it.
    if (removedLane && removedLane.filePath) {
      const base = (removedLane.filePath.split('/').pop() || 'list.md').replace(/\.md$/i, '');
      const stamp = new Date().toISOString().replace(/[:T]/g, '-').replace(/\..*$/, '');
      const movedTo = `${activeProject.folderPath}/removed-lists/${base}-${stamp}.md`;
      bridgeClient.fetch('/api/files/rename', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ oldPath: removedLane.filePath, newPath: movedTo }),
      }).then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      }).catch((err) => {
        console.error('[Ergo] Failed to move the removed list out of the project:', err);
        showToast({
          type: 'warning',
          title: "The list's file wasn't moved",
          message: `${removedLane.filePath} is still in the project folder, so the list comes back after a reload.`,
        });
      });
    }

    showToast({
      type: 'info',
      title: 'List removed',
      message: `"${removedLane?.title || laneId}" moved to removed-lists/ in the project folder.`
    });
  };

  // Save Raw Markdown Editing (from Raw Markdown modal - Flushes immediately)
  const handleSaveRawMarkdown = (newTodoMd: string, updatedSwimLanes?: SwimLaneDoc[]) => {
    // Hand-edited markdown keeps its tasks' anchors: a line whose anchor was deleted gets back the one its title had.
    const previousLanes = activeProject?.swimLanes ?? [];
    const reanchor = (lane: SwimLaneDoc): SwimLaneDoc => ({
      ...lane,
      markdown: ensureAnchors(lane.markdown, previousLanes.find((l) => l.id === lane.id)?.markdown ?? activeProject?.todoMarkdown).markdown,
    });
    const currentLanes: SwimLaneDoc[] = updatedSwimLanes && updatedSwimLanes.length > 0
      ? updatedSwimLanes.map(reanchor)
      : (activeProject?.swimLanes && activeProject.swimLanes.length > 0
        ? activeProject.swimLanes
        : [{
          id: 'lane-default',
          title: 'Human Workspace',
          filePath: activeProject?.todoFilePath || `${activeProject?.folderPath}/TODO.md`,
          markdown: ensureAnchors(newTodoMd, activeProject?.todoMarkdown).markdown
        }]);

    let allActiveTasks: TaskItem[] = [];
    let allArchivedTasks: TaskItem[] = [];
    let globalOffset = 0;
    let firstHeaderComments = '';

    for (const lane of currentLanes) {
      const parsed = parseSwimLaneMarkdown(lane, globalOffset);
      allActiveTasks = [...allActiveTasks, ...parsed.items];
      allArchivedTasks = [...allArchivedTasks, ...parsed.archivedItems];
      if (!firstHeaderComments && parsed.headerComments) {
        firstHeaderComments = parsed.headerComments;
      }
      globalOffset += parsed.items.length;
    }

    // Only the task lists are edited here; the briefs (overviews, build logs, completions) stay as they are.
    setTasks(allActiveTasks);
    setArchivedTasks(allArchivedTasks);
    setHeaderComments(firstHeaderComments);

    setProjects((prev) =>
      prev.map((p) =>
        p.id === activeProjectId
          ? {
            ...p,
            todoMarkdown: currentLanes[0]?.markdown || newTodoMd,
            swimLanes: currentLanes
          }
          : p
      )
    );

    autosave.saveImmediately(
      currentLanes.map((l) => ({ filePath: l.filePath, content: l.markdown }))
    );
  };

  // Export Project Files (ZIP archive, Executive HTML Report, CSV Ledger)
  const handleExportProject = () => {
    if (!activeProject) return;
    setIsExportModalOpen(true);
  };

  // Git-based Workspace Sync (pull --rebase, commit changes, push)
  const handleGitSyncProject = async () => {
    if (!activeProject) return;
    showToast({ type: 'info', title: 'Syncing workspace with Git', message: 'Pulling remote changes and committing updates…', duration: 2500 });
    const res = await workspaceGitSync({
      root: projectWorkingFolder(activeProject) || activeProject.folderPath,
      push: true,
    });
    if (res.ok) {
      showToast({
        type: 'success',
        title: 'Workspace synced with Git',
        message: res.summary || 'Git pull, commit, and push completed cleanly.',
        duration: 4500,
      });
    } else {
      showToast({
        type: 'error',
        title: 'Git sync failed',
        message: res.error || 'Ensure this project points to a Git repository with a configured remote.',
        duration: 5000,
      });
    }
  };

  // Create New Linked Project in Main Directory Structure & Write to Disk
  const handleConfirmCreateProject = async (
    name: string,
    customFolder: string,
    description: string,
    initialTodoContent?: string,
    extraLanes?: ImportedLane[],
    view?: NewProjectView
  ) => {
    const newProj = createNewProjectData(name, customFolder, description, initialTodoContent);
    // Lane names for the number of lanes asked for (a board's are its columns: To do, In progress, Done).
    const laneTitles = defaultLaneTitles(Math.max(1, view?.laneCount ?? 1), view?.style ?? 'list');
    if (laneTitles[0] !== 'Human Workspace' && newProj.swimLanes?.[0]) {
      newProj.todoMarkdown = `<!-- Swimlane Title: ${laneTitles[0]} -->\n${newProj.todoMarkdown}`;
      newProj.swimLanes[0] = { ...newProj.swimLanes[0], title: laneTitles[0], markdown: newProj.todoMarkdown };
    }
    // Write the project folder and its TODO.md directly to disk
    await createProjectOnDisk(newProj.folderPath, newProj.todoMarkdown);
    if (extraLanes && extraLanes.length > 0) {
      // Imported markdown files beyond the first: a swim lane each (ids as the bridge lists them: lane-<file name>).
      const lanes: SwimLaneDoc[] = extraLanes.map((l) => ({
        id: `lane-${l.fileName.replace(/\.md$/i, '').toLowerCase()}`,
        title: l.title,
        filePath: `${newProj.folderPath}/${l.fileName}`,
        markdown: l.markdown,
      }));
      await writeFilesToDisk(lanes.map((l) => ({ filePath: l.filePath, content: l.markdown })));
      newProj.swimLanes = [...(newProj.swimLanes || []), ...lanes];
    }
    if (view) {
      // Empty lanes up to the number asked for, then the view (and the lanes' order) in project.json.
      const taken = new Set((newProj.swimLanes || []).map((l) => laneFileName(l.filePath).toUpperCase()));
      const blank: SwimLaneDoc[] = [];
      for (let i = newProj.swimLanes?.length ?? 1; i < laneTitles.length; i++) {
        let file = laneFileForTitle(laneTitles[i]);
        for (let n = 2; taken.has(file.toUpperCase()); n++) file = laneFileForTitle(`${laneTitles[i]} ${n}`);
        taken.add(file.toUpperCase());
        blank.push({
          id: `lane-${file.replace(/\.md$/i, '').toLowerCase()}`,
          title: laneTitles[i],
          filePath: `${newProj.folderPath}/${file}`,
          markdown: `<!-- Swimlane Title: ${laneTitles[i]} -->\n`,
        });
      }
      if (blank.length > 0) {
        await writeFilesToDisk(blank.map((l) => ({ filePath: l.filePath, content: l.markdown })));
        newProj.swimLanes = [...(newProj.swimLanes || []), ...blank];
      }
      const projectView: ProjectViewSettings = {
        style: view.style,
        layout: view.layout,
        laneOrder: (newProj.swimLanes || []).map((l) => laneFileName(l.filePath)),
      };
      await saveProjectView(newProj.folderPath, projectView).catch(() => { });
      setProjectView({ folder: newProj.folderPath, view: projectView });
    }
    setProjects((prev) => [...prev, newProj]);
    setActiveProjectId(newProj.id);
  };

  /**
   * Board: moves a task, with its subtasks and anchor, into another lane's file. Its id is built from its lane
   * (`${laneId}_${anchor}`), so what points at the old id — its brief, run steps and schedules — moves to the new one.
   * A task that is running or queued stays put: its live run and queue entry hold the old id.
   */
  const handleMoveTaskToLane = (taskId: string | number, toLaneId: string, beforeAnchorId: string | null): boolean => {
    const lanes = swimLanesRef.current;
    const oldId = String(taskId);
    const task = tasksRef.current.find((t) => String(t.id) === oldId);
    const from = lanes?.find((l) => l.id === task?.swimLaneId);
    const to = lanes?.find((l) => l.id === toLaneId);
    if (!lanes || !task?.anchorId || !from || !to || from.id === to.id) return false;
    if (runningTaskIdsRef.current.some((x) => String(x) === oldId) || queuedTaskIdsRef.current.some((x) => String(x) === oldId)) {
      showToast({
        type: 'warning',
        title: 'Task is running',
        message: 'Stop its run, or take it out of the queue, before moving it to another list.',
      });
      return false;
    }
    const moved = moveTaskAcrossLanes(from.markdown, to.markdown, task.anchorId, beforeAnchorId);
    if (!moved) return false;
    const newId = taskIdFor(to.id, moved.anchorId, 0);

    const nextLanes = lanes.map((l) => (l.id === from.id ? { ...l, markdown: moved.source } : l.id === to.id ? { ...l, markdown: moved.target } : l));
    let allActive: TaskItem[] = [];
    let allArchived: TaskItem[] = [];
    let offset = 0;
    for (const lane of nextLanes) {
      const parsed = parseSwimLaneMarkdown(lane, offset);
      allActive = [...allActive, ...parsed.items];
      allArchived = [...allArchived, ...parsed.archivedItems];
      offset += parsed.items.length;
    }
    tasksRef.current = allActive;
    archivedTasksRef.current = allArchived;
    swimLanesRef.current = nextLanes;
    if (activeProjectRef.current && activeProjectRef.current.id === activeProjectId) {
      activeProjectRef.current = {
        ...activeProjectRef.current,
        todoMarkdown: nextLanes[0]?.markdown ?? activeProjectRef.current.todoMarkdown,
        swimLanes: nextLanes
      };
    }
    setTasks(allActive);
    setArchivedTasks(allArchived);
    setProjects((prev) =>
      prev.map((p) => (p.id === activeProjectId ? { ...p, todoMarkdown: nextLanes[0]?.markdown ?? p.todoMarkdown, swimLanes: nextLanes } : p))
    );
    autosave.saveImmediately([from, to].map((l) => ({ filePath: l.filePath, content: l.id === from.id ? moved.source : moved.target })));

    // Everything keyed by the old id follows the task.
    remapTaskIds(new Map([[oldId, newId]]));
    return true;
  };

  // ── Remove a project from Ergo ──
  // A project is its folder under the storage root (projects/<id>), so it leaves the list by moving that folder to
  // removed-projects/<id>-<date>: nothing is deleted and moving it back restores it. Code folders are never touched.
  // The only project can't be removed (create another first); the open one can't while its tasks run.
  const handleRemoveProject = async (projectId?: string | null) => {
    const target = namedProjects.find((p) => p.id === (projectId ?? activeProjectId));
    if (!target) return;
    const others = namedProjects.filter((p) => p.id !== target.id);
    if (others.length === 0) {
      showToast({
        type: 'info',
        title: "Can't remove your only project",
        message: 'Create another project first, then remove this one.',
        actionLabel: 'New project',
        onAction: () => setIsCreateProjectModalOpen(true),
        duration: 7000,
      });
      return;
    }
    const isActive = target.id === activeProjectId;
    // eslint-disable-next-line @typescript-eslint/no-use-before-define
    if (isActive && (executingTaskId !== null || runningTaskIds.length > 0)) {
      showToast({
        type: 'warning',
        title: 'Stop its runs first',
        message: `"${target.name}" has tasks running. Stop them, then remove the project.`,
        duration: 7000,
      });
      return;
    }
    const folder = (target.folderPath || '').replace(/\\/g, '/').replace(/\/+$/, '');
    const onDisk = /^projects\/[^/]+$/.test(folder);
    const root = (folderMetadata.storageDirectory || '~/.ergo').replace(/\/+$/, '');
    const next = others[0];
    const ok = await askConfirm({
      title: `Remove "${target.name}" from Ergo?`,
      text: onDisk
        ? `It leaves the project list${isActive ? ` and Ergo opens "${next.name}"` : ''}. Nothing is deleted: its task lists, briefs and run history move to ${root}/removed-projects/, and your code folders aren't touched. To bring it back, move its folder into ${root}/projects/.`
        : `It leaves the project list${isActive ? ` and Ergo opens "${next.name}"` : ''}. No files are deleted.`,
      confirmLabel: 'Remove project',
      danger: true,
    });
    if (!ok) return;

    if (isActive) {
      // Unsaved edits land in its folder before it moves; then nothing of it stays open to write there.
      await autosave.saveImmediately();
      setSelectedTaskId(null);
      setActiveProjectId(next.id);
      await new Promise((r) => setTimeout(r, 300));
    }
    let movedTo: string | undefined;
    if (onDisk) {
      const res = await storageManager.moveProjectOutOfList(folder);
      if (!res.success) {
        if (isActive) setActiveProjectId(target.id);
        showToast({ type: 'error', title: "Couldn't remove the project", message: res.error || 'The folder could not be moved.', duration: 8000 });
        return;
      }
      movedTo = res.movedTo;
    }
    setProjects((prev) => prev.filter((p) => p.id !== target.id));
    // Its display name, review mode and other per-project preferences.
    removeProjectPrefs(target.id);
    showToast({
      type: 'success',
      title: 'Project removed',
      message: movedTo ? `"${target.name}" is no longer listed. Its files are in ${root}/${movedTo}.` : `"${target.name}" is no longer listed.`,
      duration: 6000,
    });
  };
  const handleRemoveProjectRef = useRef(handleRemoveProject);
  handleRemoveProjectRef.current = handleRemoveProject;

  // Trigger Immediate Disk Save from Navbar / Manual Action
  const handleManualSaveNow = () => {
    const currentLanes: SwimLaneDoc[] = activeProject?.swimLanes && activeProject.swimLanes.length > 0
      ? activeProject.swimLanes
      : [{
        id: 'lane-default',
        title: 'Human Workspace',
        filePath: activeProject?.todoFilePath || `${activeProject?.folderPath}/TODO.md`,
        markdown: activeProject?.todoMarkdown || ''
      }];

    const filesToSave = currentLanes.map((l) => ({ filePath: l.filePath, content: l.markdown }));
    if (activeProject?.folderPath) {
      const doc: RunningJobsDoc = {
        version: 1,
        projectId: activeProjectId,
        updatedAt: new Date().toISOString(),
        tasks: briefsRef.current,
        runningJobs: runningJobsRef.current,
        queuedTaskIds: queuedTaskIdsRef.current,
        taskExecutionSteps: taskExecutionStepsRef.current as Record<string, ExecutionStep[]>,
      };
      filesToSave.push({
        filePath: `${activeProject.folderPath}/RUNNING_JOBS.json`,
        content: serializeRunningJobsDoc(doc),
      });
    }

    autosave.saveImmediately(filesToSave);
  };

  // Clear Vector Memory for Active Project
  const handleClearActiveProjectMemory = async (): Promise<number> => {
    const removed = await clearProjectMemory(activeProjectId);
    showToast({
      type: 'success',
      title: 'Project memory cleared',
      message: `Cleared ${removed} vector memory chunk(s) for "${activeProject?.name || activeProjectId}".`
    });
    return removed;
  };

  // Clear All Vector Memory Across All Projects
  const handleClearAllMemory = async (): Promise<number> => {
    const removed = await clearAllMemory();
    showToast({
      type: 'success',
      title: 'Vector memory reset',
      message: `Cleared all ${removed} chunk(s) from local vector memory across all projects.`
    });
    return removed;
  };

  // The Run screen's lists: each swim lane's tasks in document order (tasks without a lane belong to the first).
  const runLanes = useMemo<RunLane[]>(() => {
    const lanes = activeProject?.swimLanes?.length ? activeProject.swimLanes : [{ id: 'lane-default', title: 'TODO.md' }];
    const live = tasks.filter((t) => !t.isArchived);
    const laneIdOf = (t: TaskItem) => (lanes.some((l) => l.id === t.swimLaneId) ? t.swimLaneId : lanes[0].id);
    return lanes.map((l) => ({ id: l.id, title: l.title, tasks: live.filter((t) => laneIdOf(t) === l.id) }));
  }, [activeProject?.swimLanes, tasks]);

  const runningTaskIds = useMemo(() => {
    const validTaskIds = new Set<string>([
      ...tasks.map((t) => String(t.id)),
      ...briefs.map((b) => String(b.sourceTaskId || b.id || b.itemNumber)),
    ]);

    const ids: (string | number)[] = [];
    terminalSessions.forEach((s) => {
      if (
        s.session.isActive &&
        isWorkingAgentSession(s) &&
        validTaskIds.has(String(s.session.taskId)) &&
        !ids.some((id) => String(id) === String(s.session.taskId))
      ) {
        ids.push(s.session.taskId);
      }
    });
    if (executingTaskId !== null && validTaskIds.has(String(executingTaskId)) && !ids.includes(executingTaskId)) {
      ids.push(executingTaskId);
    }
    runningJobs.forEach((j) => {
      if (j.status === 'in_progress' && validTaskIds.has(String(j.taskId)) && !ids.includes(j.taskId)) {
        ids.push(j.taskId);
      }
    });
    return ids;
  }, [tasks, briefs, terminalSessions, executingTaskId, runningJobs]);
  runningTaskIdsRef.current = runningTaskIds;
  workspaceBridgeOpsRef.current = {
    stopAiTask: handleTerminateAgent,
    runTasksSequence: (taskList, laneId, laneTitle) => handleRunTasks(taskList, laneId, laneTitle, 'sequence'),
    runTasksParallel: (taskList, laneId, laneTitle) => handleRunTasks(taskList, laneId, laneTitle, 'parallel'),
    scheduleTask: handleScheduleTask,
    cancelScheduledTask: handleCancelScheduleTask,
    archiveTask: (taskId, scope) => handleArchiveTask(taskId, scope === 'ai' ? 'brief' : 'both'),
    updateTaskMcpTools: handleUpdateTaskMcpTools,
    renameSwimLane: handleRenameSwimLane,
    moveTaskToLane: (taskId, targetLaneId, beforeAnchorId) => handleMoveTaskToLane(taskId, targetLaneId, beforeAnchorId ?? null),
    setProjectView: handleChangeProjectView,
    selectProject: (projectId) => setActiveProjectId(projectId)
  };
  const runBusyIds = useMemo(() => new Set([...runningTaskIds, ...queuedTaskIds].map(String)), [runningTaskIds, queuedTaskIds]);

  // A task picked in the document (click, caret, Open brief) shows its card in the detail pane. Each pick counts,
  // even of the same task, so going back to the runs view and clicking the task again reopens it.
  const [detailRequest, setDetailRequest] = useState(0);
  // The status bar's queue item asks the detail pane for its runs view.
  const [runsViewRequest, setRunsViewRequest] = useState(0);
  const showTaskDetail = useCallback((id: string | number) => {
    setSelectedTaskId(id);
    setDetailRequest((n) => n + 1);
  }, []);

  // ── Settings page (replaces the old settings-type modals) ──
  const [settingsPage, setSettingsPage] = useState<SettingsPage | null>(null);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const openSettings = useCallback((page: SettingsPage) => setSettingsPage(page), []);
  const closeSettings = useCallback(() => setSettingsPage(null), []);
  const settingsScreen: React.ReactNode = settingsPage === null ? null : (
    <SettingsScreen
      page={settingsPage ?? 'general'}
      onNavigate={setSettingsPage}
      onClose={closeSettings}
      projectName={activeProject?.name || 'Project'}
      settings={{
        activeProject: activeProject,
        folderMetadata: folderMetadata,
        onOpenFolderPicker: () => setIsFolderPickerOpen(true),
        onRescanProjects: handleRescanProjects,
        onUpdateStorageDirectory: handleUpdateStorageDirectory,
        autosaveStatus: autosave.status,
        autosaveDelaySec: autosave.delaySec,
        isAutosaveEnabled: autosave.isEnabled,
        lastSavedAt: autosave.lastSavedAt,
        onSetAutosaveDelay: autosave.setDelaySec,
        onToggleAutosave: autosave.setIsEnabled,
        onSaveImmediately: handleManualSaveNow,
        theme: theme,
        onThemeChange: setTheme,
        agentPipelineOptions: agentPipelineOptions,
        onSetAgentPipelineOptions: updateAgentPipelineOptions,
        autocompleteSettings: autocompleteSettings,
        onSetAutocompleteSettings: setAutocompleteSettings,
        localModelMode: localModelMode,
        onSetLocalModelMode: handleSetLocalModelMode,
        tinyCloudModelLabel: tinyCloudModelLabel,
        modelData: modelData,
        onSetModelData: handleSetModelData,
        onClearProjectMemory: handleClearActiveProjectMemory,
        onClearAllMemory: handleClearAllMemory,
        onExportProject: handleExportProject,
        tasks: tasks,
        briefs: briefs,
        allProjectsUsage: namedProjects.map((p) => {
          const isActive = p.id === activeProject?.id;
          return {
            id: p.id,
            name: p.name,
            folderSlug: p.folderPath ? p.folderPath.replace(/^projects\//, '') : p.id,
            tasks: isActive ? tasks : [],
            briefs: isActive ? briefs : (p.runningJobsDoc?.tasks || []),
          };
        }),
        onRemoveProject: () => void handleRemoveProject(),
        onOpenRawMarkdownModal: () => setIsRawMarkdownOpen(true),
      }}
      credentials={{
        userApiKeys: userApiKeys,
        activeKeyId: activeKeyId,
        onSaveUserKey: handleSaveUserKey,
        onDeleteUserKey: handleDeleteUserKey,
        onSelectActiveKey: handleSelectUserKey,
      }}
      mcp={{
        mcpServers: mcpServers,
        activeProject: activeProject && projectStorageId ? { id: projectStorageId, name: activeProject.name } : undefined,
        onProjectFoldersChange: (folders) =>
          setProjects((prev) => prev.map((p) => (p.id === activeProjectId ? { ...p, folders: folders.length > 0 ? folders : undefined } : p))),
        onToggleConnectServer: (serverId) =>
          setMcpServers((prev) => {
            markMcpServerToggled(serverId);
            const next = prev.map((s) => {
              if (s.id !== serverId) return s;
              // Bundled harness servers stay on; GitHub and external services can be toggled.
              if (s.id !== 'mcp-github' && s.serverType === 'bundled_harness') return s;
              return { ...s, status: (s.status === 'connected' ? 'disconnected' : 'connected') as 'connected' | 'disconnected' };
            });
            const target = next.find((s) => s.id === serverId);
            if (target) {
              const isNowConnected = target.status === 'connected';
              showToast({
                type: 'info',
                title: `${target.name} ${isNowConnected ? 'Connected' : 'Disconnected'}`,
                message: `Connection status updated to ${target.status}.`,
                duration: 3000
              });
            }
            return next;
          }),
        onToggleToolAutoApprove: (serverId, toolId) =>
          setMcpServers((prev) =>
            prev.map((s) =>
              s.id === serverId
                ? {
                  ...s,
                  tools: s.tools.map((t) => (t.id === toolId ? { ...t, autoApprove: !t.autoApprove } : t))
                }
                : s
            )
          ),
        onAddCustomServer: (newServer) => setMcpServers([...mcpServers, newServer]),
        onDeleteCustomServer: (serverId) => setMcpServers((prev) => prev.filter((s) => s.id !== serverId)),
        onUpdateServer: (updatedServer) =>
          setMcpServers((prev) => prev.map((s) => (s.id === updatedServer.id ? updatedServer : s))),
      }}
      archive={{
        projectId: activeProjectId,
        projectName: activeProject?.name || activeProjectId,
        tasks: tasks,
        planRestore: planArchiveRestore,
        onRestore: handleRestoreArchive,
      }}
    />
  );

  // Shortcut handlers read the latest values through refs.
  const selectedTaskIdRef = useRef(selectedTaskId);
  selectedTaskIdRef.current = selectedTaskId;
  const ensureBriefsForTasksRef = useRef(ensureBriefsForTasks);
  ensureBriefsForTasksRef.current = ensureBriefsForTasks;

  // Toggleable Vim navigation preset when no text field / editor is focused
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (getPref('ergo_vim_mode') !== 'true') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable || target.closest('.tiptap')) {
          return;
        }
      }
      if (settingsPage !== null || paletteMode !== null || isExportModalOpen || isOnboardingOpen) return;
      if (tasks.length === 0 && e.key !== '/') return;

      if (e.key === '/') {
        e.preventDefault();
        setPaletteMode('browse');
        return;
      }
      if (e.key === 'j' || e.key === 'k') {
        e.preventDefault();
        const curIdx = tasks.findIndex((t) => String(t.id) === String(selectedTaskId));
        const delta = e.key === 'j' ? 1 : -1;
        const nextIdx = curIdx < 0 ? 0 : Math.max(0, Math.min(tasks.length - 1, curIdx + delta));
        if (tasks[nextIdx]) setSelectedTaskId(tasks[nextIdx].id);
        return;
      }
      if (e.key === 'Enter' && selectedTaskId !== null) {
        setIsAiPanelOpen(true);
        return;
      }
      if (e.key === 'Escape' && isAiPanelOpen) {
        setIsAiPanelOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tasks, selectedTaskId, isAiPanelOpen, settingsPage, paletteMode, isExportModalOpen, isOnboardingOpen]);

  // The status bar follows one agent: the first one working (a run's manager before its workers).
  const liveAgentSession = useMemo(
    () => terminalSessions.find((s) => s.session.isActive && isWorkingAgentSession(s)) ?? null,
    [terminalSessions],
  );

  const paletteItems = useMemo<PaletteItem[]>(() => {
    const openTask = (t: TaskItem) => {
      setSelectedTaskId(t.id);
      window.dispatchEvent(new CustomEvent('ergo:focus-task', { detail: { taskId: t.id, laneId: t.swimLaneId } }));
    };
    const cleanHeading = (h: string) => cleanAndUnescapeMarkdown(h.replace(/\{color=[^}]*\}/g, '')).replace(/[*_]+/g, '').replace(/:$/, '').trim();
    const liveTasks = tasks.filter((t) => !t.isArchived);
    const taskItems: PaletteItem[] = [...liveTasks]
      // Open tasks first; the document's order within each.
      .sort((a, b) => Number(a.isDone) - Number(b.isDone))
      .map((t) => ({
        id: `task:${t.id}`,
        kind: 'task',
        label: cleanAndUnescapeMarkdown(t.title),
        context: t.category && t.category !== 'Untitled' ? cleanHeading(t.category) : undefined,
        icon: t.isDone ? CircleCheck : Circle,
        task: t,
        allTasks: [t],
        resolvedTasks: [t],
        run: () => openTask(t),
        actions: [
          { label: 'Go to line', icon: CornerDownRight, run: () => openTask(t) },
          {
            label: 'Open brief',
            icon: FileText,
            run: () => {
              showTaskDetail(t.id);
              if (!isAiPanelOpen) handleToggleAiPanel();
            },
          },
          { label: 'Run', icon: Play, kbd: [SHIFT, MOD, '↵'], run: () => requestRunTaskRef.current(t) },
          { label: 'Queue', icon: Layers, run: () => requestQueueTaskRef.current(t) },
        ],
      }));
    const seenHeadings = new Set<string>();
    const headingItems: PaletteItem[] = [];
    for (const t of liveTasks) {
      const h = t.category?.trim();
      if (!h || h === 'Untitled') continue;
      const laneId = t.swimLaneId || runLanes[0]?.id || 'lane-default';
      const dedupeKey = runLanes.length > 1 ? `${laneId}::${h}` : h;
      if (seenHeadings.has(dedupeKey)) continue;
      seenHeadings.add(dedupeKey);
      const matching = liveTasks.filter(
        (x) => (x.category?.trim() || '') === h && (runLanes.length <= 1 || (x.swimLaneId || runLanes[0]?.id || 'lane-default') === laneId)
      );
      const openInHeading = matching.filter((x) => !x.isDone);
      const laneTitle = runLanes.length > 1 ? runLanes.find((l) => l.id === laneId)?.title : undefined;
      headingItems.push({
        id: `heading:${dedupeKey}`,
        kind: 'heading',
        label: cleanHeading(h) || h,
        context: laneTitle ? `${laneTitle} · ${openInHeading.length} open` : `${openInHeading.length} open`,
        icon: Heading2,
        heading: h,
        laneId,
        allTasks: matching,
        resolvedTasks: openInHeading.length > 0 ? openInHeading : matching,
        run: () => window.dispatchEvent(new CustomEvent('ergo:focus-heading', { detail: { heading: h, laneId } })),
      });
    }
    const laneItems: PaletteItem[] =
      runLanes.length > 1
        ? runLanes.map((l) => {
          const openInLane = l.tasks.filter((t) => !t.isDone);
          return {
            id: `lane:${l.id}`,
            kind: 'lane',
            label: l.title,
            context: `${openInLane.length} open`,
            icon: LayoutList,
            laneId: l.id,
            allTasks: l.tasks,
            resolvedTasks: openInLane.length > 0 ? openInLane : l.tasks,
            run: () => {
              const firstTask = l.tasks[0];
              if (firstTask) {
                openTask(firstTask);
              } else {
                window.dispatchEvent(new CustomEvent('ergo:focus-lane', { detail: { laneId: l.id } }));
              }
            },
          };
        })
        : [];
    const commandItems: PaletteItem[] = [
      { id: 'cmd:draft', kind: 'command', label: 'Run an AI command (Ask Ergo)', icon: Sparkles, keywords: 'draft prompt assistant skill tasks ask ergo', kbd: [SHIFT, MOD, 'D'], run: () => setPaletteMode('command') },
      {
        id: 'cmd:detail',
        kind: 'command',
        label: isAiPanelOpen ? 'Hide detail pane' : 'Show detail pane',
        icon: PanelRight,
        kbd: [MOD, 'J'],
        run: handleToggleAiPanel,
      },
      { id: 'cmd:raw', kind: 'command', label: 'View TODO.md as markdown', icon: FileCode, run: () => setIsRawMarkdownOpen(true) },
      { id: 'cmd:export', kind: 'command', label: 'Export project', icon: Download, run: handleExportProject },
      { id: 'cmd:save', kind: 'command', label: 'Save to disk now', icon: Save, run: handleManualSaveNow },
      { id: 'cmd:new-project', kind: 'command', label: 'New project', icon: Plus, run: () => setIsCreateProjectModalOpen(true) },
      ...(projects.length > 1
        ? [{ id: 'cmd:remove-project', kind: 'command' as const, label: 'Remove this project…', icon: FolderMinus, keywords: 'project delete', run: () => void handleRemoveProjectRef.current() }]
        : []),
      ...projects
        .filter((p) => p.id !== activeProjectId)
        .map<PaletteItem>((p) => ({ id: `cmd:project:${p.id}`, kind: 'command', label: `Switch to ${p.name}`, icon: FolderGit2, keywords: 'project', run: () => setActiveProjectId(p.id) })),
      {
        id: 'cmd:theme',
        kind: 'command',
        label: theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
        icon: theme === 'dark' ? Sun : Moon,
        keywords: 'appearance',
        run: () => setTheme(theme === 'dark' ? 'light' : 'dark'),
      },
      { id: 'cmd:reconnect', kind: 'command', label: 'Reconnect desktop helper', icon: RefreshCw, context: 'Desktop helper', run: handleManualReconnectBridge },
      { id: 'cmd:shortcuts', kind: 'command', label: 'Keyboard shortcuts', icon: Settings, keywords: 'keys cheatsheet help', kbd: [MOD, '/'], run: () => setIsShortcutsOpen(true) },
      ...SETTINGS_PAGES.map<PaletteItem>((pg) => ({
        id: `cmd:settings:${pg.id}`,
        kind: 'command',
        label: `Open ${pg.label.toLowerCase()} settings`,
        icon: Settings,
        context: 'Settings',
        keywords: pg.keywords,
        run: () => openSettings(pg.id),
      })),
    ];
    return [...taskItems, ...headingItems, ...laneItems, ...commandItems];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, runLanes, activeProject, projects, activeProjectId, isAiPanelOpen, theme]);

  // App-wide shortcuts: ⌘K unified panel, ⇧⌘D AI command mode, ⌘J detail pane, ⌘, settings.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (matches(e, 'k', { mod: true })) {
        e.preventDefault();
        setPaletteMode((m) => (m === null ? 'browse' : null));
      } else if (matches(e, 'd', { mod: true, shift: true })) {
        e.preventDefault();
        setPaletteMode('command');
      } else if (matches(e, 'j', { mod: true })) {
        e.preventDefault();
        handleToggleAiPanel();
      } else if (matches(e, 'Enter', { mod: true, shift: true })) {
        // ⇧⌘↵ runs the task on the current line (creating its brief first, like the line's Run).
        if (runDialogOpenRef.current) return;
        const task = tasksRef.current.find((t) => String(t.id) === String(selectedTaskIdRef.current));
        if (!task) return;
        e.preventDefault();
        requestRunTaskRef.current(task, { ensureBrief: true });
      } else if (matches(e, '.', { mod: true, shift: true })) {
        if (selectedTaskIdRef.current == null) return;
        e.preventDefault();
        void handleTerminateAgent(selectedTaskIdRef.current);
      } else if (matches(e, ',', { mod: true })) {
        e.preventDefault();
        setSettingsPage((p) => (p === null ? 'general' : null));
      } else if (matches(e, '/', { mod: true }) || matches(e, '?', { mod: true, shift: true })) {
        e.preventDefault();
        setIsShortcutsOpen((v) => !v);
      } else if (e.key === '?' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        const inEditable = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
        if (!inEditable) {
          e.preventDefault();
          setIsShortcutsOpen((v) => !v);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleToggleAiPanel, handleTerminateAgent]);

  return (
    <div className="eg-app">
      <Navbar
        projects={namedProjects}
        activeProject={activeProject}
        onSelectProject={(p) => setActiveProjectId(p.id)}
        onNewProject={() => setIsCreateProjectModalOpen(true)}
        onRemoveProject={() => void handleRemoveProject()}
        onOpenFolderPicker={() => setIsFolderPickerOpen(true)}
        onOpenRawMarkdownModal={() => setIsRawMarkdownOpen(true)}
        onExportProject={handleExportProject}
        onGitSync={() => void handleGitSyncProject()}
        onOpenPalette={() => setPaletteMode('browse')}
        isDetailOpen={isAiPanelOpen}
        onToggleDetail={handleToggleAiPanel}
        isSettingsOpen={settingsPage !== null}
        onOpenSettings={() => (settingsPage !== null ? closeSettings() : openSettings('general'))}
        onOpenWelcome={() => setIsOnboardingOpen(true)}
        theme={theme}
        onToggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        view={activeView}
        laneCount={activeProject?.swimLanes?.length ?? 1}
        onChangeView={handleChangeProjectView}
      />

      <div className="eg-frame-body">
        {/* The connected bridge is older than this app needs: it updates itself (or says how) */}
        <BridgeUpdateBanner status={bridgeStatus} />

        {settingsPage !== null && settingsScreen}

        <main
          className={`eg-main ${isAiPanelOpen ? '' : 'is-solo'} ${isDragging ? 'is-resizing' : ''}`}
          ref={workspaceRef}
          style={{
            ['--detail-w' as string]: `${detailWidth}px`,
            display: settingsPage !== null ? 'none' : undefined,
          }}
        >
          <TaskPane
            rawMarkdown={activeProject?.todoMarkdown || ''}
            tasks={tasks}
            archivedTasks={archivedTasks}
            selectedTaskId={selectedTaskId}
            runningTaskIds={runningTaskIds}
            queuedTaskIds={queuedTaskIds}
            terminalSessions={terminalSessions}
            briefs={briefs}
            pendingHumanInputs={pendingHumanInputs}
            onSelectTask={showTaskDetail}
            onOpenTaskDetail={(id) => {
              showTaskDetail(id);
              if (!isAiPanelOpen) handleToggleAiPanel();
            }}
            onRunTask={(task) => requestRunTask(task, { ensureBrief: true })}
            onStopTask={(task) => handleTerminateAgent(task.id)}
            onOpenDraftModal={() => setPaletteMode('command')}
            onMarkdownChange={(newMd) => handleSwimLaneMarkdownChange(activeProject?.swimLanes?.[0]?.id || 'lane-default', newMd)}
            project={activeProject}
            aiConfig={aiConfig}
            mcpServers={mcpServers}
            onArchiveTask={requestArchiveTask('human')}
            onOpenArchives={() => openSettings('archive')}
            swimLanes={activeProject?.swimLanes}
            onAddSwimLane={handleAddSwimLane}
            onRenameSwimLane={handleRenameSwimLane}
            onDeleteSwimLane={handleDeleteSwimLane}
            onSwimLaneMarkdownChange={handleSwimLaneMarkdownChange}
            onCreateTaskFromSelection={handleCreateTaskFromSelection}
            onRunTasks={handleRunTasks}
            onScheduleTask={(id, iso, cron) => {
              setIsAiPanelOpen(true);
              handleScheduleTask(id, iso, cron);
            }}
            autocompleteSettings={autocompleteSettings}
            onUpdateTaskMcpTools={handleUpdateTaskMcpTools}
            viewStyle={activeView.style}
            laneLayout={activeView.layout}
            laneOrder={activeView.laneOrder}
            onMoveTaskToLane={handleMoveTaskToLane}
          />

          {isAiPanelOpen && (
            <BriefPane
              onResizeStart={handleMouseDown}
              isResizing={isDragging}
              taskBilling={taskBilling}
              tasks={tasks}
              briefs={briefs}
              archivedTasks={archivedTasks}
              selectedTaskId={selectedTaskId}
              runningTaskIds={runningTaskIds}
              queuedTaskIds={queuedTaskIds}
              onRunQueuedTaskNow={requestRunQueuedTaskNow}
              onQueueTask={requestQueueTask}
              isBridgeConnected={bridgeStatus.isConnected}
              mcpServers={mcpServers}
              onUpdateTaskMcpTools={handleUpdateTaskMcpTools}
              onSelectTask={showTaskDetail}
              detailRequest={detailRequest}
              runsViewRequest={runsViewRequest}
              onSaveBrief={handleSaveBrief}
              onLiveBriefChange={handleLiveBriefChange}
              onExecuteTask={(task, opts) => requestRunTask(task, { startOver: opts?.startOver })}
              onTerminateAgent={handleTerminateAgent}
              onUpdateBriefWithAi={handleUpdateBriefWithAi}
              onSyncOverviewWithTask={handleSyncOverviewWithTask}
              onOpenArchives={() => openSettings('archive')}
              onSaveArchivedBrief={handleSaveArchivedBrief}
              autosaveStatus={autosave.status}
              autosaveDelaySec={autosave.delaySec}
              terminalSessions={terminalSessions}
              executingTaskId={executingTaskId}
              taskExecutionSteps={taskExecutionSteps}
              pendingPermissions={pendingPermissions}
              pendingHumanInputs={pendingHumanInputs}
              pendingOllamaFallbacks={pendingOllamaFallbacks}
              onPermissionChoice={handlePermissionChoice}
              onHumanInputChoice={handleHumanInputChoice}
              onOllamaFallbackChoice={handleOllamaFallbackChoice}
              onRestartSession={(task) => requestRunTask(task, { restart: true })}
              onKillSession={handleKillSession}
              onKillAgentSession={handleKillAgentSession}
              onSendTaskMessage={handleSendTaskMessage}
              getTaskSteering={(id) => pipelineSteeringRef.current.get(String(id))}
              onArchiveTask={requestArchiveTask('ai')}
              onRemoveAiTask={handleRemoveAiTask}
              onPurgeTaskFromAi={handlePurgeTaskFromAi}
              scheduledJobs={scheduledJobs}
              onScheduleTask={handleScheduleTask}
              onCancelScheduleTask={handleCancelScheduleTask}
              isPanelOpen={isAiPanelOpen}
              onTogglePanel={handleToggleAiPanel}
              agentPipelineOptions={agentPipelineOptions}
              onSetAgentPipelineOptions={updateAgentPipelineOptions}
              userApiKeys={userApiKeys}
              activeKeyId={activeKeyId}
              onOpenModels={() => openSettings('models')}
            />
          )}
        </main>
      </div>

      <StatusBar
        bridgeStatus={bridgeStatus}
        isReconnecting={isReconnectingBridge}
        onReconnect={handleManualReconnectBridge}
        onOpenBridgeSettings={() => openSettings('bridge')}
        userApiKeys={userApiKeys}
        activeKeyId={activeKeyId}
        onSelectUserKey={handleSelectUserKey}
        modelSelection={agentPipelineOptions.modelSelection}
        onOpenModels={() => openSettings('models')}
        liveSession={liveAgentSession}
        onOpenLiveTask={
          liveAgentSession
            ? () => {
              showTaskDetail(liveAgentSession.session.taskId);
              if (!isAiPanelOpen) handleToggleAiPanel();
            }
            : undefined
        }
        queuedCount={queuedTaskIds.length}
        onOpenQueue={() => {
          setRunsViewRequest((n) => n + 1);
          if (!isAiPanelOpen) handleToggleAiPanel();
        }}
        autosaveStatus={autosave.status}
        todoFileName={(activeProject?.todoFilePath || 'TODO.md').split(/[\\/]/).pop() || 'TODO.md'}
        onSaveNow={handleManualSaveNow}
      />

      <AskDialogHost />
      {runDialog?.kind === 'task' && <RunTaskDialog key={String(runDialog.task.id)} request={runDialog} onClose={() => setRunDialog(null)} />}
      <CommandPalette
        open={paletteMode !== null}
        initialMode={paletteMode ?? 'browse'}
        onClose={() => setPaletteMode(null)}
        items={paletteItems}
        busyIds={runBusyIds}
        project={activeProject}
        aiConfig={aiConfig}
        userApiKeys={userApiKeys}
        activeKeyId={activeKeyId}
        onSelectUserKey={handleSelectUserKey}
        onSelectModel={handleSelectModel}
        effort={agentPipelineOptions.effortLevel}
        defaultMaxBatchCostUsd={agentPipelineOptions.maxBatchCostUsd}
        mcpServers={mcpServers}
        onRunSelectedTasks={handleRunSelectedTasks}
        onBeforeMutate={handleCapturePrompterUndoSnapshot}
        onUndoChanges={aiUndoSnapshot ? handleUndoAiChanges : undefined}
        onOpenAiSettings={() => {
          setPaletteMode(null);
          openSettings('models');
        }}
      />

      {/* Modal 1: Create New Project Directory */}
      <CreateProjectModal
        isOpen={isCreateProjectModalOpen}
        onClose={() => setIsCreateProjectModalOpen(false)}
        onCreateProject={handleConfirmCreateProject}
        storageDirectory={folderMetadata.storageDirectory || '.ergo'}
        existingProjects={projects}
      />






      {/* Modal 5: Raw Markdown Sync & Download Preview */}
      <RawMarkdownModal
        isOpen={isRawMarkdownOpen}
        onClose={() => setIsRawMarkdownOpen(false)}
        todoMarkdown={activeProject?.todoMarkdown || serializeTodoMarkdown(tasks, headerComments)}
        folderPath={activeProject?.folderPath}
        todoFilePath={activeProject?.todoFilePath}
        swimLanes={activeProject?.swimLanes}
        onSaveMarkdown={handleSaveRawMarkdown}
        onExportProject={handleExportProject}
      />

      <ExportProjectModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        exportInput={
          activeProject
            ? {
              projectName: activeProject.name,
              folderSlug: activeProject.folderPath ? activeProject.folderPath.replace(/^projects\//, '') : activeProject.id,
              lanes:
                activeProject.swimLanes && activeProject.swimLanes.length > 0
                  ? activeProject.swimLanes
                  : [{ title: 'Human Workspace', filePath: 'TODO.md', markdown: activeProject.todoMarkdown }],
              tasks,
              briefs,
            }
            : null
        }
      />





      {/* Modal 8: Local Root Directory Picker */}
      <FolderPickerModal
        isOpen={isFolderPickerOpen}
        onClose={() => setIsFolderPickerOpen(false)}
        folderMetadata={folderMetadata}
        onSelectFolder={handleSelectRootFolder}
        onRequestPermission={handleRequestHandlePermission}
        onUseServerFallback={handleUseServerFallback}
      />

      {/* Screen: First-run Onboarding */}
      <OnboardingScreen
        isOpen={isOnboardingOpen}
        onClose={() => setIsOnboardingOpen(false)}
        onSaveUserKey={handleSaveUserKey}
        onResetSubscription={handleResetSubscription}
        onCompleteOnboarding={handleCompleteOnboarding}
        localModelMode={localModelMode}
        onSetLocalModelMode={handleSetLocalModelMode}
        tinyCloudModelLabel={tinyCloudModelLabel}
      />



      <ArchiveConfirmModal
        request={archiveConfirm}
        onCancel={() => setArchiveConfirm(null)}
        onConfirm={(scope) => {
          if (archiveConfirm) handleArchiveTask(archiveConfirm.target, scope);
          setArchiveConfirm(null);
        }}
      />

      <ShortcutsDialog isOpen={isShortcutsOpen} onClose={() => setIsShortcutsOpen(false)} />

      {/* Global Toast Notifications */}
      <ToastContainer toasts={toasts} onDismiss={handleDismissToast} />
    </div>
  );
}

export default App;
