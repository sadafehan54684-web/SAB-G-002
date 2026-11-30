import React from 'react';
import { Gamepad2, LayoutGrid, X } from 'lucide-react';

interface ControlsModalProps {
  open: boolean;
  onOpenHudEditor: () => void;
  onClose: () => void;
}

const TOUCH_CONTROLS = [
  { action: 'Move / Strafe', control: 'Left Virtual Thumbstick' },
  { action: 'Camera Aim / Look', control: 'Drag Screen or Fire Button' },
  { action: 'Fire & Aim', control: 'Hold & Drag Fire Button' },
  { action: 'Optic Aim (ADS)', control: 'Scope Toggle Button' },
  { action: 'Heal Kit', control: 'Heal Button (+55 HP)' },
  { action: 'Sprint / Crouch / Jump', control: 'Right Tactical Action Pad' },
  { action: 'Reload / Fire Mode', control: 'Reload & Auto/Semi Buttons' },
  { action: 'Rescue / Escort Order', control: 'Contextual Rescue Button' },
  { action: 'Camera Zoom', control: 'Two-Finger Pinch' },
] as const;

const KEYBOARD_CONTROLS = [
  { action: 'Move', control: 'W A S D / Arrow Keys' },
  { action: 'Look / Turn', control: 'Click Canvas or Drag Mouse' },
  { action: 'Fire', control: 'Left Click (Hipfire/ADS) / F' },
  { action: 'Aim / Optic', control: 'Right Click / V' },
  { action: 'Heal Kit', control: 'H / 4' },
  { action: 'Sprint', control: 'Shift' },
  { action: 'Crouch', control: 'C / Left Ctrl' },
  { action: 'Jump', control: 'Space' },
  { action: 'Reload / Fire Mode', control: 'R / B' },
  { action: 'Rescue / Interact', control: 'E' },
  { action: 'Zoom', control: 'Mouse Wheel' },
] as const;

export const ControlsModal: React.FC<ControlsModalProps> = ({
  open,
  onOpenHudEditor,
  onClose,
}) => {
  if (!open) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sabg-controls-title"
      className="fixed inset-0 z-40 flex items-center justify-center overflow-x-hidden bg-[#080a09]/85 pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))]"
      onClick={onClose}
    >
      <div
        className="flex max-h-full w-full max-w-xl flex-col overflow-hidden rounded-xl border border-[#7c9457]/80 bg-gradient-to-b from-[#1d2819] via-[#151d13] to-[#10160f] text-[#e6e7df] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#8e8550]/65 bg-gradient-to-r from-[#2c3b22] via-[#222f1c] to-[#182115] px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#b4964c]/70 bg-[#232f1c]">
              <Gamepad2 className="h-4 w-4 text-[#f0d588]" />
            </div>
            <div className="min-w-0">
              <h2
                id="sabg-controls-title"
                className="text-base font-bold tracking-wide text-white"
              >
                Controls
              </h2>
              <p className="truncate text-[11px] text-[#ccd7c4]">
                Mobile touch layout and keyboard/mouse bindings
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close controls"
            className="flex min-h-[42px] min-w-[42px] shrink-0 items-center justify-center rounded-md border border-[#8d9e65]/75 bg-[#1b2518] text-[#dbe2d4] transition-colors hover:border-[#cbb26b] hover:bg-[#263422] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3.5 overflow-y-auto overscroll-contain p-4 sm:p-5">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div className="overflow-hidden rounded-lg border border-[#5e8554]/80 bg-gradient-to-b from-[#1e2d1b] to-[#152014] shadow-sm">
              <div className="border-b border-[#5e8554]/60 bg-gradient-to-r from-[#2b4025] to-[#20301c] px-3 py-2">
                <h3 className="text-xs font-bold tracking-wider text-[#b9e6ab] uppercase">
                  Touch Controls
                </h3>
              </div>
              <dl className="divide-y divide-[#2a3b26]">
                {TOUCH_CONTROLS.map((item) => (
                  <div
                    key={item.action}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <dt className="text-[#e2eadc]">{item.action}</dt>
                    <dd className="text-right font-medium text-[#aed6a1]">
                      {item.control}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="overflow-hidden rounded-lg border border-[#567482]/80 bg-gradient-to-b from-[#1a272d] to-[#141d22] shadow-sm">
              <div className="border-b border-[#567482]/60 bg-gradient-to-r from-[#23363f] to-[#1b2930] px-3 py-2">
                <h3 className="text-xs font-bold tracking-wider text-[#a7dced] uppercase">
                  Keyboard &amp; Mouse
                </h3>
              </div>
              <dl className="divide-y divide-[#273942]">
                {KEYBOARD_CONTROLS.map((item) => (
                  <div
                    key={item.action}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <dt className="text-[#dfeaee]">{item.action}</dt>
                    <dd className="text-right font-mono text-[11px] font-semibold text-[#f0d588]">
                      {item.control}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#a88f4c]/80 bg-gradient-to-r from-[#2f2a19] via-[#242216] to-[#1a1a12] px-3.5 py-3 shadow-sm">
            <p className="min-w-0 flex-1 text-xs font-medium text-[#e6dec6]">
              Adjust touch button positions and scale in the Custom HUD Editor.
            </p>
            <button
              type="button"
              onClick={onOpenHudEditor}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-md border border-[#d2b35a] bg-gradient-to-r from-[#455a32] to-[#314124] px-4 py-2 text-xs font-semibold text-white transition-colors hover:from-[#526b3c] hover:to-[#3b4e2b] whitespace-nowrap shrink-0"
            >
              <LayoutGrid className="h-3.5 w-3.5 text-[#f0d588]" />
              <span>Customize Touch HUD</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
