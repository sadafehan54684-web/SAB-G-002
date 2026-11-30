import {
  cloneHudLayout,
  DEFAULT_HUD_LAYOUT,
  sanitizeCustomHudLayout,
} from '../config/defaultHudLayout';
import { detectRecommendedPreset } from '../config/graphicsPresets';
import { GraphicsPreset, UserSettings } from './types';

const STORAGE_KEY = 'vanguard_ops_settings_v1';

type SettingsListener = (settings: UserSettings) => void;

function isTouchCapableDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia('(pointer: coarse)').matches
  );
}

export class SettingsManager {
  private settings: UserSettings;
  private readonly listeners = new Set<SettingsListener>();

  constructor() {
    this.settings = this.loadFromStorage();
  }

  private getDefaults(): UserSettings {
    return {
      graphicsPreset: detectRecommendedPreset(),
      showPerformanceMonitor: false,
      showTouchControls: isTouchCapableDevice(),
      touchLookSensitivity: 1.0,
      customHudLayout: cloneHudLayout(DEFAULT_HUD_LAYOUT),
    };
  }

  private loadFromStorage(): UserSettings {
    const defaults = this.getDefaults();
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw) as Partial<UserSettings>;
      const validPreset =
        parsed.graphicsPreset &&
        Object.values(GraphicsPreset).includes(parsed.graphicsPreset)
          ? parsed.graphicsPreset
          : defaults.graphicsPreset;

      return {
        graphicsPreset: validPreset,
        showPerformanceMonitor:
          typeof parsed.showPerformanceMonitor === 'boolean'
            ? parsed.showPerformanceMonitor
            : defaults.showPerformanceMonitor,
        showTouchControls:
          typeof parsed.showTouchControls === 'boolean'
            ? parsed.showTouchControls
            : defaults.showTouchControls,
        touchLookSensitivity:
          typeof parsed.touchLookSensitivity === 'number' &&
          parsed.touchLookSensitivity >= 0.3 &&
          parsed.touchLookSensitivity <= 2.5
            ? parsed.touchLookSensitivity
            : defaults.touchLookSensitivity,
        customHudLayout: sanitizeCustomHudLayout(parsed.customHudLayout),
      };
    } catch {
      return defaults;
    }
  }

  private saveToStorage(): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore storage quota/security exceptions in restricted Android WebViews
    }
  }

  public getSettings(): UserSettings {
    return {
      ...this.settings,
      customHudLayout: cloneHudLayout(this.settings.customHudLayout),
    };
  }

  public updateSettings(partial: Partial<UserSettings>): UserSettings {
    this.settings = {
      ...this.settings,
      ...partial,
      customHudLayout: partial.customHudLayout
        ? sanitizeCustomHudLayout(partial.customHudLayout)
        : cloneHudLayout(this.settings.customHudLayout),
    };
    this.saveToStorage();
    const snapshot = this.getSettings();
    this.listeners.forEach((listener) => listener(snapshot));
    return snapshot;
  }

  public setGraphicsPreset(preset: GraphicsPreset): UserSettings {
    return this.updateSettings({ graphicsPreset: preset });
  }

  public subscribe(listener: SettingsListener): () => void {
    this.listeners.add(listener);
    listener(this.getSettings());
    return () => {
      this.listeners.delete(listener);
    };
  }
}
