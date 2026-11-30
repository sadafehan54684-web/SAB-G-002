import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Gamepad2,
  Info,
  Lock,
  LogOut,
  Maximize2,
  Minimize2,
  Play,
  SlidersHorizontal,
} from 'lucide-react';
import { MissionConfig } from '../../engine/mission/types';

export const SABG_VERSION = 'v1.0.0';

interface MissionBriefingScreenProps {
  visible: boolean;
  missions: readonly MissionConfig[];
  selectedMissionId: string;
  completedMissionIds: readonly string[];
  unlockedMissionIds: readonly string[];
  getUnlockRequirement: (missionId: string) => string | null;
  isFullscreen: boolean;
  fullscreenSupported: boolean;
  fullscreenError: string | null;
  onSelectMission: (missionId: string) => void;
  onStartOperation: () => void;
  onOpenSettings: () => void;
  onOpenControls: () => void;
  onOpenAbout: () => void;
  onToggleFullscreen: () => void;
  onExitApp: () => void;
}

export const MissionBriefingScreen: React.FC<MissionBriefingScreenProps> = ({
  visible,
  missions,
  selectedMissionId,
  completedMissionIds,
  unlockedMissionIds,
  getUnlockRequirement,
  isFullscreen,
  fullscreenSupported,
  fullscreenError,
  onSelectMission,
  onStartOperation,
  onOpenSettings,
  onOpenControls,
  onOpenAbout,
  onToggleFullscreen,
  onExitApp,
}) => {
  const [menuView, setMenuView] = useState<'main' | 'missions'>('main');
  const [exitPromptOpen, setExitPromptOpen] = useState(false);
  const [sessionExited, setSessionExited] = useState(false);

  useEffect(() => {
    if (visible) {
      setMenuView('main');
      setExitPromptOpen(false);
    }
  }, [visible]);

  if (!visible) {
    return null;
  }

  const activeMission =
    missions.find(
      (m) => m.id === selectedMissionId && unlockedMissionIds.includes(m.id)
    ) ??
    missions.find((m) => unlockedMissionIds.includes(m.id)) ??
    missions[0];
  if (!activeMission) {
    return null;
  }

  const { briefing } = activeMission;
  const activeUnlocked = unlockedMissionIds.includes(activeMission.id);

  const handleConfirmExit = () => {
    setExitPromptOpen(false);
    onExitApp();
    setSessionExited(true);
  };

  return (
    <section
      aria-label="SAB-G Main Menu"
      className="pointer-events-auto fixed inset-0 z-30 overflow-hidden select-none"
    >
      {/* Subtle tactical military atmosphere scrims over the live 3D environment & soldier */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#090c0a]/92 via-[#0e130f]/58 to-[#090c0a]/18"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#080a09]/82 via-transparent to-[#080a09]/45"
      />

      {/* Safe-area responsive layout grid: Header + Scrollable Middle + Footer (zero overlap) */}
      <div className="relative z-10 flex h-full w-full flex-col gap-2 pt-[max(0.6rem,env(safe-area-inset-top))] pr-[max(0.8rem,env(safe-area-inset-right))] pb-[max(0.55rem,env(safe-area-inset-bottom))] pl-[max(0.8rem,env(safe-area-inset-left))] sm:gap-3 sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pr-[max(1.4rem,env(safe-area-inset-right))] sm:pb-[max(0.85rem,env(safe-area-inset-bottom))] sm:pl-[max(1.4rem,env(safe-area-inset-left))]">
        {/* Top Row: Official SAB-G Brand Card + Top-Right Fullscreen Toggle */}
        <header className="flex shrink-0 items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5 rounded-lg border border-[#b4964c]/80 bg-gradient-to-r from-[#2c3b22]/95 via-[#212e1b]/95 to-[#172015]/95 px-2.5 py-1.5 shadow-lg sm:gap-3 sm:px-3.5 sm:py-2">
            <div className="h-9 w-[64px] shrink-0 overflow-hidden rounded border border-[#c7ab62]/70 bg-black shadow-md sm:h-12 sm:w-[86px]">
              <img
                src="/src/assets/images/sabg_main_logo_1795958318787.jpg"
                alt="SAB-G Shaheen Armed Battalion Group Official Logo"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>

            <div className="min-w-0">
              <h1 className="font-display text-lg leading-none font-bold tracking-wider text-[#f7f2dc] sm:text-2xl whitespace-nowrap">
                SAB-G
              </h1>
              <p className="mt-0.5 truncate text-[10px] font-semibold tracking-wide text-[#d8be74] sm:text-xs">
                Shaheen Armed Battalion – Group
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end">
            <button
              type="button"
              onClick={onToggleFullscreen}
              disabled={!fullscreenSupported}
              aria-pressed={isFullscreen}
              aria-label={
                !fullscreenSupported
                  ? 'Fullscreen unavailable'
                  : isFullscreen
                    ? 'Exit fullscreen'
                    : 'Enter fullscreen'
              }
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold tracking-wide shadow-lg transition-colors whitespace-nowrap shrink-0 ${
                !fullscreenSupported
                  ? 'cursor-not-allowed border-[#3a4239]/80 bg-[#151a15]/85 text-[#7c8879]'
                  : isFullscreen
                    ? 'border-[#d2b563] bg-gradient-to-r from-[#3a4d2c]/95 to-[#293720]/95 text-[#f7f2dc] hover:from-[#455b35] hover:to-[#324328]'
                    : 'border-[#8d9a62]/80 bg-gradient-to-r from-[#23311e]/95 to-[#182215]/95 text-[#e6ebd9] hover:border-[#c8ab5d] hover:from-[#2d3e26] hover:to-[#1f2c1b] hover:text-white'
              }`}
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4 text-[#e7cf85]" />
              ) : (
                <Maximize2 className="h-4 w-4 text-[#d6be76]" />
              )}
              <span className="hidden sm:inline">
                {!fullscreenSupported
                  ? 'Fullscreen N/A'
                  : isFullscreen
                    ? 'Exit Fullscreen'
                    : 'Fullscreen'}
              </span>
            </button>

            {fullscreenError && (
              <p className="mt-1 max-w-[220px] rounded-md border border-[#b48942]/80 bg-gradient-to-r from-[#332614]/95 to-[#21190e]/95 px-2.5 py-1 text-right text-[10px] font-medium text-[#f0cb7e] shadow-md">
                {fullscreenError}
              </p>
            )}
          </div>
        </header>

        {/* Middle Area: Single Scroll Container (my-auto on child prevents top/bottom overlap on short screens) */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain py-1">
          {menuView === 'main' ? (
            <nav
              aria-label="Main menu"
              className="my-auto flex w-full max-w-[258px] flex-col gap-1.5 rounded-xl border border-[#7d8f58]/80 bg-gradient-to-b from-[#1f2c1a]/94 via-[#172114]/94 to-[#121910]/95 p-2.5 shadow-2xl sm:max-w-[292px] sm:gap-2 sm:p-3"
            >
              <div className="rounded-md border border-[#9d884b]/65 bg-gradient-to-r from-[#2f3921] to-[#222a19] px-2.5 py-1.5">
                <p className="text-[10px] font-bold tracking-widest text-[#dfd096] uppercase">
                  Tactical Command Menu
                </p>
              </div>

              {/* Primary Highlighted CTA */}
              <button
                type="button"
                onClick={() => setMenuView('missions')}
                className="group flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg border border-[#d6b75e] bg-gradient-to-r from-[#4b6236] via-[#3c4f2b] to-[#2c3c20] px-3.5 py-2 text-left shadow-lg transition-colors hover:from-[#57723f] hover:via-[#465c33] hover:to-[#354827] active:from-[#384a28] active:to-[#25321b] sm:min-h-[48px]"
              >
                <span className="flex items-center gap-2.5 whitespace-nowrap">
                  <Play className="h-4 w-4 shrink-0 fill-current text-[#f2da8d]" />
                  <span className="font-display text-base font-bold tracking-wider text-white uppercase sm:text-lg">
                    Play / Missions
                  </span>
                </span>
                <span className="rounded border border-[#d6b75e]/60 bg-[#222d19]/90 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#efe0a6] whitespace-nowrap">
                  {String(briefing.missionNumber).padStart(2, '0')} READY
                </span>
              </button>

              <button
                type="button"
                onClick={onOpenSettings}
                className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg border border-[#5f7e56]/85 bg-gradient-to-r from-[#243423] to-[#1a2619] px-3.5 py-2 text-left text-xs font-semibold tracking-wider text-[#e4ebd9] uppercase shadow-sm transition-colors hover:border-[#b6a468] hover:from-[#2e422c] hover:to-[#223121] hover:text-white active:bg-[#192418] sm:min-h-[42px] sm:text-[13px]"
              >
                <SlidersHorizontal className="h-4 w-4 shrink-0 text-[#9fd18b]" />
                <span className="whitespace-nowrap">Settings</span>
              </button>

              <button
                type="button"
                onClick={onOpenControls}
                className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg border border-[#54727d]/85 bg-gradient-to-r from-[#1e2d33] to-[#162227] px-3.5 py-2 text-left text-xs font-semibold tracking-wider text-[#dce8ec] uppercase shadow-sm transition-colors hover:border-[#8bb3c2] hover:from-[#263a42] hover:to-[#1c2b31] hover:text-white active:bg-[#162126] sm:min-h-[42px] sm:text-[13px]"
              >
                <Gamepad2 className="h-4 w-4 shrink-0 text-[#86bfd1]" />
                <span className="whitespace-nowrap">Controls</span>
              </button>

              <button
                type="button"
                onClick={onOpenAbout}
                className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg border border-[#8f7c49]/85 bg-gradient-to-r from-[#312c1d] to-[#232015] px-3.5 py-2 text-left text-xs font-semibold tracking-wider text-[#ece3c9] uppercase shadow-sm transition-colors hover:border-[#cbb26b] hover:from-[#3d3724] hover:to-[#2d291b] hover:text-white active:bg-[#221e14] sm:min-h-[42px] sm:text-[13px]"
              >
                <Info className="h-4 w-4 shrink-0 text-[#dfc378]" />
                <span className="whitespace-nowrap">About</span>
              </button>

              <button
                type="button"
                onClick={() => setExitPromptOpen(true)}
                className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg border border-[#8a4d47]/85 bg-gradient-to-r from-[#351f1e] to-[#241615] px-3.5 py-2 text-left text-xs font-semibold tracking-wider text-[#efd6d3] uppercase shadow-sm transition-colors hover:border-[#c26d65] hover:from-[#442826] hover:to-[#2e1c1b] hover:text-white active:bg-[#231514] sm:min-h-[42px] sm:text-[13px]"
              >
                <LogOut className="h-4 w-4 shrink-0 text-[#e0938c]" />
                <span className="whitespace-nowrap">Exit</span>
              </button>
            </nav>
          ) : (
            <div className="my-auto w-full max-w-md rounded-xl border border-[#7c9258]/85 bg-gradient-to-b from-[#1f2b1a]/96 via-[#162013]/96 to-[#11170f]/96 p-3.5 text-[#e8eadf] shadow-2xl sm:p-4">
              {/* Submenu Header Card */}
              <div className="flex items-center justify-between gap-2 rounded-lg border border-[#b4964c]/75 bg-gradient-to-r from-[#2e3b22] via-[#242f1b] to-[#1a2315] px-3 py-2 shadow-md">
                <button
                  type="button"
                  onClick={() => setMenuView('main')}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[#8d9e65]/80 bg-[#1c2618] px-2.5 py-1 text-xs font-semibold text-[#e6ebd9] transition-colors hover:border-[#cbb26b] hover:bg-[#263420] hover:text-white whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="h-3.5 w-3.5 text-[#dfc378]" />
                  <span>Menu</span>
                </button>
                <span className="font-display text-sm font-bold tracking-wider text-[#f0dc98] uppercase">
                  Campaign Missions
                </span>
              </div>

              {/* Campaign Mission Selector List (with sequential lock states) */}
              <div
                role="tablist"
                aria-label="Campaign missions"
                className="mt-3 flex flex-col gap-2"
              >
                {missions.map((mission) => {
                  const unlocked = unlockedMissionIds.includes(mission.id);
                  const completed = completedMissionIds.includes(mission.id);
                  const selected = unlocked && mission.id === activeMission.id;
                  const unlockReq = !unlocked ? getUnlockRequirement(mission.id) : null;

                  return (
                    <button
                      key={mission.id}
                      type="button"
                      role="tab"
                      disabled={!unlocked}
                      aria-disabled={!unlocked}
                      aria-selected={selected}
                      onClick={() => {
                        if (unlocked) {
                          onSelectMission(mission.id);
                        }
                      }}
                      className={`w-full rounded-lg border px-3 py-2.5 text-left shadow-sm transition-colors ${
                        !unlocked
                          ? 'cursor-not-allowed border-[#5b533b]/75 bg-gradient-to-r from-[#242119]/90 to-[#191712]/90 text-[#9c9277]'
                          : selected
                            ? 'border-[#d2b35a] bg-gradient-to-r from-[#3b4e2d] via-[#2e3e24] to-[#222f1a] text-white shadow-md'
                            : 'border-[#4d6545]/85 bg-gradient-to-r from-[#202d1d] to-[#172115] text-[#dce2d4] hover:border-[#8fa368] hover:from-[#293a25] hover:to-[#1e2b1b] hover:text-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-2 text-xs font-semibold tracking-wide">
                          {!unlocked ? (
                            <Lock className="h-3.5 w-3.5 shrink-0 text-[#c4a15b]" />
                          ) : completed ? (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                          ) : (
                            <Play className="h-3 w-3 shrink-0 fill-current text-[#ecd485]" />
                          )}
                          <span className="truncate">
                            {String(mission.briefing.missionNumber).padStart(2, '0')} · {mission.briefing.missionName}
                          </span>
                        </span>
                        <span
                          className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                            !unlocked
                              ? 'border-[#6b5d3f]/70 bg-[#1a1710] text-[#b89f69]'
                              : completed
                                ? 'border-emerald-500/60 bg-emerald-950/75 text-emerald-300'
                                : 'border-[#b4964c]/70 bg-[#25301d] text-[#eed992]'
                          }`}
                        >
                          {!unlocked ? 'Locked' : completed ? 'Completed' : 'Unlocked'}
                        </span>
                      </div>
                      {unlockReq && (
                        <p className="mt-1.5 rounded border border-[#524932]/65 bg-[#17150f]/90 px-2 py-1 text-[11px] leading-snug text-[#c6b588]">
                          {unlockReq}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Selected Mission Details inside Colorful Military Subcards */}
              <div className="mt-3 space-y-2.5">
                <div className="rounded-lg border border-[#a88f4c]/80 bg-gradient-to-r from-[#2d3921] via-[#242e1b] to-[#1a2215] p-3 shadow-md">
                  <h2 className="font-display text-lg font-bold tracking-wide text-white sm:text-xl">
                    Mission {briefing.missionNumber}: {briefing.missionName}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#d0dac5]">
                    <span className="font-mono font-semibold text-[#eed992]">{briefing.codeName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{briefing.operationType}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[#f0ba65]">{briefing.threatLevel} Threat</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {briefing.totalEnemyForceCount ?? activeMission.enemies.length} Hostiles
                    </span>
                    {briefing.squadSize && briefing.squadSize > 1 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#9dd5e6]">
                          {briefing.squadSize}-Soldier Squad
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="rounded-lg border border-[#5b8550]/80 bg-gradient-to-br from-[#20331e] to-[#162315] p-2.5 text-xs shadow-sm">
                  <h3 className="font-semibold tracking-wide text-[#b7e2a8] uppercase">
                    Primary Objective
                  </h3>
                  <p className="mt-1 leading-relaxed text-[#dbe6d5]">
                    {briefing.primaryObjectiveSummary}
                  </p>
                </div>

                <div className="rounded-lg border border-[#b48f44]/80 bg-gradient-to-br from-[#332a17] to-[#221d12] p-2.5 text-xs shadow-sm">
                  <h3 className="font-semibold tracking-wide text-[#f0d188] uppercase">
                    Extraction
                  </h3>
                  <p className="mt-1 leading-relaxed text-[#ebe2ca]">
                    {briefing.extractionObjectiveSummary}
                  </p>
                </div>

                <div className="rounded-lg border border-[#56707c]/80 bg-gradient-to-r from-[#1c292f] to-[#151f24] px-3 py-2 shadow-sm">
                  <p className="text-[11px] font-medium text-[#cbe0e8]">
                    {briefing.insertionSummary ??
                      'Insertion: South-West Perimeter · Weapon: VX-4 Tactical Carbine'}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={!activeUnlocked}
                  onClick={onStartOperation}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#d6b75e] bg-gradient-to-r from-[#4b6236] via-[#3c4f2b] to-[#2c3c20] px-4 py-2.5 text-sm font-bold tracking-wider text-white uppercase shadow-lg transition-colors hover:from-[#57723f] hover:to-[#354827] active:from-[#384a28] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                >
                  <Play className="h-4 w-4 fill-current text-[#f2da8d]" />
                  <span>Play Mission {briefing.missionNumber}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Version Card */}
        <footer className="flex shrink-0 items-center justify-between gap-3">
          <span className="inline-flex items-center rounded-md border border-[#7c8c59]/80 bg-gradient-to-r from-[#24311e]/95 to-[#182115]/95 px-3 py-1 text-[11px] font-semibold tracking-wider text-[#e2d49a] shadow-md">
            {SABG_VERSION} · SAB-G
          </span>
        </footer>
      </div>

      {/* Exit Confirmation Dialog */}
      {exitPromptOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="sabg-exit-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#060807]/82 pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))]"
          onClick={() => setExitPromptOpen(false)}
        >
          <div
            className="w-full max-w-xs rounded-xl border border-[#8a5d4b]/80 bg-gradient-to-b from-[#261c19] to-[#171311] p-4 text-[#e8e3dc] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="rounded-lg border border-[#9d5a51]/70 bg-gradient-to-r from-[#3a221f] to-[#291817] p-3">
              <h2 id="sabg-exit-title" className="text-base font-bold text-white">
                Exit SAB-G?
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#e3cbc6]">
                Close the active tactical session and exit the game window.
              </p>
            </div>
            <div className="mt-3.5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setExitPromptOpen(false)}
                className="min-h-[40px] rounded-md border border-[#566652] bg-[#1e271d] px-3.5 py-2 text-xs font-semibold text-[#dce4d6] transition-colors hover:bg-[#283427] hover:text-white whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmExit}
                className="min-h-[40px] rounded-md border border-[#c8a951] bg-gradient-to-r from-[#455a32] to-[#314124] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:from-[#526b3c] hover:to-[#3b4e2b] whitespace-nowrap"
              >
                Confirm Exit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Session Standby Screen if browser prevents self-closing tab */}
      {sessionExited && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="sabg-standby-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090c0a]/95 pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))]"
        >
          <div className="w-full max-w-sm rounded-xl border border-[#7c9457]/80 bg-gradient-to-b from-[#212e1c] to-[#131911] p-5 text-center text-[#e6e7df] shadow-2xl">
            <div className="rounded-lg border border-[#a88f4c]/75 bg-gradient-to-r from-[#2c3921] to-[#1e2717] p-3.5">
              <h2 id="sabg-standby-title" className="font-display text-xl font-bold tracking-wide text-white">
                SAB-G Session Closed
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[#cdd8c6]">
                You may close this browser tab or return to the main menu at any time.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSessionExited(false)}
              className="mt-4 inline-flex min-h-[42px] items-center justify-center rounded-md border border-[#d2b35a] bg-gradient-to-r from-[#455a32] to-[#314124] px-5 py-2 text-xs font-semibold text-white transition-colors hover:from-[#526b3c] hover:to-[#3b4e2b]"
            >
              Return to Main Menu
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
