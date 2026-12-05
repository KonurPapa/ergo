import React, { useMemo, useState } from 'react';
import { Play, Check } from 'lucide-react';
import { Button, Dialog, Input, Switch } from './ui';
import { type AIProviderConfig, type EffortLevel, type TaskItem } from '../types';
import { RunNotesField, type RunStartOverrides } from './RunTaskDialog';
import { estimateBatchCost, formatCostRange } from '../lib/agentPipeline/costEstimate';
import { peekModelCatalog, snapshotCatalog } from '../lib/modelCatalog/catalog';

export type BatchRunMode = 'sequence' | 'parallel';

interface BatchRunModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The lane's tasks, in lane order. */
  tasks: TaskItem[];
  /** Tasks ticked when the modal opens. */
  initialSelectedIds: Array<string | number>;
  aiConfig?: AIProviderConfig;
  effort?: EffortLevel;
  defaultMaxBatchCostUsd?: number;
  /** `notes`: the one-time notes every chosen task's run gets (empty when none). */
  onConfirm: (selectedTasks: TaskItem[], mode: BatchRunMode, notes: string, overrides?: RunStartOverrides) => void;
}

/**
 * Picks several tasks of a lane to run: click tasks to check them, then run them one after another (each waits for the
 * one before it; the rest show as Queued) or all at once.
 */
export const BatchRunModal: React.FC<BatchRunModalProps> = ({
  isOpen,
  onClose,
  tasks,
  initialSelectedIds,
  aiConfig,
  effort,
  defaultMaxBatchCostUsd,
  onConfirm,
}) => {
  const [selected, setSelected] = useState<Set<string>>(() => new Set(initialSelectedIds.map(String)));
  const [parallel, setParallel] = useState(false);
  const [notes, setNotes] = useState('');
  const [maxBatchCostInput, setMaxBatchCostInput] = useState<string>(() =>
    defaultMaxBatchCostUsd && defaultMaxBatchCostUsd > 0 ? String(defaultMaxBatchCostUsd) : ''
  );
  const [useWorktree, setUseWorktree] = useState(false);
  const [stopOnFailure, setStopOnFailure] = useState(true);

  const chosen = tasks.filter((t) => selected.has(String(t.id)));
  const batchEstimate = useMemo(() => {
    if (!aiConfig || chosen.length === 0) return null;
    const catalog = peekModelCatalog() ?? snapshotCatalog();
    return estimateBatchCost(chosen, aiConfig, catalog, effort);
  }, [aiConfig, chosen, effort]);

  if (!isOpen) return null;
  const toggle = (id: string | number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(String(id))) next.delete(String(id));
      else next.add(String(id));
      return next;
    });
  const order = new Map(chosen.map((t, i) => [String(t.id), i + 1] as const));

  const notDone = tasks.filter((t) => !t.isDone).map((t) => String(t.id));

  return (
    <Dialog
      title="Run several tasks"
      description={
        parallel
          ? 'All the checked tasks start at once.'
          : 'The checked tasks run one after another, in list order. Each starts when the one before it finishes.'
      }
      onClose={onClose}
      width={520}
      className="batch-run-dialog"
      footer={
        <>
          <label className="eg-hstack" style={{ color: 'var(--ink-muted)', cursor: 'pointer' }}>
            <Switch
              checked={parallel}
              onChange={(e) => {
                const next = e.target.checked;
                setParallel(next);
                if (next) setUseWorktree(true);
              }}
              aria-label="Run all at once"
            />
            <span>All at once</span>
          </label>
          <span className="eg-spacer" />
          <Button variant="ghost" size="lg" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="lg"
            icon={Play}
            disabled={chosen.length === 0}
            onClick={() => {
              const parsedCap = Number(maxBatchCostInput);
              const overrides: RunStartOverrides = {
                ...(Number.isFinite(parsedCap) && parsedCap > 0 ? { maxBatchCostUsd: parsedCap } : {}),
                ...(useWorktree ? { useWorktree: true } : {}),
                stopOnFailure,
              };
              onConfirm(chosen, parallel ? 'parallel' : 'sequence', notes.trim(), overrides);
              onClose();
            }}
          >
            {chosen.length === 0 ? 'Choose tasks' : parallel ? `Run ${chosen.length} at once` : `Run ${chosen.length} in order`}
          </Button>
        </>
      }
    >
      <div className="eg-hstack" style={{ marginBottom: 'var(--space-2)', fontSize: 'calc(12px * var(--type-scale))', color: 'var(--ink-subtle)' }}>
        <span>{chosen.length} of {tasks.length} chosen</span>
        <span className="eg-spacer" />
        <Button variant="ghost" size="sm" onClick={() => setSelected(new Set(notDone))}>
          All not done
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
          None
        </Button>
      </div>
      <div className="dlg-pick-list" role="listbox" aria-multiselectable="true">
        {tasks.map((task) => {
          const id = String(task.id);
          const isOn = selected.has(id);
          return (
            <button
              type="button"
              key={id}
              role="option"
              aria-selected={isOn}
              className={`dlg-pick-row ${task.isDone ? 'is-done' : ''}`}
              onClick={() => toggle(task.id)}
            >
              <span className={`dlg-pick-mark ${isOn ? 'is-on' : ''}`} aria-hidden="true">
                {isOn ? parallel ? <Check size={10} strokeWidth={2.5} /> : order.get(id) : null}
              </span>
              <span className="dlg-pick-title">{task.title || 'Untitled task'}</span>
              {task.isDone && <span className="dlg-pick-meta">Done</span>}
            </button>
          );
        })}
      </div>
      <div style={{ marginTop: 'var(--space-4)' }}>
        <RunNotesField value={notes} onChange={setNotes} several />
      </div>
      <div className="eg-hstack" style={{ marginTop: 'var(--space-3)', gap: 'var(--space-4)', flexWrap: 'wrap', fontSize: 'calc(12px * var(--type-scale))', color: 'var(--ink-muted)' }}>
        <label className="eg-hstack" style={{ gap: 8 }}>
          <span>Max batch spend ($)</span>
          <Input
            type="number"
            min={0}
            max={1000}
            step={0.5}
            placeholder="No cap"
            value={maxBatchCostInput}
            onChange={(e) => setMaxBatchCostInput(e.target.value)}
            aria-label="Max batch spend in USD"
            style={{ width: 90 }}
          />
        </label>
        <label className="eg-hstack" style={{ gap: 8, cursor: 'pointer' }} title="Isolate each task run in its own Git worktree">
          <Switch checked={useWorktree} onChange={(e) => setUseWorktree(e.target.checked)} aria-label="Isolated worktrees" />
          <span>Isolated worktrees</span>
        </label>
        <label
          className="eg-hstack"
          style={{ gap: 8, cursor: 'pointer' }}
          title={parallel ? 'Stop remaining sibling runs if any task fails' : 'Halt remaining queued tasks if any task fails'}
        >
          <Switch checked={stopOnFailure} onChange={(e) => setStopOnFailure(e.target.checked)} aria-label="Halt on failure" />
          <span>{parallel ? 'Stop others on failure' : 'Halt on failure'}</span>
        </label>
        {batchEstimate && (
          <>
            <span className="eg-spacer" />
            <span>{formatCostRange(batchEstimate)}</span>
          </>
        )}
      </div>
    </Dialog>
  );
};
