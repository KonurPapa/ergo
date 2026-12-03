import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { LucideIcon } from 'lucide-react';
import {
  BookOpen,
  Check,
  CornerDownRight,
  FileText,
  Heading2,
  Layers,
  LayoutList,
  ListOrdered,
  Paperclip,
  Play,
  Plus,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Square,
  Undo2,
  Wrench,
  X
} from 'lucide-react';
import {
  Banner,
  Button,
  Icon,
  IconButton,
  Kbd,
  Popover,
  SegmentedControl,
  Switch,
  cx
} from './ui';
import {
  HISTORY_STORAGE_KEY,
  ModelPickerButton,
  PrompterThread,
  formatBytes,
  needsProviderSetup,
  processSelectedFiles,
  type PendingApprovalState
} from './PrompterCommandView';
import type { BatchRunMode } from './BatchRunModal';
import type { RunStartOverrides } from './RunTaskDialog';
import {
  type PrompterActionEvent,
  type PrompterAttachment,
  type PrompterConfirmDecision,
  type PrompterSelectedItem,
  type PrompterTurn,
  runGeneralistPrompter
} from '../lib/generalistPrompter';
import { SUPPORTED_AI_PROVIDERS } from '../lib/aiProviders';
import { WORKSPACE_MCP_SERVER, WORKSPACE_MCP_TOOLS } from '../lib/workspaceMcp';
import { getWorkspaceSkills, subscribeWorkspaceSkills } from '../lib/skillsManager';
import { handleMarkdownAutoWrap } from '../lib/markdownEditorUtils';
import { estimateBatchCost, formatCostRange } from '../lib/agentPipeline/costEstimate';
import { peekModelCatalog, snapshotCatalog } from '../lib/modelCatalog/catalog';
import { ENTER, MOD, isMod } from '../lib/shortcuts';
import type {
  AIProviderConfig,
  EffortLevel,
  MCPServer,
  ProjectData,
  TaskItem,
  UserApiKey,
  WorkspaceSkill
} from '../types';

export type UnifiedPaletteMode = 'browse' | 'command';
type ActionIntent = 'command' | 'run';

export interface PaletteAction {
  label: string;
  icon: LucideIcon;
  kbd?: string[];
  run: () => void;
}

export interface PaletteItem {
  id: string;
  kind: 'task' | 'heading' | 'lane' | 'command';
  label: string;
  /** Right-side context (a task's heading, a command's settings page, open count). */
  context?: string;
  icon: LucideIcon;
  kbd?: string[];
  /** Extra words to match on. */
  keywords?: string;
  /** Go to line/heading/lane, or execute a command. */
  run: () => void;
  /** Underlying task when kind === 'task'. */
  task?: TaskItem;
  /** Underlying heading label when kind === 'heading'. */
  heading?: string;
  /** Underlying swim lane id when kind === 'heading' | 'lane'. */
  laneId?: string;
  /** All tasks belonging to this item (open and done). */
  allTasks?: TaskItem[];
  /** Tasks this item resolves to when Run is clicked. */
  resolvedTasks?: TaskItem[];
  actions?: PaletteAction[];
}

export interface CommandPaletteProps {
  open: boolean;
  initialMode?: UnifiedPaletteMode;
  onClose: () => void;
  items: PaletteItem[];
  busyIds?: Set<string>;
  project?: ProjectData | null;
  aiConfig: AIProviderConfig;
  userApiKeys?: UserApiKey[];
  activeKeyId?: string | null;
  onSelectUserKey?: (keyId: string | null) => void;
  onSelectModel?: (modelId: string) => void;
  effort?: EffortLevel;
  defaultMaxBatchCostUsd?: number;
  mcpServers: MCPServer[];
  onRunSelectedTasks: (
    tasks: TaskItem[],
    mode: BatchRunMode,
    notes: string,
    overrides?: RunStartOverrides
  ) => void;
  onBeforeMutate?: () => void;
  onUndoChanges?: () => void;
  onOpenAiSettings?: () => void;
}

const GROUP_LABEL: Record<PaletteItem['kind'], string> = {
  task: 'Tasks',
  heading: 'Headings',
  lane: 'Lists',
  command: 'Commands'
};
const MAX_PER_GROUP = 8;
const SAVED_PROMPTS_STORAGE_KEY = 'ergo_palette_saved_prompts';
const MAX_SAVED_PROMPTS = 12;

function truncatePromptWords(text: string, maxWords = 5): { label: string; truncated: boolean } {
  const normalized = text.trim().replace(/\s+/g, ' ');
  if (!normalized) return { label: '', truncated: false };
  const words = normalized.split(' ');
  if (words.length <= maxWords) {
    return { label: normalized, truncated: false };
  }
  return { label: `${words.slice(0, maxWords).join(' ')}…`, truncated: true };
}

const isSelectableKind = (kind: PaletteItem['kind']): kind is 'task' | 'heading' | 'lane' =>
  kind === 'task' || kind === 'heading' || kind === 'lane';

