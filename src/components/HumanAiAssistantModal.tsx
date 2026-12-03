import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  type AIProviderConfig,
  type MCPServer,
  type ProjectData,
  type TaskItem
} from '../types';
import { SUPPORTED_AI_PROVIDERS } from '../lib/aiProviders';
import { handleMarkdownAutoWrap } from '../lib/markdownEditorUtils';
import {
  type PrompterActionEvent,
  type PrompterConfirmDecision,
  type PrompterTurn,
  runGeneralistPrompter
} from '../lib/generalistPrompter';
import { WORKSPACE_MCP_SERVER, WORKSPACE_MCP_TOOLS } from '../lib/workspaceMcp';
import { ENTER, MOD, isMod } from '../lib/shortcuts';
import { MarkdownRenderer } from './MarkdownRenderer';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Undo2,
  Wrench,
  XCircle
} from 'lucide-react';
import { Banner, Button, Dialog, Icon } from './ui';

interface HumanAiAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: ProjectData;
  selectedTask?: TaskItem | null;
  aiConfig: AIProviderConfig;
  mcpServers: MCPServer[];
  onBeforeMutate?: () => void;
  onUndoChanges?: () => void;
  onOpenAiSettings?: () => void;
}

interface PendingApprovalState {
  toolName: string;
  description: string;
  args: Record<string, any>;
  resolve: (decision: PrompterConfirmDecision) => void;
}

const HISTORY_STORAGE_KEY = 'ergo_assistant_history';

function needsProviderSetup(aiConfig: AIProviderConfig): boolean {
  if (!aiConfig || aiConfig.provider === 'none' || aiConfig.provider === 'mock') return true;
  const isSubscription =
    aiConfig.provider === 'cli_subscription' ||
    aiConfig.authMode === 'cli_subscription' ||
    aiConfig.apiKey === 'cli_subscription_active';
  if (isSubscription || aiConfig.provider === 'ollama') return false;
  if (aiConfig.provider === 'cursor' && !aiConfig.apiKey) return false;
  return !aiConfig.apiKey || !aiConfig.apiKey.trim();
}

