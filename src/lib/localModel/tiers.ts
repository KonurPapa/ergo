/**
 * Hardware-matched local helper model tiers (pure TS — safe in both browser and Node Desktop Helper).
 *
 * All local helper models are strictly scoped to fast tertiary/background tasks (inline autocomplete, run-shape
 * planning, task-kind gating, and mid-run steering classification). Main task execution (Manager, Worker, Verifier,
 * Working Brief) ALWAYS uses the user's connected AI account or user-configured Ollama models.
 */

export type LocalModelTierId = 0 | 1 | 2 | 3;

export type LocalModelCapability = 'autocomplete' | 'runShape' | 'taskKind' | 'steeringCheck';

export type GpuBackend = 'metal' | 'vulkan' | 'cpu';

export interface SystemHardwareSpecs {
  platform: string;
  arch: string;
  totalRamGb: number;
  cpuCores: number;
  gpuName: string | null;
  gpuVramGb: number;
  unifiedMemory: boolean;
  hasMetal: boolean;
  hasVulkan: boolean;
  freeDiskGb: number;
  isMobile?: boolean;
}

export interface LocalModelTierSpec {
  id: LocalModelTierId;
  label: string;
  shortLabel: string;
  modelId: string;
  modelName: string;
  file: string;
  url: string;
  sizeBytes: number;
  sha256: string;
  minRamGb: number;
  minVramGb: number;
  minFreeDiskGb: number;
  requiresGpu?: boolean;
  capabilities: readonly LocalModelCapability[];
  summary: string;
  localJobs: readonly string[];
  cloudJobs: readonly string[];
}

export interface LocalTierRecommendation {
  tier: LocalModelTierId;
  reason: string;
  preferredBackend: GpuBackend;
}

export interface BrowserDeviceHint {
  isMobile: boolean;
  isSafari: boolean;
  deviceMemoryGb: number | null;
  cpuCores: number;
  reason: string | null;
}

