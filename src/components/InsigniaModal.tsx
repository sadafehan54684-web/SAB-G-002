import React from 'react';
import { Download, Shield, X } from 'lucide-react';

interface InsigniaModalProps {
  open: boolean;
  onClose: () => void;
}

const BRAND_ASSETS = [
  {
    id: 'main-logo',
    title: '1. Main SAB-G Game Logo',
    subtitle: 'Official title lockup · SHAHEEN ARMED BATTALION – GROUP',
    src: '/src/assets/images/sabg_main_logo_1795958318787.jpg',
    filename: 'sabg-main-logo.jpg',
    aspectClass: 'aspect-video',
  },
  {
    id: 'shield-emblem',
    title: '2. Official Shaheen Shield Emblem',
    subtitle: 'Special forces tactical unit insignia · 3D metallic crest',
    src: '/src/assets/images/sabg_shield_emblem_1795958318878.jpg',
    filename: 'sabg-shaheen-shield-emblem.jpg',
    aspectClass: 'aspect-square',
  },
  {
    id: 'app-icon',
    title: '3. Android App Icon Emblem',
    subtitle: 'High-contrast isolated crest for mobile launcher sizes',
    src: '/src/assets/images/sabg_app_icon_1795958319545.jpg',
    filename: 'sabg-android-app-icon.jpg',
    aspectClass: 'aspect-square',
  },
] as const;

export const InsigniaModal: React.FC<InsigniaModalProps> = ({ open, onClose }) => {
  if (!open) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sabg-insignia-title"
      className="fixed inset-0 z-40 flex items-center justify-center overflow-x-hidden bg-[#080a09]/85 pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))]"
      onClick={onClose}
    >
      <div
        className="flex max-h-full w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#7c9457]/80 bg-gradient-to-b from-[#1d2819] via-[#151d13] to-[#10160f] text-[#e6e7df] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Card */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#8e8550]/65 bg-gradient-to-r from-[#2c3b22] via-[#222f1c] to-[#182115] px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#c8a951]/75 bg-[#24321c] text-[#f0d588]">
              <Shield className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="sabg-insignia-title"
                className="truncate text-sm font-bold tracking-wider text-white sm:text-base"
              >
                SAB-G OFFICIAL BRANDING &amp; INSIGNIA
              </h2>
              <p className="truncate text-[11px] font-semibold tracking-wide text-[#d8be74] sm:text-xs">
                SHAHEEN ARMED BATTALION – GROUP
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close insignia modal"
            className="inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-md border border-[#8d9e65]/75 bg-[#1b2518] text-[#dbe2d4] transition-colors hover:border-[#cbb26b] hover:bg-[#263422] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-5">
          {/* Main Title Logo Card */}
          <div className="rounded-xl border border-[#a88f4c]/80 bg-gradient-to-b from-[#29331d] to-[#192013] p-3 shadow-md">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#8e8550]/55 bg-[#1b2315] px-3 py-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white">
                  {BRAND_ASSETS[0].title}
                </h3>
                <p className="text-xs text-[#d0dac5]">{BRAND_ASSETS[0].subtitle}</p>
              </div>
              <a
                href={BRAND_ASSETS[0].src}
                download={BRAND_ASSETS[0].filename}
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-md border border-[#d2b35a] bg-gradient-to-r from-[#455a32] to-[#314124] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:from-[#526b3c] hover:to-[#3b4e2b]"
              >
                <Download className="h-3.5 w-3.5 text-[#f0d588]" />
                <span>Download</span>
              </a>
            </div>
            <div className="overflow-hidden rounded-lg border border-[#5f7248]/70 bg-black">
              <img
                src={BRAND_ASSETS[0].src}
                alt="SAB-G Shaheen Armed Battalion Group official game logo"
                referrerPolicy="no-referrer"
                className="aspect-video w-full object-contain"
              />
            </div>
          </div>

          {/* Shield Emblem & Android App Icon Cards */}
          <div className="grid gap-4 md:grid-cols-2">
            {BRAND_ASSETS.slice(1).map((asset) => (
              <div
                key={asset.id}
                className="flex flex-col rounded-xl border border-[#5a7d53]/80 bg-gradient-to-b from-[#1e2d1b] to-[#152014] p-3 shadow-md"
              >
                <div className="mb-2.5 flex items-start justify-between gap-2 rounded-lg border border-[#4c6b46]/70 bg-[#172315] px-3 py-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-white">{asset.title}</h3>
                    <p className="text-xs text-[#cde0c5]">{asset.subtitle}</p>
                  </div>
                  <a
                    href={asset.src}
                    download={asset.filename}
                    className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-md border border-[#d2b35a] bg-gradient-to-r from-[#455a32] to-[#314124] px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:from-[#526b3c] hover:to-[#3b4e2b]"
                  >
                    <Download className="h-3.5 w-3.5 text-[#f0d588]" />
                    <span>Save</span>
                  </a>
                </div>

                <div className="overflow-hidden rounded-lg border border-[#546b4c]/70 bg-black">
                  <img
                    src={asset.src}
                    alt={asset.title}
                    referrerPolicy="no-referrer"
                    className="aspect-square w-full object-cover"
                  />
                </div>

                {asset.id === 'app-icon' && (
                  <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-[#a88f4c]/75 bg-gradient-to-r from-[#2c2818] to-[#1e1c12] px-3 py-2">
                    <span className="text-xs font-semibold text-[#efe4c6]">
                      Android Launcher Scale Preview
                    </span>
                    <div className="flex items-center gap-3">
                      <div className="flex flex-col items-center gap-1">
                        <img
                          src={asset.src}
                          alt="72px Android app icon preview"
                          referrerPolicy="no-referrer"
                          className="h-12 w-12 rounded-xl border border-[#b4964c] object-cover shadow-md"
                        />
                        <span className="font-mono text-[10px] text-[#e0d4ad]">48dp</span>
                      </div>
                      <div className="flex flex-col items-center gap-1">
                        <img
                          src={asset.src}
                          alt="36px Android small icon preview"
                          referrerPolicy="no-referrer"
                          className="h-8 w-8 rounded-lg border border-[#b4964c] object-cover shadow-md"
                        />
                        <span className="font-mono text-[10px] text-[#e0d4ad]">32dp</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
