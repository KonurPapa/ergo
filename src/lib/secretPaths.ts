/**
 * Zero-Node secret-path, command-secret, and output-redaction guards shared by
 * browser-bundled agent code (`src/lib/agentPipeline/*`) and Node Bridge (`bridge/*`).
 */

function posixBasename(p: string): string {
  const idx = p.lastIndexOf('/');
  return idx >= 0 ? p.slice(idx + 1) : p;
}

/**
 * Hard-blocks AI filesystem tools, shell commands, and code indexing from reading/writing credential files.
 */
export function isBlockedSecretPath(filePath: string): boolean {
  const norm = String(filePath || '')
    .replace(/\\/g, '/')
    .replace(/\/+/g, '/')
    .trim();
  if (!norm) return false;
  const lower = norm.toLowerCase();
  const base = posixBasename(lower);

  if (lower === 'secrets.json' || /(?:^|\/)config\/secrets\.json$/.test(lower)) return true;
  if (base === '.vault-key' || lower.endsWith('/.vault-key')) return true;
  if (base === '.bridge-token' || lower.endsWith('/.bridge-token')) return true;
  if (/(?:^|\/)\.ssh(?:\/|$)/.test(lower)) return true;
  if (/(?:^|\/)\.aws\/credentials$/.test(lower)) return true;
  if (/^id_(?:rsa|ed25519|ecdsa|dsa)(?:\.pub)?$/.test(base) && !base.endsWith('.pub')) return true;
  if (base === '.env' || (base.startsWith('.env.') && !/\.(?:example|sample|template|dist)$/i.test(base))) return true;
  if (/\.(?:pem|key|p12|pfx|keystore|jks)$/i.test(base)) return true;
  return false;
}

/**
 * Tokenizes a shell command string (respecting single/double quotes and backslash escapes)
 * and detects whether it touches a blocked secret file or runs an env-dumping command (`printenv`, bare `env`).
 */
export function commandTouchesBlockedSecretPath(command: unknown): boolean {
  if (typeof command !== 'string' || !command.trim()) return false;

  const tokens: string[] = [];
  let cur = '';
  let quote: '' | "'" | '"' = '';
  let inToken = false;

  for (let i = 0; i < command.length; i++) {
    const ch = command[i];
    if (quote === "'") {
      if (ch === "'") quote = '';
      else cur += ch;
      continue;
    }
    if (quote === '"') {
      if (ch === '\\' && i + 1 < command.length) {
        cur += command[++i];
      } else if (ch === '"') {
        quote = '';
      } else {
        cur += ch;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      inToken = true;
      continue;
    }
    if (ch === '\\' && i + 1 < command.length) {
      cur += command[++i];
      inToken = true;
      continue;
    }
    if (/[\s;|&]/.test(ch)) {
      if (inToken) {
        tokens.push(cur);
        cur = '';
        inToken = false;
      }
      if (ch === ';' || ch === '|' || ch === '&') {
        tokens.push(ch);
      }
      continue;
    }
    cur += ch;
    inToken = true;
  }
  if (inToken) tokens.push(cur);

  // Split into simple commands by shell operators and inspect command name + arguments.
  let cmdIndex = 0;
  for (let i = 0; i < tokens.length; i++) {
    const raw = tokens[i];
    if (raw === ';' || raw === '|' || raw === '&') {
      cmdIndex = i + 1;
      continue;
    }
    const stripped = raw.replace(/^[<>]+/, '');
    if (!stripped) continue;

    // Check command name for env-dumping commands.
    if (i === cmdIndex) {
      const cmdBase = posixBasename(stripped.replace(/\\/g, '/')).toLowerCase();
      if (cmdBase === 'printenv') return true;
      if (cmdBase === 'env') {
        // Bare `env` or `env` with flags dumps environment secrets; `env VAR=val cmd` is checked below.
        const nextTok = tokens[i + 1];
        if (!nextTok || nextTok === ';' || nextTok === '|' || nextTok === '&' || nextTok.startsWith('-')) {
          return true;
        }
      }
    }

    // Strip flag prefixes like `--file=.env` or `-f.env`.
    const eqIdx = stripped.indexOf('=');
    const candidates = eqIdx >= 0 ? [stripped, stripped.slice(eqIdx + 1)] : [stripped];
    for (const c of candidates) {
      if (isBlockedSecretPath(c)) return true;
    }
  }

  return false;
}

const SECRET_PATTERNS: Array<{ re: RegExp; replacement: string }> = [
  { re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g, replacement: '[REDACTED_PRIVATE_KEY]' },
  { re: /\bsk-ant-[A-Za-z0-9_-]{12,}\b/g, replacement: '[REDACTED_ANTHROPIC_KEY]' },
  { re: /\bsk-(?:proj-|svcacct-|live-|test-)?[A-Za-z0-9_-]{20,}\b/g, replacement: '[REDACTED_API_KEY]' },
  { re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g, replacement: '[REDACTED_GITHUB_TOKEN]' },
  { re: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, replacement: '[REDACTED_GITHUB_PAT]' },
  { re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, replacement: '[REDACTED_SLACK_TOKEN]' },
  { re: /\b(?:ntn|secret)_[A-Za-z0-9]{20,}\b/g, replacement: '[REDACTED_NOTION_TOKEN]' },
  { re: /\blin_api_[A-Za-z0-9]{20,}\b/g, replacement: '[REDACTED_LINEAR_KEY]' },
  { re: /\bfigd_[A-Za-z0-9_-]{20,}\b/g, replacement: '[REDACTED_FIGMA_TOKEN]' },
  { re: /\bAIza[0-9A-Za-z_-]{30,}\b/g, replacement: '[REDACTED_GOOGLE_KEY]' },
  { re: /\bAKIA[0-9A-Z]{16}\b/g, replacement: '[REDACTED_AWS_KEY]' },
];

/**
 * Redacts high-confidence API keys, OAuth tokens, and PEM keys before tool outputs reach cloud LLMs.
 */
export function redactSecrets(text: string): string {
  if (!text) return text;
  let out = text;
  for (const { re, replacement } of SECRET_PATTERNS) {
    out = out.replace(re, replacement);
  }
  return out;
}
