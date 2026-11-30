import React from 'react';
import { Check, LayoutGrid, Maximize2, Minimize2, Shield, X } from 'lucide-react';
import {
  GRAPHICS_PRESETS,
  GRAPHICS_PRESET_ORDER,
} from '../config/graphicsPresets';
import {
  DeviceCapabilityProfile,
  GraphicsPreset,
  PerformanceSnapshot,
  UserSettings,
} from '../engine/types';

interface GraphicsSettingsModalProps {
  open: boolean;
  settings: UserSettings;
  deviceProfile: DeviceCapabilityProfile;
  perfSnapshot: PerformanceSnapshot | null;
  contextAntialias: boolean;
  roofCutaway: boolean;
  isFullscreen: boolean;
  fullscreenSupported: boolean;
  fullscreenError: string | null;
  onSelectPreset: (preset: GraphicsPreset) => void;
  onUpdateSettings: (partial: Partial<UserSettings>) => void;
  onToggleRoofCutaway: () => void;
  onToggleFullscreen: () => void;
  onOpenHudEditor: () => void;
  onOpenInsignia: () => void;
  onClose: () => void;
}

export const GraphicsSettingsModal: React.FC<GraphicsSettingsModalProps> = ({
  open,
  settings,
  deviceProfile,
  perfSnapshot,
  contextAntialias,
  roofCutaway,
  isFullscreen,
  fullscreenSupported,
  fullscreenError,
  onSelectPreset,
  onUpdateSettings,
  onToggleRoofCutaway,
  onToggleFullscreen,
  onOpenHudEditor,
  onOpenInsignia,
  onClose,
}) => {
  if (!open) {
    return null;
  }

  const isUsingRecommended =
    settings.graphicsPreset === deviceProfile.recommendedPreset;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="graphics-settings-title"
      className="fixed inset-0 z-40 flex items-center justify-center overflow-x-hidden bg-[#080a09]/85 pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))]"
    >
      <div className="flex max-h-full w-full max-w-xl flex-col overflow-hidden rounded-xl border border-[#7c9457]/80 bg-gradient-to-b from-[#1d2819] via-[#151d13] to-[#10160f] text-[#e6e7df] shadow-2xl">
        {/* Tactical Military Header Card */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#8e8550]/65 bg-gradient-to-r from-[#2c3b22] via-[#222f1c] to-[#182115] px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h2
              id="graphics-settings-title"
              className="text-base font-bold tracking-wide text-white"
            >
              Settings
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#ccd7c4]">
              <span>
                Preset:{' '}
                <strong className="font-semibold text-[#f0d588]">
                  {GRAPHICS_PRESETS[settings.graphicsPreset].label}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Recommended:{' '}
                <strong className="font-semibold text-[#b8e2a9]">
                  {GRAPHICS_PRESETS[deviceProfile.recommendedPreset].label}
                </strong>
              </span>
              {perfSnapshot && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-[#e6ebd9]">
                    {perfSnapshot.fps} FPS ({perfSnapshot.frameTimeMs} ms)
                  </span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex min-h-[42px] min-w-[42px] shrink-0 items-center justify-center rounded-md border border-[#8d9e65]/75 bg-[#1b2518] text-[#dbe2d4] transition-colors hover:border-[#cbb26b] hover:bg-[#263422] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-3 overflow-y-auto overscroll-contain p-4 sm:p-5">
          {/* Display & Fullscreen Card */}
          <div className="rounded-lg border border-[#5a7984]/80 bg-gradient-to-r from-[#1d2c32] to-[#152025] px-3.5 py-3 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold tracking-wide text-[#b6e0ed] uppercase">
                  Display Mode · Fullscreen
                </p>
                <p className="mt-0.5 text-[11px] text-[#cfe0e6]">
                  {!fullscreenSupported
                    ? 'Fullscreen API is not supported on this device or embedded browser view.'
                    : isFullscreen
                      ? 'Fullscreen mode is currently active.'
                      : 'Expand viewport to full screen when supported by your browser.'}
                </p>
              </div>

              <button
                type="button"
                onClick={onToggleFullscreen}
                disabled={!fullscreenSupported}
                aria-pressed={isFullscreen}
                className={`inline-flex min-h-[40px] items-center gap-2 rounded-md border px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  !fullscreenSupported
                    ? 'cursor-not-allowed border-[#3d4d52] bg-[#161e21] text-[#7c8c92]'
                    : isFullscreen
                      ? 'border-[#d2b35a] bg-gradient-to-r from-[#455a32] to-[#324224] text-white hover:from-[#526b3c] hover:to-[#3c4f2b]'
                      : 'border-[#6d929e] bg-[#21343b] text-[#e1eef2] hover:border-[#b6a468] hover:bg-[#2a424b] hover:text-white'
                }`}
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5 text-[#f0d588]" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5 text-[#9fd4e4]" />
                )}
                <span>
                  {!fullscreenSupported
                    ? 'Unavailable'
                    : isFullscreen
                      ? 'Fullscreen: ON'
                      : 'Fullscreen: OFF'}
                </span>
              </button>
            </div>

            {fullscreenError && (
              <p className="mt-2 rounded border border-[#b48942]/70 bg-[#261e12] px-2.5 py-1 text-[11px] text-[#f0cb7e]">
                {fullscreenError}
              </p>
            )}
          </div>

          {/* Device Guidance Military Card */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-[#a88f4c]/80 bg-gradient-to-r from-[#312b19] via-[#262417] to-[#1b1c13] px-3.5 py-3 text-xs shadow-sm">
            <div className="min-w-0 flex-1">
              <p className="font-bold tracking-wide text-[#f0d588] uppercase">
                Device Guidance · Recommended:{' '}
                {GRAPHICS_PRESETS[deviceProfile.recommendedPreset].label}
              </p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#e2dac3]">
                {deviceProfile.reason}
              </p>
            </div>
            {!isUsingRecommended && (
              <button
                type="button"
                onClick={() => onSelectPreset(deviceProfile.recommendedPreset)}
                className="min-h-[36px] rounded-md border border-[#d2b35a] bg-gradient-to-r from-[#455a32] to-[#314124] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:from-[#526b3c] hover:to-[#3b4e2b] whitespace-nowrap shrink-0"
              >
                Use Recommended
              </button>
            )}
          </div>

          {/* Preset Selection Card Group */}
          <div
            role="radiogroup"
            aria-label="Graphics quality preset"
            className="space-y-2 rounded-lg border border-[#56744e]/75 bg-gradient-to-b from-[#1a2618] to-[#131b12] p-3"
          >
            <p className="text-[11px] font-bold tracking-wider text-[#b7e2a8] uppercase">
              Graphics Quality Presets
            </p>
            {GRAPHICS_PRESET_ORDER.map((presetId) => {
              const cfg = GRAPHICS_PRESETS[presetId];
              const isSelected = settings.graphicsPreset === presetId;
              const isRecommended = deviceProfile.recommendedPreset === presetId;

              return (
                <button
                  key={presetId}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => onSelectPreset(presetId)}
                  className={`w-full rounded-lg border p-3 text-left shadow-sm transition-colors ${
                    isSelected
                      ? 'border-[#d2b35a] bg-gradient-to-r from-[#3b4e2d] via-[#2e3e24] to-[#222f1a]'
                      : 'border-[#496042]/80 bg-gradient-to-r from-[#202c1d] to-[#172115] hover:border-[#8fa368] hover:from-[#293824] hover:to-[#1e2a1b]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-white">
                        {cfg.label}
                      </span>
                      {isRecommended && (
                        <span className="rounded border border-[#6ca060]/60 bg-[#1d3019] px-1.5 py-0.5 text-[10px] font-semibold text-[#b2e2a5]">
                          Recommended
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 font-mono text-xs tabular-nums text-[#e6ebd9]">
                      <span>{cfg.resolutionScale.toFixed(2)}x Scale</span>
                      {isSelected && (
                        <Check className="h-4 w-4 text-[#f0d588]" />
                      )}
                    </div>
                  </div>

                  <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[11px] text-[#c7d4bf] sm:grid-cols-4">
                    <span>
                      Shadows:{' '}
                      {cfg.shadowsEnabled ? `${cfg.shadowMapSize}px` : 'Off'}
                    </span>
                    <span>
                      Filter:{' '}
                      {cfg.textureFiltering === 'bilinear'
                        ? 'Bilinear'
                        : `Trilinear ${cfg.maxAnisotropy}x`}
                    </span>
                    <span>Range: {cfg.farClip}m</span>
                    <span>
                      Refl: {cfg.environmentReflections ? 'On' : 'Off'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* WebGL Antialiasing Info Card */}
          <div className="rounded-lg border border-[#526d78]/80 bg-gradient-to-r from-[#1b282e] to-[#141e22] px-3.5 py-2.5 shadow-sm">
            <p className="text-[11px] leading-relaxed text-[#cce0e6]">
              <span className="font-semibold text-[#9dd8ea]">
                WebGL Antialiasing (MSAA):{' '}
                {contextAntialias ? 'Active from startup' : 'Disabled from startup'}
              </span>{' '}
              — Hardware antialiasing is set at WebGL context creation and remains fixed during runtime preset changes.
            </p>
          </div>

          {/* Touch, Telemetry & HUD Controls Card */}
          <div className="space-y-3 rounded-lg border border-[#657f52]/80 bg-gradient-to-b from-[#202d1c] to-[#162014] p-3 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#4e6641]/75 bg-[#182316] px-3 py-2.5">
              <label
                htmlFor="touch-sensitivity"
                className="text-xs font-semibold text-[#e6ebd9]"
              >
                Touch Look Sensitivity ({settings.touchLookSensitivity.toFixed(1)}x)
              </label>
              <input
                id="touch-sensitivity"
                type="range"
                min={0.5}
                max={2.0}
                step={0.1}
                value={settings.touchLookSensitivity}
                onChange={(e) =>
                  onUpdateSettings({
                    touchLookSensitivity: Number(e.target.value),
                  })
                }
                className="h-2 w-40 cursor-pointer accent-[#d2b35a]"
              />
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button
                type="button"
                onClick={onToggleRoofCutaway}
                aria-pressed={roofCutaway}
                className={`min-h-[40px] rounded-md border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  roofCutaway
                    ? 'border-[#d2b35a] bg-gradient-to-r from-[#3a4d2c] to-[#2a3820] text-[#f4e3a4]'
                    : 'border-[#4a5e44] bg-[#1a2419] text-[#cdd7c6] hover:border-[#7a926a] hover:text-white'
                }`}
              >
                Roof Cutaway: {roofCutaway ? 'On' : 'Off'}
              </button>

              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    showPerformanceMonitor: !settings.showPerformanceMonitor,
                  })
                }
                aria-pressed={settings.showPerformanceMonitor}
                className={`min-h-[40px] rounded-md border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  settings.showPerformanceMonitor
                    ? 'border-[#d2b35a] bg-gradient-to-r from-[#3a4d2c] to-[#2a3820] text-[#f4e3a4]'
                    : 'border-[#4a5e44] bg-[#1a2419] text-[#cdd7c6] hover:border-[#7a926a] hover:text-white'
                }`}
              >
                Perf Stats: {settings.showPerformanceMonitor ? 'On' : 'Off'}
              </button>

              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    showTouchControls: !settings.showTouchControls,
                  })
                }
                aria-pressed={settings.showTouchControls}
                className={`min-h-[40px] rounded-md border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  settings.showTouchControls
                    ? 'border-[#d2b35a] bg-gradient-to-r from-[#3a4d2c] to-[#2a3820] text-[#f4e3a4]'
                    : 'border-[#4a5e44] bg-[#1a2419] text-[#cdd7c6] hover:border-[#7a926a] hover:text-white'
                }`}
              >
                Touch Pad: {settings.showTouchControls ? 'On' : 'Off'}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={onOpenHudEditor}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-md border border-[#67915c]/85 bg-gradient-to-r from-[#283c24] to-[#1d2b1a] px-3 py-2 text-xs font-semibold text-[#e1efd9] transition-colors hover:border-[#9fd18b] hover:from-[#324a2d] hover:to-[#243620] hover:text-white"
              >
                <LayoutGrid className="h-3.5 w-3.5 text-[#a7db93]" />
                <span>Custom HUD Layout Editor</span>
              </button>

              <button
                type="button"
                onClick={onOpenInsignia}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-md border border-[#a88f4c]/85 bg-gradient-to-r from-[#342e1b] to-[#252114] px-3 py-2 text-xs font-semibold text-[#f1e5c2] transition-colors hover:border-[#d2b35a] hover:from-[#423a22] hover:to-[#2f2a1a] hover:text-white"
              >
                <Shield className="h-3.5 w-3.5 text-[#e6ca7a]" />
                <span>Unit Insignia</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
