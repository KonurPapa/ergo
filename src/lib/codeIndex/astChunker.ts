/**
 * Language-aware structural chunking for Ergo's semantic code index (Bridge side, Node only).
 *
 * Splits files along declaration/function/class/heading boundaries rather than fixed 30-line cuts:
 *  - Keeps complete functions/classes (<= 150 lines) together in one searchable chunk.
 *  - Merges adjacent tiny helpers (< 15 lines) up to ~60 lines to avoid fragmentation.
 *  - Sub-chunks oversized bodies (> 150 lines) into ~100-line slices while repeating the enclosing
 *    declaration header in the chunk's term/embedding text so queries still hit the middle of long functions.
 *  - Extracts readable markdown/code cells from Jupyter notebooks (.ipynb) without base64 bloat.
 */
import crypto from 'node:crypto';
import fsSync from 'node:fs';

export interface AstSection {
  start: number;
  end: number;
  hash: string;
  tf: Map<string, number>;
  len: number;
  header?: string;
}

export function indexWords(s: string): string[] {
  return s
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .toLowerCase()
    .split(' ')
    .filter((w) => w.length > 1);
}

export function shortSha(s: string): string {
  return crypto.createHash('sha1').update(s).digest('hex').slice(0, 20);
}

const MIN_SMALL_BLOCK = 15;
const MERGE_TARGET_LINES = 60;
const MAX_SINGLE_BLOCK = 150;
const SUBCHUNK_LINES = 100;

const DECL_START_RE =
  /^\s*(?:export\s+(?:default\s+)?)?(?:public|private|protected|internal|static|virtual|override|async|pub(?:\([^)]*\))?\s+)*(?:function\*?|class|interface|struct|enum|trait|impl|type|namespace|module|def|func|fn|signal|tool)\b|^\s*(?:export\s+)?(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*(?::[^=]+)?=\s*(?:async\s*)?(?:\(|function\b|[A-Za-z_$][\w$]*\s*=>)|^\s*\[[^\]]+\]\s*$/;

const MD_EXT_RE = /\.(md|mdx|rst|adoc)$/i;
const INDENT_LANG_RE = /\.(py|pyi|gd|yml|yaml)$/i;
const BRACE_LANG_RE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|java|kt|kts|scala|go|rs|php|cs|swift|c|h|cc|cpp|cxx|hpp|hh|css|scss|less|shader|gdshader|glsl|hlsl|wgsl|dart|proto|prisma|zig)$/i;

/**
 * Optionally loads `web-tree-sitter` if a caller supplies compiled language `.wasm` grammars on disk.
 * When grammars are absent, Ergo uses the deterministic zero-WASM structural chunker below.
 */
export async function probeTreeSitterGrammar(wasmPath?: string): Promise<boolean> {
  if (!wasmPath || !fsSync.existsSync(wasmPath)) return false;
  try {
    const ts = await import('web-tree-sitter');
    return Boolean(ts);
  } catch {
    return false;
  }
}

/**
 * Extracts code cells, markdown cells, and short plain-text outputs from a `.ipynb` notebook,
 * stripping huge base64 image payloads so notebooks stay clean and searchable.
 */
export function extractNotebookText(jsonText: string): string {
  try {
    const parsed = JSON.parse(jsonText);
    const cells = Array.isArray(parsed?.cells) ? parsed.cells : null;
    if (!cells) return jsonText;

    const parts: string[] = [];
    cells.forEach((cell: any, idx: number) => {
      const cellType = typeof cell?.cell_type === 'string' ? cell.cell_type : 'code';
      const src = Array.isArray(cell?.source) ? cell.source.join('') : typeof cell?.source === 'string' ? cell.source : '';
      if (!src.trim()) return;
      parts.push(`# [${cellType} cell ${idx + 1}]`);
      parts.push(src.replace(/\s+$/, ''));

      if (Array.isArray(cell?.outputs)) {
        const textSnippets: string[] = [];
        for (const out of cell.outputs) {
          if (out?.output_type === 'stream' && out.text) {
            const txt = Array.isArray(out.text) ? out.text.join('') : String(out.text);
            if (txt.trim() && txt.length <= 800 && !txt.includes('data:image/')) {
              textSnippets.push(txt.trim());
            }
          } else if (out?.data && typeof out.data['text/plain'] !== 'undefined') {
            const rawPlain = Array.isArray(out.data['text/plain']) ? out.data['text/plain'].join('') : String(out.data['text/plain']);
            if (rawPlain.trim() && rawPlain.length <= 600 && !rawPlain.includes('base64')) {
              textSnippets.push(rawPlain.trim());
            }
          }
          if (textSnippets.length >= 2) break;
        }
        if (textSnippets.length > 0) {
          parts.push(`# [output ${idx + 1}] ${textSnippets.join(' | ').slice(0, 400)}`);
        }
      }
      parts.push('');
    });
    return parts.length > 0 ? parts.join('\n') : jsonText;
  } catch {
    return jsonText;
  }
}

interface RawBlock {
  start: number; // 1-based inclusive
  end: number;   // 1-based inclusive
  header?: string;
}

function splitMarkdownBlocks(lines: string[]): RawBlock[] {
  const blocks: RawBlock[] = [];
  let blockStart = 1;
  let currentHeader: string | undefined;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^#{1,4}\s+\S/.test(line)) {
      if (i + 1 > blockStart) {
        blocks.push({ start: blockStart, end: i, header: currentHeader });
      }
      blockStart = i + 1;
      currentHeader = line.trim();
    }
  }
  if (blockStart <= lines.length) {
    blocks.push({ start: blockStart, end: lines.length, header: currentHeader });
  }
  return blocks;
}

