/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause } from 'lucide-react';
import { AboutModal } from './components/AboutModal';
import { CombatHud } from './components/CombatHud';
import { ControlsModal } from './components/ControlsModal';
import { CustomHudEditor } from './components/CustomHudEditor';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GraphicsSettingsModal } from './components/GraphicsSettingsModal';
import { InsigniaModal } from './components/InsigniaModal';
import { LoadingScreen } from './components/LoadingScreen';
import { OrientationGuard } from './components/OrientationGuard';
import { PerformanceOverlay } from './components/PerformanceOverlay';
import { TouchControlsOverlay } from './components/TouchControlsOverlay';
import {
  MissionBriefingScreen,
  SABG_VERSION,
} from './components/mission/MissionBriefingScreen';
import { MissionHUD } from './components/mission/MissionHUD';
import { MissionResultsScreen } from './components/mission/MissionResultsScreen';
import { PauseMenu } from './components/mission/PauseMenu';
import { evaluateDeviceCapabilities } from './config/graphicsPresets';
import { GameEngine } from './engine/GameEngine';
import {
  CampaignProgressManager,
  CampaignProgressSnapshot,
} from './engine/mission/CampaignProgressManager';
import { MISSION_1_HOSTAGE_RESCUE } from './engine/mission/Mission1Config';
import { CAMPAIGN_MISSIONS } from './engine/mission/Mission2Config';
import { MissionHudSnapshot, MissionLifecycleState } from './engine/mission/types';
import { SettingsManager } from './engine/SettingsManager';
import {
  CustomHudLayout,
  DeviceCapabilityProfile,
  EngineStatus,
  GraphicsPreset,
  LoadingState,
  OrientationMode,
  PerformanceSnapshot,
  UserSettings,
} from './engine/types';

interface FullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
  mozRequestFullScreen?: () => Promise<void> | void;
  msRequestFullscreen?: () => Promise<void> | void;
}

interface FullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  mozFullScreenElement?: Element | null;
  msFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  mozFullScreenEnabled?: boolean;
  msFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => Promise<void> | void;
  mozCancelFullScreen?: () => Promise<void> | void;
  msExitFullscreen?: () => Promise<void> | void;
}

function detectOrientation(): OrientationMode {
  if (typeof window === 'undefined') return 'landscape';
  return window.innerWidth >= window.innerHeight ? 'landscape' : 'portrait';
}

function detectTouchSupport(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia('(pointer: coarse)').matches
  );
}

function getActiveFullscreenElement(doc: FullscreenDocument): Element | null {
  return (
    doc.fullscreenElement ||
    doc.webkitFullscreenElement ||
    doc.mozFullScreenElement ||
    doc.msFullscreenElement ||
    null
  );
}

function isFullscreenAvailable(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  const docEl = document.documentElement as FullscreenElement;
  const hasRequestMethod = Boolean(
    docEl.requestFullscreen ||
      docEl.webkitRequestFullscreen ||
      docEl.mozRequestFullScreen ||
      docEl.msRequestFullscreen
  );
  if (!hasRequestMethod) return false;
  if (
    doc.fullscreenEnabled === false ||
    doc.webkitFullscreenEnabled === false ||
    doc.mozFullScreenEnabled === false ||
    doc.msFullscreenEnabled === false
  ) {
    return false;
  }
  return true;
}

