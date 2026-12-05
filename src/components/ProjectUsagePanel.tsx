import React, { useMemo, useState } from 'react';
import { Coins, Download } from 'lucide-react';
import type { TaskItem } from '../types';
import { buildTasksCsv, type ExportBriefLike } from '../lib/projectExport';
import { Badge, Button, SegmentedControl, SettingsGroup, SettingsRow } from './ui';

export interface ProjectUsageSummaryEntry {
  id: string;
  name: string;
  folderSlug: string;
  tasks: TaskItem[];
  briefs: ExportBriefLike[];
}

export interface ProjectUsagePanelProps {
  projectName: string;
  folderSlug: string;
  tasks: TaskItem[];
  briefs: ExportBriefLike[];
  allProjects?: ProjectUsageSummaryEntry[];
}

export const ProjectUsagePanel: React.FC<ProjectUsagePanelProps> = ({
  projectName,
  folderSlug,
  tasks,
  briefs,
  allProjects,
}) => {
  const hasMultipleProjects = Boolean(allProjects && allProjects.length > 1);
  const [scope, setScope] = useState<'current' | 'all'>('current');

  const { totalUsd, totalInput, totalOutput, rows, projectRows, briefCount } = useMemo(() => {
    const activeEntries: ProjectUsageSummaryEntry[] =
      scope === 'all' && allProjects && allProjects.length > 0
        ? allProjects
        : [{ id: folderSlug, name: projectName, folderSlug, tasks, briefs }];

    let usd = 0;
    let inTok = 0;
    let outTok = 0;
    let totalBriefs = 0;
    const items: Array<{ id: string; title: string; model: string; tokens: number; costUsd: number; project?: string }> = [];
    const perProject: Array<{ id: string; name: string; tokens: number; costUsd: number; briefCount: number }> = [];

    for (const proj of activeEntries) {
      let pUsd = 0;
      let pTok = 0;
      const byTask = new Map<string, ExportBriefLike>();
      for (const b of proj.briefs) {
        if (b.sourceTaskId !== undefined) byTask.set(String(b.sourceTaskId), b);
        if (b.id !== undefined) byTask.set(String(b.id), b);
        if (!b.usage) continue;
        pUsd += b.usage.costUsd || 0;
        inTok += b.usage.inputTokens || 0;
        outTok += b.usage.outputTokens || 0;
        pTok += (b.usage.inputTokens || 0) + (b.usage.outputTokens || 0);
      }
      totalBriefs += proj.briefs.length;
      usd += pUsd;
      perProject.push({ id: proj.id, name: proj.name, tokens: pTok, costUsd: pUsd, briefCount: proj.briefs.length });

      const seenIds = new Set<string>();
      for (const t of proj.tasks) {
        const b = byTask.get(String(t.id)) || (t.anchorId ? byTask.get(String(t.anchorId)) : undefined);
        if (!b?.usage) continue;
        seenIds.add(String(b.id ?? t.id));
        const costUsd = b.usage.costUsd || 0;
        const tokens = (b.usage.inputTokens || 0) + (b.usage.outputTokens || 0);
        if (costUsd > 0 || tokens > 0) {
          items.push({
            id: `${proj.id}:${t.id}`,
            title: scope === 'all' ? `[${proj.name}] ${t.title}` : t.title,
            model: b.usage.model || 'Unknown',
            tokens,
            costUsd,
            project: proj.name,
          });
        }
      }
      for (const b of proj.briefs) {
        const key = String(b.id ?? b.sourceTaskId ?? '');
        if (!b.usage || (key && seenIds.has(key))) continue;
        const costUsd = b.usage.costUsd || 0;
        const tokens = (b.usage.inputTokens || 0) + (b.usage.outputTokens || 0);
        if (costUsd > 0 || tokens > 0) {
          const briefTitle = (b as { title?: string }).title || 'Untitled brief';
          items.push({
            id: `${proj.id}:brief:${key || items.length}`,
            title: scope === 'all' ? `[${proj.name}] ${briefTitle}` : briefTitle,
            model: b.usage.model || 'Unknown',
            tokens,
            costUsd,
            project: proj.name,
          });
        }
      }
    }

    items.sort((a, b) => b.costUsd - a.costUsd || b.tokens - a.tokens);
    perProject.sort((a, b) => b.costUsd - a.costUsd || b.tokens - a.tokens);
    return { totalUsd: usd, totalInput: inTok, totalOutput: outTok, rows: items, projectRows: perProject, briefCount: totalBriefs };
  }, [scope, allProjects, projectName, folderSlug, tasks, briefs]);

  const handleDownloadCsv = () => {
    let csv = '';
    let filename = `${folderSlug || 'ergo-project'}-usage.csv`;
    if (scope === 'all' && allProjects && allProjects.length > 0) {
      const blocks = allProjects.map((proj) =>
        buildTasksCsv({
          projectName: proj.name,
          folderSlug: proj.folderSlug,
          lanes: [],
          tasks: proj.tasks,
          briefs: proj.briefs,
        })
      );
      const [first, ...rest] = blocks;
      csv = [first, ...rest.map((b) => b.split('\n').slice(1).join('\n')).filter(Boolean)].join('\n');
      filename = 'ergo-all-projects-usage.csv';
    } else {
      csv = buildTasksCsv({
        projectName,
        folderSlug,
        lanes: [],
        tasks,
        briefs,
      });
    }
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4_000);
  };

  return (
    <SettingsGroup title={scope === 'all' ? 'All projects usage & spend' : 'Project usage & spend'}>
      {hasMultipleProjects && (
        <SettingsRow title="Usage scope" help="Compare spend for this workspace or roll up across all client workspaces.">
          <SegmentedControl
            label="Usage scope"
            value={scope}
            onChange={setScope}
            options={[
              { id: 'current', label: 'This project' },
              { id: 'all', label: `All projects (${allProjects!.length})` },
            ]}
          />
        </SettingsRow>
      )}
      <SettingsRow
        title="Total recorded AI spend"
        help={`${totalInput.toLocaleString()} input + ${totalOutput.toLocaleString()} output tokens across ${briefCount} task briefs.`}
      >
        <div className="eg-settings-actions">
          <Badge icon={Coins} tone={totalUsd > 0 ? 'accent' : 'neutral'}>
            ${totalUsd.toFixed(4)}
          </Badge>
          <Button size="sm" variant="ghost" icon={Download} onClick={handleDownloadCsv} disabled={tasks.length === 0 && briefCount === 0}>
            CSV ledger
          </Button>
        </div>
      </SettingsRow>
      {scope === 'all' && projectRows.length > 1 && (
        <div className="eg-srow" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
          <div className="eg-srow-title" style={{ fontSize: 12 }}>Spend by workspace</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {projectRows.map((p) => (
              <div key={p.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, fontSize: 12 }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--ink)' }}>{p.name}</span>
                <span className="eg-mono" style={{ flexShrink: 0, color: 'var(--ink-subtle)' }}>
                  {p.briefCount} briefs · {p.tokens.toLocaleString()} tok · ${p.costUsd.toFixed(4)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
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
