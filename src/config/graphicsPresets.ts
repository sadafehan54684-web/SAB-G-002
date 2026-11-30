import {
  DeviceCapabilityProfile,
  GraphicsPreset,
  GraphicsPresetConfig,
} from '../engine/types';

export const GRAPHICS_PRESETS: Record<GraphicsPreset, GraphicsPresetConfig> = {
  [GraphicsPreset.LOW]: {
    id: GraphicsPreset.LOW,
    label: 'Low',
    summary: '2GB RAM target · 0.65x scale · No shadows · Bilinear filtering · Crisp lighting',
    resolutionScale: 0.65,
    maxPixelRatio: 1.0,
    antialias: false,
    shadowsEnabled: false,
    shadowQuality: 'none',
    shadowMapSize: 0,
    farClip: 105,
    fogNear: 44,
    fogFar: 102,
    maxLights: 2,
    environmentReflections: false,
    environmentIntensity: 0,
    textureFiltering: 'bilinear',
    maxAnisotropy: 1,
    showAccentProps: false,
  },
  [GraphicsPreset.MEDIUM]: {
    id: GraphicsPreset.MEDIUM,
    label: 'Medium',
    summary: 'Balanced · 0.85x scale · 512px PCF shadows · Trilinear 2x · Sky reflections',
    resolutionScale: 0.85,
    maxPixelRatio: 1.5,
    antialias: false,
    shadowsEnabled: true,
    shadowQuality: 'pcf',
    shadowMapSize: 512,
    farClip: 145,
    fogNear: 64,
    fogFar: 140,
    maxLights: 3,
    environmentReflections: true,
    environmentIntensity: 0.42,
    textureFiltering: 'trilinear',
    maxAnisotropy: 2,
    showAccentProps: true,
  },
  [GraphicsPreset.HIGH]: {
    id: GraphicsPreset.HIGH,
    label: 'High',
    summary: 'High clarity · 1.0x scale · 1024px soft shadows · Trilinear 4x · Full lighting',
    resolutionScale: 1.0,
    maxPixelRatio: 2.0,
    antialias: true,
    shadowsEnabled: true,
    shadowQuality: 'pcf-soft',
    shadowMapSize: 1024,
    farClip: 185,
    fogNear: 84,
    fogFar: 178,
    maxLights: 3,
    environmentReflections: true,
    environmentIntensity: 0.72,
    textureFiltering: 'trilinear',
    maxAnisotropy: 4,
    showAccentProps: true,
  },
};

export const GRAPHICS_PRESET_ORDER: readonly GraphicsPreset[] = [
  GraphicsPreset.LOW,
  GraphicsPreset.MEDIUM,
  GraphicsPreset.HIGH,
];

export function getGraphicsPresetConfig(preset: GraphicsPreset): GraphicsPresetConfig {
  return GRAPHICS_PRESETS[preset] ?? GRAPHICS_PRESETS[GraphicsPreset.LOW];
}

/**
 * Computes a safe effective pixel ratio for the WebGL framebuffer so mobile devices
 * with high-DPI panels (e.g. 2.75x - 3.5x on Android) do not exhaust memory bandwidth.
 */
export function computeEffectivePixelRatio(
  devicePixelRatio: number,
  config: GraphicsPresetConfig,
  isSoftwareRenderer: boolean,
  maxDevicePixelRatioCap = 2.0
): number {
  if (isSoftwareRenderer) {
    return config.id === GraphicsPreset.LOW ? 0.65 : config.id === GraphicsPreset.MEDIUM ? 0.85 : 1.0;
  }
  const hardwareCap = Math.min(config.maxPixelRatio, maxDevicePixelRatioCap);
  const safeDpr = Math.max(1, Math.min(devicePixelRatio || 1, hardwareCap));
  return Number((safeDpr * config.resolutionScale).toFixed(2));
}

/**
 * Evaluates conservative device capability hints.
 * Browser RAM/CPU hints are treated as approximate only; uncertain or weak mobile
 * devices always default to LOW to prioritize stability and frame pacing.
 */
export function evaluateDeviceCapabilities(): DeviceCapabilityProfile {
  if (typeof navigator === 'undefined') {
    return {
      recommendedPreset: GraphicsPreset.LOW,
      reason: 'Conservative fallback outside browser environment.',
      isMobile: false,
      deviceMemoryGB: null,
      hardwareConcurrency: null,
      maxDevicePixelRatioCap: 1.5,
    };
  }

  const navWithMemory = navigator as Navigator & { deviceMemory?: number };
  const deviceMemoryGB =
    typeof navWithMemory.deviceMemory === 'number' ? navWithMemory.deviceMemory : null;
  const hardwareConcurrency =
    typeof navigator.hardwareConcurrency === 'number'
      ? navigator.hardwareConcurrency
      : null;

  const isMobile =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent
    ) ||
    (typeof window !== 'undefined' &&
      window.matchMedia?.('(pointer: coarse)').matches === true);

  // Explicit <= 2GB RAM hint -> always LOW
  if (deviceMemoryGB !== null && deviceMemoryGB <= 2) {
    return {
      recommendedPreset: GraphicsPreset.LOW,
      reason: `Low memory hint (~${deviceMemoryGB} GB RAM); LOW recommended for stability.`,
      isMobile,
      deviceMemoryGB,
      hardwareConcurrency,
      maxDevicePixelRatioCap: 1.25,
    };
  }

  // Mobile with uncertain memory hint or <= 4 CPU cores -> conservative LOW
  if (isMobile && (deviceMemoryGB === null || (hardwareConcurrency !== null && hardwareConcurrency <= 4))) {
    return {
      recommendedPreset: GraphicsPreset.LOW,
      reason: 'Mobile hardware hints are limited or uncertain; LOW recommended.',
      isMobile,
      deviceMemoryGB,
      hardwareConcurrency,
      maxDevicePixelRatioCap: 1.5,
    };
  }

  // Mobile with > 2GB RAM hint and > 4 cores -> balanced MEDIUM with 1.5x DPR cap
  if (isMobile) {
    return {
      recommendedPreset: GraphicsPreset.MEDIUM,
      reason: `Mobile device (~${deviceMemoryGB} GB RAM hint); MEDIUM balanced preset recommended.`,
      isMobile,
      deviceMemoryGB,
      hardwareConcurrency,
      maxDevicePixelRatioCap: 1.5,
    };
  }

  // Desktop / non-mobile with >= 4 cores -> MEDIUM default (manual HIGH available)
  if (hardwareConcurrency !== null && hardwareConcurrency <= 2) {
    return {
      recommendedPreset: GraphicsPreset.LOW,
      reason: 'Limited CPU core count detected; LOW recommended.',
      isMobile,
      deviceMemoryGB,
      hardwareConcurrency,
      maxDevicePixelRatioCap: 1.5,
    };
  }

  return {
    recommendedPreset: GraphicsPreset.MEDIUM,
    reason: 'Standard desktop capabilities detected; MEDIUM balanced preset recommended.',
    isMobile,
    deviceMemoryGB,
    hardwareConcurrency,
    maxDevicePixelRatioCap: 2.0,
  };
}

export function detectRecommendedPreset(): GraphicsPreset {
  return evaluateDeviceCapabilities().recommendedPreset;
}
