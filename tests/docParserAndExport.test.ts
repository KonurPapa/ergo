import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';

import { parseDocumentBuffer } from '../bridge/docParser.ts';
import { getBuiltinExternalTools, startPkceOAuthSession, verifyExternalProviderToken } from '../bridge/externalMcp.ts';
import {
  buildExecutiveHtmlReport,
  buildProjectZipBlob,
  buildTasksCsv,
  escapeCsvCell,
  type ProjectExportInput,
} from '../src/lib/projectExport.ts';

test('parseDocumentBuffer extracts CSV and XLSX tables and blocks secret paths', async () => {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ['Quarter', 'Revenue', 'Margin'],
    ['Q1', 120000, '38%'],
    ['Q2', 145000, '41%'],
  ]);
  XLSX.utils.book_append_sheet(wb, ws, 'Financials');
  const xlsxBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

  const parsedXlsx = await parseDocumentBuffer(xlsxBuf, 'financials.xlsx');
  assert.equal(parsedXlsx.format, 'xlsx');
  assert.deepEqual(parsedXlsx.headers, ['Quarter', 'Revenue', 'Margin']);
  assert.equal(parsedXlsx.rows?.length, 2);
  assert.match(parsedXlsx.text, /Q2/);

  const csvBuf = Buffer.from('name,role\nAlice,Engineer\nBob,"PM, Lead"\n', 'utf8');
  const parsedCsv = await parseDocumentBuffer(csvBuf, 'team.csv');
  assert.equal(parsedCsv.format, 'csv');
  assert.equal(parsedCsv.rows?.[1]?.[1], 'PM, Lead');

  await assert.rejects(() => parseDocumentBuffer(csvBuf, '.env.production'), /protected secret file/i);
  await assert.rejects(() => parseDocumentBuffer(xlsxBuf, 'config/secrets.json'), /protected secret file/i);
});

test('projectExport builds RFC-4180 CSV, executive HTML, and readable ZIP archives', async () => {
  assert.equal(escapeCsvCell('hello, "world"'), '"hello, ""world"""');

  const input: ProjectExportInput = {
    projectName: 'Q4 Launch <Beta>',
    folderSlug: 'q4-launch',
    lanes: [{ title: 'Backlog', filePath: 'TODO.md', markdown: '# Tasks\n1. Ship export' }],
    tasks: [
      {
        id: 't1',
        anchorId: 'ergo1',
        title: 'Ship "Rich" Export, CSV & ZIP',
        category: 'Engineering',
        status: 'done',
        isDone: true,
        subtasks: [],
        priority: 'high',
        dueDate: '2026-12-01',
        tags: ['release'],
      },
    ],
    briefs: [
      {
        id: 'b1',
        sourceTaskId: 'ergo1',
        content: 'Implemented archive export.',
        completion: 'Done!',
        usage: { model: 'claude-sonnet', inputTokens: 1000, outputTokens: 500, costUsd: 0.0105 },
      },
    ],
  };

  const csv = buildTasksCsv(input);
  assert.match(csv, /"Ship ""Rich"" Export, CSV & ZIP"/);
  assert.match(csv, /0\.010500/);

  const html = buildExecutiveHtmlReport(input);
  assert.match(html, /Q4 Launch &lt;Beta&gt;/);
  assert.match(html, /\$0\.0105/);

  const zipBlob = await buildProjectZipBlob(input);
  const loadedZip = await JSZip.loadAsync(await zipBlob.arrayBuffer());
  assert.ok(loadedZip.file('q4-launch/lanes/TODO.md'));
  assert.ok(loadedZip.file('q4-launch/tasks-and-spend.csv'));
  assert.ok(loadedZip.file('q4-launch/report.html'));
  assert.ok(loadedZip.file('q4-launch/metadata.json'));
});

test('PKCE OAuth session generation includes S256 challenge and new MCP presets expose tools', async () => {
  const started = startPkceOAuthSession({
    serverId: 'mcp-linear',
    clientId: 'linear-client-123',
    redirectUri: 'http://127.0.0.1:5173/api/mcp/oauth/pkce/callback',
  });
  assert.ok(started.state.length >= 16);
  const parsed = new URL(started.authUrl);
  assert.equal(parsed.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(parsed.searchParams.get('client_id'), 'linear-client-123');
  assert.ok(parsed.searchParams.get('code_challenge'));

  await assert.rejects(() => verifyExternalProviderToken('mcp-slack', ''), /valid API or OAuth token is required/i);

  assert.ok(getBuiltinExternalTools('mcp-linear')?.some((t) => t.name === 'list_issues'));
  assert.ok(getBuiltinExternalTools('mcp-jira')?.some((t) => t.name === 'search_issues'));
  assert.ok(getBuiltinExternalTools('mcp-figma')?.some((t) => t.name === 'get_file'));
  assert.ok(getBuiltinExternalTools('mcp-gsheets')?.some((t) => t.name === 'read_range'));
});
