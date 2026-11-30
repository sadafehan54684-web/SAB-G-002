import React from 'react';
import { Home, Play, RotateCcw } from 'lucide-react';

interface PauseMenuProps {
  open: boolean;
  missionLabel?: string;
  onResume: () => void;
  onRestart: () => void;
  onReturnToMenu: () => void;
}

export const PauseMenu: React.FC<PauseMenuProps> = ({
  open,
  missionLabel = 'Active Operation',
  onResume,
  onRestart,
  onReturnToMenu,
}) => {
  if (!open) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-menu-title"
      className="fixed inset-0 z-30 flex items-center justify-center overflow-x-hidden bg-[#080a09]/82 pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))]"
    >
      <div className="max-h-full w-full max-w-xs overflow-y-auto overscroll-contain rounded-xl border border-[#7c9457]/80 bg-gradient-to-b from-[#1e2a19] via-[#162013] to-[#11170f] p-4 text-[#e6e7df] shadow-2xl">
        <div className="rounded-lg border border-[#b4964c]/80 bg-gradient-to-r from-[#2e3c23] via-[#232f1b] to-[#192214] p-3 text-center shadow-md">
          <p className="text-[10px] font-bold tracking-wider text-[#f0d588] uppercase">
            {missionLabel}
          </p>
          <h2 id="pause-menu-title" className="mt-0.5 text-base font-bold text-white">
            Game Paused
          </h2>
        </div>

        <div className="mt-3.5 flex flex-col gap-2">
          <button
            type="button"
            onClick={onResume}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#d6b75e] bg-gradient-to-r from-[#4b6236] via-[#3c4f2b] to-[#2c3c20] px-4 py-2 text-xs font-bold tracking-wider text-white uppercase shadow-md transition-colors hover:from-[#57723f] hover:to-[#354827] active:from-[#384a28]"
          >
            <Play className="h-3.5 w-3.5 fill-current text-[#f2da8d]" />
            <span>Resume Mission</span>
          </button>

          <button
            type="button"
            onClick={onRestart}
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-[#a88f4c]/80 bg-gradient-to-r from-[#312b19] to-[#232014] px-4 py-2 text-xs font-semibold text-[#efe4c6] transition-colors hover:border-[#d2b35a] hover:from-[#3d3620] hover:to-[#2c2819] hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#f0d588]" />
            <span>Restart Mission</span>
          </button>

          <button
            type="button"
            onClick={onReturnToMenu}
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-[#567482]/80 bg-gradient-to-r from-[#1d2b31] to-[#152024] px-4 py-2 text-xs font-semibold text-[#dce8ec] transition-colors hover:border-[#8bb3c2] hover:from-[#263840] hover:to-[#1b292e] hover:text-white"
          >
            <Home className="h-3.5 w-3.5 text-[#93c7d8]" />
            <span>Return to Main Menu</span>
          </button>
        </div>
      </div>
    </div>
  );
};
