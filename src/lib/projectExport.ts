import type { TaskItem } from '../types';
import { markdownForExport } from './taskAnchors';

export interface ExportBriefLike {
  id?: string | number;
  sourceTaskId?: string | number;
  content?: string;
  completion?: string;
  usage?: {
    model?: string;
    inputTokens?: number;
    outputTokens?: number;
    costUsd?: number;
  };
}

export interface ProjectExportInput {
  projectName: string;
  folderSlug: string;
  lanes: Array<{ title: string; filePath: string; markdown: string }>;
  tasks: TaskItem[];
  briefs: ExportBriefLike[];
}

/** RFC-4180 CSV cell escaping. */
export function escapeCsvCell(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildTasksCsv(input: ProjectExportInput): string {
  const briefById = new Map<string, ExportBriefLike>();
  for (const b of input.briefs) {
    if (b.sourceTaskId !== undefined) briefById.set(String(b.sourceTaskId), b);
    if (b.id !== undefined) briefById.set(String(b.id), b);
  }

  const headers = ['ID', 'Title', 'Lane/Category', 'Status', 'Model', 'Input Tokens', 'Output Tokens', 'Cost (USD)', 'Priority', 'Due Date', 'Tags'];
  const rows: string[][] = [headers];

  for (const t of input.tasks) {
    const idStr = String(t.id);
    const brief = briefById.get(idStr) || (t.anchorId ? briefById.get(String(t.anchorId)) : undefined);
    const cost = brief?.usage?.costUsd ?? 0;
    const inTok = brief?.usage?.inputTokens ?? 0;
    const outTok = brief?.usage?.outputTokens ?? 0;
    rows.push([
      idStr,
      t.title,
      t.category || 'Workspace',
      t.isDone ? 'done' : t.status || 'not_started',
      brief?.usage?.model || '',
      String(inTok),
      String(outTok),
      cost > 0 ? cost.toFixed(6) : '0.000000',
      t.priority || '',
      t.dueDate || '',
      (t.tags || []).join(' '),
    ]);
  }

  return rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildExecutiveHtmlReport(input: ProjectExportInput): string {
  const briefById = new Map<string, ExportBriefLike>();
  for (const b of input.briefs) {
    if (b.sourceTaskId !== undefined) briefById.set(String(b.sourceTaskId), b);
    if (b.id !== undefined) briefById.set(String(b.id), b);
  }

  const doneCount = input.tasks.filter((t) => t.isDone || t.status === 'done').length;
  const totalCost = input.briefs.reduce((sum, b) => sum + (b.usage?.costUsd || 0), 0);
  const totalTokens = input.briefs.reduce((sum, b) => sum + (b.usage?.inputTokens || 0) + (b.usage?.outputTokens || 0), 0);

  const taskRows = input.tasks
    .map((t) => {
      const idStr = String(t.id);
      const brief = briefById.get(idStr) || (t.anchorId ? briefById.get(String(t.anchorId)) : undefined);
      const status = t.isDone ? 'Done' : t.status || 'Not started';
      const cost = brief?.usage?.costUsd ? `$${brief.usage.costUsd.toFixed(4)}` : '—';
      const summary = brief?.completion || t.summaryNote || '';
      return `<tr>
        <td class="mono">#${escapeHtml(idStr)}</td>
        <td><strong>${escapeHtml(t.title)}</strong>${summary ? `<div class="sub">${escapeHtml(summary.slice(0, 240))}</div>` : ''}</td>
        <td>${escapeHtml(t.category || 'Workspace')}</td>
        <td>${escapeHtml(status)}</td>
        <td class="mono">${escapeHtml(brief?.usage?.model || '—')}</td>
        <td class="mono">${escapeHtml(cost)}</td>
      </tr>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(input.projectName)} — Ergo Project Report</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #18181b; margin: 32px auto; max-width: 980px; padding: 0 20px; line-height: 1.5; }
  h1 { font-size: 24px; margin: 0 0 6px; }
  .meta { color: #52525b; font-size: 13px; margin-bottom: 24px; }
  .cards { display: grid; grid-template-columns: repeat(4, minmax(120px, 1fr)); gap: 12px; margin-bottom: 28px; }
  .card { border: 1px solid #e4e4e7; border-radius: 8px; padding: 12px 14px; background: #fafafa; }
  .card-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #71717a; }
  .card-val { font-size: 20px; font-weight: 600; margin-top: 4px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { border-bottom: 1px solid #e4e4e7; text-align: left; padding: 9px 10px; vertical-align: top; }
  th { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: #52525b; background: #f4f4f5; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
  .sub { font-size: 12px; color: #52525b; margin-top: 4px; }
  @media print { body { margin: 12px; } .card { background: #fff; } }
</style>
</head>
<body>
  <h1>${escapeHtml(input.projectName)}</h1>
  <div class="meta">Generated ${escapeHtml(new Date().toLocaleString())} · Workspace: ${escapeHtml(input.folderSlug)}</div>
  <div class="cards">
    <div class="card"><div class="card-label">Total Tasks</div><div class="card-val">${input.tasks.length}</div></div>
    <div class="card"><div class="card-label">Completed</div><div class="card-val">${doneCount}</div></div>
    <div class="card"><div class="card-label">Tokens Logged</div><div class="card-val">${totalTokens.toLocaleString()}</div></div>
    <div class="card"><div class="card-label">Total AI Spend</div><div class="card-val">$${totalCost.toFixed(4)}</div></div>
  </div>
  <table>
    <thead>
      <tr><th>ID</th><th>Task</th><th>Lane</th><th>Status</th><th>Model</th><th>Cost</th></tr>
    </thead>
    <tbody>
      ${taskRows || '<tr><td colspan="6">No tasks in this project.</td></tr>'}
    </tbody>
  </table>
</body>
</html>`;
}

export async function buildProjectZipBlob(input: ProjectExportInput): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const root = zip.folder(input.folderSlug || 'ergo-project')!;
  for (const lane of input.lanes) {
    const rawName = lane.filePath.split('/').pop() || 'TODO.md';
    const fileName = rawName.endsWith('.md') ? rawName : `${rawName}.md`;
    root.file(`lanes/${fileName}`, markdownForExport(lane.markdown));
  }
  const briefsDir = root.folder('briefs')!;
  input.briefs.forEach((b, idx) => {
    briefsDir.file(`task-${String(b.sourceTaskId ?? b.id ?? idx)}.md`, b.content || b.completion || '');
  });
  root.file('tasks-and-spend.csv', buildTasksCsv(input));
  root.file('report.html', buildExecutiveHtmlReport(input));
  root.file(
    'metadata.json',
    JSON.stringify(
      {
        projectName: input.projectName,
        exportedAt: new Date().toISOString(),
        taskCount: input.tasks.length,
        briefCount: input.briefs.length,
      },
      null,
      2
    )
  );
  return zip.generateAsync({ type: 'blob' });
}

/**
 * Prints or saves the executive HTML report as PDF using the browser/Electron print dialog
 * via a hidden offscreen iframe.
 */
export function printExecutiveReport(input: ProjectExportInput): void {
  if (typeof document === 'undefined') return;
  const html = buildExecutiveHtmlReport(input);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const cleanup = () => {
    setTimeout(() => {
      try {
        iframe.remove();
      } catch {}
    }, 1000);
  };

  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      cleanup();
    }
  };
  iframe.srcdoc = html;
}