/** Every query word must appear somewhere; earlier and whole-word hits rank higher. */
function score(item: PaletteItem, words: string[]): number {
  if (!words.length) return 1;
  const hay = `${item.label} ${item.context ?? ''} ${item.keywords ?? ''}`.toLowerCase();
  let total = 0;
  for (const w of words) {
    const at = hay.indexOf(w);
    if (at < 0) return 0;
    total += 10 - Math.min(9, at / 8) + (at === 0 || /\W/.test(hay[at - 1]) ? 5 : 0);
  }
  return total;
}

function resolveTasksFromItems(selectedItems: PaletteItem[]): TaskItem[] {
  const seen = new Set<string>();
  const out: TaskItem[] = [];
  for (const item of selectedItems) {
    const list = item.resolvedTasks ?? (item.task ? [item.task] : []);
    for (const t of list) {
      const key = String(t.id);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(t);
    }
  }
  return out;
}

function toPrompterSelectedItems(selectedItems: PaletteItem[]): PrompterSelectedItem[] {
  return selectedItems
    .filter((it): it is PaletteItem & { kind: 'task' | 'heading' | 'lane' } => isSelectableKind(it.kind))
    .map((it) => {
      const groupTasks = (it.allTasks ?? it.resolvedTasks ?? (it.task ? [it.task] : [])).map((t) => ({
        id: t.id,
        title: t.title,
        isDone: t.isDone,
        status: t.status,
        category: t.category,
        subtasks: (t.subtasks || []).map((s) => ({ text: s.text, isDone: s.isDone }))
      }));
      return {
        id: it.id,
        kind: it.kind,
        label: it.label,
        ...(it.task ? { taskId: it.task.id } : {}),
        ...(it.heading ? { heading: it.heading } : {}),
        ...(it.laneId ? { laneId: it.laneId } : {}),
        ...(groupTasks.length > 0 ? { tasks: groupTasks } : {})
      };
    });
}

/**
 * Unified single-page Task & Command Panel (⌘K / ⇧⌘D):
 * - Top: search & multi-select tasks, headings, lists, or run app commands (`>` commands, `#` tasks).
 * - Middle: live AI conversation thread (when active) and inline Run options (`In order` / `In parallel`) when Run is chosen.
 * - Bottom: persistent AI & Run prompt box with selected-item pills, `+` attachments/skills, model switcher, and starter templates.
 * - Footer: dynamic buttons (`Go to`, `Run`, `Send`) adapting to selection and intent.
 */
