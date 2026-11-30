import React from 'react';
import { Info, Shield, X } from 'lucide-react';

interface AboutModalProps {
  open: boolean;
  version: string;
  onOpenInsignia: () => void;
  onClose: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({
  open,
  version,
  onOpenInsignia,
  onClose,
}) => {
  if (!open) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sabg-about-title"
      className="fixed inset-0 z-40 flex items-center justify-center overflow-x-hidden bg-[#080a09]/85 pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))]"
      onClick={onClose}
    >
      <div
        className="flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-xl border border-[#7c9457]/80 bg-gradient-to-b from-[#1d2819] via-[#151d13] to-[#10160f] text-[#e6e7df] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#8e8550]/65 bg-gradient-to-r from-[#2c3b22] via-[#222f1c] to-[#182115] px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#b4964c]/70 bg-[#232f1c]">
              <Info className="h-4 w-4 text-[#f0d588]" />
            </div>
            <div className="min-w-0">
              <h2
                id="sabg-about-title"
                className="text-base font-bold tracking-wide text-white"
              >
                About SAB-G
              </h2>
              <p className="truncate text-[11px] text-[#ccd7c4]">
                Shaheen Armed Battalion – Group
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close about"
            className="flex min-h-[42px] min-w-[42px] shrink-0 items-center justify-center rounded-md border border-[#8d9e65]/75 bg-[#1b2518] text-[#dbe2d4] transition-colors hover:border-[#cbb26b] hover:bg-[#263422] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3.5 overflow-y-auto overscroll-contain p-4 sm:p-5">
          {/* Unit Identity Military Card */}
          <div className="flex items-center gap-3.5 rounded-lg border border-[#b4964c]/80 bg-gradient-to-r from-[#2d3a21] via-[#232f1a] to-[#192214] p-3.5 shadow-md">
            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-md border border-[#cbb26b]/75 bg-black shadow-md">
              <img
                src="/src/assets/images/sabg_shield_emblem_1795958318878.jpg"
                alt="SAB-G Shield Emblem"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-xl font-bold tracking-wide text-white">
                SAB-G
              </h3>
              <p className="text-xs font-semibold text-[#f0d588]">
                Shaheen Armed Battalion – Group
              </p>
              <p className="mt-1 text-[11px] text-[#cfe0c8]">
                {version} · Mobile-Optimized 3D Tactical Action
              </p>
            </div>
          </div>

          {/* Operational Overview Card */}
          <div className="space-y-2.5 rounded-lg border border-[#5a7d53]/80 bg-gradient-to-br from-[#1d2c1e] to-[#152016] p-3.5 text-xs leading-relaxed text-[#dbe6d6] shadow-sm">
            <p className="text-[11px] font-bold tracking-wider text-[#b6e2a7] uppercase">
              Operational Overview
            </p>
            <p>
              SAB-G is a third-person tactical rescue shooter designed for compact
              mobile performance and responsive combat across hostage rescue and
              squad extraction operations.
            </p>
            <p>
              Deploy with the VX-4 Tactical Carbine, clear hostile compound
              sectors, secure stranded personnel, and hold extraction landing
              zones under pressure.
            </p>
          </div>

          {/* Footer Note + Official Insignia Card */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#a88f4c]/80 bg-gradient-to-r from-[#2f2a19] via-[#242216] to-[#1a1a12] px-3.5 py-3 shadow-sm">
            <span className="min-w-0 flex-1 text-[11px] font-medium text-[#e6dec6]">
              Graphics presets (LOW / MEDIUM / HIGH) available in Settings.
            </span>
            <button
              type="button"
              onClick={onOpenInsignia}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-md border border-[#d2b35a] bg-gradient-to-r from-[#455a32] to-[#314124] px-4 py-2 text-xs font-semibold text-white transition-colors hover:from-[#526b3c] hover:to-[#3b4e2b] whitespace-nowrap shrink-0"
            >
              <Shield className="h-3.5 w-3.5 text-[#f0d588]" />
              <span>View Official Insignia</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
