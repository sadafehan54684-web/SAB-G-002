import React, { useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Gamepad2,
  Layers,
  LayoutGrid,
  Maximize2,
  Minimize2,
  RotateCcw,
  Shield,
  SlidersHorizontal,
} from 'lucide-react';
import {
  GRAPHICS_PRESETS,
  GRAPHICS_PRESET_ORDER,
} from '../config/graphicsPresets';
import { GraphicsPreset, PerformanceSnapshot, UserSettings } from '../engine/types';

interface ControlDockProps {
  settings: UserSettings;
  recommendedPreset: GraphicsPreset;
  perfSnapshot: PerformanceSnapshot | null;
  roofCutaway: boolean;
  isFullscreen: boolean;
  fullscreenSupported: boolean;
  onSelectPreset: (preset: GraphicsPreset) => void;
  onToggleRoofCutaway: () => void;
  onToggleFullscreen: () => void;
  onOpenSettings: () => void;
  onOpenHudEditor: () => void;
  onOpenInsignia: () => void;
  onTogglePerformance: () => void;
  onToggleTouchControls: () => void;
  onResetPlayer: () => void;
}

/**
 * Collapsible bottom dock keeping the 3D viewport center unobstructed.
 */
export const ControlDock: React.FC<ControlDockProps> = ({
  settings,
  recommendedPreset,
  perfSnapshot,
  roofCutaway,
  isFullscreen,
  fullscreenSupported,
  onSelectPreset,
  onToggleRoofCutaway,
  onToggleFullscreen,
  onOpenSettings,
  onOpenHudEditor,
  onOpenInsignia,
  onTogglePerformance,
  onToggleTouchControls,
  onResetPlayer,
}) => {
  const [collapsed, setCollapsed] = useState(false);

  const activeConfig = GRAPHICS_PRESETS[settings.graphicsPreset];

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3 z-20 flex flex-col items-center px-3">
      <button
        type="button"
        onClick={() => setCollapsed((prev) => !prev)}
        className="pointer-events-auto mb-1.5 inline-flex min-h-[32px] items-center gap-1.5 rounded-t-lg border border-slate-700/80 bg-[#11161d]/95 px-3 py-1 text-xs font-medium text-slate-300 transition-colors hover:text-white whitespace-nowrap shrink-0"
      >
        {collapsed ? (
          <>
            <ChevronUp className="h-3.5 w-3.5" />
            <span>Show Controls</span>
          </>
        ) : (
          <>
            <ChevronDown className="h-3.5 w-3.5" />
            <span>Hide Controls</span>
          </>
        )}
      </button>

      {!collapsed && (
        <div className="pointer-events-auto w-full max-w-[920px] rounded-xl border border-slate-700/80 bg-[#11161d]/95 px-3 py-2.5 shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Graphics Quality Preset Selector */}
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-400 whitespace-nowrap shrink-0">
                Graphics
              </span>
              <div
                role="radiogroup"
                aria-label="Graphics preset"
                className="flex items-center gap-1 rounded-lg bg-[#0b0f14] p-1"
              >
                {GRAPHICS_PRESET_ORDER.map((presetId) => {
                  const isActive = settings.graphicsPreset === presetId;
                  return (
                    <button
                      key={presetId}
                      type="button"
                      role="radio"
                      aria-checked={isActive}
                      onClick={() => onSelectPreset(presetId)}
                      className={`min-h-[38px] rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        isActive
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      {GRAPHICS_PRESETS[presetId].label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Utility Controls */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleRoofCutaway}
                aria-pressed={roofCutaway}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  roofCutaway
                    ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                    : 'border-slate-700 bg-slate-800/70 text-slate-300 hover:text-white'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Cutaway</span>
              </button>

              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 hover:text-white whitespace-nowrap shrink-0"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Settings</span>
              </button>

              <button
                type="button"
                onClick={onTogglePerformance}
                aria-pressed={settings.showPerformanceMonitor}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  settings.showPerformanceMonitor
                    ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                    : 'border-slate-700 bg-slate-800/70 text-slate-300 hover:text-white'
                }`}
              >
                <Activity className="h-3.5 w-3.5" />
                <span>Stats</span>
              </button>

              <button
                type="button"
                onClick={onToggleTouchControls}
                aria-pressed={settings.showTouchControls}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  settings.showTouchControls
                    ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                    : 'border-slate-700 bg-slate-800/70 text-slate-300 hover:text-white'
                }`}
              >
                <Gamepad2 className="h-3.5 w-3.5" />
                <span>Touch Pad</span>
              </button>

              <button
                type="button"
                onClick={onOpenHudEditor}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/70 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 hover:text-white whitespace-nowrap shrink-0"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>HUD</span>
              </button>

              <button
                type="button"
                onClick={onOpenInsignia}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-700/60 bg-emerald-950/50 px-2.5 py-1.5 text-xs font-medium text-emerald-200 transition-colors hover:bg-emerald-900/60 hover:text-white whitespace-nowrap shrink-0"
              >
                <Shield className="h-3.5 w-3.5" />
                <span>Insignia</span>
              </button>

              <button
                type="button"
                onClick={onResetPlayer}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/70 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-700 hover:text-white whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset</span>
              </button>

              {fullscreenSupported && (
                <button
                  type="button"
                  onClick={onToggleFullscreen}
                  aria-pressed={isFullscreen}
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isFullscreen
                      ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                      : 'border-slate-700 bg-slate-800/70 text-slate-300 hover:bg-slate-700 hover:text-white'
                  }`}
                >
                  {isFullscreen ? (
                    <>
                      <Minimize2 className="h-3.5 w-3.5" />
                      <span>Exit Full</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 className="h-3.5 w-3.5" />
                      <span>Fullscreen</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <span className="truncate">
              {activeConfig.summary} · WASD Move · F/RMB+LMB Fire · RMB/V Aim · R Reload · B Mode
            </span>
            <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
              Rec: {GRAPHICS_PRESETS[recommendedPreset].label}
              {perfSnapshot ? ` · ${perfSnapshot.fps} FPS` : ''}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
