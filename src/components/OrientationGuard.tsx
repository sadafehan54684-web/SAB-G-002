import React from 'react';
import { Smartphone } from 'lucide-react';
import { OrientationMode } from '../engine/types';

interface OrientationGuardProps {
  orientation: OrientationMode;
  isTouchDevice: boolean;
  dismissed: boolean;
  onDismiss: () => void;
}

/**
 * Advises landscape orientation on mobile/touch devices in portrait mode,
 * while permitting dismissal so users and browser tests are never blocked.
 */
export const OrientationGuard: React.FC<OrientationGuardProps> = ({
  orientation,
  isTouchDevice,
  dismissed,
  onDismiss,
}) => {
  if (!isTouchDevice || orientation === 'landscape' || dismissed) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center overflow-x-hidden bg-[#080a09]/92 pt-[max(1rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] text-[#e6e7df]">
      <div className="max-h-full w-full max-w-sm overflow-y-auto overscroll-contain rounded-xl border border-[#7c9457]/85 bg-gradient-to-b from-[#1f2c1a] via-[#162013] to-[#10160f] p-5 text-center shadow-2xl">
        <div className="rounded-lg border border-[#a88f4c]/80 bg-gradient-to-r from-[#2e3a21] via-[#242e1a] to-[#1a2214] p-4 shadow-md">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg border border-[#c8a951]/75 bg-[#232f1c] text-[#f0d588]">
            <Smartphone className="h-6 w-6 rotate-90" />
          </div>
          <h2 className="mt-3 text-base font-bold text-white">
            Landscape Orientation Recommended
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[#dbe4d4]">
            Rotate your device horizontally for wider tactical visibility and dual-thumb touch controls.
          </p>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          className="mt-4 min-h-[44px] w-full rounded-lg border border-[#d6b75e] bg-gradient-to-r from-[#4b6236] via-[#3c4f2b] to-[#2c3c20] px-4 py-2 text-xs font-bold tracking-wider text-white uppercase shadow-md transition-colors hover:from-[#57723f] hover:to-[#354827]"
        >
          Continue in Portrait
        </button>
      </div>
    </div>
  );
};
