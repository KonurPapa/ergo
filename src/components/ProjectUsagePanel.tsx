import React, { useMemo } from 'react';
import { Coins, Download } from 'lucide-react';
import type { TaskItem } from '../types';
import { buildTasksCsv, type ExportBriefLike } from '../lib/projectExport';
import { Badge, Button, SettingsGroup, SettingsRow } from './ui';

export interface ProjectUsagePanelProps {
  projectName: string;
  folderSlug: string;
  tasks: TaskItem[];
  briefs: ExportBriefLike[];
}

export const ProjectUsagePanel: React.FC<ProjectUsagePanelProps> = ({
  projectName,
  folderSlug,
  tasks,
  briefs,
}) => {
  const { totalUsd, totalInput, totalOutput, rows } = useMemo(() => {
    const byTask = new Map<string, ExportBriefLike>();
    for (const b of briefs) {
      if (b.sourceTaskId !== undefined) byTask.set(String(b.sourceTaskId), b);
      if (b.id !== undefined) byTask.set(String(b.id), b);
    }

    let usd = 0;
    let inTok = 0;
    let outTok = 0;
    const items: Array<{ id: string; title: string; model: string; tokens: number; costUsd: number }> = [];

    for (const b of briefs) {
      if (!b.usage) continue;
      usd += b.usage.costUsd || 0;
      inTok += b.usage.inputTokens || 0;
      outTok += b.usage.outputTokens || 0;
    }

    for (const t of tasks) {
      const b = byTask.get(String(t.id)) || (t.anchorId ? byTask.get(String(t.anchorId)) : undefined);
      if (!b?.usage) continue;
      const costUsd = b.usage.costUsd || 0;
      const tokens = (b.usage.inputTokens || 0) + (b.usage.outputTokens || 0);
      if (costUsd > 0 || tokens > 0) {
        items.push({
          id: String(t.id),
          title: t.title,
          model: b.usage.model || 'Unknown',
          tokens,
          costUsd,
        });
      }
    }
    items.sort((a, b) => b.costUsd - a.costUsd || b.tokens - a.tokens);
    return { totalUsd: usd, totalInput: inTok, totalOutput: outTok, rows: items };
  }, [tasks, briefs]);

  const handleDownloadCsv = () => {
    const csv = buildTasksCsv({
      projectName,
      folderSlug,
      lanes: [],
      tasks,
      briefs,
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${folderSlug || 'ergo-project'}-usage.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4_000);
  };

  return (
    <SettingsGroup title="Project usage & spend">
      <SettingsRow
        title="Total recorded AI spend"
        help={`${totalInput.toLocaleString()} input + ${totalOutput.toLocaleString()} output tokens across ${briefs.length} task briefs.`}
      >
        <div className="eg-settings-actions">
          <Badge icon={Coins} tone={totalUsd > 0 ? 'accent' : 'neutral'}>
            ${totalUsd.toFixed(4)}
          </Badge>
          <Button size="sm" variant="ghost" icon={Download} onClick={handleDownloadCsv} disabled={tasks.length === 0}>
            CSV ledger
          </Button>
        </div>
      </SettingsRow>
      {rows.length > 0 && (
        <div className="eg-srow" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
          <div className="eg-srow-title" style={{ fontSize: 12 }}>Top tasks by spend</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {rows.slice(0, 8).map((r) => (
              <div
                key={r.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  fontSize: 12,
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--ink)' }}>
                  {r.title}
                </span>
                <span className="eg-mono" style={{ flexShrink: 0, color: 'var(--ink-subtle)' }}>
                  {r.model} · {r.tokens.toLocaleString()} tok · ${r.costUsd.toFixed(4)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </SettingsGroup>
  );
};
