import React, { useMemo, useState } from 'react';
import type { AIProviderConfig, UserApiKey } from '../types';
import { SUPPORTED_AI_PROVIDERS } from '../lib/aiProviders';
import type {
  PrompterActionEvent,
  PrompterAttachment,
  PrompterConfirmDecision,
  PrompterTurn
} from '../lib/generalistPrompter';
import { storageManager } from '../lib/storageManager';
import { MarkdownRenderer } from './MarkdownRenderer';
import {
  AlertTriangle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Cpu,
  Loader2,
  Paperclip,
  Settings,
  XCircle
} from 'lucide-react';
import { Banner, Button, Icon, Popover } from './ui';

export interface PendingApprovalState {
  toolName: string;
  description: string;
  args: Record<string, any>;
  resolve: (decision: PrompterConfirmDecision) => void;
}

export const HISTORY_STORAGE_KEY = 'ergo_assistant_history';
const TEXT_FILE_EXT_RE =
  /\.(txt|md|markdown|json|csv|tsv|xml|yaml|yml|toml|log|html|htm|css|scss|js|jsx|mjs|cjs|ts|tsx|py|rb|go|rs|java|kt|swift|c|cpp|h|hpp|sh|bash|zsh|sql|env|ini|conf|gitignore)$/i;
export const ATTACHMENT_TEXT_CAP = 24_000;

