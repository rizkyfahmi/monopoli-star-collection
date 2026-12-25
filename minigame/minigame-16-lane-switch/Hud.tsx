import { Heart, Pause } from 'lucide-react';
import type { PlayerHudInfo } from './types';

interface HudProps {
  top: number;
  disabled: boolean;
  players: PlayerHudInfo[];
  onPause: () => void;
}

/** Tombol jeda bundar di tengah atas + nyawa (hati) tiap pemain. */
export function Hud({ top, disabled, players, onPause }: HudProps) {
  return (
    <div className="pointer-events-none absolute left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-1" style={{ top }}>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onPause}
          disabled={disabled}
          aria-label="Jeda permainan"
          className="pointer-events-auto flex h-[clamp(30px,7.2cqmin,44px)] w-[clamp(30px,7.2cqmin,44px)] items-center justify-center rounded-full border border-white/[0.12] bg-lava-950 text-ash-200 transition-colors hover:border-white/30 hover:text-ash-100 disabled:pointer-events-none disabled:text-ash-400"
        >
          <Pause className="size-[clamp(13px,3.4cqmin,18px)]" />
        </button>
      </div>
      <div className="flex items-center gap-1">
        {players.map((p) => (
          <div
            key={p.id}
            className="flex h-[clamp(21px,5cqmin,28px)] items-center gap-1 rounded-full border-2 bg-lava-950 px-[clamp(6px,1.5cqmin,10px)] text-[clamp(10px,2.2cqmin,12px)] font-bold tabular-nums"
            style={{ borderColor: p.alive ? p.color : '#5b524b', color: p.alive ? p.outline : '#8a7f76' }}
          >
            <span className="font-display text-[clamp(9px,2cqmin,11px)]" style={{ color: p.alive ? p.color : '#8a7f76' }}>
              {p.shortName}
            </span>
            <span className="flex items-center gap-0.5">
              {Array.from({ length: p.maxHp }, (_, i) => (
                <Heart key={i} className="size-[clamp(8px,1.9cqmin,10px)]" fill={i < p.hp ? 'currentColor' : 'none'} />
              ))}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
