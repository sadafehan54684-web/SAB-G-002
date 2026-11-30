import { CustomHudLayout, HudControlConfig, HudControlId } from '../engine/types';

export interface HudControlMeta {
  id: HudControlId;
  label: string;
  baseSizePx: number;
  minScale: number;
  maxScale: number;
}

export const HUD_CONTROL_ORDER: readonly HudControlId[] = [
  'leftFire',
  'rightFire',
  'aim',
  'reload',
  'sprint',
  'crouch',
  'jump',
  'heal',
  'joystick',
];

export const HUD_CONTROL_META: Record<HudControlId, HudControlMeta> = {
  leftFire: {
    id: 'leftFire',
    label: 'Left Fire',
    baseSizePx: 60,
    minScale: 0.75,
    maxScale: 1.45,
  },
  rightFire: {
    id: 'rightFire',
    label: 'Right Fire',
    baseSizePx: 64,
    minScale: 0.75,
    maxScale: 1.45,
  },
  aim: {
    id: 'aim',
    label: 'Aim / ADS',
    baseSizePx: 50,
    minScale: 0.8,
    maxScale: 1.4,
  },
  reload: {
    id: 'reload',
    label: 'Reload',
    baseSizePx: 48,
    minScale: 0.8,
    maxScale: 1.4,
  },
  sprint: {
    id: 'sprint',
    label: 'Sprint',
    baseSizePx: 48,
    minScale: 0.8,
    maxScale: 1.4,
  },
  crouch: {
    id: 'crouch',
    label: 'Crouch',
    baseSizePx: 48,
    minScale: 0.8,
    maxScale: 1.4,
  },
  jump: {
    id: 'jump',
    label: 'Jump',
    baseSizePx: 48,
    minScale: 0.8,
    maxScale: 1.4,
  },
  heal: {
    id: 'heal',
    label: 'Heal Kit',
    baseSizePx: 48,
    minScale: 0.8,
    maxScale: 1.4,
  },
  joystick: {
    id: 'joystick',
    label: 'Movement Stick',
    baseSizePx: 112,
    minScale: 0.75,
    maxScale: 1.35,
  },
};

export const DEFAULT_HUD_LAYOUT: CustomHudLayout = {
  leftFire: { x: 0.11, y: 0.42, scale: 1.0, opacity: 0.92 },
  joystick: { x: 0.13, y: 0.67, scale: 1.0, opacity: 0.9 },
  rightFire: { x: 0.89, y: 0.66, scale: 1.0, opacity: 0.92 },
  aim: { x: 0.77, y: 0.68, scale: 1.0, opacity: 0.9 },
  reload: { x: 0.66, y: 0.66, scale: 1.0, opacity: 0.9 },
  heal: { x: 0.56, y: 0.68, scale: 1.0, opacity: 0.92 },
  sprint: { x: 0.70, y: 0.47, scale: 1.0, opacity: 0.9 },
  crouch: { x: 0.80, y: 0.47, scale: 1.0, opacity: 0.9 },
  jump: { x: 0.90, y: 0.47, scale: 1.0, opacity: 0.9 },
};

export function cloneHudLayout(layout: CustomHudLayout): CustomHudLayout {
  return {
    leftFire: { ...layout.leftFire },
    rightFire: { ...layout.rightFire },
    aim: { ...layout.aim },
    reload: { ...layout.reload },
    sprint: { ...layout.sprint },
    crouch: { ...layout.crouch },
    jump: { ...layout.jump },
    heal: { ...layout.heal },
    joystick: { ...layout.joystick },
  };
}

export function clampControlScale(id: HudControlId, scale: number): number {
  const meta = HUD_CONTROL_META[id];
  if (!Number.isFinite(scale)) return 1.0;
  return Math.max(meta.minScale, Math.min(meta.maxScale, Math.round(scale * 100) / 100));
}

export function clampControlOpacity(opacity: number): number {
  if (!Number.isFinite(opacity)) return 0.9;
  return Math.max(0.25, Math.min(1.0, Math.round(opacity * 100) / 100));
}

export interface SafeAreaInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

const ZERO_INSETS: SafeAreaInsets = { top: 0, right: 0, bottom: 0, left: 0 };

function parseCssPx(value: string): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/**
 * Reads resolved CSS env(safe-area-inset-*) pixel values from :root variables.
 */
