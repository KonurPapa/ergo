/**
 * Which engine makes the small background decisions (CLI run shape, autocomplete, etc.):
 *   - 'local' — the installed local model (hardware-matched Tier 1–3), falling back to the tiny cloud model;
 *   - 'cloud' — the tiny cloud model of the active AI profile (onboarding "Skip", or chosen in Settings);
 *   - 'unset' — never chosen (treated like 'cloud').
 *
 * A module-level store so library code (decisions, autocomplete, task rating, steering) can read it without
 * prop drilling. App sets it from settings on load and syncs active tier/capabilities from the Desktop Helper.
 */
export type LocalModelMode = 'local' | 'cloud' | 'unset';

let mode: LocalModelMode = 'unset';
let activeTier: 0 | 1 | 2 | 3 = 1;
let activeModelName = 'Qwen 3 1.7B';
let activeCapabilities: ReadonlyArray<string> = ['autocomplete', 'runShape', 'taskKind', 'steeringCheck'];
const listeners = new Set<(mode: LocalModelMode) => void>();

export function getLocalModelMode(): LocalModelMode {
  return mode;
}

export function setLocalModelMode(next: LocalModelMode): void {
  const normalized: LocalModelMode = next === 'local' || next === 'cloud' ? next : 'unset';
  if (normalized === mode) return;
  mode = normalized;
  for (const listener of listeners) {
    try {
      listener(mode);
    } catch {
      // A listener's failure must not affect the others.
    }
  }
}

export function syncLocalModelStatus(
  info: { tier?: 0 | 1 | 2 | 3; modelName?: string; capabilities?: ReadonlyArray<string> } | null
): void {
  if (!info) return;
  if (info.tier === 0 || info.tier === 1 || info.tier === 2 || info.tier === 3) {
    activeTier = info.tier;
  }
  if (typeof info.modelName === 'string' && info.modelName.trim()) {
    activeModelName = info.modelName.trim();
  }
  if (Array.isArray(info.capabilities)) {
    activeCapabilities = [...info.capabilities];
  }
}

export function getActiveLocalTier(): 0 | 1 | 2 | 3 {
  return activeTier;
}

export function getActiveLocalModelName(): string {
  return activeModelName;
}

export function getActiveLocalCapabilities(): readonly string[] {
  return activeCapabilities;
}

export function hasLocalCapability(cap: string): boolean {
  return mode === 'local' && activeTier !== 0 && activeCapabilities.includes(cap);
}

/** Subscribe to mode changes; returns the unsubscribe function. */
export function subscribeLocalModelMode(listener: (mode: LocalModelMode) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
