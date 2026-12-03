/**
 * Encrypted secrets vault for Ergo (`<storageDir>/config/secrets.json`), plus secret path & output guards.
 *
 * Encryption tiers:
 *   1. Electron Desktop Bridge: `safeStorage` (macOS Keychain / Windows DPAPI / Linux libsecret) via `hostSecretsCrypto()`.
 *   2. Standalone Node Bridge: AES-256-GCM with a 32-byte key stored in OS keychain CLI (`security` / `secret-tool`)
 *      when available, or a `0600` keyfile (`<storageDir>/.vault-key`) as a zero-native-dependency fallback.
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { hostSecretsCrypto } from './selfUpdate.ts';

export type EncryptionScheme = 'safeStorage' | 'keychain-aes-256-gcm' | 'machine-aes-256-gcm' | 'none';

export interface SecretsPayload {
  version: number;
  updatedAt: string;
  userApiKeys: any[];
  mcpSecrets: Record<string, any>;
  modelData?: any;
  [key: string]: any;
}

interface SecretsEnvelopeV2 {
  version: 2;
  encrypted: true;
  scheme: Exclude<EncryptionScheme, 'none'>;
  iv?: string;
  tag?: string;
  data: string;
  updatedAt: string;
}

const KEY_SERVICE = 'ergo-bridge-vault';
const KEY_ACCOUNT = 'master-key';
const cachedKeys = new Map<string, { key: Buffer; scheme: 'keychain-aes-256-gcm' | 'machine-aes-256-gcm' }>();
const vaultQueues = new Map<string, Promise<unknown>>();

function emptyPayload(): SecretsPayload {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    userApiKeys: [],
    mcpSecrets: {},
  };
}

function normalizePayload(raw: any): SecretsPayload {
  if (!raw || typeof raw !== 'object') return emptyPayload();
  return {
    ...raw,
    version: typeof raw.version === 'number' ? raw.version : 1,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    userApiKeys: Array.isArray(raw.userApiKeys) ? raw.userApiKeys : [],
    mcpSecrets: raw.mcpSecrets && typeof raw.mcpSecrets === 'object' ? raw.mcpSecrets : {},
  };
}

function tryReadOsKeychain(): Buffer | null {
  try {
    if (process.platform === 'darwin') {
      const hex = execFileSync('security', ['find-generic-password', '-s', KEY_SERVICE, '-a', KEY_ACCOUNT, '-w'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        timeout: 2000,
      }).trim();
      if (/^[0-9a-f]{64}$/i.test(hex)) return Buffer.from(hex, 'hex');
    } else if (process.platform === 'linux') {
      const hex = execFileSync('secret-tool', ['lookup', 'service', KEY_SERVICE, 'account', KEY_ACCOUNT], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        timeout: 2000,
      }).trim();
      if (/^[0-9a-f]{64}$/i.test(hex)) return Buffer.from(hex, 'hex');
    }
  } catch {}
  return null;
}

function tryWriteOsKeychain(hexKey: string): boolean {
  try {
    if (process.platform === 'darwin') {
      execFileSync('security', ['add-generic-password', '-U', '-s', KEY_SERVICE, '-a', KEY_ACCOUNT, '-w', hexKey], {
        stdio: 'ignore',
        timeout: 2000,
      });
      return true;
    }
    if (process.platform === 'linux') {
      execFileSync('secret-tool', ['store', '--label=Ergo Bridge Vault Key', 'service', KEY_SERVICE, 'account', KEY_ACCOUNT], {
        input: hexKey,
        stdio: ['pipe', 'ignore', 'ignore'],
        timeout: 2000,
      });
      return true;
    }
  } catch {}
  return false;
}

async function getOrCreateVaultKey(storageDir: string): Promise<{ key: Buffer; scheme: 'keychain-aes-256-gcm' | 'machine-aes-256-gcm' }> {
  const resolved = path.resolve(storageDir);
  const cached = cachedKeys.get(resolved);
  if (cached) return cached;

  const keyFile = path.join(resolved, '.vault-key');
  try {
    const hex = (await fs.readFile(keyFile, 'utf8')).trim();
    if (/^[0-9a-f]{64}$/i.test(hex)) {
      const entry = { key: Buffer.from(hex, 'hex'), scheme: 'machine-aes-256-gcm' as const };
      cachedKeys.set(resolved, entry);
      return entry;
    }
  } catch {}

  const fromKeychain = tryReadOsKeychain();
  if (fromKeychain) {
    const entry = { key: fromKeychain, scheme: 'keychain-aes-256-gcm' as const };
    cachedKeys.set(resolved, entry);
    return entry;
  }

  const key = crypto.randomBytes(32);
  const hex = key.toString('hex');
  if (tryWriteOsKeychain(hex)) {
    const entry = { key, scheme: 'keychain-aes-256-gcm' as const };
    cachedKeys.set(resolved, entry);
    return entry;
  }

  await fs.mkdir(resolved, { recursive: true });
  const tmp = `${keyFile}.${process.pid}.tmp`;
  await fs.writeFile(tmp, hex, { mode: 0o600, encoding: 'utf8' });
  await fs.rename(tmp, keyFile);
  try {
    await fs.chmod(keyFile, 0o600);
  } catch {}
  const entry = { key, scheme: 'machine-aes-256-gcm' as const };
  cachedKeys.set(resolved, entry);
  return entry;
}

function encryptAesGcm(plain: string, key: Buffer): { iv: string; tag: string; data: string } {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: enc.toString('base64'),
  };
}

function decryptAesGcm(env: SecretsEnvelopeV2, key: Buffer): string {
  if (!env.iv || !env.tag) throw new Error('Malformed encrypted secrets envelope (missing iv/tag).');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(env.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(env.tag, 'base64'));
  const plain = Buffer.concat([decipher.update(Buffer.from(env.data, 'base64')), decipher.final()]);
  return plain.toString('utf8');
}

function withVaultLock<T>(storageDir: string, fn: () => Promise<T>): Promise<T> {
  const key = path.resolve(storageDir);
  const prev = vaultQueues.get(key) || Promise.resolve();
  const next = prev.then(fn, fn);
  vaultQueues.set(key, next.catch(() => {}));
  return next;
}

export function secretsFilePath(storageDir: string): string {
  return path.join(path.resolve(storageDir), 'config', 'secrets.json');
}

async function readSecretsInternal(storageDir: string): Promise<{ payload: SecretsPayload; scheme: EncryptionScheme }> {
  const filePath = secretsFilePath(storageDir);
  let rawText: string;
  try {
    rawText = await fs.readFile(filePath, 'utf8');
  } catch {
    return { payload: emptyPayload(), scheme: 'none' };
  }

  let parsed: any;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { payload: emptyPayload(), scheme: 'none' };
  }

  if (parsed && parsed.encrypted === true && parsed.version === 2 && typeof parsed.data === 'string') {
    const env = parsed as SecretsEnvelopeV2;
    if (env.scheme === 'safeStorage') {
      const cryptoHost = hostSecretsCrypto();
      if (!cryptoHost) throw new Error('Secrets were encrypted with Desktop safeStorage, which is unavailable in standalone mode.');
      const decrypted = await cryptoHost.decryptSecret(env.data);
      if (!decrypted) throw new Error('Desktop safeStorage failed to decrypt secrets.');
      return { payload: normalizePayload(JSON.parse(decrypted)), scheme: 'safeStorage' };
    }
    const { key } = await getOrCreateVaultKey(storageDir);
    const decrypted = decryptAesGcm(env, key);
    return { payload: normalizePayload(JSON.parse(decrypted)), scheme: env.scheme };
  }

  // Legacy plaintext v1: migrate cleanly to encrypted v2 on disk.
  const payload = normalizePayload(parsed);
  const { scheme } = await writeSecretsInternal(storageDir, payload);
  return { payload, scheme };
}

async function writeSecretsInternal(storageDir: string, rawPayload: Partial<SecretsPayload>): Promise<{ scheme: Exclude<EncryptionScheme, 'none'> }> {
  const filePath = secretsFilePath(storageDir);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const payload = normalizePayload({
    ...rawPayload,
    updatedAt: new Date().toISOString(),
  });
  const json = JSON.stringify(payload);

  let envelope: SecretsEnvelopeV2;
  const cryptoHost = hostSecretsCrypto();
  const safeCipher = cryptoHost ? await cryptoHost.encryptSecret(json).catch(() => null) : null;
  if (safeCipher) {
    envelope = {
      version: 2,
      encrypted: true,
      scheme: 'safeStorage',
      data: safeCipher,
      updatedAt: payload.updatedAt,
    };
  } else {
    const { key, scheme } = await getOrCreateVaultKey(storageDir);
    const { iv, tag, data } = encryptAesGcm(json, key);
    envelope = {
      version: 2,
      encrypted: true,
      scheme,
      iv,
      tag,
      data,
      updatedAt: payload.updatedAt,
    };
  }

  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(envelope, null, 2), { mode: 0o600, encoding: 'utf8' });
  await fs.rename(tmp, filePath);
  try {
    await fs.chmod(filePath, 0o600);
  } catch {}
  return { scheme: envelope.scheme };
}

export function readSecretsVault(storageDir: string): Promise<{ payload: SecretsPayload; scheme: EncryptionScheme }> {
  return withVaultLock(storageDir, () => readSecretsInternal(storageDir));
}

export function writeSecretsVault(storageDir: string, payload: Partial<SecretsPayload>): Promise<{ scheme: Exclude<EncryptionScheme, 'none'> }> {
  return withVaultLock(storageDir, () => writeSecretsInternal(storageDir, payload));
}

export function updateSecretsVault(
  storageDir: string,
  updater: (current: SecretsPayload) => SecretsPayload | Promise<SecretsPayload>
): Promise<{ payload: SecretsPayload; scheme: Exclude<EncryptionScheme, 'none'> }> {
  return withVaultLock(storageDir, async () => {
    const { payload: current } = await readSecretsInternal(storageDir);
    const next = normalizePayload(await updater(current));
    const { scheme } = await writeSecretsInternal(storageDir, next);
    return { payload: next, scheme };
  });
}

/**
 * Ensures an empty secrets vault file exists as encrypted v2 on initialization.
 */