export function readSafeAreaInsets(): SafeAreaInsets {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return ZERO_INSETS;
  }
  const style = window.getComputedStyle(document.documentElement);
  return {
    top: parseCssPx(style.getPropertyValue('--sat')),
    right: parseCssPx(style.getPropertyValue('--sar')),
    bottom: parseCssPx(style.getPropertyValue('--sab')),
    left: parseCssPx(style.getPropertyValue('--sal')),
  };
}

/**
 * Clamps normalized (x, y) coordinates into safe screen bounds for any viewport
 * dimension/aspect ratio so controls never clip behind notches, status bars, or nav bars.
 */
export function clampNormalizedPosition(
  id: HudControlId,
  normX: number,
  normY: number,
  scale: number,
  viewportWidth: number,
  viewportHeight: number,
  insets: SafeAreaInsets = ZERO_INSETS
): { x: number; y: number } {
  const vw = Math.max(320, viewportWidth);
  const vh = Math.max(240, viewportHeight);
  const halfPx = (HUD_CONTROL_META[id].baseSizePx * scale) * 0.5;

  const minPxX = halfPx + insets.left + 8;
  const maxPxX = Math.max(minPxX, vw - halfPx - insets.right - 8);
  const minPxY = halfPx + Math.max(46, insets.top + 46);
  const maxPxY = Math.max(minPxY, vh - halfPx - insets.bottom - 10);

  const clampedPxX = Math.max(minPxX, Math.min(maxPxX, normX * vw));
  const clampedPxY = Math.max(minPxY, Math.min(maxPxY, normY * vh));

  return {
    x: Number((clampedPxX / vw).toFixed(4)),
    y: Number((clampedPxY / vh).toFixed(4)),
  };
}

/**
 * Ensures Left Fire and Right Fire never collapse directly on top of one another.
 */
export function enforceFireSeparation(
  movingId: HudControlId,
  x: number,
  y: number,
  layout: CustomHudLayout,
  viewportWidth: number,
  viewportHeight: number,
  insets: SafeAreaInsets = ZERO_INSETS
): { x: number; y: number } {
  if (movingId !== 'leftFire' && movingId !== 'rightFire') {
    return { x, y };
  }
  const otherId: HudControlId = movingId === 'leftFire' ? 'rightFire' : 'leftFire';
  const other = layout[otherId];
  const vw = Math.max(320, viewportWidth);
  const vh = Math.max(240, viewportHeight);

  const movingHalf = (HUD_CONTROL_META[movingId].baseSizePx * layout[movingId].scale) * 0.5;
  const otherHalf = (HUD_CONTROL_META[otherId].baseSizePx * other.scale) * 0.5;
  const minDist = movingHalf + otherHalf + 10;

  let dx = x * vw - other.x * vw;
  let dy = y * vh - other.y * vh;
  const dist = Math.hypot(dx, dy);

  if (dist < minDist) {
    if (dist < 1e-3) {
      dx = movingId === 'leftFire' ? -minDist : minDist;
      dy = 0;
    } else {
      const push = minDist / dist;
      dx *= push;
      dy *= push;
    }
    return clampNormalizedPosition(
      movingId,
      (other.x * vw + dx) / vw,
      (other.y * vh + dy) / vh,
      layout[movingId].scale,
      vw,
      vh,
      insets
    );
  }

  return { x, y };
}

export function sanitizeCustomHudLayout(
  raw: unknown
): CustomHudLayout {
  const result = cloneHudLayout(DEFAULT_HUD_LAYOUT);
  if (!raw || typeof raw !== 'object') {
    return result;
  }

  const record = raw as Partial<Record<HudControlId, Partial<HudControlConfig>>>;
  for (let i = 0; i < HUD_CONTROL_ORDER.length; i++) {
    const id = HUD_CONTROL_ORDER[i];
    const item = record[id];
    if (!item || typeof item !== 'object') continue;

    const scale = clampControlScale(
      id,
      typeof item.scale === 'number' ? item.scale : result[id].scale
    );
    const opacity = clampControlOpacity(
      typeof item.opacity === 'number' ? item.opacity : result[id].opacity
    );
    const x =
      typeof item.x === 'number' && Number.isFinite(item.x)
        ? Math.max(0.03, Math.min(0.97, item.x))
        : result[id].x;
    const y =
      typeof item.y === 'number' && Number.isFinite(item.y)
        ? Math.max(0.08, Math.min(0.95, item.y))
        : result[id].y;

    result[id] = { x, y, scale, opacity };
  }

  return result;
}
