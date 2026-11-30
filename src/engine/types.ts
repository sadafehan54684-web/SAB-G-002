export enum GraphicsPreset {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
}

export enum EngineStatus {
  IDLE = 'idle',
  INITIALIZING = 'initializing',
  READY = 'ready',
  PAUSED = 'paused',
  CONTEXT_LOST = 'context-lost',
  ERROR = 'error',
}

export type OrientationMode = 'landscape' | 'portrait';

export type ShadowQualityMode = 'none' | 'basic' | 'pcf' | 'pcf-soft';

export type TextureFilteringMode = 'bilinear' | 'trilinear';

export interface GraphicsPresetConfig {
  id: GraphicsPreset;
  label: string;
  summary: string;
  /** Multiplier applied on top of clamped devicePixelRatio (0.65 - 1.0) */
  resolutionScale: number;
  /** Upper bound for devicePixelRatio before resolutionScale is applied */
  maxPixelRatio: number;
  /** Preferred context-creation antialiasing (cannot be toggled at runtime in WebGL) */
  antialias: boolean;
  /** Enable real-time shadow mapping */
  shadowsEnabled: boolean;
  shadowQuality: ShadowQualityMode;
  /** Square shadow map dimension (e.g. 512 or 1024) */
  shadowMapSize: number;
  /** Camera far plane distance in meters */
  farClip: number;
  /** Linear fog start and end distances */
  fogNear: number;
  fogFar: number;
  /** Active directional/hemisphere lights count (2 = Hemi+Sun, 3 = Hemi+Sun+Rim) */
  maxLights: number;
  /** Enable procedural environment map reflections for PBR materials */
  environmentReflections: boolean;
  environmentIntensity: number;
  /** Texture minification filtering mode */
  textureFiltering: TextureFilteringMode;
  /** Texture anisotropic filtering cap */
  maxAnisotropy: number;
  /** Controls density of non-gameplay surface accents */
  showAccentProps: boolean;
}

export interface DeviceCapabilityProfile {
  recommendedPreset: GraphicsPreset;
  reason: string;
  isMobile: boolean;
  deviceMemoryGB: number | null;
  hardwareConcurrency: number | null;
  maxDevicePixelRatioCap: number;
}

export interface PerformanceSnapshot {
  fps: number;
  avgFps: number;
  minFps: number;
  frameTimeMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  memoryUsedMB: number | null;
  memoryLimitMB: number | null;
  memorySupported: boolean;
  renderWidth: number;
  renderHeight: number;
  effectivePixelRatio: number;
  resolutionScale: number;
  isSoftwareRenderer: boolean;
  contextAntialias: boolean;
  shadowsActive: boolean;
  environmentActive: boolean;
}

export interface LoadingState {
  isLoading: boolean;
  progress: number;
  stage: string;
  warnings: string[];
  error: string | null;
}

export interface InputSnapshot {
  /** Normalized movement vector X (-1 left, +1 right) */
  moveX: number;
  /** Normalized movement vector Y (-1 backward, +1 forward) */
  moveY: number;
  /** Accumulated look delta X in pixels since last consume */
  lookDeltaX: number;
  /** Accumulated look delta Y in pixels since last consume */
  lookDeltaY: number;
  /** Pinch/wheel zoom delta since last consume */
  zoomDelta: number;
  /** Number of currently active touch pointers */
  activeTouches: number;
}

export type HudControlId =
  | 'leftFire'
  | 'rightFire'
  | 'aim'
  | 'reload'
  | 'sprint'
  | 'crouch'
  | 'jump'
  | 'heal'
  | 'joystick';

export interface HudControlConfig {
  /** Normalized center X (0..1 of viewport width) */
  x: number;
  /** Normalized center Y (0..1 of viewport height) */
  y: number;
  /** Scale multiplier (0.75..1.50) */
  scale: number;
  /** Opacity (0.25..1.00) */
  opacity: number;
}

export type CustomHudLayout = Record<HudControlId, HudControlConfig>;

export interface UserSettings {
  graphicsPreset: GraphicsPreset;
  showPerformanceMonitor: boolean;
  showTouchControls: boolean;
  touchLookSensitivity: number;
  customHudLayout: CustomHudLayout;
}

export interface EngineDiagnosticLog {
  timestamp: number;
  level: 'info' | 'warn' | 'error';
  source: string;
  message: string;
}