export const LOCAL_MODEL_TIERS: Record<LocalModelTierId, LocalModelTierSpec> = {
  0: {
    id: 0,
    label: 'Skip (browser mode)',
    shortLabel: 'Skip',
    modelId: 'none',
    modelName: 'No local download',
    file: '',
    url: '',
    sizeBytes: 0,
    sha256: '',
    minRamGb: 0,
    minVramGb: 0,
    minFreeDiskGb: 0,
    capabilities: [],
    summary: 'Zero download. All background checks and main tasks use your connected AI account or built-in rules.',
    localJobs: ['Keyword memory search and built-in rules'],
    cloudJobs: ['All AI tasks, autocomplete, run planning, and summaries'],
  },
  1: {
    id: 1,
    label: 'Light (Qwen 3 1.7B)',
    shortLabel: 'Light · 1.7B',
    modelId: 'qwen3-1.7b-q4_k_m',
    modelName: 'Qwen 3 1.7B',
    file: 'Qwen3-1.7B-Q4_K_M.gguf',
    url: 'https://huggingface.co/unsloth/Qwen3-1.7B-GGUF/resolve/d7f544eead698dbd1f15126ef60b45a1e1933222/Qwen3-1.7B-Q4_K_M.gguf',
    sizeBytes: 1_107_409_472,
    sha256: 'b139949c5bd74937ad8ed8c8cf3d9ffb1e99c866c823204dc42c0d91fa181897',
    minRamGb: 8,
    minVramGb: 0,
    minFreeDiskGb: 3,
    capabilities: ['autocomplete', 'runShape', 'taskKind', 'steeringCheck'],
    summary: '1.03 GB helper with 93.8% task-kind gating, 100% steering accuracy, and inline autocomplete for CPU or laptops.',
    localJobs: ['Inline task autocomplete', 'Split-work & task-kind gating', 'Mid-run steering classification'],
    cloudJobs: ['Task rating & working brief summary', 'All main agent coding & tool work'],
  },
  2: {
    id: 2,
    label: 'Balanced (Qwen 3.5 4B)',
    shortLabel: 'Balanced · 4B',
    modelId: 'qwen3.5-4b-q4_k_m',
    modelName: 'Qwen 3.5 4B',
    file: 'Qwen3.5-4B-Q4_K_M.gguf',
    url: 'https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/resolve/e87f176479d0855a907a41277aca2f8ee7a09523/Qwen3.5-4B-Q4_K_M.gguf',
    sizeBytes: 2_740_937_888,
    sha256: '00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4',
    minRamGb: 12,
    minVramGb: 4,
    minFreeDiskGb: 6,
    capabilities: ['autocomplete', 'runShape', 'taskKind', 'steeringCheck'],
    summary: '2.55 GB helper for 16 GB laptops and mid-range GPUs. 80% verifier gating, 93.8% task-kind, and 100% steering accuracy.',
    localJobs: ['Inline task autocomplete', 'Split-work & task-kind gating', 'Mid-run steering classification'],
    cloudJobs: ['Task rating & working brief summary', 'All main agent coding & tool work'],
  },
  3: {
    id: 3,
    label: 'Power (Qwen 3 8B)',
    shortLabel: 'Power · 8B',
    modelId: 'qwen3-8b-q4_k_m',
    modelName: 'Qwen 3 8B',
    file: 'Qwen3-8B-Q4_K_M.gguf',
    url: 'https://huggingface.co/Qwen/Qwen3-8B-GGUF/resolve/7c41481f57cb95916b40956ab2f0b139b296d974/Qwen3-8B-Q4_K_M.gguf',
    sizeBytes: 5_027_783_488,
    sha256: 'd98cdcbd03e17ce47681435b5150e34c1417f50b5c0019dd560e4882c5745785',
    minRamGb: 16,
    minVramGb: 8,
    minFreeDiskGb: 12,
    requiresGpu: true,
    capabilities: ['autocomplete', 'runShape', 'taskKind', 'steeringCheck'],
    summary: '4.68 GB GPU-accelerated helper for 24 GB+ Apple Silicon or 8 GB+ VRAM GPUs. Strongest summary & verifier gating alongside fast GPU inference.',
    localJobs: ['Inline task autocomplete', 'High-precision task-kind & steering checks', 'Background triage'],
    cloudJobs: ['Task rating & working brief summary', 'All main agent coding & tool work'],
  },
};

export function preferredGpuBackend(specs: Pick<SystemHardwareSpecs, 'hasMetal' | 'hasVulkan'>): GpuBackend {
  if (specs.hasMetal) return 'metal';
  if (specs.hasVulkan) return 'vulkan';
  return 'cpu';
}

/**
 * Recommends a local helper tier (0..3) based on detected RAM, VRAM/Metal/Vulkan availability, CPU cores, and free disk.
 * Never recommends Tier 3 without Metal or Vulkan GPU acceleration.
 */
