import React from 'react';
import { GraphicsPreset, PerformanceSnapshot } from '../engine/types';

interface PerformanceOverlayProps {
  visible: boolean;
  snapshot: PerformanceSnapshot | null;
  activePreset: GraphicsPreset;
}

export const PerformanceOverlay: React.FC<PerformanceOverlayProps> = ({
  visible,
  snapshot,
  activePreset,
}) => {
  if (!visible || !snapshot) {
    return null;
  }

  const fpsColor =
    snapshot.avgFps >= 50
      ? 'text-emerald-400'
      : snapshot.avgFps >= 28
        ? 'text-amber-400'
        : 'text-red-400';

  return (
    <aside
      aria-label="Performance telemetry"
      className="pointer-events-none absolute top-[max(3.25rem,calc(env(safe-area-inset-top)+2.75rem))] right-[max(0.5rem,env(safe-area-inset-right))] z-20 w-52 rounded-lg border border-slate-700/80 bg-[#10151c]/90 px-2.5 py-2 text-xs text-slate-200 sm:w-60 sm:px-3 sm:py-2.5"
    >
      <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
        <span className="font-medium text-slate-300">Performance</span>
        <span className="font-mono text-[11px] text-amber-400">
          {activePreset}
        </span>
      </div>

      <dl className="mt-2 space-y-1 font-mono text-[11px] tabular-nums">
        <div className="flex justify-between">
          <dt className="text-slate-400">FPS / Avg / Min</dt>
          <dd className={fpsColor}>
            {snapshot.fps} / {snapshot.avgFps} / {snapshot.minFps}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-slate-400">Frame Time</dt>
          <dd className="text-slate-100">{snapshot.frameTimeMs} ms</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-slate-400">Res Scale</dt>
          <dd className="text-slate-100">
            {snapshot.resolutionScale.toFixed(2)}x ({snapshot.effectivePixelRatio}x DPR)
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-slate-400">Framebuffer</dt>
          <dd className="text-slate-100">
            {snapshot.renderWidth}x{snapshot.renderHeight}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-slate-400">Draw Calls</dt>
          <dd className="text-slate-100">{snapshot.drawCalls}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-slate-400">Triangles</dt>
          <dd className="text-slate-100">{snapshot.triangles.toLocaleString()}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-slate-400">Geo / Tex</dt>
          <dd className="text-slate-100">
            {snapshot.geometries} / {snapshot.textures}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-slate-400">Shad / Env / AA</dt>
          <dd className="text-slate-100">
            {snapshot.shadowsActive ? 'On' : 'Off'} /{' '}
            {snapshot.environmentActive ? 'On' : 'Off'} /{' '}
            {snapshot.contextAntialias ? 'On' : 'Off'}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-slate-400">JS Heap</dt>
          <dd className="text-slate-100">
            {snapshot.memorySupported && snapshot.memoryUsedMB !== null
              ? `${snapshot.memoryUsedMB} / ${snapshot.memoryLimitMB ?? '?'} MB`
              : 'Unsupported'}
          </dd>
        </div>
      </dl>
    </aside>
  );
};