function splitBraceBlocks(lines: string[]): RawBlock[] {
  const blocks: RawBlock[] = [];
  let blockStart = 1;
  let currentHeader: string | undefined;
  let depth = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    const isTopLevelStart = depth <= 1 && DECL_START_RE.test(line);
    if (isTopLevelStart && i + 1 > blockStart) {
      // Flush previous block only if we're back at depth 0 or starting a peer method inside a class (depth === 1)
      blocks.push({ start: blockStart, end: i, header: currentHeader });
      blockStart = i + 1;
      currentHeader = trimmed.slice(0, 140);
    } else if (isTopLevelStart && !currentHeader) {
      currentHeader = trimmed.slice(0, 140);
    }

    // Lightweight brace depth tracking (ignores characters inside simple single/double line literals when obvious)
    const stripped = line.replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '').replace(/\/\/.*$/, '');
    for (let k = 0; k < stripped.length; k++) {
      if (stripped[k] === '{') depth++;
      else if (stripped[k] === '}') depth = Math.max(0, depth - 1);
    }
  }
  if (blockStart <= lines.length) {
    blocks.push({ start: blockStart, end: lines.length, header: currentHeader });
  }
  return blocks;
}

function splitIndentBlocks(lines: string[]): RawBlock[] {
  const blocks: RawBlock[] = [];
  let blockStart = 1;
  let currentHeader: string | undefined;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const indent = line.search(/\S/);
    if (indent === -1) continue;
    const isDecl = indent <= 4 && /^\s*(?:async\s+)?(?:def|class|func|static\s+func)\s+\w+|^\s*#\s*\[(?:code|markdown)\s+cell/i.test(line);
    if (isDecl && i + 1 > blockStart) {
      blocks.push({ start: blockStart, end: i, header: currentHeader });
      blockStart = i + 1;
      currentHeader = line.trim().slice(0, 140);
    } else if (isDecl && !currentHeader) {
      currentHeader = line.trim().slice(0, 140);
    }
  }
  if (blockStart <= lines.length) {
    blocks.push({ start: blockStart, end: lines.length, header: currentHeader });
  }
  return blocks;
}

function splitGenericBlocks(lines: string[]): RawBlock[] {
  const blocks: RawBlock[] = [];
  let start = 1;
  for (let i = 0; i < lines.length; i++) {
    const len = i + 1 - start + 1;
    if (len >= 35 && !lines[i].trim()) {
      blocks.push({ start, end: i + 1 });
      start = i + 2;
    } else if (len >= 60) {
      blocks.push({ start, end: i + 1 });
      start = i + 2;
    }
  }
  if (start <= lines.length) blocks.push({ start, end: lines.length });
  return blocks;
}

function normalizeBlocks(raw: RawBlock[]): RawBlock[] {
  const out: RawBlock[] = [];
  let pending: RawBlock | null = null;

  const flushPending = () => {
    if (!pending) return;
    const len = pending.end - pending.start + 1;
    if (len <= MAX_SINGLE_BLOCK) {
      out.push(pending);
    } else {
      for (let s = pending.start; s <= pending.end; s += SUBCHUNK_LINES) {
        const e = Math.min(pending.end, s + SUBCHUNK_LINES - 1);
        out.push({ start: s, end: e, header: pending.header });
      }
    }
    pending = null;
  };

  for (const b of raw) {
    const len = b.end - b.start + 1;
    if (len <= 0) continue;
    if (len > MAX_SINGLE_BLOCK) {
      flushPending();
      for (let s = b.start; s <= b.end; s += SUBCHUNK_LINES) {
        const e = Math.min(b.end, s + SUBCHUNK_LINES - 1);
        out.push({ start: s, end: e, header: b.header });
      }
      continue;
    }
    if (!pending) {
      pending = { ...b };
      continue;
    }
    const pendingLen = pending.end - pending.start + 1;
    if (pendingLen < MIN_SMALL_BLOCK && len < MIN_SMALL_BLOCK && pendingLen + len <= MERGE_TARGET_LINES) {
      pending = {
        start: pending.start,
        end: b.end,
        header: pending.header || b.header,
      };
    } else {
      flushPending();
      pending = { ...b };
    }
  }
  flushPending();
  return out;
}

/**
 * Splits a file into structural semantic chunks with repeating header context for sub-chunked bodies.
 */
export function buildAstSections(rel: string, lines: string[]): AstSection[] {
  if (lines.length === 0) return [];

  let raw: RawBlock[];
  if (MD_EXT_RE.test(rel) || rel.endsWith('.ipynb')) {
    raw = splitMarkdownBlocks(lines);
  } else if (INDENT_LANG_RE.test(rel)) {
    raw = splitIndentBlocks(lines);
  } else if (BRACE_LANG_RE.test(rel)) {
    raw = splitBraceBlocks(lines);
  } else {
    raw = splitGenericBlocks(lines);
  }

  const normalized = normalizeBlocks(raw);
  const sections: AstSection[] = [];
  for (const b of normalized) {
    const body = lines.slice(b.start - 1, b.end).join('\n');
    if (!body.trim()) continue;
    const headerLine = b.header && !body.trimStart().startsWith(b.header) ? `${b.header}\n` : '';
    const text = `${rel}\n${headerLine}${body}`;
    const tf = new Map<string, number>();
    const ws = indexWords(text);
    for (const w of ws) tf.set(w, (tf.get(w) || 0) + 1);
    sections.push({
      start: b.start,
      end: b.end,
      hash: shortSha(text),
      tf,
      len: ws.length,
      ...(b.header ? { header: b.header } : {}),
    });
  }
  return sections;
}
