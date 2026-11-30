import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDownUp,
  ArrowUp,
  Check,
  ChevronsUp,
  Crosshair,
  HeartPulse,
  MoveDown,
  RotateCcw,
  RotateCw,
  Target,
  X,
} from 'lucide-react';
import {
  clampControlOpacity,
  clampControlScale,
  clampNormalizedPosition,
  cloneHudLayout,
  DEFAULT_HUD_LAYOUT,
  enforceFireSeparation,
  HUD_CONTROL_META,
  HUD_CONTROL_ORDER,
  readSafeAreaInsets,
  SafeAreaInsets,
} from '../config/defaultHudLayout';
import { CustomHudLayout, HudControlConfig, HudControlId } from '../engine/types';

interface CustomHudEditorProps {
  open: boolean;
  initialLayout: CustomHudLayout;
  onSave: (layout: CustomHudLayout) => void;
  onCancel: () => void;
}

function renderControlIcon(id: HudControlId): React.ReactNode {
  switch (id) {
    case 'leftFire':
      return (
        <>
          <Target className="h-4 w-4" />
          <span>L-FIRE</span>
        </>
      );
    case 'rightFire':
      return (
        <>
          <Target className="h-5 w-5" />
          <span>R-FIRE</span>
        </>
      );
    case 'aim':
      return (
        <>
          <Crosshair className="h-4 w-4" />
          <span>Aim</span>
        </>
      );
    case 'reload':
      return (
        <>
          <RotateCw className="h-4 w-4" />
          <span>Reload</span>
        </>
      );
    case 'sprint':
      return (
        <>
          <ChevronsUp className="h-4 w-4" />
          <span>Sprint</span>
        </>
      );
    case 'crouch':
      return (
        <>
          <MoveDown className="h-4 w-4" />
          <span>Crouch</span>
        </>
      );
    case 'jump':
      return (
        <>
          <ArrowUp className="h-4 w-4" />
          <span>Jump</span>
        </>
      );
    case 'heal':
      return (
        <>
          <HeartPulse className="h-4 w-4 text-emerald-300" />
          <span>Heal</span>
        </>
      );
    case 'joystick':
      return (
        <div className="flex h-12 w-12 items-center justify-center rounded-full border border-amber-400/80 bg-amber-500/35 text-[10px] font-semibold text-amber-100">
          STICK
        </div>
      );
  }
}

/**
 * Full-screen Custom HUD Editor allowing players to drag, resize, adjust opacity,
 * reset, cancel, or save all 8 tactical touch controls.
 *
 * Drag updates mutate DOM node styles directly via refs so dragging performs smoothly
 * on 2GB RAM Android devices with zero continuous React re-renders.
 */