export const HumanAiAssistantModal: React.FC<HumanAiAssistantModalProps> = ({
  isOpen,
  onClose,
  project,
  selectedTask,
  aiConfig,
  mcpServers,
  onBeforeMutate,
  onUndoChanges,
  onOpenAiSettings
}) => {
  const [prompt, setPrompt] = useState('');
  const [turns, setTurns] = useState<PrompterTurn[]>([]);
  const [activeTurn, setActiveTurn] = useState<PrompterTurn | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [sessionMutated, setSessionMutated] = useState(false);
  const [pendingApproval, setPendingApproval] = useState<PendingApprovalState | null>(null);
  const [expandedActionIds, setExpandedActionIds] = useState<Set<string>>(new Set());
  const [copiedTurnId, setCopiedTurnId] = useState<string | null>(null);
  const [includeSelectedTask, setIncludeSelectedTask] = useState(true);

  // Terminal-like prompt history in sessionStorage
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

  const promptRef = useRef<HTMLTextAreaElement>(null);
  const threadEndRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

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

  useEffect(() => {
    if (isOpen) {
      setHistoryIndex(-1);
      setDraftPrompt('');
      setIncludeSelectedTask(true);
      setTimeout(() => promptRef.current?.focus(), 0);
    }
  }, [isOpen, selectedTask?.id]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [turns, activeTurn, pendingApproval]);

  if (!isOpen) return null;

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
    setExpandedActionIds(new Set());
    promptRef.current?.focus();
  };

  const toggleActionDetail = (id: string) => {
    setExpandedActionIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCopyReply = (turnId: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedTurnId(turnId);
    setTimeout(() => setCopiedTurnId((cur) => (cur === turnId ? null : cur)), 2000);
  };

  const handleSubmit = async () => {
    const trimmed = prompt.trim();
    if (!trimmed || isRunning) return;

    setHistory((prev) => {
      const filtered = prev.filter((p) => p !== trimmed);
      const nextHistory = [...filtered, trimmed];
      try {
        sessionStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(nextHistory));
      } catch {}
      return nextHistory;
    });
    setHistoryIndex(-1);
    setDraftPrompt('');
    setPrompt('');

    const turnId = `turn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const initialTurn: PrompterTurn = {
      id: turnId,
      userPrompt: trimmed,
      actions: [],
      reply: '',
      mutated: false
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
        includeSelectedTask: Boolean(selectedTask && includeSelectedTask),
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
        mutated: result.mutated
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
            mutated: turnMutated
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
    selectedTask && includeSelectedTask
      ? {
          label: 'Rewrite selected',
          text: 'Rewrite the selected task with clearer steps and concrete subtasks'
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

  const displayTurns = activeTurn ? [...turns, activeTurn] : turns;
  const totalActions = displayTurns.reduce((sum, t) => sum + t.actions.length, 0);

  const renderActionIcon = (status: PrompterActionEvent['status']) => {
    if (status === 'running') {
      return <Loader2 size={13} strokeWidth={1.75} className="animate-spin" style={{ color: 'var(--accent-text)', flexShrink: 0 }} />;
    }
    if (status === 'done') {
      return <Check size={13} strokeWidth={2} style={{ color: 'var(--success)', flexShrink: 0 }} />;
    }
    if (status === 'denied' || status === 'pending_approval') {
      return <AlertTriangle size={13} strokeWidth={1.75} style={{ color: 'var(--warning)', flexShrink: 0 }} />;
    }
    return <XCircle size={13} strokeWidth={1.75} style={{ color: 'var(--danger)', flexShrink: 0 }} />;
  };

  return (
    <Dialog
      title="Ask Ergo"
      description="Create or rewrite tasks, organize lists, generate skills, or run and schedule work across your project."
      onClose={handleDismiss}
      width={680}
      className="dlg-prompter"
      headerActions={
        <div className="eg-hstack" style={{ gap: 'var(--space-2)' }}>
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
        </div>
      }
      footer={
        <>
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
          ) : (
            <span className="eg-subtle" style={{ fontSize: 'calc(12px * var(--type-scale))' }}>
              {`${MOD}${ENTER} sends · ↑ history`}
            </span>
          )}
          <span className="eg-spacer" />
          {isRunning ? (
            <Button variant="secondary" size="lg" icon={Square} onClick={stopActiveRun}>
              Stop
            </Button>
          ) : (
            <>
              <Button variant="ghost" size="lg" onClick={handleDismiss}>
                Close
              </Button>
              <Button
                variant="primary"
                size="lg"
                icon={Send}
                disabled={!prompt.trim() || missingProvider}
                onClick={() => void handleSubmit()}
                kbd={[MOD, ENTER]}
              >
                Send
              </Button>
            </>
          )}
        </>
      }
    >
      <div className="dlg-prompter-body">
        {missingProvider && (
          <Banner
            tone="warning"
            title="Connect an AI model to use Ask Ergo"
            text="Ask Ergo needs an API key, local Ollama, or a CLI subscription to inspect your project and run actions."
            actions={
              onOpenAiSettings ? (
                <Button variant="secondary" size="sm" onClick={onOpenAiSettings}>
                  Open AI settings
                </Button>
              ) : undefined
            }
          />
        )}

        {(displayTurns.length > 0 || isRunning) && (
          <div className="dlg-prompter-thread">
            {displayTurns.map((turn, idx) => {
              const isCurrentRunning = isRunning && idx === displayTurns.length - 1;
              return (
                <div key={turn.id} className="dlg-prompter-turn">
                  <div className="dlg-prompter-user">{turn.userPrompt}</div>

                  {turn.actions.length > 0 && (
                    <div className="dlg-prompter-actions">
                      {turn.actions.map((ev) => {
                        const expanded = expandedActionIds.has(ev.id);
                        return (
                          <div key={ev.id} className={`dlg-prompter-action is-${ev.status}`}>
                            <button
                              type="button"
                              className="dlg-prompter-action-head"
                              onClick={() => toggleActionDetail(ev.id)}
                              aria-expanded={expanded}
                            >
                              {renderActionIcon(ev.status)}
                              <span className="dlg-prompter-action-label">{ev.label}</span>
                              {ev.summary && <span className="dlg-prompter-action-summary">{ev.summary}</span>}
                              <Icon icon={expanded ? ChevronDown : ChevronRight} size="sm" className="dlg-prompter-action-chev" />
                            </button>
                            {expanded && (
                              <div className="dlg-prompter-action-detail">
                                <div className="dlg-prompter-action-tool">{ev.toolName}</div>
                                {Object.keys(ev.args || {}).length > 0 && (
                                  <pre>{JSON.stringify(ev.args, null, 2)}</pre>
                                )}
                                {ev.resultText && <pre>{ev.resultText}</pre>}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {isCurrentRunning && pendingApproval && (
                    <Banner
                      tone="warning"
                      title={`Confirm destructive action: ${pendingApproval.description}`}
                      text={`Tool: ${pendingApproval.toolName}`}
                      actions={
                        <div className="eg-hstack" style={{ gap: 'var(--space-2)' }}>
                          <Button variant="primary" size="sm" onClick={() => pendingApproval.resolve('allow')}>
                            Allow
                          </Button>
                          <Button variant="secondary" size="sm" onClick={() => pendingApproval.resolve('allow_all')}>
                            Allow all
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => pendingApproval.resolve('deny')}>
                            Decline
                          </Button>
                        </div>
                      }
                    />
                  )}

                  {isCurrentRunning && !pendingApproval && turn.actions.length === 0 && (
                    <div className="dlg-prompter-thinking">
                      <Loader2 size={13} strokeWidth={1.75} className="animate-spin" />
                      <span>Thinking with {activeTaskModelName}…</span>
                    </div>
                  )}

                  {turn.reply && (
                    <div className="dlg-prompter-reply-wrap">
                      <div className="eg-md dlg-prompter-reply">
                        <MarkdownRenderer content={turn.reply} />
                      </div>
                      <button
                        type="button"
                        className="dlg-prompter-copy"
                        onClick={() => handleCopyReply(turn.id, turn.reply)}
                        title="Copy reply"
                      >
                        <Icon icon={copiedTurnId === turn.id ? Check : Copy} size="sm" />
                        {copiedTurnId === turn.id ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  )}

                  {turn.error && (
                    <Banner
                      tone="warning"
                      title="Ask Ergo couldn’t finish this request"
                      text={turn.error}
                    />
                  )}
                </div>
              );
            })}
            <div ref={threadEndRef} />
          </div>
        )}

        <div className="eg-composer">
          <textarea
            ref={promptRef}
            className="eg-composer-input dlg-composer-text"
            rows={turns.length > 0 ? 2 : 3}
            autoFocus
            disabled={isRunning}
            aria-label="Ask Ergo to do anything across your project"
            placeholder="Ask Ergo to do anything — e.g. create tasks in bulk, rewrite #3, generate a skill, or run Backlog…"
            value={prompt}
            onChange={(e) => {
              setPrompt(e.target.value);
              if (historyIndex === -1) {
                setDraftPrompt(e.target.value);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && isMod(e)) {
                e.preventDefault();
                if (!isRunning && !missingProvider && prompt.trim()) {
                  void handleSubmit();
                }
                return;
              }

              // Terminal-like Up arrow history recall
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

              // Terminal-like Down arrow history recall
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

              handleMarkdownAutoWrap(e, setPrompt);
            }}
          />
          <div className="eg-composer-foot">
            <span className="dlg-prompter-context" title={project.folderPath}>
              <Icon icon={Sparkles} size="sm" />
              <span>{project.name || 'Workspace'}</span>
            </span>
            {selectedTask && (
              <button
                type="button"
                className="dlg-prompter-selected-pill"
                aria-pressed={includeSelectedTask}
                onClick={() => setIncludeSelectedTask((v) => !v)}
                title={
                  includeSelectedTask
                    ? `Included in prompt context: "${selectedTask.title}" — click to exclude`
                    : `Excluded from prompt context: "${selectedTask.title}" — click to include`
                }
              >
                <span className="dlg-prompter-selected-check" aria-hidden="true">
                  {includeSelectedTask && <Check size={10} strokeWidth={2.5} />}
                </span>
                <span className="dlg-prompter-selected-text">Selected: {selectedTask.title}</span>
              </button>
            )}
            <span className="eg-spacer" />
            <span className="dlg-prompter-model">{activeTaskModelName}</span>
          </div>
        </div>

        {turns.length === 0 && !isRunning && (
          <div className="dlg-chips dlg-prompter-starters">
            {starterChips.map((chip) => (
              <button
                key={chip.label}
                type="button"
                className="dlg-chip"
                onClick={() => applyStarter(chip.text)}
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </Dialog>
  );
};
