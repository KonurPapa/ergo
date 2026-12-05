import React, { useState } from 'react';
import { FileArchive, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { Badge, Button, Dialog, SettingsGroup, SettingsRow } from './ui';
import {
  buildExecutiveHtmlReport,
  buildProjectZipBlob,
  buildTasksCsv,
  printExecutiveReport,
  type ProjectExportInput,
} from '../lib/projectExport';

export interface ExportProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  exportInput: ProjectExportInput | null;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4_000);
}

export const ExportProjectModal: React.FC<ExportProjectModalProps> = ({ isOpen, onClose, exportInput }) => {
  const [busyFormat, setBusyFormat] = useState<'zip' | 'html' | 'csv' | null>(null);

  if (!isOpen || !exportInput) return null;

  const slug = exportInput.folderSlug || 'ergo-project';

  const handleZip = async () => {
    setBusyFormat('zip');
    try {
      const blob = await buildProjectZipBlob(exportInput);
      triggerDownload(blob, `${slug}-archive.zip`);
    } finally {
      setBusyFormat(null);
    }
  };

  const handleHtml = () => {
    setBusyFormat('html');
    try {
      const html = buildExecutiveHtmlReport(exportInput);
      triggerDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), `${slug}-report.html`);
    } finally {
      setBusyFormat(null);
    }
  };

  const handleCsv = () => {
    setBusyFormat('csv');
    try {
      const csv = buildTasksCsv(exportInput);
      triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${slug}-tasks-spend.csv`);
    } finally {
      setBusyFormat(null);
    }
  };

  return (
    <Dialog
      title={`Export ${exportInput.projectName}`}
      description="Download your tasks, run briefs, and AI spend logs as a portable archive or report."
      onClose={onClose}
      width={520}
      footer={
        <Button variant="ghost" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Badge>{exportInput.tasks.length} tasks</Badge>
          <Badge>{exportInput.briefs.length} briefs</Badge>
          <Badge>{exportInput.lanes.length} lanes</Badge>
        </div>

        <SettingsGroup title="Export formats">
          <SettingsRow
            title="Full Project Archive (.zip)"
            help="Includes lane Markdown files, saved briefs, metadata JSON, CSV ledger, and HTML report."
          >
            <Button
              size="sm"
              variant="primary"
              icon={FileArchive}
              disabled={busyFormat !== null}
              onClick={() => void handleZip()}
            >
              {busyFormat === 'zip' ? 'Building…' : 'Download .zip'}
            </Button>
          </SettingsRow>
          <SettingsRow
            title="Executive HTML Report (.html)"
            help="Self-contained printable summary of tasks, completion status, models, and spend."
          >
            <Button
              size="sm"
              variant="ghost"
              icon={FileText}
              disabled={busyFormat !== null}
              onClick={handleHtml}
            >
              Download .html
            </Button>
          </SettingsRow>
          <SettingsRow
            title="Print / Save as PDF"
            help="Opens the formatted executive report in the system print / Save-as-PDF dialog."
          >
            <Button
              size="sm"
              variant="ghost"
              icon={Printer}
              disabled={busyFormat !== null}
              onClick={() => printExecutiveReport(exportInput)}
            >
              Print / PDF
            </Button>
          </SettingsRow>
          <SettingsRow
            title="Tasks & Spend Ledger (.csv)"
            help="RFC-4180 spreadsheet of IDs, lanes, priorities, due dates, tokens, and USD cost."
          >
            <Button
              size="sm"
              variant="ghost"
              icon={FileSpreadsheet}
              disabled={busyFormat !== null}
              onClick={handleCsv}
            >
              Download .csv
            </Button>
          </SettingsRow>
        </SettingsGroup>
      </div>
    </Dialog>
  );
};