export function recommendLocalTier(specs: SystemHardwareSpecs): LocalTierRecommendation {
  const backend = preferredGpuBackend(specs);
  if (specs.isMobile) {
    return {
      tier: 0,
      preferredBackend: 'cpu',
      reason: 'Mobile or tablet device detected: skipping local download to protect memory and battery.',
    };
  }
  if (specs.totalRamGb < 8) {
    return {
      tier: 0,
      preferredBackend: 'cpu',
      reason: `${specs.totalRamGb.toFixed(0)} GB RAM is below the 8 GB minimum for a local helper model.`,
    };
  }
  if (specs.freeDiskGb > 0 && specs.freeDiskGb < 3) {
    return {
      tier: 0,
      preferredBackend: 'cpu',
      reason: `Only ${specs.freeDiskGb.toFixed(1)} GB free disk space (3 GB minimum required).`,
    };
  }

  const canTier3Unified = specs.unifiedMemory && specs.hasMetal && specs.totalRamGb >= 24 && (specs.freeDiskGb <= 0 || specs.freeDiskGb >= 12);
  const canTier3Discrete = !specs.unifiedMemory && specs.hasVulkan && specs.gpuVramGb >= 8 && specs.totalRamGb >= 16 && (specs.freeDiskGb <= 0 || specs.freeDiskGb >= 12);
  if (canTier3Unified || canTier3Discrete) {
    return {
      tier: 3,
      preferredBackend: backend,
      reason: canTier3Unified
        ? `${specs.totalRamGb} GB unified memory with Apple Metal can comfortably accelerate the 8B Power helper.`
        : `${specs.gpuName || 'GPU'} (${specs.gpuVramGb} GB VRAM, Vulkan) can accelerate the 8B Power helper in VRAM.`,
    };
  }

  const canTier2Unified = specs.unifiedMemory && specs.hasMetal && specs.totalRamGb >= 16 && (specs.freeDiskGb <= 0 || specs.freeDiskGb >= 6);
  const canTier2Gpu = specs.hasVulkan && specs.gpuVramGb >= 4 && specs.totalRamGb >= 12 && (specs.freeDiskGb <= 0 || specs.freeDiskGb >= 6);
  const canTier2Cpu = specs.totalRamGb >= 16 && specs.cpuCores >= 8 && (specs.freeDiskGb <= 0 || specs.freeDiskGb >= 6);
  if (canTier2Unified || canTier2Gpu || canTier2Cpu) {
    return {
      tier: 2,
      preferredBackend: backend,
      reason: canTier2Unified
        ? `${specs.totalRamGb} GB Apple Silicon runs the 4B Balanced helper smoothly on Metal.`
        : canTier2Gpu
          ? `${specs.gpuName || 'GPU'} (${specs.gpuVramGb} GB VRAM) supports the 4B Balanced helper.`
          : `${specs.totalRamGb} GB RAM and ${specs.cpuCores} CPU cores fit the 4B Balanced helper.`,
    };
  }

  return {
    tier: 1,
    preferredBackend: backend,
    reason: `${specs.totalRamGb} GB RAM fits the 1.03 GB Light helper without crowding other apps.`,
  };
}

export function tierHasCapability(tier: LocalModelTierId, cap: LocalModelCapability): boolean {
  return LOCAL_MODEL_TIERS[tier]?.capabilities.includes(cap) ?? false;
}

/** Lightweight browser-side pre-check before the Desktop Helper is installed/connected. */
export function detectBrowserDeviceHint(): BrowserDeviceHint {
  if (typeof navigator === 'undefined') {
    return { isMobile: false, isSafari: false, deviceMemoryGb: null, cpuCores: 4, reason: null };
  }
  const nav = navigator as unknown as {
    userAgent?: string;
    maxTouchPoints?: number;
    deviceMemory?: number;
    hardwareConcurrency?: number;
  };
  const ua = nav.userAgent || '';
  const maxTouch = typeof nav.maxTouchPoints === 'number' ? nav.maxTouchPoints : 0;
  const isIpadDesktopUa = /Macintosh/.test(ua) && maxTouch > 1;
  const isMobile = /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(ua) || isIpadDesktopUa;
  const isSafari = (/Safari\//.test(ua) && !/Chrome|Chromium|Edg|OPR|Firefox/i.test(ua)) || /iPhone|iPad|iPod/.test(ua);
  const memRaw = nav.deviceMemory;
  const deviceMemoryGb = typeof memRaw === 'number' && Number.isFinite(memRaw) ? memRaw : null;
  const cpuCores = typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency > 0 ? nav.hardwareConcurrency : 4;

  let reason: string | null = null;
  if (isMobile) {
    reason = 'Phones and tablets run Ergo in browser mode without installing a desktop helper or local AI download.';
  } else if (deviceMemoryGb !== null && deviceMemoryGb < 8) {
    reason = `Browser reports ~${deviceMemoryGb} GB memory; Ergo will skip heavy local downloads by default.`;
  }

  return { isMobile, isSafari, deviceMemoryGb, cpuCores, reason };
}