export async function ensureSecretsVaultInitialized(storageDir: string): Promise<void> {
  const filePath = secretsFilePath(storageDir);
  if (!fsSync.existsSync(filePath)) {
    await writeSecretsVault(storageDir, emptyPayload());
    return;
  }
  await readSecretsVault(storageDir).catch(() => {});
}

/**
 * Hard-blocks AI filesystem tools and code indexing from reading/writing credential files.
 */
export function isBlockedSecretPath(filePath: string): boolean {
  const norm = String(filePath || '')
    .replace(/\\/g, '/')
    .replace(/\/+/g, '/')
    .trim();
  if (!norm) return false;
  const lower = norm.toLowerCase();
  const base = path.posix.basename(lower);

  if (lower === 'secrets.json' || /(?:^|\/)config\/secrets\.json$/.test(lower)) return true;
  if (base === '.vault-key' || lower.endsWith('/.vault-key')) return true;
  if (/(?:^|\/)\.ssh(?:\/|$)/.test(lower)) return true;
  if (/^id_(?:rsa|ed25519|ecdsa|dsa)(?:\.pub)?$/.test(base) && !base.endsWith('.pub')) return true;
  if (base === '.env' || (base.startsWith('.env.') && !/\.(?:example|sample|template|dist)$/i.test(base))) return true;
  if (/\.(?:pem|key|p12|pfx|keystore|jks)$/i.test(base)) return true;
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