export function needsProviderSetup(aiConfig: AIProviderConfig): boolean {
  if (!aiConfig || aiConfig.provider === 'none' || aiConfig.provider === 'mock') return true;
  const isSubscription =
    aiConfig.provider === 'cli_subscription' ||
    aiConfig.authMode === 'cli_subscription' ||
    aiConfig.apiKey === 'cli_subscription_active';
  if (isSubscription || aiConfig.provider === 'ollama') return false;
  if (aiConfig.provider === 'cursor' && !aiConfig.apiKey) return false;
  return !aiConfig.apiKey || !aiConfig.apiKey.trim();
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isTextFile(file: File): boolean {
  if (file.type.startsWith('text/')) return true;
  if (
    file.type === 'application/json' ||
    file.type === 'application/xml' ||
    file.type === 'application/javascript'
  ) {
    return true;
  }
  return TEXT_FILE_EXT_RE.test(file.name);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => resolve(String(ev.target?.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

export async function processSelectedFiles(
  fileList: FileList | File[],
  folderPath: string
): Promise<PrompterAttachment[]> {
  const files = Array.from(fileList);
  const added: PrompterAttachment[] = [];

  for (const file of files) {
    const id = `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const mimeType = file.type || 'application/octet-stream';
    if (mimeType.startsWith('image/')) {
      try {
        const [dataUrl, savedPath] = await Promise.all([
          readFileAsDataUrl(file),
          storageManager.saveMediaFile(folderPath, file).catch(() => null)
        ]);
        added.push({
          id,
          name: file.name || 'image.png',
          mimeType,
          size: file.size,
          kind: 'image',
          dataUrl,
          ...(savedPath ? { savedPath } : {})
        });
      } catch {
        // Skip unreadable image file
      }
    } else if (isTextFile(file)) {
      try {
        const rawText = await file.text();
        const textContent =
          rawText.length > ATTACHMENT_TEXT_CAP
            ? `${rawText.slice(0, ATTACHMENT_TEXT_CAP)}\n…[truncated]`
            : rawText;
        added.push({
          id,
          name: file.name,
          mimeType: mimeType || 'text/plain',
          size: file.size,
          kind: 'text',
          textContent
        });
      } catch {
        // Skip unreadable text file
      }
    } else {
      const savedPath = await storageManager.saveMediaFile(folderPath, file).catch(() => null);
      added.push({
        id,
        name: file.name,
        mimeType,
        size: file.size,
        kind: 'binary',
        ...(savedPath ? { savedPath } : {})
      });
    }
  }

  return added;
}

const renderActionIcon = (status: PrompterActionEvent['status']) => {
  if (status === 'running') {
    return (
      <Loader2
        size={13}
        strokeWidth={1.75}
        className="animate-spin"
        style={{ color: 'var(--accent-text)', flexShrink: 0 }}
      />
    );
  }
  if (status === 'done') {
    return <Check size={13} strokeWidth={2} style={{ color: 'var(--success)', flexShrink: 0 }} />;
  }
  if (status === 'denied' || status === 'pending_approval') {
    return (
      <AlertTriangle
        size={13}
        strokeWidth={1.75}
        style={{ color: 'var(--warning)', flexShrink: 0 }}
      />
    );
  }
  return <XCircle size={13} strokeWidth={1.75} style={{ color: 'var(--danger)', flexShrink: 0 }} />;
};

export interface PrompterThreadProps {
  turns: PrompterTurn[];
  isRunning: boolean;
  pendingApproval: PendingApprovalState | null;
  activeModelName: string;
  threadEndRef: React.RefObject<HTMLDivElement | null>;
}

export const PrompterThread: React.FC<PrompterThreadProps> = ({
  turns,
  isRunning,
  pendingApproval,
  activeModelName,
  threadEndRef
}) => {
  const [expandedActionIds, setExpandedActionIds] = useState<Set<string>>(new Set());
  const [copiedTurnId, setCopiedTurnId] = useState<string | null>(null);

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

  return (
    <div className="dlg-prompter-thread">
      {turns.map((turn, idx) => {
        const isCurrentRunning = isRunning && idx === turns.length - 1;
        const hasMeta =
          (turn.attachmentNames?.length ?? 0) > 0 || (turn.skillNames?.length ?? 0) > 0;
        return (
          <div key={turn.id} className="dlg-prompter-turn">
            <div className="dlg-prompter-user">{turn.userPrompt}</div>

            {hasMeta && (
              <div className="eg-turn-meta">
                {turn.skillNames?.map((name) => (
                  <span key={`sk-${name}`} className="eg-attach-chip is-skill">
                    <Icon icon={BookOpen} size="sm" />
                    <span>{name}</span>
                  </span>
                ))}
                {turn.attachmentNames?.map((name) => (
                  <span key={`att-${name}`} className="eg-attach-chip">
                    <Icon icon={Paperclip} size="sm" />
                    <span>{name}</span>
                  </span>
                ))}
              </div>
            )}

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
                        {ev.summary && (
                          <span className="dlg-prompter-action-summary">{ev.summary}</span>
                        )}
                        <Icon
                          icon={expanded ? ChevronDown : ChevronRight}
                          size="sm"
                          className="dlg-prompter-action-chev"
                        />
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
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => pendingApproval.resolve('allow')}
                    >
                      Allow
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => pendingApproval.resolve('allow_all')}
                    >
                      Allow all
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => pendingApproval.resolve('deny')}
                    >
                      Decline
                    </Button>
                  </div>
                }
              />
            )}

            {isCurrentRunning && !pendingApproval && turn.actions.length === 0 && (
              <div className="dlg-prompter-thinking">
                <Loader2 size={13} strokeWidth={1.75} className="animate-spin" />
                <span>Thinking with {activeModelName}…</span>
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
                title="Ergo couldn’t finish this request"
                text={turn.error}
              />
            )}
          </div>
        );
      })}
      <div ref={threadEndRef} />
    </div>
  );
};

export interface ModelPickerButtonProps {
  aiConfig: AIProviderConfig;
  userApiKeys?: UserApiKey[];
  activeKeyId?: string | null;
  disabled?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectModel?: (modelId: string) => void;
  onSelectUserKey?: (keyId: string | null) => void;
  onOpenAiSettings?: () => void;
}

export const ModelPickerButton: React.FC<ModelPickerButtonProps> = ({
  aiConfig,
  userApiKeys = [],
  activeKeyId,
  disabled,
  open,
  onOpenChange,
  onSelectModel,
  onSelectUserKey,
  onOpenAiSettings
}) => {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);

  const providerMeta = useMemo(
    () => SUPPORTED_AI_PROVIDERS.find((p) => p.id === aiConfig.provider),
    [aiConfig.provider]
  );

  const currentModelId =
    aiConfig.generalModel || aiConfig.model || providerMeta?.defaultGeneralModel || '';

  const activeModelLabel = useMemo(() => {
    if (!aiConfig.provider || aiConfig.provider === 'none') return 'Select model';
    const found = providerMeta?.models.find((m) => m.id === currentModelId);
    return found?.name || currentModelId || providerMeta?.shortName || 'Model';
  }, [aiConfig.provider, providerMeta, currentModelId]);

  const models = providerMeta?.models ?? [];

  return (
    <>
      <button
        ref={setAnchor}
        type="button"
        className="eg-model-picker-btn"
        aria-expanded={open}
        aria-haspopup="menu"
        disabled={disabled}
        title="Change AI model or profile"
        onClick={() => onOpenChange(!open)}
      >
        <span>{activeModelLabel}</span>
        <ChevronDown size={12} strokeWidth={2} />
      </button>
      <Popover
        anchor={anchor}
        open={open}
        onClose={() => onOpenChange(false)}
        align="end"
        placement="above"
        width={270}
        zIndex={200}
      >
        <div className="eg-menu" role="menu">
          {models.length > 0 && onSelectModel && (
            <>
              <div className="eg-menu-label">{providerMeta?.shortName || aiConfig.provider} models</div>
              <div className="eg-model-menu-list">
                {models.map((m) => {
                  const isCurrent = m.id === currentModelId;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={isCurrent}
                      className="eg-menu-item"
                      title={m.description}
                      onClick={() => {
                        onSelectModel(m.id);
                        onOpenChange(false);
                      }}
                    >
                      <Icon icon={Cpu} />
                      <span className="eg-menu-text">{m.name}</span>
                      {isCurrent && <Icon icon={Check} className="eg-menu-check" />}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {userApiKeys.length > 1 && onSelectUserKey && (
            <>
              {models.length > 0 && onSelectModel && <div className="eg-menu-sep" role="separator" />}
              <div className="eg-menu-label">Profiles</div>
              <div className="eg-model-menu-list">
                {userApiKeys.map((k) => {
                  const meta = SUPPORTED_AI_PROVIDERS.find((p) => p.id === k.provider);
                  const isCurrent = k.id === activeKeyId;
                  return (
                    <button
                      key={k.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={isCurrent}
                      className="eg-menu-item"
                      onClick={() => {
                        onSelectUserKey(k.id);
                        onOpenChange(false);
                      }}
                    >
                      <span className="eg-menu-text">{k.name}</span>
                      {meta?.shortName && <span className="eg-menu-hint">{meta.shortName}</span>}
                      {isCurrent && <Icon icon={Check} className="eg-menu-check" />}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {onOpenAiSettings && (
            <>
              {(models.length > 0 || userApiKeys.length > 1) && (
                <div className="eg-menu-sep" role="separator" />
              )}
              <button
                type="button"
                role="menuitem"
                className="eg-menu-item"
                onClick={() => {
                  onOpenChange(false);
                  onOpenAiSettings();
                }}
              >
                <Icon icon={Settings} />
                <span className="eg-menu-text">Models and providers…</span>
              </button>
            </>
          )}
        </div>
      </Popover>
    </>
  );
};
