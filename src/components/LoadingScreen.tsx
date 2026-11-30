import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { LoadingState } from '../engine/types';

interface LoadingScreenProps {
  loading: LoadingState;
  onRetry: () => void;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({ loading, onRetry }) => {
  if (!loading.isLoading && !loading.error) {
    return null;
  }

  const clampedProgress = Math.max(0, Math.min(100, Math.round(loading.progress)));

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-40 flex items-center justify-center overflow-x-hidden bg-[#090c0a] pt-[max(1rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] text-[#e6e7df]"
    >
      <div className="max-h-full w-full max-w-md overflow-y-auto overscroll-contain rounded-xl border border-[#7c9457]/85 bg-gradient-to-b from-[#1f2c1a] via-[#162013] to-[#10160f] p-4 shadow-2xl sm:p-5">
        <div className="mb-3 overflow-hidden rounded-lg border border-[#b4964c]/80 bg-black shadow-md">
          <img
            src="/src/assets/images/sabg_main_logo_1795958318787.jpg"
            alt="SAB-G Shaheen Armed Battalion Group"
            referrerPolicy="no-referrer"
            className="aspect-video max-h-32 w-full object-cover sm:max-h-40"
          />
        </div>

        <div className="rounded-lg border border-[#a88f4c]/75 bg-gradient-to-r from-[#2c3921] via-[#222d1a] to-[#192114] px-3.5 py-2.5 shadow-sm">
          <div className="flex items-baseline justify-between gap-4">
            <h1 className="font-display text-lg font-bold tracking-wider text-white">
              SAB-G
            </h1>
            <span className="font-mono text-xs font-bold text-[#f0d588] tabular-nums">
              {loading.error ? 'Failed' : `${clampedProgress}%`}
            </span>
          </div>

          <p className="mt-0.5 text-xs font-medium text-[#d0dac5]">
            Shaheen Armed Battalion – Group · 3D Engine Initialization
          </p>
        </div>

        {loading.error ? (
          <div className="mt-4">
            <div className="flex items-start gap-3 rounded-lg border border-[#a6534d]/85 bg-gradient-to-r from-[#3a1f1d] to-[#261514] p-3.5 text-sm text-red-100">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-300" />
              <div className="min-w-0">
                <p className="font-semibold text-white">
                  WebGL Initialization Failed
                </p>
                <p className="mt-1 text-xs leading-relaxed text-red-200/90 break-words">
                  {loading.error}
                </p>
              </div>
            </div>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#d6b75e] bg-gradient-to-r from-[#4b6236] to-[#324224] px-4 py-2 text-sm font-semibold text-white transition-colors hover:from-[#57723f] hover:to-[#3b4e2b]"
              >
                <RotateCcw className="h-4 w-4 text-[#f0d588]" />
                <span>Retry Initialization</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4 rounded-lg border border-[#5a7d53]/75 bg-gradient-to-r from-[#1d2b1b] to-[#152014] p-3">
            <div className="h-2 w-full overflow-hidden rounded bg-[#0d140c]">
              <div
                className="h-full bg-gradient-to-r from-[#b89742] to-[#e6ca7a] transition-[width] duration-150 ease-out"
                style={{ width: `${clampedProgress}%` }}
              />
            </div>
            <p className="mt-2 text-xs font-medium text-[#dce6d5]">{loading.stage}</p>
          </div>
        )}

        {loading.warnings.length > 0 && (
          <div className="mt-3 rounded-lg border border-[#9e7d3f]/75 bg-gradient-to-r from-[#2e2616] to-[#1f1a10] p-3">
            <p className="text-xs font-semibold text-[#f0cb7e]">
              Asset Warnings ({loading.warnings.length})
            </p>
            <ul className="mt-1 space-y-1 text-xs text-[#e2d4b4]">
              {loading.warnings.map((warning, idx) => (
                <li key={idx} className="truncate">
                  {warning}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
};
