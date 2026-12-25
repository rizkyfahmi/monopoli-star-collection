import { Pause } from 'lucide-react';

interface HudProps {
  top: number;
  disabled: boolean;
  onPause: () => void;
}

/** Tombol pause bundar di tengah atas, sama dengan minigame 1 & 2. */
export function Hud({ top, disabled, onPause }: HudProps) {
  return (
    <div className="absolute left-1/2 z-30 -translate-x-1/2" style={{ top }}>
      <button
        type="button"
        onClick={onPause}
        disabled={disabled}
        aria-label="Jeda permainan"
        className="flex h-[clamp(32px,7.5cqmin,44px)] w-[clamp(32px,7.5cqmin,44px)] items-center justify-center rounded-full border border-white/[0.12] bg-lava-950/55 text-ash-200 backdrop-blur-md transition-colors hover:border-white/30 hover:text-ash-100 disabled:pointer-events-none disabled:opacity-25"
      >
        <Pause className="size-[clamp(14px,3.6cqmin,18px)]" />
      </button>
    </div>
  );
}

