/**
 * Structured document & spreadsheet extraction for Ergo Bridge (Node only).
 * Supports `.pdf` (via pdf-parse v2), `.docx` (via mammoth), and `.xlsx`/`.xls`/`.csv`/`.tsv` (via xlsx).
 * Enforces `isBlockedSecretPath` on every file read.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import { isBlockedSecretPath } from './secretsVault.ts';

export interface ParsedDocumentResult {
  format: 'pdf' | 'docx' | 'xlsx' | 'xls' | 'csv' | 'tsv';
  text: string;
  truncated: boolean;
  pageCount?: number;
  sheetNames?: string[];
  activeSheet?: string;
  headers?: string[];
  rows?: string[][];
  totalRows?: number;
}

const DEFAULT_MAX_CHARS = 30_000;
const DEFAULT_MAX_ROWS = 100;

export async function parseDocumentBuffer(
  buffer: Buffer,
  fileNameOrExt: string,
  opts: { maxRows?: number; maxChars?: number; sheetName?: string } = {}
): Promise<ParsedDocumentResult> {
  if (isBlockedSecretPath(fileNameOrExt)) {
    throw new Error(`Refusing to read protected secret file: ${fileNameOrExt}`);
  }
  const ext = (path.extname(fileNameOrExt) || (fileNameOrExt.startsWith('.') ? fileNameOrExt : `.${fileNameOrExt}`)).toLowerCase();
  const maxChars = Math.max(500, Math.min(200_000, opts.maxChars ?? DEFAULT_MAX_CHARS));
  const maxRows = Math.max(1, Math.min(1_000, opts.maxRows ?? DEFAULT_MAX_ROWS));

  if (ext === '.pdf') {
    const { PDFParse } = await import('pdf-parse');
    const parser = new PDFParse({ data: buffer });
    try {
      const res = await parser.getText();
      const raw = String(res?.text || '').trim();
      const truncated = raw.length > maxChars;
      return {
        format: 'pdf',
        text: truncated ? `${raw.slice(0, maxChars)}\n\n[truncated at ${maxChars} chars]` : raw,
        truncated,
        pageCount: typeof res?.total === 'number' ? res.total : undefined,
      };
    } finally {
      await parser.destroy();
    }
  }

  if (ext === '.docx') {
    const res = await mammoth.extractRawText({ buffer });
    const raw = String(res?.value || '').trim();
    const truncated = raw.length > maxChars;
    return {
      format: 'docx',
      text: truncated ? `${raw.slice(0, maxChars)}\n\n[truncated at ${maxChars} chars]` : raw,
      truncated,
    };
  }

  if (ext === '.xlsx' || ext === '.xls' || ext === '.csv' || ext === '.tsv') {
    const wb =
      ext === '.csv' || ext === '.tsv'
        ? XLSX.read(buffer.toString('utf8'), { type: 'string', FS: ext === '.tsv' ? '\t' : ',' })
        : XLSX.read(buffer, { type: 'buffer' });
    const sheetNames = wb.SheetNames || [];
    const activeSheet = opts.sheetName && sheetNames.includes(opts.sheetName) ? opts.sheetName : sheetNames[0] || '';
    const sheet = activeSheet ? wb.Sheets[activeSheet] : undefined;
    const rawGrid: unknown[][] = sheet ? (XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' }) as unknown[][]) : [];

    const totalRows = rawGrid.length;
    const headers = (rawGrid[0] || []).map((c) => String(c ?? ''));
    const bodyRows = rawGrid.slice(1, 1 + maxRows).map((r) => headers.map((_, idx) => String((r || [])[idx] ?? '')));

    const previewLines: string[] = [];
    if (sheetNames.length > 1) previewLines.push(`Sheets: ${sheetNames.join(', ')} (showing "${activeSheet}")`);
    if (headers.length > 0) previewLines.push(`| ${headers.join(' | ')} |`);
    if (headers.length > 0) previewLines.push(`| ${headers.map(() => '---').join(' | ')} |`);
    for (const r of bodyRows) {
      previewLines.push(`| ${r.map((v) => v.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')).join(' | ')} |`);
    }
    const rawText = previewLines.join('\n');
    const truncated = rawText.length > maxChars || totalRows - 1 > maxRows;

    const fmt = ext.slice(1) as ParsedDocumentResult['format'];
    return {
      format: fmt,
      text: rawText.length > maxChars ? `${rawText.slice(0, maxChars)}\n\n[truncated at ${maxChars} chars]` : rawText,
      truncated,
      sheetNames,
      activeSheet,
      headers,
      rows: bodyRows,
      totalRows,
    };
  }

  throw new Error(`Unsupported document extension "${ext}". Supported: .pdf, .docx, .xlsx, .xls, .csv, .tsv.`);
}

export async function parseDocumentFile(
  fullPath: string,
  opts: { maxRows?: number; maxChars?: number; sheetName?: string } = {}
): Promise<ParsedDocumentResult> {
  if (isBlockedSecretPath(fullPath)) {
    throw new Error(`Refusing to read protected secret file: ${fullPath}`);
  }
  const buffer = await fs.readFile(fullPath);
  return parseDocumentBuffer(buffer, fullPath, opts);
}