export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  initialMode = 'browse',
  onClose,
  items,
  busyIds,
  project,
  aiConfig,
  userApiKeys,
  activeKeyId,
  onSelectUserKey,
  onSelectModel,
  effort,
  mcpServers,
  onRunSelectedTasks,
  onBeforeMutate,
  onUndoChanges,
  onOpenAiSettings
}) => {
  // Search & multi-select state
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [actionIntent, setActionIntent] = useState<ActionIntent>('command');

  // Inline Run configuration state
  const [runMode, setRunMode] = useState<BatchRunMode>('sequence');
  const [useWorktree, setUseWorktree] = useState(false);
  const [stopOnFailure, setStopOnFailure] = useState(true);

  // Unified bottom composer & AI thread state
  const [prompt, setPrompt] = useState('');
  const [turns, setTurns] = useState<PrompterTurn[]>([]);
  const [activeTurn, setActiveTurn] = useState<PrompterTurn | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [sessionMutated, setSessionMutated] = useState(false);
  const [pendingApproval, setPendingApproval] = useState<PendingApprovalState | null>(null);
  const [attachments, setAttachments] = useState<PrompterAttachment[]>([]);
  const [attachedSkillIds, setAttachedSkillIds] = useState<string[]>([]);
  const [skills, setSkills] = useState<WorkspaceSkill[]>(() => getWorkspaceSkills());
  const [plusOpen, setPlusOpen] = useState(false);
  const [plusAnchor, setPlusAnchor] = useState<HTMLButtonElement | null>(null);
  const [skillFilter, setSkillFilter] = useState('');
  const [modelMenuOpen, setModelMenuOpen] = useState(false);

  const [history, setHistory] = useState<string[]>(() => {
    try {
      const saved = sessionStorage.getItem(HISTORY_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const [draftPrompt, setDraftPrompt] = useState<string>('');
  const [savedPrompts, setSavedPrompts] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_PROMPTS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
        : [];
    } catch {
      return [];
    }
  });

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const threadEndRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setSkills(getWorkspaceSkills());
    return subscribeWorkspaceSkills((next) => setSkills(next));
  }, []);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(0);
    setSelectedIds([]);
    setActionIntent('command');
    setRunMode('sequence');
    setUseWorktree(false);
    setStopOnFailure(true);
    setPlusOpen(false);
    setModelMenuOpen(false);
    setHistoryIndex(-1);
    setDraftPrompt('');
    requestAnimationFrame(() => {
      if (initialMode === 'command') promptRef.current?.focus();
      else inputRef.current?.focus();
    });
  }, [open, initialMode]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [turns, activeTurn, pendingApproval]);

  const itemById = useMemo(() => new Map(items.map((it) => [it.id, it])), [items]);

  const selectedItems = useMemo(
    () => selectedIds.map((id) => itemById.get(id)).filter((it): it is PaletteItem => Boolean(it)),
    [selectedIds, itemById]
  );

  const selectedSet = useMemo(() => new Set(selectedItems.map((it) => it.id)), [selectedItems]);
  const resolvedFromSelection = useMemo(() => resolveTasksFromItems(selectedItems), [selectedItems]);
  const prompterContextItems = useMemo(() => toPrompterSelectedItems(selectedItems), [selectedItems]);

  const { rows, flat } = useMemo(() => {
    let q = query.trim().toLowerCase();
    let only: PaletteItem['kind'][] | null = null;
    if (q.startsWith('>')) {
      only = ['command'];
      q = q.slice(1);
    } else if (q.startsWith('#')) {
      only = ['task', 'heading', 'lane'];
      q = q.slice(1);
    }
    const words = q.split(/\s+/).filter(Boolean);
    const groups: Array<{
      group: string;
      items: Array<{
        key: string;
        label: string;
        context?: string;
        icon: LucideIcon;
        kbd?: string[];
        run: () => void;
        item: PaletteItem;
      }>;
    }> = [];

    for (const kind of ['task', 'heading', 'lane', 'command'] as const) {
      if (only && !only.includes(kind)) continue;
      const hits = items
        .filter((it) => it.kind === kind)
        .map((it) => ({ it, s: score(it, words) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s)
        .slice(0, words.length ? MAX_PER_GROUP : kind === 'command' ? MAX_PER_GROUP : 6);
      if (!hits.length) continue;
      groups.push({
        group: GROUP_LABEL[kind],
        items: hits.map(({ it }) => ({
          key: it.id,
          label: it.label,
          context: it.context,
          icon: it.icon,
          kbd: it.kbd,
          run: it.run,
          item: it
        }))
      });
    }
    return { rows: groups, flat: groups.flatMap((g) => g.items) };
  }, [items, query]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const activeTaskModelName = useMemo(() => {
    const pMeta = SUPPORTED_AI_PROVIDERS.find((p) => p.id === aiConfig.provider);
    const rawModel = aiConfig.generalModel || aiConfig.model || pMeta?.defaultGeneralModel || 'Task Model';
    const foundModel = pMeta?.models.find((m) => m.id === rawModel);
    return foundModel?.name || rawModel;
  }, [aiConfig]);

  const connectedExternalCount = useMemo(
    () => (mcpServers || []).filter((s) => s.status === 'connected' && s.id !== WORKSPACE_MCP_SERVER.id).length,
    [mcpServers]
  );

  const missingProvider = useMemo(() => needsProviderSetup(aiConfig), [aiConfig]);

  const attachedSkills = useMemo(
    () => skills.filter((s) => attachedSkillIds.includes(s.id)),
    [skills, attachedSkillIds]
  );

  const filteredSkills = useMemo(() => {
    const q = skillFilter.trim().toLowerCase();
    if (!q) return skills;
    return skills.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.triggerKeywords.some((k) => k.toLowerCase().includes(q))
    );
  }, [skills, skillFilter]);

  const runnableTasks = useMemo(
    () => resolvedFromSelection.filter((t) => !busyIds?.has(String(t.id))),
    [resolvedFromSelection, busyIds]
  );

  const runEstimate = useMemo(() => {
    if (actionIntent !== 'run' || resolvedFromSelection.length === 0) return null;
    const catalog = peekModelCatalog() ?? snapshotCatalog();
    return estimateBatchCost(resolvedFromSelection, aiConfig, catalog, effort);
  }, [actionIntent, resolvedFromSelection, aiConfig, effort]);

  if (!open) return null;

  const stopActiveRun = () => {
    if (pendingApproval) {
      pendingApproval.resolve('deny');
      setPendingApproval(null);
    }
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
  };

  const handleDismiss = () => {
    stopActiveRun();
    onClose();
  };

  const handleResetThread = () => {
    if (isRunning) return;
    setTurns([]);
    setActiveTurn(null);
    setSessionMutated(false);
    promptRef.current?.focus();
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const triggerGoTo = (target: PaletteItem) => {
    handleDismiss();
    requestAnimationFrame(() => target.run());
  };

  const executeRow = (item: PaletteItem) => {
    if (item.kind === 'command') {
      if (item.id === 'cmd:draft') {
        setActionIntent('command');
        promptRef.current?.focus();
        return;
      }
      handleDismiss();
      requestAnimationFrame(() => item.run());
      return;
    }
    toggleSelect(item.id);
  };

  const toggleSkillAttachment = (skillId: string) => {
    setAttachedSkillIds((prev) =>
      prev.includes(skillId) ? prev.filter((id) => id !== skillId) : [...prev, skillId]
    );
  };

  const handleFilesSelected = async (fileList: FileList | File[]) => {
    const folderPath = project?.folderPath || 'projects/default-workspace';
    const added = await processSelectedFiles(fileList, folderPath);
    if (added.length > 0) {
      setAttachments((prev) => [...prev, ...added]);
    }
    requestAnimationFrame(() => promptRef.current?.focus());
  };

  const confirmRun = () => {
    const targets = runnableTasks.length > 0 ? runnableTasks : resolvedFromSelection;
    if (targets.length === 0) return;
    const overrides: RunStartOverrides = {
      ...(useWorktree ? { useWorktree: true } : {}),
      ...(runMode === 'sequence' && targets.length > 1 ? { stopOnFailure } : {})
    };
    const runNotes = prompt.trim();
    setPrompt('');
    handleDismiss();
    requestAnimationFrame(() => onRunSelectedTasks(targets, runMode, runNotes, overrides));
  };

  const handleSubmitCommand = async () => {
    const trimmed = prompt.trim();
    if (!trimmed || isRunning) return;

    const currentAttachments = [...attachments];
    const currentSkills = [...attachedSkills];
    const currentContextItems = [...prompterContextItems];

    setHistory((prev) => {
      const filtered = prev.filter((p) => p !== trimmed);
      const nextHistory = [...filtered, trimmed];
      try {
        sessionStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(nextHistory));
      } catch {}
      return nextHistory;
    });
    setSavedPrompts((prev) => {
      const next = [trimmed, ...prev.filter((p) => p !== trimmed)].slice(0, MAX_SAVED_PROMPTS);
      try {
        localStorage.setItem(SAVED_PROMPTS_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
    setHistoryIndex(-1);
    setDraftPrompt('');
    setPrompt('');
    setAttachments([]);

    const turnId = `turn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const initialTurn: PrompterTurn = {
      id: turnId,
      userPrompt: trimmed,
      actions: [],
      reply: '',
      mutated: false,
      attachmentNames: currentAttachments.map((a) => a.name),
      skillNames: currentSkills.map((s) => s.name)
    };

    setIsRunning(true);
    setActiveTurn(initialTurn);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    let turnMutated = false;

    try {
      const result = await runGeneralistPrompter({
        prompt: trimmed,
        history: turns,
        includeSelectedTask: false,
        selectedItems: currentContextItems.length > 0 ? currentContextItems : undefined,
        attachments: currentAttachments.length > 0 ? currentAttachments : undefined,
        attachedSkills: currentSkills.length > 0 ? currentSkills : undefined,
        aiConfig,
        mcpServers,
        signal: controller.signal,
        onBeforeMutate: () => {
          if (!turnMutated) {
            turnMutated = true;
            if (!sessionMutated) {
              onBeforeMutate?.();
              setSessionMutated(true);
            }
          }
        },
        onToolEvent: (ev: PrompterActionEvent) => {
          setActiveTurn((prev) => {
            if (!prev || prev.id !== turnId) return prev;
            const idx = prev.actions.findIndex((a) => a.id === ev.id);
            const nextActions =
              idx >= 0
                ? prev.actions.map((a, i) => (i === idx ? ev : a))
                : [...prev.actions, ev];
            return { ...prev, actions: nextActions };
          });
        },
        onConfirmTool: (call, description) =>
          new Promise<PrompterConfirmDecision>((resolve) => {
            setPendingApproval({
              toolName: call.name,
              description,
              args: call.args || {},
              resolve: (decision) => {
                setPendingApproval(null);
                resolve(decision);
              }
            });
          })
      });

      const finishedTurn: PrompterTurn = {
        id: turnId,
        userPrompt: trimmed,
        actions: result.actions,
        reply: result.text,
        stopReason: result.stopReason,
        error: result.error,
        mutated: result.mutated,
        attachmentNames: initialTurn.attachmentNames,
        skillNames: initialTurn.skillNames
      };

      setTurns((prev) => [...prev, finishedTurn]);
      setActiveTurn(null);
    } catch (err: any) {
      const aborted = err?.name === 'AbortError' || controller.signal.aborted;
      const errMessage = aborted ? 'Stopped.' : err instanceof Error ? err.message : String(err);
      setTurns((prev) => {
        const latestActions = activeTurn?.id === turnId ? activeTurn.actions : [];
        return [
          ...prev,
          {
            id: turnId,
            userPrompt: trimmed,
            actions: latestActions,
            reply: '',
            error: aborted ? undefined : errMessage,
            stopReason: aborted ? 'aborted' : 'error',
            mutated: turnMutated,
            attachmentNames: initialTurn.attachmentNames,
            skillNames: initialTurn.skillNames
          }
        ];
      });
      setActiveTurn(null);
    } finally {
      abortControllerRef.current = null;
      setPendingApproval(null);
      setIsRunning(false);
      setTimeout(() => promptRef.current?.focus(), 0);
    }
  };

  const applyStarter = (text: string) => {
    setActionIntent('command');
    setPrompt(text);
    setDraftPrompt(text);
    setHistoryIndex(-1);
    setTimeout(() => {
      const el = promptRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(text.length, text.length);
    }, 0);
  };

  const starterChips: Array<{ label: string; text: string }> = [
    {
      label: 'Bulk tasks',
      text: 'Break down [feature] into 5 concrete tasks with subtasks'
    },
    prompterContextItems.length > 0
      ? {
          label: 'Rewrite selected',
          text: 'Rewrite the selected task(s) with clearer steps and concrete subtasks'
        }
      : {
          label: 'Organize tasks',
          text: 'Clean up and organize my tasks into clear categories'
        },
    {
      label: 'Generate skill',
      text: 'Create a workspace skill for '
    },
    {
      label: 'Run / schedule',
      text: 'Run the next 3 unfinished tasks in sequence'
    },
    {
      label: 'Summarize',
      text: 'Summarize progress across all lists and highlight what to do next'
    }
  ];

  const onSearchInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(Math.max(0, flat.length - 1), a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const row = flat[active];
      if (row && isSelectableKind(row.item.kind)) {
        toggleSelect(row.item.id);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const row = flat[active];
      if (!row) return;
      if (row.item.kind === 'command') {
        executeRow(row.item);
        return;
      }
      if (selectedItems.length === 0) {
        triggerGoTo(row.item);
      } else {
        toggleSelect(row.item.id);
      }
    }
  };

  const onDialogKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && !plusOpen && !modelMenuOpen) {
      e.preventDefault();
      if (actionIntent === 'run') {
        setActionIntent('command');
      } else if (!isRunning) {
        handleDismiss();
      }
    }
  };

  const displayTurns = activeTurn ? [...turns, activeTurn] : turns;
  const totalActions = displayTurns.reduce((sum, t) => sum + t.actions.length, 0);
  const hasThread = displayTurns.length > 0 || isRunning;
  const hasTray =
    prompterContextItems.length > 0 || attachments.length > 0 || attachedSkills.length > 0;
  const runnableCount = runnableTasks.length;

  let index = -1;
  return createPortal(
    <div
      className="eg-scrim"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isRunning) handleDismiss();
      }}
    >
      <div
        className="eg-palette is-wide"
        role="dialog"
        aria-modal="true"
        aria-label="Search tasks or run a command"
        onKeyDown={onDialogKeyDown}
      >
        <div className="eg-palette-input">
          <Icon icon={Search} />
          <input
            ref={inputRef}
            className="eg-palette-field"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onSearchInputKeyDown}
            placeholder="Search tasks or run a command"
            aria-label="Search tasks or run a command"
            spellCheck={false}
          />
          {query && (
            <IconButton icon={X} label="Clear search" size="sm" onClick={() => setQuery('')} />
          )}
          <span
            className="dlg-prompter-mcp-pill"
            title={`Built-in Ergo MCP (${WORKSPACE_MCP_TOOLS.length} workspace tools)${
              connectedExternalCount > 0 ? ` + ${connectedExternalCount} connected MCP server(s)` : ''
            }`}
          >
            <Icon icon={Wrench} size="sm" />
            Ergo MCP
          </span>
          {turns.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              icon={RotateCcw}
              disabled={isRunning}
              onClick={handleResetThread}
              title="Clear conversation and start fresh"
            >
              New
            </Button>
          )}
          <IconButton icon={X} label="Close" size="sm" onClick={handleDismiss} />
        </div>

        <div
          className={cx('eg-palette-list', hasThread && 'has-thread')}
          ref={listRef}
          role="listbox"
          aria-multiselectable="true"
        >
          {flat.length === 0 && (
            <div className="eg-palette-empty">No tasks, headings, or commands match “{query}”.</div>
          )}
          {rows.map((g) => (
            <React.Fragment key={g.group}>
              <div className="eg-menu-label">{g.group}</div>
              {g.items.map((row) => {
                index += 1;
                const i = index;
                const selectable = isSelectableKind(row.item.kind);
                const isChecked = selectable && selectedSet.has(row.item.id);
                return (
                  <div
                    key={row.key}
                    role="option"
                    tabIndex={-1}
                    aria-selected={selectable ? isChecked : i === active}
                    className={cx('eg-menu-item eg-palette-row', isChecked && 'is-checked')}
                    data-active={i === active ? 'true' : undefined}
                    onMouseMove={() => setActive(i)}
                    onClick={() => executeRow(row.item)}
                    onDoubleClick={() => {
                      if (selectable) triggerGoTo(row.item);
                    }}
                  >
                    {selectable && (
                      <span className={cx('eg-palette-check', isChecked && 'is-on')} aria-hidden="true">
                        {isChecked ? <Check size={10} strokeWidth={2.5} /> : null}
                      </span>
                    )}
                    <Icon icon={row.icon} />
                    <span className="eg-menu-text">{row.label}</span>
                    {row.context && <span className="eg-palette-context">{row.context}</span>}
                    {selectable && (
                      <button
                        type="button"
                        className="eg-palette-goto-btn"
                        title={`Go to "${row.label}"`}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          triggerGoTo(row.item);
                        }}
                        onDoubleClick={(e) => e.stopPropagation()}
                      >
                        <Icon icon={CornerDownRight} size="sm" />
                        <span>Go to</span>
                      </button>
                    )}
                    <span className="eg-menu-hint">
                      {i === active && !selectable ? (
                        <Kbd keys="↵" />
                      ) : row.kbd ? (
                        <Kbd keys={row.kbd} />
                      ) : null}
                    </span>
                  </div>
                );
              })}
            </React.Fragment>
          ))}
        </div>

        {hasThread && (
          <div className="eg-palette-thread-area">
            <PrompterThread
              turns={displayTurns}
              isRunning={isRunning}
              pendingApproval={pendingApproval}
              activeModelName={activeTaskModelName}
              threadEndRef={threadEndRef}
            />
          </div>
        )}

        <div className="eg-palette-composer-area">
          <div className="eg-palette-mode-bar">
            <SegmentedControl<ActionIntent>
              label="Panel mode"
              value={actionIntent}
              onChange={(next) => {
                setActionIntent(next);
                requestAnimationFrame(() => promptRef.current?.focus());
              }}
              options={[
                { id: 'run', label: 'Run tasks', icon: Play, title: 'Configure and run selected tasks' },
                { id: 'command', label: 'Run command', icon: Sparkles, title: 'Run an AI command across your project' }
              ]}
            />
          </div>

          {missingProvider && actionIntent === 'command' && (
            <Banner
              tone="warning"
              title="Connect an AI model to run commands"
              text="Ergo needs an API key, local Ollama, or a CLI subscription to inspect your project and run actions."
              actions={
                onOpenAiSettings ? (
                  <Button variant="secondary" size="sm" onClick={onOpenAiSettings}>
                    Open AI settings
                  </Button>
                ) : undefined
              }
            />
          )}

          {actionIntent === 'run' && (
            <div className="eg-palette-run-strip">
              <div className="eg-palette-run-controls">
                <SegmentedControl<BatchRunMode>
                  label="Execution order"
                  value={runMode}
                  onChange={(next) => {
                    setRunMode(next);
                    if (next === 'parallel') setUseWorktree(true);
                  }}
                  options={[
                    { id: 'sequence', label: 'In order', icon: ListOrdered, title: 'Run tasks one after another' },
                    { id: 'parallel', label: 'In parallel', icon: Layers, title: 'Start all selected tasks at once' }
                  ]}
                />
                <span className="eg-palette-run-help">
                  {selectedItems.length === 0
                    ? 'Select one or more tasks above to run.'
                    : runMode === 'parallel'
                      ? `${runnableCount} task(s) start at once.`
                      : runnableCount > 1
                        ? `${runnableCount} tasks run in order; waiting tasks show as Queued.`
                        : 'Runs with optional instructions below.'}
                </span>
                <span className="eg-spacer" />
                {selectedItems.length > 0 && runEstimate && (
                  <span className="eg-palette-cost" title={runEstimate.modelLabel}>
                    {formatCostRange(runEstimate)}
                  </span>
                )}
              </div>
              <div className="eg-palette-run-toggles">
                <label
                  className="eg-hstack"
                  style={{ gap: 8, cursor: 'pointer' }}
                  title="Isolate each task run in its own Git worktree"
                >
                  <Switch
                    checked={useWorktree}
                    onChange={(e) => setUseWorktree(e.target.checked)}
                    aria-label="Isolated worktrees"
                  />
                  <span>{resolvedFromSelection.length > 1 ? 'Isolated worktrees' : 'Isolated worktree'}</span>
                </label>
                {runMode === 'sequence' && resolvedFromSelection.length > 1 && (
                  <label
                    className="eg-hstack"
                    style={{ gap: 8, cursor: 'pointer' }}
                    title="Halt remaining queued tasks if any task fails"
                  >
                    <Switch
                      checked={stopOnFailure}
                      onChange={(e) => setStopOnFailure(e.target.checked)}
                      aria-label="Halt on failure"
                    />
                    <span>Halt on failure</span>
                  </label>
                )}
              </div>
            </div>
          )}

          <div className="eg-composer">
            {hasTray && (
              <div className="eg-composer-attachments">
                {prompterContextItems.map((item) => {
                  const count = item.tasks?.length ?? 0;
                  const labelText =
                    item.kind !== 'task' && count > 0 ? `${item.label} (${count})` : item.label;
                  const tooltip =
                    item.kind !== 'task' && count > 0
                      ? `${item.kind}: ${item.label}\n${item.tasks!.map((t) => `• ${t.title}`).join('\n')}`
                      : `${item.kind}: ${item.label}`;
                  return (
                    <span key={item.id} className="eg-attach-chip is-context" title={tooltip}>
                      {item.kind === 'heading' ? (
                        <Icon icon={Heading2} size="sm" />
                      ) : item.kind === 'lane' ? (
                        <Icon icon={LayoutList} size="sm" />
                      ) : null}
                      <span className="eg-attach-name">{labelText}</span>
                      <button
                        type="button"
                        className="eg-attach-remove"
                        aria-label={`Remove ${item.label}`}
                        onClick={() => toggleSelect(item.id)}
                      >
                        <X size={11} />
                      </button>
                    </span>
                  );
                })}
                {attachedSkills.map((skill) => (
                  <span key={skill.id} className="eg-attach-chip is-skill" title={skill.description}>
                    <Icon icon={BookOpen} size="sm" />
                    <span className="eg-attach-name">{skill.name}</span>
                    <button
                      type="button"
                      className="eg-attach-remove"
                      aria-label={`Remove skill ${skill.name}`}
                      onClick={() => toggleSkillAttachment(skill.id)}
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
                {attachments.map((att) => (
                  <span key={att.id} className="eg-attach-chip" title={`${att.name} (${formatBytes(att.size)})`}>
                    {att.kind === 'image' && att.dataUrl ? (
                      <img src={att.dataUrl} alt={att.name} className="eg-attach-thumb" />
                    ) : (
                      <Icon icon={FileText} size="sm" />
                    )}
                    <span className="eg-attach-name">{att.name}</span>
                    <button
                      type="button"
                      className="eg-attach-remove"
                      aria-label={`Remove ${att.name}`}
                      onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <textarea
              ref={promptRef}
              className="eg-composer-input dlg-composer-text"
              rows={2}
              disabled={isRunning}
              aria-label={
                actionIntent === 'run'
                  ? 'Additional instructions for this run'
                  : 'Ask Ergo to do anything across your project'
              }
              placeholder={
                actionIntent === 'run'
                  ? 'Add optional instructions for this run (approach, files to avoid, what to verify)…'
                  : 'Ask Ergo to do anything — e.g. create tasks in bulk, rewrite #3, generate a skill, or run Backlog…'
              }
              value={prompt}
              onChange={(e) => {
                setPrompt(e.target.value);
                if (historyIndex === -1) {
                  setDraftPrompt(e.target.value);
                }
              }}
              onPaste={(e) => {
                const clipItems = e.clipboardData?.items;
                if (!clipItems) return;
                const pastedFiles: File[] = [];
                for (let i = 0; i < clipItems.length; i++) {
                  const it = clipItems[i];
                  if (it.type.startsWith('image/')) {
                    const file = it.getAsFile();
                    if (file) pastedFiles.push(file);
                  }
                }
                if (pastedFiles.length > 0) {
                  e.preventDefault();
                  void handleFilesSelected(pastedFiles);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && isMod(e)) {
                  e.preventDefault();
                  if (actionIntent === 'run') {
                    if (resolvedFromSelection.length > 0 && runnableCount > 0) {
                      confirmRun();
                    }
                    return;
                  }
                  if (!isRunning && !missingProvider && prompt.trim()) {
                    void handleSubmitCommand();
                  }
                  return;
                }

                if (actionIntent === 'command') {
                  if (e.key === 'ArrowUp') {
                    const target = e.currentTarget;
                    const isAtStart = target.selectionStart === 0 || !prompt.includes('\n');
                    if (isAtStart && history.length > 0) {
                      e.preventDefault();
                      if (historyIndex === -1) {
                        setDraftPrompt(prompt);
                        const newIdx = history.length - 1;
                        setHistoryIndex(newIdx);
                        setPrompt(history[newIdx]);
                      } else if (historyIndex > 0) {
                        const newIdx = historyIndex - 1;
                        setHistoryIndex(newIdx);
                        setPrompt(history[newIdx]);
                      }
                      return;
                    }
                  }

                  if (e.key === 'ArrowDown') {
                    const target = e.currentTarget;
                    const isAtEnd = target.selectionEnd === prompt.length || !prompt.includes('\n');
                    if (isAtEnd && historyIndex !== -1) {
                      e.preventDefault();
                      if (historyIndex < history.length - 1) {
                        const newIdx = historyIndex + 1;
                        setHistoryIndex(newIdx);
                        setPrompt(history[newIdx]);
                      } else {
                        setHistoryIndex(-1);
                        setPrompt(draftPrompt);
                      }
                      return;
                    }
                  }
                }

                handleMarkdownAutoWrap(e, setPrompt);
              }}
            />

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,.txt,.md,.markdown,.json,.csv,.tsv,.xml,.yaml,.yml,.toml,.log,.html,.htm,.css,.scss,.js,.jsx,.ts,.tsx,.py,.rb,.go,.rs,.java,.c,.cpp,.h,.sh,.sql,.pdf,.docx,.xlsx,.xls"
              style={{ display: 'none' }}
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void handleFilesSelected(e.target.files);
                }
                e.target.value = '';
              }}
            />

            <div className="eg-composer-foot">
              <IconButton
                ref={setPlusAnchor}
                icon={Plus}
                label="Add files, media, or skills"
                size="sm"
                variant="secondary"
                className="eg-composer-plus-btn"
                aria-expanded={plusOpen}
                aria-haspopup="menu"
                disabled={isRunning}
                onClick={() => {
                  setSkillFilter('');
                  setPlusOpen((v) => !v);
                }}
              />
              <Popover
                anchor={plusAnchor}
                open={plusOpen}
                onClose={() => setPlusOpen(false)}
                align="start"
                placement="above"
                width={270}
                zIndex={200}
              >
                <div className="eg-menu" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    className="eg-menu-item"
                    onClick={() => {
                      setPlusOpen(false);
                      fileInputRef.current?.click();
                    }}
                  >
                    <Icon icon={Paperclip} />
                    <span className="eg-menu-text">Add files or media</span>
                  </button>
                  <div className="eg-menu-sep" role="separator" />
                  <div className="eg-menu-label">Add skill</div>
                  {skills.length > 5 && (
                    <div className="eg-plus-menu-search-wrap">
                      <input
                        type="text"
                        className="eg-input eg-plus-menu-search"
                        placeholder="Filter skills…"
                        value={skillFilter}
                        onChange={(e) => setSkillFilter(e.target.value)}
                        onKeyDown={(e) => e.stopPropagation()}
                      />
                    </div>
                  )}
                  <div className="eg-plus-menu-skills">
                    {filteredSkills.length === 0 ? (
                      <div className="eg-plus-menu-empty">No matching skills</div>
                    ) : (
                      filteredSkills.map((skill) => {
                        const isOn = attachedSkillIds.includes(skill.id);
                        return (
                          <button
                            key={skill.id}
                            type="button"
                            role="menuitemcheckbox"
                            aria-checked={isOn}
                            className="eg-menu-item"
                            title={skill.description}
                            onClick={() => toggleSkillAttachment(skill.id)}
                          >
                            <Icon icon={BookOpen} />
                            <span className="eg-menu-text">{skill.name}</span>
                            {isOn && <Icon icon={Check} className="eg-menu-check" />}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </Popover>

              <span className="eg-spacer" />

              <ModelPickerButton
                aiConfig={aiConfig}
                userApiKeys={userApiKeys}
                activeKeyId={activeKeyId}
                disabled={isRunning}
                open={modelMenuOpen}
                onOpenChange={setModelMenuOpen}
                onSelectModel={onSelectModel}
                onSelectUserKey={onSelectUserKey}
                onOpenAiSettings={onOpenAiSettings}
              />
            </div>
          </div>

          {!isRunning && actionIntent === 'command' && (
            <div className="dlg-chips dlg-prompter-starters">
              {savedPrompts.map((text) => (
                <button
                  key={`user:${text}`}
                  type="button"
                  className="dlg-chip is-user-prompt"
                  title={text}
                  onClick={() => applyStarter(text)}
                >
                  {truncatePromptWords(text, 5).label}
                </button>
              ))}
              {starterChips
                .filter((chip) => !savedPrompts.includes(chip.text))
                .map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    className="dlg-chip"
                    title={chip.text}
                    onClick={() => applyStarter(chip.text)}
                  >
                    {chip.label}
                  </button>
                ))}
            </div>
          )}
        </div>

        <div className="eg-palette-foot">
          {sessionMutated && onUndoChanges ? (
            <div className="eg-hstack" style={{ gap: 'var(--space-2)' }}>
              <Button
                variant="ghost"
                size="sm"
                icon={Undo2}
                disabled={isRunning}
                onClick={() => {
                  onUndoChanges();
                  setSessionMutated(false);
                }}
              >
                Undo changes
              </Button>
              {totalActions > 0 && (
                <span className="eg-subtle" style={{ fontSize: 'calc(12px * var(--type-scale))' }}>
                  {totalActions} {totalActions === 1 ? 'action' : 'actions'}
                </span>
              )}
            </div>
          ) : selectedItems.length > 0 ? (
            <>
              <span className="eg-palette-sel-count">
                {selectedItems.length} selected
                {resolvedFromSelection.length > 0 &&
                resolvedFromSelection.length !== selectedItems.length
                  ? ` (${resolvedFromSelection.length} tasks)`
                  : ''}
              </span>
              <Button variant="ghost" size="sm" onClick={() => setSelectedIds([])}>
                Clear
              </Button>
            </>
          ) : (
            <span>Select tasks or run your own command...</span>
          )}

          <span className="eg-spacer" />

          <div className="eg-palette-foot-actions">
            {actionIntent === 'run' ? (
              <Button
                variant="primary"
                size="sm"
                icon={Play}
                kbd={[MOD, ENTER]}
                disabled={resolvedFromSelection.length === 0 || runnableCount === 0}
                onClick={confirmRun}
              >
                {resolvedFromSelection.length === 0
                  ? 'Run task'
                  : runnableCount === 0
                    ? 'Already running'
                    : resolvedFromSelection.length === 1
                      ? 'Run task'
                      : runMode === 'parallel'
                        ? `Run ${runnableCount} in parallel`
                        : `Run ${runnableCount} in order`}
              </Button>
            ) : isRunning ? (
              <Button variant="secondary" size="sm" icon={Square} onClick={stopActiveRun}>
                Stop
              </Button>
            ) : (
              <Button
                variant="primary"
                size="sm"
                icon={Send}
                kbd={[MOD, ENTER]}
                disabled={!prompt.trim() || missingProvider}
                onClick={() => void handleSubmitCommand()}
              >
                Send
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
