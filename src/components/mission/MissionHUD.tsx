import React, { useState } from 'react';
import { Check, ChevronDown, ChevronUp, MapPin, ShieldCheck } from 'lucide-react';
import { MissionHudSnapshot, MissionLifecycleState } from '../../engine/mission/types';

interface MissionHUDProps {
  visible: boolean;
  snapshot: MissionHudSnapshot | null;
  onSkipInsertion?: () => void;
}

function formatMissionTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const MissionHUD: React.FC<MissionHUDProps> = ({
  visible,
  snapshot,
  onSkipInsertion,
}) => {
  const [expanded, setExpanded] = useState(false);

  if (
    !visible ||
    !snapshot ||
    (snapshot.lifecycle !== MissionLifecycleState.ACTIVE &&
      snapshot.lifecycle !== MissionLifecycleState.PAUSED)
  ) {
    return null;
  }

  const activeObj =
    snapshot.objectives[snapshot.activeObjectiveIndex] ??
    snapshot.objectives[snapshot.objectives.length - 1];

  return (
    <aside
      aria-label="Mission Objectives"
      className="pointer-events-auto fixed top-[max(0.5rem,env(safe-area-inset-top))] right-[calc(max(0.5rem,env(safe-area-inset-right))+46px)] left-[calc(max(0.5rem,env(safe-area-inset-left))+126px)] z-20 rounded-md border border-[#8e8550]/85 bg-gradient-to-r from-[#22301b]/94 via-[#1a2516]/94 to-[#141c11]/94 px-2 py-1 text-[11px] text-[#e6e4dc] shadow-md md:right-auto md:left-1/2 md:w-[min(38vw,256px)] md:-translate-x-1/2 md:px-2.5 md:py-1.5"
    >
      {/* Compact Objective Row */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          {activeObj ? (
            <span className="truncate font-semibold text-white">
              {activeObj.stepNumber}/{snapshot.objectives.length} · {activeObj.title}
            </span>
          ) : (
            <span className="truncate font-semibold text-white">
              {snapshot.missionName}
            </span>
          )}
          {activeObj?.progressText && (
            <span className="shrink-0 font-mono text-[10px] font-bold tabular-nums text-amber-300">
              {activeObj.progressText}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <span className="font-mono text-[10px] font-semibold tabular-nums text-[#c2b280]">
            {formatMissionTimer(snapshot.elapsedSec)}
          </span>

          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setExpanded((prev) => !prev)}
            aria-label={expanded ? 'Collapse mission checklist' : 'Expand mission checklist'}
            aria-expanded={expanded}
            className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#323d30] bg-[#151c17] text-[#a7b5a3] hover:text-white"
          >
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Helicopter Insertion Banner + Skip Action */}
      {snapshot.insertionActive && (
        <div className="mt-1 flex items-center justify-between gap-2 border-t border-[#242e23] pt-1 text-[10px]">
          <span className="truncate font-semibold tracking-wide text-[#9dd5e6] uppercase">
            Air Assault Insertion · {snapshot.squadCount} Soldiers
          </span>
          {onSkipInsertion && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onSkipInsertion}
              className="shrink-0 rounded border border-[#c8ab5d]/80 bg-[#2b3722] px-2 py-0.5 text-[9px] font-bold tracking-wider text-[#f3de98] uppercase hover:bg-[#3a4b2d]"
            >
              Skip
            </button>
          )}
        </div>
      )}

      {/* Compact Escort Status row for Mission 2 (Soldiers) & Mission 4 (Civilians) */}
      {snapshot.escortTotalCount > 1 && !snapshot.extractionUnlocked && !snapshot.insertionActive && (
        <div className="mt-0.5 flex items-center justify-between gap-2 text-[10px] text-[#a7b5a3]">
          <span className="truncate">
            {snapshot.missionNumber === 4 ? 'Civilians' : 'Friendly Soldiers'}
            {snapshot.squadCount > 1 ? ` · Squad ${snapshot.squadCount}` : ''}
          </span>
          <span
            className={`shrink-0 font-mono font-semibold tabular-nums ${
              snapshot.escortRescuedCount >= snapshot.escortTotalCount
                ? 'text-emerald-300'
                : 'text-[#c2b280]'
            }`}
          >
            {snapshot.escortRescuedCount}/{snapshot.escortTotalCount} Rescued
          </span>
        </div>
      )}

      {/* Compact Intel Download Progress Bar for Mission 3 */}
      {snapshot.missionCategory === 'intel' &&
        !snapshot.intelRecovered &&
        snapshot.intelDownloadProgress > 0 && (
          <div className="mt-1 space-y-0.5">
            <div className="flex items-center justify-between text-[10px] text-sky-300">
              <span className="truncate font-semibold">Downloading Encrypted Intel</span>
              <span className="shrink-0 font-mono font-bold tabular-nums">
                {Math.round(snapshot.intelDownloadProgress * 100)}%
              </span>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-black/50">
              <div
                style={{ transform: `scaleX(${snapshot.intelDownloadProgress})` }}
                className="h-full w-full origin-left bg-sky-400"
              />
            </div>
          </div>
        )}

      {/* Compact Extraction Bar when unlocked */}
      {snapshot.extractionUnlocked && (
        <div className="mt-1 flex items-center justify-between gap-2 border-t border-[#242e23] pt-1 text-[10px]">
          <span className="flex min-w-0 items-center gap-1 truncate font-semibold text-emerald-300">
            <MapPin className="h-2.5 w-2.5 shrink-0" />
            <span className="truncate">{snapshot.extractionStatusText}</span>
          </span>
          <span className="shrink-0 font-mono tabular-nums text-emerald-200">
            {Math.max(0, Math.round(snapshot.extractionDistanceMeters))}m
          </span>
        </div>
      )}

      {snapshot.extractionUnlocked && snapshot.extractionProgress > 0 && (
        <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-black/50">
          <div
            style={{ transform: `scaleX(${snapshot.extractionProgress})` }}
            className="h-full w-full origin-left bg-emerald-400"
          />
        </div>
      )}

      {/* Expandable Details & Checklist */}
      {expanded && (
        <div className="mt-1.5 max-h-[45dvh] space-y-1.5 overflow-y-auto border-t border-[#242e23] pt-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[10px] font-semibold tracking-wider text-[#c2b280] uppercase">
              {snapshot.missionName}
            </span>
            <span
              className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold tracking-wide ${
                snapshot.missionCategory === 'intel'
                  ? snapshot.intelRecovered
                    ? 'border border-emerald-700/60 bg-emerald-950/90 text-emerald-300'
                    : 'border border-[#384235] bg-[#1a1f1b] text-[#c2b280]'
                  : snapshot.hostageRescued
                    ? 'border border-emerald-700/60 bg-emerald-950/90 text-emerald-300'
                    : 'border border-[#384235] bg-[#1a1f1b] text-[#c2b280]'
              }`}
            >
              {snapshot.missionCategory === 'intel'
                ? snapshot.intelRecovered
                  ? 'INTEL SECURED'
                  : 'INTEL CLASSIFIED'
                : snapshot.escortTotalCount > 1
                  ? `${snapshot.missionNumber === 4 ? 'CIVILIANS' : 'SOLDIERS'} ${snapshot.escortRescuedCount}/${snapshot.escortTotalCount}`
                  : snapshot.hostageRescued
                    ? 'VIP RESCUED'
                    : 'VIP CAPTURED'}
            </span>
          </div>

          {activeObj?.description && (
            <p className="text-[10px] leading-snug text-[#a7b5a3]">
              {activeObj.description}
            </p>
          )}

          <ul className="space-y-1 border-t border-[#242e23] pt-1">
            {snapshot.objectives.map((obj) => (
              <li
                key={obj.id}
                className={`flex items-center justify-between gap-2 text-[10px] ${
                  obj.completed
                    ? 'text-emerald-300/85'
                    : obj.active
                      ? 'font-semibold text-white'
                      : 'text-[#6e7b6b]'
                }`}
              >
                <span className="flex items-center gap-1.5 truncate">
                  {obj.completed ? (
                    <Check className="h-3 w-3 shrink-0 text-emerald-400" />
                  ) : obj.active ? (
                    <ShieldCheck className="h-3 w-3 shrink-0 text-[#c2b280]" />
                  ) : (
                    <span className="inline-block h-3 w-3 shrink-0 text-center font-mono text-[10px]">
                      {obj.stepNumber}
                    </span>
                  )}
                  <span className="truncate">{obj.title}</span>
                </span>
                {obj.progressText && (
                  <span className="shrink-0 font-mono text-[10px] tabular-nums">
                    {obj.progressText}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
};