export const CustomHudEditor: React.FC<CustomHudEditorProps> = ({
  open,
  initialLayout,
  onSave,
  onCancel,
}) => {
  const draftRef = useRef<CustomHudLayout>(cloneHudLayout(initialLayout));
  const controlElRefs = useRef<Partial<Record<HudControlId, HTMLDivElement | null>>>({});
  const dragStateRef = useRef<{
    id: HudControlId;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startNormX: number;
    startNormY: number;
  } | null>(null);

  const [selectedId, setSelectedId] = useState<HudControlId>('rightFire');
  const [selectedCfg, setSelectedCfg] = useState<HudControlConfig>(
    () => initialLayout.rightFire
  );
  const [panelAtBottom, setPanelAtBottom] = useState(false);
  const [viewport, setViewport] = useState<{
    w: number;
    h: number;
    insets: SafeAreaInsets;
  }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
    insets: readSafeAreaInsets(),
  }));

  useEffect(() => {
    if (!open) return;
    const insets = readSafeAreaInsets();
    setViewport({ w: window.innerWidth, h: window.innerHeight, insets });
    draftRef.current = cloneHudLayout(initialLayout);
    setSelectedCfg({ ...draftRef.current[selectedId] });
    for (let i = 0; i < HUD_CONTROL_ORDER.length; i++) {
      applyControlStyleToDom(HUD_CONTROL_ORDER[i], window.innerWidth, window.innerHeight, insets);
    }
  }, [open, initialLayout]);

  useEffect(() => {
    if (!open) return;
    let timerId = 0;
    const handleResize = (): void => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const insets = readSafeAreaInsets();
      setViewport({ w, h, insets });
      for (let i = 0; i < HUD_CONTROL_ORDER.length; i++) {
        const id = HUD_CONTROL_ORDER[i];
        const cfg = draftRef.current[id];
        const clamped = clampNormalizedPosition(id, cfg.x, cfg.y, cfg.scale, w, h, insets);
        cfg.x = clamped.x;
        cfg.y = clamped.y;
        applyControlStyleToDom(id, w, h, insets);
      }
      setSelectedCfg({ ...draftRef.current[selectedId] });
    };
    const scheduleResize = (): void => {
      handleResize();
      if (timerId) window.clearTimeout(timerId);
      timerId = window.setTimeout(handleResize, 120);
    };
    window.addEventListener('resize', scheduleResize);
    window.addEventListener('orientationchange', scheduleResize);
    document.addEventListener('fullscreenchange', scheduleResize);
    document.addEventListener('webkitfullscreenchange', scheduleResize);
    return () => {
      if (timerId) window.clearTimeout(timerId);
      window.removeEventListener('resize', scheduleResize);
      window.removeEventListener('orientationchange', scheduleResize);
      document.removeEventListener('fullscreenchange', scheduleResize);
      document.removeEventListener('webkitfullscreenchange', scheduleResize);
    };
  }, [open, selectedId]);

  if (!open) {
    return null;
  }

  function applyControlStyleToDom(
    id: HudControlId,
    vw: number,
    vh: number,
    insets: SafeAreaInsets = viewport.insets
  ): void {
    const el = controlElRefs.current[id];
    if (!el) return;
    const cfg = draftRef.current[id];
    const clamped = clampNormalizedPosition(id, cfg.x, cfg.y, cfg.scale, vw, vh, insets);
    el.style.left = `${clamped.x * 100}%`;
    el.style.top = `${clamped.y * 100}%`;
    el.style.opacity = String(cfg.opacity);
    el.style.transform = `translate(-50%, -50%) scale(${cfg.scale})`;
  }

  const handleSelectControl = (id: HudControlId): void => {
    setSelectedId(id);
    setSelectedCfg({ ...draftRef.current[id] });
  };

  const handleControlPointerDown = (
    id: HudControlId,
    e: React.PointerEvent<HTMLDivElement>
  ): void => {
    e.stopPropagation();
    if (dragStateRef.current !== null) return;

    if (selectedId !== id) {
      setSelectedId(id);
      setSelectedCfg({ ...draftRef.current[id] });
    }

    const cfg = draftRef.current[id];
    dragStateRef.current = {
      id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startNormX: cfg.x,
      startNormY: cfg.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleControlPointerMove = (
    id: HudControlId,
    e: React.PointerEvent<HTMLDivElement>
  ): void => {
    const drag = dragStateRef.current;
    if (!drag || drag.id !== id || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();

    const vw = Math.max(320, window.innerWidth);
    const vh = Math.max(240, window.innerHeight);
    const insets = readSafeAreaInsets();
    const dxNorm = (e.clientX - drag.startClientX) / vw;
    const dyNorm = (e.clientY - drag.startClientY) / vh;

    const cfg = draftRef.current[id];
    const clamped = clampNormalizedPosition(
      id,
      drag.startNormX + dxNorm,
      drag.startNormY + dyNorm,
      cfg.scale,
      vw,
      vh,
      insets
    );
    const separated = enforceFireSeparation(
      id,
      clamped.x,
      clamped.y,
      draftRef.current,
      vw,
      vh,
      insets
    );

    cfg.x = separated.x;
    cfg.y = separated.y;
    applyControlStyleToDom(id, vw, vh, insets);
  };

  const handleControlPointerUp = (
    id: HudControlId,
    e: React.PointerEvent<HTMLDivElement>
  ): void => {
    const drag = dragStateRef.current;
    if (!drag || drag.id !== id || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragStateRef.current = null;
    setSelectedCfg({ ...draftRef.current[id] });
  };

  const handleScaleChange = (nextScaleRaw: number): void => {
    const vw = Math.max(320, window.innerWidth);
    const vh = Math.max(240, window.innerHeight);
    const insets = readSafeAreaInsets();
    const cfg = draftRef.current[selectedId];
    cfg.scale = clampControlScale(selectedId, nextScaleRaw);
    const clamped = clampNormalizedPosition(selectedId, cfg.x, cfg.y, cfg.scale, vw, vh, insets);
    const separated = enforceFireSeparation(
      selectedId,
      clamped.x,
      clamped.y,
      draftRef.current,
      vw,
      vh,
      insets
    );
    cfg.x = separated.x;
    cfg.y = separated.y;
    applyControlStyleToDom(selectedId, vw, vh, insets);
    setSelectedCfg({ ...cfg });
  };

  const handleOpacityChange = (nextOpacityRaw: number): void => {
    const cfg = draftRef.current[selectedId];
    cfg.opacity = clampControlOpacity(nextOpacityRaw);
    applyControlStyleToDom(selectedId, window.innerWidth, window.innerHeight, readSafeAreaInsets());
    setSelectedCfg({ ...cfg });
  };

  const handleResetDefaults = (): void => {
    const vw = Math.max(320, window.innerWidth);
    const vh = Math.max(240, window.innerHeight);
    const insets = readSafeAreaInsets();
    draftRef.current = cloneHudLayout(DEFAULT_HUD_LAYOUT);
    for (let i = 0; i < HUD_CONTROL_ORDER.length; i++) {
      applyControlStyleToDom(HUD_CONTROL_ORDER[i], vw, vh, insets);
    }
    setSelectedCfg({ ...draftRef.current[selectedId] });
  };

  const handleSaveLayout = (): void => {
    onSave(cloneHudLayout(draftRef.current));
  };

  const selectedMeta = HUD_CONTROL_META[selectedId];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Custom HUD Layout Editor"
      className="fixed inset-0 z-40 overflow-hidden bg-[#0b1016]/75 select-none"
    >
      {/* Safe Area Guide Frame */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-[max(2.75rem,calc(env(safe-area-inset-top)+2.75rem))] right-[max(0.5rem,env(safe-area-inset-right))] bottom-[max(0.625rem,env(safe-area-inset-bottom))] left-[max(0.5rem,env(safe-area-inset-left))] rounded-lg border border-dashed border-slate-500/40"
      />

      {/* Draggable HUD Controls Canvas */}
      {HUD_CONTROL_ORDER.map((id) => {
        const meta = HUD_CONTROL_META[id];
        const cfg = draftRef.current[id];
        const clamped = clampNormalizedPosition(
          id,
          cfg.x,
          cfg.y,
          cfg.scale,
          viewport.w,
          viewport.h,
          viewport.insets
        );
        const isSelected = selectedId === id;
        const isFire = id === 'leftFire' || id === 'rightFire';

        return (
          <div
            key={id}
            ref={(el) => {
              controlElRefs.current[id] = el;
            }}
            role="button"
            tabIndex={0}
            aria-label={`Edit ${meta.label}`}
            onPointerDown={(e) => handleControlPointerDown(id, e)}
            onPointerMove={(e) => handleControlPointerMove(id, e)}
            onPointerUp={(e) => handleControlPointerUp(id, e)}
            onPointerCancel={(e) => handleControlPointerUp(id, e)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') handleSelectControl(id);
            }}
            style={{
              left: `${clamped.x * 100}%`,
              top: `${clamped.y * 100}%`,
              width: `${meta.baseSizePx}px`,
              height: `${meta.baseSizePx}px`,
              opacity: cfg.opacity,
              transform: `translate(-50%, -50%) scale(${cfg.scale})`,
            }}
            className={`absolute flex cursor-grab touch-none flex-col items-center justify-center rounded-full border-2 text-[10px] font-semibold active:cursor-grabbing ${
              isSelected
                ? 'z-20 border-emerald-400 bg-emerald-500/25 text-white ring-2 ring-emerald-400/50'
                : isFire
                  ? 'z-10 border-amber-500/80 bg-[#181f28]/90 text-amber-300'
                  : 'z-10 border-slate-500/75 bg-[#10151c]/85 text-slate-200'
            }`}
          >
            {renderControlIcon(id)}
          </div>
        );
      })}

      {/* Floating Inspector Toolbar (Flippable Top/Bottom inside safe area) */}
      <div
        className={`pointer-events-auto absolute left-1/2 z-30 max-h-[48dvh] w-[min(94vw,calc(100vw-env(safe-area-inset-left)-env(safe-area-inset-right)-1rem))] max-w-xl -translate-x-1/2 overflow-y-auto rounded-xl border border-slate-700/90 bg-[#121820]/95 px-3 py-2 text-slate-100 shadow-2xl sm:px-3.5 sm:py-2.5 ${
          panelAtBottom
            ? 'bottom-[max(0.5rem,env(safe-area-inset-bottom))]'
            : 'top-[max(0.5rem,env(safe-area-inset-top))]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xs font-semibold tracking-wide text-white sm:text-sm">
              Custom HUD Editor ·{' '}
              <span className="text-emerald-400">{selectedMeta.label}</span>
            </h2>
            <p className="text-[11px] text-slate-400">
              Drag any button to reposition · Coordinates normalize automatically
            </p>
          </div>

          <button
            type="button"
            onClick={() => setPanelAtBottom((prev) => !prev)}
            className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:text-white whitespace-nowrap"
          >
            <ArrowDownUp className="h-3.5 w-3.5" />
            <span>{panelAtBottom ? 'Move Top' : 'Move Bottom'}</span>
          </button>
        </div>

        {/* Sliders for Selected Control */}
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-2.5">
          <label className="flex items-center justify-between gap-2 text-xs text-slate-300">
            <span className="w-24 shrink-0 whitespace-nowrap font-mono tabular-nums">
              Size {Math.round(selectedCfg.scale * 100)}%
            </span>
            <input
              type="range"
              aria-label="Button size"
              min={selectedMeta.minScale}
              max={selectedMeta.maxScale}
              step={0.05}
              value={selectedCfg.scale}
              onChange={(e) => handleScaleChange(Number(e.target.value))}
              className="h-2 min-w-0 flex-1 cursor-pointer accent-emerald-400"
            />
          </label>

          <label className="flex items-center justify-between gap-2 text-xs text-slate-300">
            <span className="w-24 shrink-0 whitespace-nowrap font-mono tabular-nums">
              Opacity {Math.round(selectedCfg.opacity * 100)}%
            </span>
            <input
              type="range"
              aria-label="Button opacity"
              min={0.25}
              max={1.0}
              step={0.05}
              value={selectedCfg.opacity}
              onChange={(e) => handleOpacityChange(Number(e.target.value))}
              className="h-2 min-w-0 flex-1 cursor-pointer accent-emerald-400"
            />
          </label>
        </div>

        {/* Action Buttons: Reset / Cancel / Save */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Default</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-700 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
              <span>Cancel</span>
            </button>

            <button
              type="button"
              onClick={handleSaveLayout}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Save Layout</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
