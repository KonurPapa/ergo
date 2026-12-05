export type ErgoUserRole = 'engineering' | 'product_ops' | 'writing_docs';

export const USER_ROLE_PREF_KEY = 'ergo_user_role';
export const AIRGAP_PREF_KEY = 'ergo_airgap_mode';

export interface AirGapPrefStore {
  get: (key: string) => string | null;
  set: (key: string, value: string) => void;
}

const memoryPrefs = new Map<string, string>();
let prefStore: AirGapPrefStore | null = null;
let bridgeSyncFn: ((enabled: boolean) => void) | null = null;

/** Registers browser preference backing store without importing DOM/bridge modules in Node builds. */
export function registerAirGapPrefStore(store: AirGapPrefStore): void {
  prefStore = store;
  for (const [k, v] of memoryPrefs.entries()) {
    if (store.get(k) === null) store.set(k, v);
  }
}

/** Registers a callback to push Air-Gap Mode state to Ergo Bridge when changed in the UI. */
export function registerAirGapBridgeSync(fn: (enabled: boolean) => void): void {
  bridgeSyncFn = fn;
}

function readPref(key: string): string | null {
  if (prefStore) {
    const val = prefStore.get(key);
    if (val !== null) return val;
  }
  return memoryPrefs.get(key) ?? null;
}

function writePref(key: string, value: string): void {
  memoryPrefs.set(key, value);
  prefStore?.set(key, value);
}

export function getUserRole(): ErgoUserRole {
  const v = readPref(USER_ROLE_PREF_KEY);
  if (v === 'product_ops' || v === 'writing_docs' || v === 'engineering') return v;
  return 'engineering';
}

export function setUserRole(role: ErgoUserRole): void {
  writePref(USER_ROLE_PREF_KEY, role);
}

export function isAirGapMode(): boolean {
  return readPref(AIRGAP_PREF_KEY) === 'true';
}

export function setAirGapMode(enabled: boolean): void {
  writePref(AIRGAP_PREF_KEY, enabled ? 'true' : 'false');
  try {
    bridgeSyncFn?.(enabled);
  } catch {}
}

export function isLocalEndpointUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '::1' || parsed.hostname === '[::1]';
  } catch {
    return /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?/i.test(url);
  }
}

export function isLocalProvider(provider?: string, baseUrl?: string): boolean {
  if (provider === 'ollama') return true;
  if (baseUrl && isLocalEndpointUrl(baseUrl)) return true;
  return false;
}

/**
 * Throws when Air-Gap / Offline Mode is enabled and a cloud provider call is attempted.
 */
export function assertNetworkAllowed(provider?: string, baseUrl?: string): void {
  if (!isAirGapMode()) return;
  if (isLocalProvider(provider, baseUrl)) return;
  throw new Error(
    `Air-Gap Mode is enabled: outbound call to cloud provider "${provider || 'unknown'}" was blocked. Switch to a local Ollama model or disable Air-Gap Mode in Settings › Bridge.`
  );
}

/**
 * Throws when Air-Gap Mode is active and a non-localhost HTTP/CDN/MCP URL is targeted.
 */
export function assertUrlAllowedInAirGap(url?: string, label = 'network request'): void {
  if (!isAirGapMode()) return;
  if (url && isLocalEndpointUrl(url)) return;
  throw new Error(
    `Air-Gap Mode is enabled: outbound ${label}${url ? ` (${url})` : ''} was blocked.`
  );
}

export interface OllamaModelRecommendation {
  name: string;
  sizeBytes: number;
  sizeGb: number;
  parameterSize?: string;
  tierLabel: 'Solo mode (7B+)' | 'Full pipeline (14B+)' | 'Light helper (<7B)';
}

/**
 * Normalizes raw `/api/tags` payload from Ollama into sorted model recommendations.
 */
export function parseOllamaTagsResponse(raw: unknown): OllamaModelRecommendation[] {
  const models = Array.isArray((raw as any)?.models) ? (raw as any).models : [];
  return models
    .filter((m: any) => m && typeof m.name === 'string')
    .map((m: any): OllamaModelRecommendation => {
      const sizeBytes = typeof m.size === 'number' && Number.isFinite(m.size) ? m.size : 0;
      const sizeGb = Math.round((sizeBytes / 1_000_000_000) * 10) / 10;
      const paramRaw = String(m.details?.parameter_size || '');
      const paramMatch = /(\d+(?:\.\d+)?)\s*([BMK])/i.exec(paramRaw) || /(\d+(?:\.\d+)?)\s*b\b/i.exec(m.name);
      let billions = 0;
      if (paramMatch) {
        const val = Number(paramMatch[1]);
        const unit = (paramMatch[2] || 'B').toUpperCase();
        billions = unit === 'M' ? val / 1000 : val;
      } else if (sizeGb > 0) {
        billions = sizeGb * 1.6;
      }
      const tierLabel: OllamaModelRecommendation['tierLabel'] =
        billions >= 13 ? 'Full pipeline (14B+)' : billions >= 6.5 ? 'Solo mode (7B+)' : 'Light helper (<7B)';
      return {
        name: m.name,
        sizeBytes,
        sizeGb,
        parameterSize: paramRaw || undefined,
        tierLabel,
      };
    });
}