function CoreViewport() {
  const rootRef = useRef<HTMLElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const settingsManagerRef = useRef<SettingsManager | null>(null);
  const campaignProgressRef = useRef<CampaignProgressManager | null>(null);

  if (!settingsManagerRef.current) {
    settingsManagerRef.current = new SettingsManager();
  }
  if (!campaignProgressRef.current) {
    campaignProgressRef.current = new CampaignProgressManager(CAMPAIGN_MISSIONS);
  }

  const [deviceProfile] = useState<DeviceCapabilityProfile>(() =>
    evaluateDeviceCapabilities()
  );
  const [settings, setSettings] = useState<UserSettings>(() =>
    settingsManagerRef.current!.getSettings()
  );
  const [campaignProgress, setCampaignProgress] =
    useState<CampaignProgressSnapshot>(() =>
      campaignProgressRef.current!.getSnapshot()
    );
  const [engineStatus, setEngineStatus] = useState<EngineStatus>(
    EngineStatus.INITIALIZING
  );
  const [loading, setLoading] = useState<LoadingState>({
    isLoading: true,
    progress: 0,
    stage: 'Preparing engine...',
    warnings: [],
    error: null,
  });
  const [perfSnapshot, setPerfSnapshot] = useState<PerformanceSnapshot | null>(
    null
  );
  const [orientation, setOrientation] = useState<OrientationMode>(detectOrientation);
  const [isTouchDevice] = useState<boolean>(detectTouchSupport);
  const [orientationDismissed, setOrientationDismissed] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [controlsModalOpen, setControlsModalOpen] = useState(false);
  const [aboutModalOpen, setAboutModalOpen] = useState(false);
  const [hudEditorOpen, setHudEditorOpen] = useState(false);
  const [insigniaModalOpen, setInsigniaModalOpen] = useState(false);
  const [pauseMenuOpen, setPauseMenuOpen] = useState(false);
  const [returnToTarget, setReturnToTarget] = useState<
    'none' | 'settings' | 'controls' | 'about'
  >('none');
  const [contextAntialias, setContextAntialias] = useState(false);
  const [roofCutaway, setRoofCutaway] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenSupported] = useState<boolean>(isFullscreenAvailable);
  const [fullscreenError, setFullscreenError] = useState<string | null>(null);
  const [bootAttempt, setBootAttempt] = useState(0);
  const [selectedMissionId, setSelectedMissionId] = useState(
    MISSION_1_HOSTAGE_RESCUE.id
  );
  const [missionHud, setMissionHud] = useState<MissionHudSnapshot | null>(null);

  useEffect(() => {
    const manager = settingsManagerRef.current!;
    return manager.subscribe((next) => {
      setSettings(next);
      engineRef.current?.inputManager.setLookSensitivity(next.touchLookSensitivity);
    });
  }, []);

  useEffect(() => {
    const progressMgr = campaignProgressRef.current!;
    return progressMgr.subscribe((snap) => {
      setCampaignProgress(snap);
    });
  }, []);

  useEffect(() => {
    const updateOrientation = () => {
      setOrientation(detectOrientation());
    };
    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', updateOrientation);
    return () => {
      window.removeEventListener('resize', updateOrientation);
      window.removeEventListener('orientationchange', updateOrientation);
    };
  }, []);

  useEffect(() => {
    let rafResize = 0;
    let timerResize = 0;

    const handleFullscreenChange = () => {
      const doc = document as FullscreenDocument;
      setIsFullscreen(Boolean(getActiveFullscreenElement(doc)));
      setFullscreenError(null);
      setOrientation(detectOrientation());
      engineRef.current?.syncViewportSize();

      if (rafResize) cancelAnimationFrame(rafResize);
      if (timerResize) window.clearTimeout(timerResize);

      rafResize = requestAnimationFrame(() => {
        setOrientation(detectOrientation());
        engineRef.current?.syncViewportSize();
      });
      timerResize = window.setTimeout(() => {
        setOrientation(detectOrientation());
        engineRef.current?.syncViewportSize();
      }, 140);
    };

    handleFullscreenChange();
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);
    return () => {
      if (rafResize) cancelAnimationFrame(rafResize);
      if (timerResize) window.clearTimeout(timerResize);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange);
    };
  }, []);

  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;

    const initialPreset = settingsManagerRef.current!.getSettings().graphicsPreset;
    const engine = new GameEngine(
      container,
      initialPreset,
      {
        onStatusChange: (status) => {
          setEngineStatus(status);
          if (status === EngineStatus.READY) {
            setContextAntialias(engine.getContextAntialias());
          }
        },
        onLoadingChange: (state) => setLoading(state),
        onPerformanceUpdate: (snapshot) => setPerfSnapshot(snapshot),
      },
      campaignProgressRef.current!
    );

    engine.inputManager.setLookSensitivity(
      settingsManagerRef.current!.getSettings().touchLookSensitivity
    );
    engineRef.current = engine;
    void engine.initialize();

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [bootAttempt]);

  useEffect(() => {
    if (engineStatus !== EngineStatus.READY) {
      return;
    }
    const engine = engineRef.current;
    if (!engine) return;
    const safeId = campaignProgressRef.current!.resolveSelectableMissionId(
      selectedMissionId
    );
    if (safeId !== selectedMissionId) {
      setSelectedMissionId(safeId);
    }
    engine.selectMission(safeId);
    return engine.subscribeMissionHud((snap) => {
      setMissionHud(snap);
    });
  }, [engineStatus, bootAttempt, selectedMissionId]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const anyModalOpen =
      settingsModalOpen ||
      controlsModalOpen ||
      aboutModalOpen ||
      hudEditorOpen ||
      insigniaModalOpen ||
      pauseMenuOpen;
    if (anyModalOpen) {
      engine.pauseMission();
    } else {
      engine.resumeMission();
    }
  }, [
    settingsModalOpen,
    controlsModalOpen,
    aboutModalOpen,
    hudEditorOpen,
    insigniaModalOpen,
    pauseMenuOpen,
  ]);

  useEffect(() => {
    if (missionHud?.lifecycle !== MissionLifecycleState.ACTIVE) {
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
    }
    if (
      missionHud?.lifecycle === MissionLifecycleState.COMPLETED ||
      missionHud?.lifecycle === MissionLifecycleState.FAILED ||
      missionHud?.lifecycle === MissionLifecycleState.BRIEFING
    ) {
      setPauseMenuOpen(false);
    }
  }, [missionHud?.lifecycle]);

  const handleSelectPreset = useCallback((preset: GraphicsPreset) => {
    settingsManagerRef.current?.setGraphicsPreset(preset);
    engineRef.current?.applyGraphicsPreset(preset);
  }, []);

  const handleUpdateSettings = useCallback((partial: Partial<UserSettings>) => {
    settingsManagerRef.current?.updateSettings(partial);
  }, []);

  const handleToggleRoofCutaway = useCallback(() => {
    setRoofCutaway((prev) => {
      const next = !prev;
      engineRef.current?.setRoofCutaway(next);
      return next;
    });
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    if (!fullscreenSupported) {
      setFullscreenError('Fullscreen is not supported on this device or browser.');
      return;
    }

    const doc = document as FullscreenDocument;
    const target = (rootRef.current ?? document.documentElement) as FullscreenElement;
    setFullscreenError(null);

    try {
      if (getActiveFullscreenElement(doc)) {
        if (doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        } else if (doc.mozCancelFullScreen) {
          await doc.mozCancelFullScreen();
        } else if (doc.msExitFullscreen) {
          await doc.msExitFullscreen();
        }
      } else if (target.requestFullscreen) {
        await target.requestFullscreen();
      } else if (target.webkitRequestFullscreen) {
        await target.webkitRequestFullscreen();
      } else if (target.mozRequestFullScreen) {
        await target.mozRequestFullScreen();
      } else if (target.msRequestFullscreen) {
        await target.msRequestFullscreen();
      } else {
        setFullscreenError('Fullscreen is not supported on this device or browser.');
      }
    } catch (error) {
      console.warn('[Fullscreen] Request declined or unsupported:', error);
      setFullscreenError(
        'Fullscreen mode could not be activated on this browser or embedded view.'
      );
    }
  }, [fullscreenSupported]);

  const handleOpenHudEditor = useCallback(() => {
    if (settingsModalOpen) {
      setReturnToTarget('settings');
    } else if (controlsModalOpen) {
      setReturnToTarget('controls');
    } else {
      setReturnToTarget('none');
    }
    setSettingsModalOpen(false);
    setControlsModalOpen(false);
    engineRef.current?.inputManager.resetAll();
    setHudEditorOpen(true);
  }, [settingsModalOpen, controlsModalOpen]);

  const handleCancelHudEditor = useCallback(() => {
    setHudEditorOpen(false);
    if (returnToTarget === 'settings') {
      setReturnToTarget('none');
      setSettingsModalOpen(true);
    } else if (returnToTarget === 'controls') {
      setReturnToTarget('none');
      setControlsModalOpen(true);
    }
  }, [returnToTarget]);

  const handleSaveHudLayout = useCallback(
    (nextLayout: CustomHudLayout) => {
      settingsManagerRef.current?.updateSettings({
        customHudLayout: nextLayout,
        showTouchControls: true,
      });
      setHudEditorOpen(false);
      if (returnToTarget === 'settings') {
        setReturnToTarget('none');
        setSettingsModalOpen(true);
      } else if (returnToTarget === 'controls') {
        setReturnToTarget('none');
        setControlsModalOpen(true);
      }
    },
    [returnToTarget]
  );

  const handleOpenInsignia = useCallback(() => {
    if (settingsModalOpen) {
      setReturnToTarget('settings');
    } else if (aboutModalOpen) {
      setReturnToTarget('about');
    } else {
      setReturnToTarget('none');
    }
    setSettingsModalOpen(false);
    setAboutModalOpen(false);
    setInsigniaModalOpen(true);
  }, [settingsModalOpen, aboutModalOpen]);

  const handleCloseInsignia = useCallback(() => {
    setInsigniaModalOpen(false);
    if (returnToTarget === 'settings') {
      setReturnToTarget('none');
      setSettingsModalOpen(true);
    } else if (returnToTarget === 'about') {
      setReturnToTarget('none');
      setAboutModalOpen(true);
    }
  }, [returnToTarget]);

  const handleExitApp = useCallback(() => {
    const doc = document as FullscreenDocument;
    if (getActiveFullscreenElement(doc)) {
      void doc.exitFullscreen?.();
    }
    try {
      window.close();
    } catch {
      // Ignore if browser disallows script-initiated tab closing
    }
  }, []);

  const handleRetryInit = useCallback(() => {
    setMissionHud(null);
    setPauseMenuOpen(false);
    setLoading({
      isLoading: true,
      progress: 0,
      stage: 'Reinitializing engine...',
      warnings: [],
      error: null,
    });
    setBootAttempt((prev) => prev + 1);
  }, []);

  const handleSelectMission = useCallback((missionId: string) => {
    const progressMgr = campaignProgressRef.current;
    if (progressMgr && !progressMgr.isMissionUnlocked(missionId)) {
      return;
    }
    setSelectedMissionId(missionId);
    engineRef.current?.selectMission(missionId);
  }, []);

  const handleStartOperation = useCallback(() => {
    const progressMgr = campaignProgressRef.current;
    if (progressMgr && !progressMgr.isMissionUnlocked(selectedMissionId)) {
      return;
    }
    setPauseMenuOpen(false);
    setRoofCutaway(false);
    engineRef.current?.setRoofCutaway(false);
    engineRef.current?.startMission(selectedMissionId);
  }, [selectedMissionId]);

  const handleRestartMission = useCallback(() => {
    setPauseMenuOpen(false);
    setRoofCutaway(false);
    engineRef.current?.setRoofCutaway(false);
    engineRef.current?.restartMission();
  }, []);

  const handleReturnToMenu = useCallback(() => {
    setPauseMenuOpen(false);
    setRoofCutaway(false);
    engineRef.current?.setRoofCutaway(false);
    engineRef.current?.returnToMissionBriefing();
  }, []);

  const getUnlockRequirement = useCallback((missionId: string) => {
    return campaignProgressRef.current?.getUnlockRequirement(missionId) ?? null;
  }, []);

  const completedMissionIndex =
    missionHud?.lifecycle === MissionLifecycleState.COMPLETED
      ? CAMPAIGN_MISSIONS.findIndex((m) => m.id === missionHud.missionId)
      : -1;
  const nextMissionAfterCompleted =
    completedMissionIndex >= 0 && completedMissionIndex + 1 < CAMPAIGN_MISSIONS.length
      ? CAMPAIGN_MISSIONS[completedMissionIndex + 1]
      : null;
  const nextUnlockedLabel = nextMissionAfterCompleted
    ? `Mission ${nextMissionAfterCompleted.briefing.missionNumber}: ${nextMissionAfterCompleted.briefing.missionName}`
    : null;

  const handleNextMission = useCallback(() => {
    if (!nextMissionAfterCompleted) return;
    const progressMgr = campaignProgressRef.current;
    if (progressMgr && !progressMgr.isMissionUnlocked(nextMissionAfterCompleted.id)) {
      return;
    }
    setPauseMenuOpen(false);
    setRoofCutaway(false);
    setSelectedMissionId(nextMissionAfterCompleted.id);
    engineRef.current?.setRoofCutaway(false);
    engineRef.current?.startMission(nextMissionAfterCompleted.id);
  }, [nextMissionAfterCompleted]);

  const isMissionPlayable =
    missionHud?.lifecycle === MissionLifecycleState.ACTIVE ||
    missionHud?.lifecycle === MissionLifecycleState.PAUSED;
  const isEngineInteractive =
    !loading.isLoading && !loading.error && engineStatus !== EngineStatus.CONTEXT_LOST;
  const anyModalOpen =
    settingsModalOpen ||
    controlsModalOpen ||
    aboutModalOpen ||
    hudEditorOpen ||
    insigniaModalOpen ||
    pauseMenuOpen;

  return (
    <main ref={rootRef} className="relative h-full w-full overflow-hidden bg-[#0e1217]">
      {/* Dedicated WebGL canvas container isolated from React HUD overlays */}
      <div
        ref={viewportRef}
        className="absolute inset-0 h-full w-full touch-none"
      />

      {/* Cheap CSS vignette for a gritty tactical look (disabled on LOW preset) */}
      {settings.graphicsPreset !== GraphicsPreset.LOW && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(0,0,0,0) 55%, rgba(8,10,6,0.38) 100%)',
          }}
        />
      )}

      {/* Performance Telemetry (if enabled in Main Menu Settings) */}
      <PerformanceOverlay
        visible={
          settings.showPerformanceMonitor &&
          !loading.isLoading &&
          !loading.error &&
          isMissionPlayable &&
          !anyModalOpen
        }
        snapshot={perfSnapshot}
        activePreset={settings.graphicsPreset}
      />

      {/* Compact Mission Objective & Timer Card */}
      <MissionHUD
        visible={isEngineInteractive && isMissionPlayable && !anyModalOpen}
        snapshot={missionHud}
        onSkipInsertion={() => engineRef.current?.skipMissionInsertion()}
      />

      {/* Dynamic Reticle, Weapon/Ammo & Health Readout */}
      <CombatHud
        visible={
          isEngineInteractive &&
          isMissionPlayable &&
          !anyModalOpen &&
          !missionHud?.insertionActive
        }
        engine={engineRef.current}
      />

      {/* Minimal Top-Right Pause Trigger during active gameplay */}
      {isEngineInteractive && isMissionPlayable && !anyModalOpen && (
        <button
          type="button"
          aria-label="Pause mission"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => {
            engineRef.current?.inputManager.resetAll();
            setPauseMenuOpen(true);
          }}
          className="pointer-events-auto fixed top-[max(0.5rem,env(safe-area-inset-top))] right-[max(0.5rem,env(safe-area-inset-right))] z-20 inline-flex h-[38px] w-[38px] items-center justify-center rounded-md border border-[#3a4738]/90 bg-[#0d120f]/88 text-[#dce0d8] shadow-md transition-colors hover:border-[#b6a468] hover:text-white active:bg-[#1e261f]"
        >
          <Pause className="h-4 w-4" />
        </button>
      )}

      {/* Mobile Touch Thumbstick & Action Buttons */}
      <TouchControlsOverlay
        visible={
          settings.showTouchControls &&
          isMissionPlayable &&
          !anyModalOpen &&
          isEngineInteractive &&
          !missionHud?.insertionActive
        }
        inputManager={engineRef.current?.inputManager ?? null}
        layout={settings.customHudLayout}
      />

      {/* Pause Menu Overlay */}
      <PauseMenu
        open={pauseMenuOpen}
        missionLabel={
          missionHud
            ? `Mission ${missionHud.missionNumber} · ${missionHud.missionName}`
            : 'Active Operation'
        }
        onResume={() => setPauseMenuOpen(false)}
        onRestart={handleRestartMission}
        onReturnToMenu={handleReturnToMenu}
      />

      {/* SAB-G Tactical Main Menu & Campaign Mission Briefing */}
      <MissionBriefingScreen
        visible={
          isEngineInteractive &&
          (missionHud === null || missionHud.lifecycle === MissionLifecycleState.BRIEFING)
        }
        missions={CAMPAIGN_MISSIONS}
        selectedMissionId={selectedMissionId}
        completedMissionIds={campaignProgress.completedMissionIds}
        unlockedMissionIds={campaignProgress.unlockedMissionIds}
        getUnlockRequirement={getUnlockRequirement}
        isFullscreen={isFullscreen}
        fullscreenSupported={fullscreenSupported}
        fullscreenError={fullscreenError}
        onSelectMission={handleSelectMission}
        onStartOperation={handleStartOperation}
        onOpenSettings={() => setSettingsModalOpen(true)}
        onOpenControls={() => setControlsModalOpen(true)}
        onOpenAbout={() => setAboutModalOpen(true)}
        onToggleFullscreen={handleToggleFullscreen}
        onExitApp={handleExitApp}
      />

      {/* Mission Success / Failure Summary Screen */}
      <MissionResultsScreen
        result={
          isEngineInteractive &&
          (missionHud?.lifecycle === MissionLifecycleState.COMPLETED ||
            missionHud?.lifecycle === MissionLifecycleState.FAILED)
            ? missionHud.result
            : null
        }
        nextUnlockedLabel={nextUnlockedLabel}
        onNextMission={nextMissionAfterCompleted ? handleNextMission : null}
        onRestartMission={handleRestartMission}
        onReturnToMenu={handleReturnToMenu}
      />

      {/* Custom HUD Layout Editor */}
      <CustomHudEditor
        open={hudEditorOpen}
        initialLayout={settings.customHudLayout}
        onSave={handleSaveHudLayout}
        onCancel={handleCancelHudEditor}
      />

      {/* Main Menu Settings Modal */}
      <GraphicsSettingsModal
        open={settingsModalOpen}
        settings={settings}
        deviceProfile={deviceProfile}
        perfSnapshot={perfSnapshot}
        contextAntialias={contextAntialias}
        roofCutaway={roofCutaway}
        isFullscreen={isFullscreen}
        fullscreenSupported={fullscreenSupported}
        fullscreenError={fullscreenError}
        onSelectPreset={handleSelectPreset}
        onUpdateSettings={handleUpdateSettings}
        onToggleRoofCutaway={handleToggleRoofCutaway}
        onToggleFullscreen={handleToggleFullscreen}
        onOpenHudEditor={handleOpenHudEditor}
        onOpenInsignia={handleOpenInsignia}
        onClose={() => setSettingsModalOpen(false)}
      />

      {/* Main Menu Controls Modal */}
      <ControlsModal
        open={controlsModalOpen}
        onOpenHudEditor={handleOpenHudEditor}
        onClose={() => setControlsModalOpen(false)}
      />

      {/* Main Menu About Modal */}
      <AboutModal
        open={aboutModalOpen}
        version={SABG_VERSION}
        onOpenInsignia={handleOpenInsignia}
        onClose={() => setAboutModalOpen(false)}
      />

      {/* Official SAB-G Branding & Insignia Modal */}
      <InsigniaModal
        open={insigniaModalOpen}
        onClose={handleCloseInsignia}
      />

      {/* WebGL Context Lost Notice */}
      {engineStatus === EngineStatus.CONTEXT_LOST && (
        <div className="fixed inset-0 z-30 flex items-center justify-center overflow-x-hidden bg-[#0e1217]/90 pt-[max(1rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] text-center">
          <div className="max-h-full max-w-sm overflow-y-auto rounded-xl border border-amber-500/40 bg-[#151b23] p-5">
            <h2 className="text-base font-semibold text-white">
              Graphics Context Interrupted
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
              Your device temporarily reclaimed the WebGL GPU context. Waiting for automatic restoration.
            </p>
          </div>
        </div>
      )}

      {/* Landscape Advisory for Mobile Portrait */}
      <OrientationGuard
        orientation={orientation}
        isTouchDevice={isTouchDevice}
        dismissed={orientationDismissed}
        onDismiss={() => setOrientationDismissed(true)}
      />

      {/* Initial Loading & Error Screen */}
      <LoadingScreen loading={loading} onRetry={handleRetryInit} />
    </main>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CoreViewport />
    </ErrorBoundary>
  );
}
