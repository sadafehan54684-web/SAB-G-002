import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  RotateCcw,
  ShieldCheck,
  ShieldX,
} from 'lucide-react';
import { MissionResultSummary } from '../../engine/mission/types';

interface MissionResultsScreenProps {
  result: MissionResultSummary | null;
  nextUnlockedLabel?: string | null;
  onNextMission?: (() => void) | null;
  onRestartMission: () => void;
  onReturnToMenu: () => void;
}

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const MissionResultsScreen: React.FC<MissionResultsScreenProps> = ({
  result,
  nextUnlockedLabel,
  onNextMission,
  onRestartMission,
  onReturnToMenu,
}) => {
  if (!result) {
    return null;
  }

  const isSuccess = result.outcome === 'COMPLETED';

  return (
    <section
      aria-label={isSuccess ? 'Mission Success' : 'Mission Failed'}
      className="fixed inset-0 z-30 flex items-center justify-center overflow-x-hidden bg-[#090c0a]/92 pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))]"
    >
      <div className="max-h-full w-full max-w-xl overflow-y-auto overscroll-contain rounded-xl border border-[#7c9457]/85 bg-gradient-to-b from-[#1d2819] via-[#151d13] to-[#10160f] p-4 text-[#e6e7df] shadow-2xl sm:p-5">
        {/* Outcome Banner Card */}
        <div
          className={`flex items-start gap-3 rounded-lg border p-3.5 shadow-md ${
            isSuccess
              ? 'border-[#5c9963]/85 bg-gradient-to-r from-[#1f3923] via-[#1a2e1c] to-[#132215]'
              : 'border-[#a6534d]/85 bg-gradient-to-r from-[#3a1f1d] via-[#2c1817] to-[#1f1212]'
          }`}
        >
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border ${
              isSuccess
                ? 'border-emerald-500/70 bg-emerald-950/75 text-emerald-300'
                : 'border-red-500/70 bg-red-950/75 text-red-300'
            }`}
          >
            {isSuccess ? (
              <ShieldCheck className="h-6 w-6" />
            ) : (
              <ShieldX className="h-6 w-6" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-widest text-[#f0d588] uppercase">
              SAB-G · MISSION {result.missionNumber} — {result.missionName}
            </p>
            <h1
              className={`mt-0.5 text-xl font-bold tracking-wide sm:text-2xl ${
                isSuccess ? 'text-emerald-200' : 'text-red-200'
              }`}
            >
              {isSuccess ? 'MISSION SUCCESS' : 'MISSION FAILED'}
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-[#dce4d6]">
              {isSuccess
                ? result.successSummary ||
                  'All hostile threats neutralized and extraction confirmed.'
                : result.failureReason ?? 'Operation aborted.'}
            </p>
            {isSuccess && nextUnlockedLabel && (
              <p className="mt-2 inline-block rounded border border-[#c8a951]/75 bg-[#2a331d] px-2.5 py-1 text-xs font-semibold text-[#f3de98]">
                Campaign Unlocked: {nextUnlockedLabel}
              </p>
            )}
          </div>
        </div>

        {/* Performance Summary Metric Cards */}
        <dl className="mt-3.5 grid grid-cols-3 gap-2.5">
          <div className="rounded-lg border border-[#567482]/80 bg-gradient-to-br from-[#1d2b32] to-[#141f24] px-3 py-2.5 shadow-sm">
            <dt className="text-[10px] font-bold tracking-wider text-[#9dd5e6] uppercase">
              Time
            </dt>
            <dd className="mt-1 font-mono text-base font-bold tabular-nums text-white">
              {formatDuration(result.elapsedSec)}
            </dd>
          </div>

          <div className="rounded-lg border border-[#a88f4c]/80 bg-gradient-to-br from-[#322b19] to-[#211d12] px-3 py-2.5 shadow-sm">
            <dt className="text-[10px] font-bold tracking-wider text-[#f0d588] uppercase">
              Hostiles
            </dt>
            <dd className="mt-1 font-mono text-base font-bold tabular-nums text-white">
              {result.enemiesNeutralized} / {result.enemiesTotal}
            </dd>
          </div>

          <div
            className={`rounded-lg border px-3 py-2.5 shadow-sm ${
              (result.missionCategory === 'intel' ? result.intelRecovered : result.hostageRescued)
                ? 'border-[#5a8b56]/80 bg-gradient-to-br from-[#1f3420] to-[#152316]'
                : 'border-[#9e6e44]/80 bg-gradient-to-br from-[#332417] to-[#211810]'
            }`}
          >
            <dt
              className={`text-[10px] font-bold tracking-wider uppercase ${
                (result.missionCategory === 'intel' ? result.intelRecovered : result.hostageRescued)
                  ? 'text-[#b6e2a7]'
                  : 'text-[#f0c088]'
              }`}
            >
              {result.missionCategory === 'intel'
                ? 'Intel'
                : result.escortTotalCount > 1
                  ? result.missionNumber === 4
                    ? 'Civilians'
                    : 'Soldiers'
                  : 'Hostage'}
            </dt>
            <dd
              className={`mt-1 text-xs font-bold tracking-wider sm:text-sm ${
                (result.missionCategory === 'intel' ? result.intelRecovered : result.hostageRescued)
                  ? 'text-emerald-200'
                  : 'text-amber-200'
              }`}
            >
              {result.missionCategory === 'intel'
                ? result.intelRecovered
                  ? 'RECOVERED'
                  : 'NOT SECURED'
                : result.escortTotalCount > 1
                  ? `${result.escortRescuedCount} / ${result.escortTotalCount} RESCUED`
                  : result.hostageRescued
                    ? 'RESCUED'
                    : 'CAPTURED'}
            </dd>
          </div>
        </dl>

        {/* Objectives Summary Card */}
        <div className="mt-3.5 overflow-hidden rounded-lg border border-[#5a7e53]/80 bg-gradient-to-b from-[#1c2a19] to-[#131c12] shadow-sm">
          <div className="border-b border-[#5a7e53]/60 bg-gradient-to-r from-[#283a23] to-[#1d2b1a] px-3.5 py-2">
            <h2 className="text-[11px] font-bold tracking-wider text-[#f0d588] uppercase">
              Objectives Summary
            </h2>
          </div>
          <ul className="space-y-1.5 p-3.5">
            {result.objectives.map((obj) => (
              <li
                key={obj.id}
                className="flex items-center justify-between gap-2 rounded border border-[#2d3d29]/80 bg-[#141d12]/80 px-2.5 py-1.5 text-xs"
              >
                <span className="flex min-w-0 items-center gap-2">
                  {obj.completed ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  ) : (
                    <Circle className="h-4 w-4 shrink-0 text-[#7d8b78]" />
                  )}
                  <span
                    className={`truncate ${
                      obj.completed ? 'font-medium text-white' : 'text-[#9aa896]'
                    }`}
                  >
                    {obj.stepNumber}. {obj.title}
                  </span>
                </span>
                <span
                  className={`shrink-0 font-mono text-[10px] font-bold uppercase ${
                    obj.completed ? 'text-emerald-300' : 'text-[#899785]'
                  }`}
                >
                  {obj.completed ? 'Complete' : 'Incomplete'}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {/* Action Buttons */}
        <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:justify-end">
          <button
            type="button"
            onClick={onReturnToMenu}
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[#567482]/85 bg-gradient-to-r from-[#1e2d33] to-[#162227] px-5 py-2.5 text-xs font-semibold tracking-wider text-[#e2edf1] uppercase transition-colors hover:border-[#8bb3c2] hover:from-[#263a42] hover:to-[#1c2b31] hover:text-white"
          >
            RETURN TO MENU
          </button>

          <button
            type="button"
            onClick={onRestartMission}
            className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border px-5 py-2.5 text-xs font-bold tracking-wider uppercase transition-colors ${
              isSuccess && onNextMission
                ? 'border-[#a88f4c]/80 bg-gradient-to-r from-[#312b19] to-[#232014] text-[#f0e4c6] hover:border-[#d2b35a] hover:from-[#3d3620] hover:to-[#2c2819] hover:text-white'
                : 'border-[#d6b75e] bg-gradient-to-r from-[#4b6236] via-[#3c4f2b] to-[#2c3c20] text-white shadow-md hover:from-[#57723f] hover:to-[#354827]'
            }`}
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#f0d588]" />
            <span>{isSuccess && onNextMission ? 'REPLAY' : 'RESTART MISSION'}</span>
          </button>

          {isSuccess && onNextMission && (
            <button
              type="button"
              onClick={onNextMission}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#d6b75e] bg-gradient-to-r from-[#4b6236] via-[#3c4f2b] to-[#2c3c20] px-5 py-2.5 text-xs font-bold tracking-wider text-white uppercase shadow-md transition-colors hover:from-[#57723f] hover:to-[#354827] active:from-[#384a28]"
            >
              <span>NEXT MISSION</span>
              <ArrowRight className="h-4 w-4 text-[#f2da8d]" />
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
