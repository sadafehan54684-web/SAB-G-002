import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  ChevronsUp,
  Crosshair,
  HeartPulse,
  MoveDown,
  RotateCw,
  Target,
} from 'lucide-react';
import {
  clampNormalizedPosition,
  HUD_CONTROL_META,
  readSafeAreaInsets,
  SafeAreaInsets,
} from '../config/defaultHudLayout';
import { InputManager } from '../engine/InputManager';
import { CustomHudLayout, HudControlId } from '../engine/types';

interface TouchControlsOverlayProps {
  visible: boolean;
  inputManager: InputManager | null;
  layout: CustomHudLayout;
}

const BASE_STICK_RADIUS = 38;

/**
 * Dual-zone multi-touch mobile controls driven by normalized CustomHudLayout:
 * - Left & Right Fire buttons operate independently with duplicate-shot protection.
 * - Left virtual thumbstick scales cleanly and writes directly to InputManager (zero drag re-renders).
 * - Positions clamp dynamically to safe viewport bounds on resize or orientation change.
 */
export const TouchControlsOverlay: React.FC<TouchControlsOverlayProps> = ({
  visible,
  inputManager,
  layout,
}) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const stickPointerIdRef = useRef<number | null>(null);
  const leftFirePointerIdRef = useRef<number | null>(null);
  const rightFirePointerIdRef = useRef<number | null>(null);
  const leftFireLastPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const rightFireLastPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const [isCrouching, setIsCrouching] = useState(false);
  const [isSprinting, setIsSprinting] = useState(false);
  const [isAiming, setIsAiming] = useState(false);
  const [isLeftFiring, setIsLeftFiring] = useState(false);
  const [isRightFiring, setIsRightFiring] = useState(false);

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
    let timerId = 0;
    const updateSize = (): void => {
      setViewport({
        w: window.innerWidth,
        h: window.innerHeight,
        insets: readSafeAreaInsets(),
      });
    };
    const scheduleUpdate = (): void => {
      updateSize();
      if (timerId) window.clearTimeout(timerId);
      timerId = window.setTimeout(updateSize, 120);
    };
    window.addEventListener('resize', scheduleUpdate);
    window.addEventListener('orientationchange', scheduleUpdate);
    document.addEventListener('fullscreenchange', scheduleUpdate);
    document.addEventListener('webkitfullscreenchange', scheduleUpdate);
    return () => {
      if (timerId) window.clearTimeout(timerId);
      window.removeEventListener('resize', scheduleUpdate);
      window.removeEventListener('orientationchange', scheduleUpdate);
      document.removeEventListener('fullscreenchange', scheduleUpdate);
      document.removeEventListener('webkitfullscreenchange', scheduleUpdate);
    };
  }, []);

  useEffect(() => {
    if (!inputManager) return;
    return inputManager.subscribeActionStates(setIsCrouching, setIsSprinting, setIsAiming);
  }, [inputManager]);

  useEffect(() => {
    const clearTouchInputs = (): void => {
      stickPointerIdRef.current = null;
      leftFirePointerIdRef.current = null;
      rightFirePointerIdRef.current = null;
      setIsLeftFiring(false);
      setIsRightFiring(false);
      if (knobRef.current) {
        knobRef.current.style.transform = 'translate3d(0px, 0px, 0)';
      }
      inputManager?.setVirtualStick(0, 0);
      inputManager?.setTouchFire(false, 'left');
      inputManager?.setTouchFire(false, 'right');
    };

    if (!visible) {
      clearTouchInputs();
    }
    return () => {
      clearTouchInputs();
    };
  }, [visible, inputManager]);

  if (!visible) {
    return null;
  }

  const getControlStyle = (id: HudControlId): React.CSSProperties => {
    const cfg = layout[id];
    const clamped = clampNormalizedPosition(
      id,
      cfg.x,
      cfg.y,
      cfg.scale,
      viewport.w,
      viewport.h,
      viewport.insets
    );
    const sizePx = HUD_CONTROL_META[id].baseSizePx;
    return {
      left: `${clamped.x * 100}%`,
      top: `${clamped.y * 100}%`,
      width: `${sizePx}px`,
      height: `${sizePx}px`,
      opacity: cfg.opacity,
      transform: `translate(-50%, -50%) scale(${cfg.scale})`,
    };
  };

  const updateStickFromEvent = (clientX: number, clientY: number): void => {
    const pad = padRef.current;
    const knob = knobRef.current;
    if (!pad || !knob || !inputManager) return;

    const rect = pad.getBoundingClientRect();
    const scale = layout.joystick.scale || 1;
    const maxRadiusScreen = BASE_STICK_RADIUS * scale;
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    let dx = clientX - centerX;
    let dy = clientY - centerY;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist > maxRadiusScreen) {
      const clampScale = maxRadiusScreen / dist;
      dx *= clampScale;
      dy *= clampScale;
    }

    knob.style.transform = `translate3d(${dx / scale}px, ${dy / scale}px, 0)`;
    inputManager.setVirtualStick(dx / maxRadiusScreen, -dy / maxRadiusScreen);
  };

  const resetStick = (): void => {
    stickPointerIdRef.current = null;
    if (knobRef.current) {
      knobRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }
    inputManager?.setVirtualStick(0, 0);
  };

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    e.stopPropagation();
    if (stickPointerIdRef.current !== null) return;
    stickPointerIdRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateStickFromEvent(e.clientX, e.clientY);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (stickPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateStickFromEvent(e.clientX, e.clientY);
  };

  const handleStickUp = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (stickPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    resetStick();
  };

  const handleFireDown = (
    side: 'left' | 'right',
    e: React.PointerEvent<HTMLButtonElement>
  ): void => {
    e.stopPropagation();
    const ref = side === 'left' ? leftFirePointerIdRef : rightFirePointerIdRef;
    if (ref.current !== null) return;
    ref.current = e.pointerId;
    const posRef = side === 'left' ? leftFireLastPosRef : rightFireLastPosRef;
    posRef.current.x = e.clientX;
    posRef.current.y = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (side === 'left') setIsLeftFiring(true);
    else setIsRightFiring(true);
    inputManager?.setTouchFire(true, side);
  };

  const handleFireMove = (
    side: 'left' | 'right',
    e: React.PointerEvent<HTMLButtonElement>
  ): void => {
    e.stopPropagation();
    const ref = side === 'left' ? leftFirePointerIdRef : rightFirePointerIdRef;
    if (ref.current !== e.pointerId) return;
    const posRef = side === 'left' ? leftFireLastPosRef : rightFireLastPosRef;
    const dx = e.clientX - posRef.current.x;
    const dy = e.clientY - posRef.current.y;
    posRef.current.x = e.clientX;
    posRef.current.y = e.clientY;
    if (dx !== 0 || dy !== 0) {
      inputManager?.addLookDelta(dx, dy);
    }
  };

  const handleFireUp = (
    side: 'left' | 'right',
    e: React.PointerEvent<HTMLButtonElement>
  ): void => {
    const ref = side === 'left' ? leftFirePointerIdRef : rightFirePointerIdRef;
    if (ref.current !== e.pointerId) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    ref.current = null;
    if (side === 'left') setIsLeftFiring(false);
    else setIsRightFiring(false);
    inputManager?.setTouchFire(false, side);
  };

  const stopPointerPropagation = (e: React.PointerEvent): void => {
    e.stopPropagation();
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden">
      {/* Movement Joystick */}
      <div
        ref={padRef}
        role="application"
        aria-label="Movement joystick"
        style={getControlStyle('joystick')}
        onPointerDown={handleStickDown}
        onPointerMove={handleStickMove}
        onPointerUp={handleStickUp}
        onPointerCancel={handleStickUp}
        onLostPointerCapture={handleStickUp}
        className="pointer-events-auto absolute flex touch-none items-center justify-center rounded-full border border-slate-500/60 bg-[#10151c]/75"
      >
        <div
          ref={knobRef}
          className="h-12 w-12 rounded-full border border-amber-400/80 bg-amber-500/35 will-change-transform"
        />
      </div>

      {/* Left Fire Button (Drag while firing to aim smoothly) */}
      <button
        type="button"
        aria-label="Left Fire"
        aria-pressed={isLeftFiring}
        style={getControlStyle('leftFire')}
        onPointerDown={(e) => handleFireDown('left', e)}
        onPointerMove={(e) => handleFireMove('left', e)}
        onPointerUp={(e) => handleFireUp('left', e)}
        onPointerCancel={(e) => handleFireUp('left', e)}
        onLostPointerCapture={(e) => handleFireUp('left', e)}
        className={`pointer-events-auto absolute flex touch-none flex-col items-center justify-center rounded-full border-2 text-[10px] font-bold tracking-wide transition-colors ${
          isLeftFiring
            ? 'border-amber-300 bg-amber-500/55 text-white'
            : 'border-amber-500/80 bg-[#181f28]/90 text-amber-300 active:bg-amber-500/40'
        }`}
      >
        <Target className="h-4 w-4" />
        <span>FIRE</span>
      </button>

      {/* Right Fire Button (Drag while firing to aim smoothly) */}
      <button
        type="button"
        aria-label="Right Fire"
        aria-pressed={isRightFiring}
        style={getControlStyle('rightFire')}
        onPointerDown={(e) => handleFireDown('right', e)}
        onPointerMove={(e) => handleFireMove('right', e)}
        onPointerUp={(e) => handleFireUp('right', e)}
        onPointerCancel={(e) => handleFireUp('right', e)}
        onLostPointerCapture={(e) => handleFireUp('right', e)}
        className={`pointer-events-auto absolute flex touch-none flex-col items-center justify-center rounded-full border-2 text-[11px] font-bold tracking-wide transition-colors ${
          isRightFiring
            ? 'border-amber-300 bg-amber-500/55 text-white'
            : 'border-amber-500/80 bg-[#181f28]/90 text-amber-300 active:bg-amber-500/40'
        }`}
      >
        <Target className="h-5 w-5" />
        <span>FIRE</span>
      </button>

      {/* Aim / ADS Button */}
      <button
        type="button"
        aria-label="Aim"
        aria-pressed={isAiming}
        style={getControlStyle('aim')}
        onPointerDown={(e) => {
          e.stopPropagation();
          inputManager?.toggleAim();
        }}
        onPointerMove={stopPointerPropagation}
        onPointerUp={stopPointerPropagation}
        onPointerCancel={stopPointerPropagation}
        className={`pointer-events-auto absolute flex touch-none flex-col items-center justify-center rounded-full border text-[10px] font-semibold transition-colors ${
          isAiming
            ? 'border-amber-400 bg-amber-500/35 text-amber-200'
            : 'border-slate-500/65 bg-[#10151c]/85 text-slate-200 active:bg-slate-700'
        }`}
      >
        <Crosshair className="h-4 w-4" />
        <span>Aim</span>
      </button>

      {/* Reload Button */}
      <button
        type="button"
        aria-label="Reload"
        style={getControlStyle('reload')}
        onPointerDown={(e) => {
          e.stopPropagation();
          inputManager?.triggerReload();
        }}
        onPointerMove={stopPointerPropagation}
        onPointerUp={stopPointerPropagation}
        onPointerCancel={stopPointerPropagation}
        className="pointer-events-auto absolute flex touch-none flex-col items-center justify-center rounded-full border border-slate-500/65 bg-[#10151c]/85 text-[10px] font-semibold text-slate-200 transition-colors active:border-amber-400 active:bg-amber-500/30"
      >
        <RotateCw className="h-4 w-4" />
        <span>Reload</span>
      </button>

      {/* Sprint Button */}
      <button
        type="button"
        aria-label="Sprint"
        aria-pressed={isSprinting}
        style={getControlStyle('sprint')}
        onPointerDown={(e) => {
          e.stopPropagation();
          inputManager?.toggleTouchSprint();
        }}
        onPointerMove={stopPointerPropagation}
        onPointerUp={stopPointerPropagation}
        onPointerCancel={stopPointerPropagation}
        className={`pointer-events-auto absolute flex touch-none flex-col items-center justify-center rounded-full border text-[10px] font-semibold transition-colors ${
          isSprinting
            ? 'border-amber-400 bg-amber-500/30 text-amber-200'
            : 'border-slate-500/60 bg-[#10151c]/80 text-slate-200 active:bg-slate-700'
        }`}
      >
        <ChevronsUp className="h-4 w-4" />
        <span>Sprint</span>
      </button>

      {/* Crouch Button */}
      <button
        type="button"
        aria-label="Crouch"
        aria-pressed={isCrouching}
        style={getControlStyle('crouch')}
        onPointerDown={(e) => {
          e.stopPropagation();
          inputManager?.toggleCrouch();
        }}
        onPointerMove={stopPointerPropagation}
        onPointerUp={stopPointerPropagation}
        onPointerCancel={stopPointerPropagation}
        className={`pointer-events-auto absolute flex touch-none flex-col items-center justify-center rounded-full border text-[10px] font-semibold transition-colors ${
          isCrouching
            ? 'border-amber-400 bg-amber-500/30 text-amber-200'
            : 'border-slate-500/60 bg-[#10151c]/80 text-slate-200 active:bg-slate-700'
        }`}
      >
        <MoveDown className="h-4 w-4" />
        <span>Crouch</span>
      </button>

      {/* Jump Button */}
      <button
        type="button"
        aria-label="Jump"
        style={getControlStyle('jump')}
        onPointerDown={(e) => {
          e.stopPropagation();
          inputManager?.triggerJump();
        }}
        onPointerMove={stopPointerPropagation}
        onPointerUp={stopPointerPropagation}
        onPointerCancel={stopPointerPropagation}
        className="pointer-events-auto absolute flex touch-none flex-col items-center justify-center rounded-full border border-slate-500/70 bg-[#10151c]/85 text-[10px] font-semibold text-slate-100 transition-colors active:border-amber-400 active:bg-amber-500/30"
      >
        <ArrowUp className="h-4 w-4" />
        <span>Jump</span>
      </button>

      {/* Heal Kit Button */}
      <button
        type="button"
        aria-label="Heal Kit"
        style={getControlStyle('heal')}
        onPointerDown={(e) => {
          e.stopPropagation();
          inputManager?.triggerHeal();
        }}
        onPointerMove={stopPointerPropagation}
        onPointerUp={stopPointerPropagation}
        onPointerCancel={stopPointerPropagation}
        className="pointer-events-auto absolute flex touch-none flex-col items-center justify-center rounded-full border border-emerald-500/75 bg-[#0f1c18]/88 text-[10px] font-semibold text-emerald-200 transition-colors active:border-emerald-300 active:bg-emerald-500/40"
      >
        <HeartPulse className="h-4 w-4 text-emerald-300" />
        <span>Heal</span>
      </button>
    </div>
  );
};
