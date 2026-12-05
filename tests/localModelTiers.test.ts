import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LOCAL_MODEL_TIERS,
  recommendLocalTier,
  tierHasCapability,
  type SystemHardwareSpecs,
} from '../src/lib/localModel/tiers.ts';

function mkSpecs(overrides: Partial<SystemHardwareSpecs> = {}): SystemHardwareSpecs {
  return {
    platform: 'linux',
    arch: 'x64',
    totalRamGb: 16,
    cpuCores: 8,
    gpuName: null,
    gpuVramGb: 0,
    unifiedMemory: false,
    hasMetal: false,
    hasVulkan: false,
    freeDiskGb: 80,
    ...overrides,
  };
}

test('recommendLocalTier selects Tier 0 on mobile, low RAM (<8 GB), or low disk (<3 GB)', () => {
  assert.equal(recommendLocalTier(mkSpecs({ isMobile: true, totalRamGb: 8 })).tier, 0);
  assert.equal(recommendLocalTier(mkSpecs({ totalRamGb: 4 })).tier, 0);
  assert.equal(recommendLocalTier(mkSpecs({ totalRamGb: 16, freeDiskGb: 2.2 })).tier, 0);
});

test('recommendLocalTier selects Tier 1 on 8-12 GB CPU machines and Tier 2 on 16 GB 8-core / 4 GB GPU / 16 GB Apple Silicon', () => {
  const tier1 = recommendLocalTier(mkSpecs({ totalRamGb: 8, cpuCores: 4 }));
  assert.equal(tier1.tier, 1);
  assert.equal(tier1.preferredBackend, 'cpu');

  const tier2Cpu = recommendLocalTier(mkSpecs({ totalRamGb: 16, cpuCores: 8 }));
  assert.equal(tier2Cpu.tier, 2);

  const tier2Vulkan = recommendLocalTier(mkSpecs({ totalRamGb: 12, cpuCores: 6, gpuName: 'RTX 3050', gpuVramGb: 4, hasVulkan: true }));
  assert.equal(tier2Vulkan.tier, 2);
  assert.equal(tier2Vulkan.preferredBackend, 'vulkan');

  const tier2Metal = recommendLocalTier(mkSpecs({ platform: 'darwin', arch: 'arm64', totalRamGb: 16, unifiedMemory: true, hasMetal: true, gpuVramGb: 16 }));
  assert.equal(tier2Metal.tier, 2);
  assert.equal(tier2Metal.preferredBackend, 'metal');
});

test('recommendLocalTier selects Tier 3 on 24 GB+ Apple Silicon or 8 GB+ Vulkan GPU and never without GPU', () => {
  const tier3Metal = recommendLocalTier(mkSpecs({ platform: 'darwin', arch: 'arm64', totalRamGb: 36, unifiedMemory: true, hasMetal: true, gpuVramGb: 36 }));
  assert.equal(tier3Metal.tier, 3);
  assert.equal(tier3Metal.preferredBackend, 'metal');

  const tier3Vulkan = recommendLocalTier(mkSpecs({ totalRamGb: 32, gpuName: 'RTX 4090', gpuVramGb: 24, hasVulkan: true }));
  assert.equal(tier3Vulkan.tier, 3);
  assert.equal(tier3Vulkan.preferredBackend, 'vulkan');

  // 64 GB CPU-only workstation caps at Tier 2 because 7B requires Metal or Vulkan GPU.
  const cpuOnly64 = recommendLocalTier(mkSpecs({ totalRamGb: 64, cpuCores: 16, hasMetal: false, hasVulkan: false }));
  assert.equal(cpuOnly64.tier, 2);
});

test('tierHasCapability exposes only benchmark-earned tertiary capabilities per tier', () => {
  assert.deepEqual(LOCAL_MODEL_TIERS[0].capabilities, []);
  assert.equal(tierHasCapability(0, 'autocomplete'), false);
  assert.equal(tierHasCapability(0, 'runShape'), false);

  for (const tier of [1, 2, 3] as const) {
    assert.equal(tierHasCapability(tier, 'autocomplete'), true);
    assert.equal(tierHasCapability(tier, 'runShape'), true);
    assert.equal(tierHasCapability(tier, 'taskKind'), true);
    assert.equal(tierHasCapability(tier, 'steeringCheck'), true);
  }
});
