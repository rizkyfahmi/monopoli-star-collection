import { Pause, Star, Timer } from 'lucide-react';
import { formatClock } from './format';
import type { PlayerUi } from './types';

interface HudProps {
  top: number;
  disabled: boolean;
  timeLeft: number;
  players: PlayerUi[];
  specialsActive: number;
  onPause: () => void;
}

/** Tombol pause bundar di tengah atas (sama dengan minigame 1 & 2) + timer + skor. */
export function Hud({ top, disabled, timeLeft, players, specialsActive, onPause }: HudProps) {
  const urgent = timeLeft <= 15;
  return (
    <div className="pointer-events-none absolute left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-1" style={{ top }}>
      <div className="flex items-center gap-[clamp(6px,1.5cqmin,8px)]">
        <button
          type="button"
          onClick={onPause}
          disabled={disabled}
          aria-label="Jeda permainan"
          className="pointer-events-auto flex h-[clamp(30px,7.2cqmin,44px)] w-[clamp(30px,7.2cqmin,44px)] items-center justify-center rounded-full border border-white/[0.12] bg-lava-950 text-ash-200 transition-colors hover:border-white/30 hover:text-ash-100 disabled:pointer-events-none disabled:text-ash-400"
        >
          <Pause className="size-[clamp(13px,3.4cqmin,18px)]" />
        </button>
        <div
          className={[
            'flex h-[clamp(30px,7.2cqmin,44px)] items-center gap-1.5 rounded-full border bg-lava-950 px-[clamp(9px,2.2cqmin,14px)] font-display text-[clamp(13px,3.2cqmin,18px)] font-extrabold tabular-nums',
            urgent ? 'border-ember-600 text-ember-400' : 'border-white/[0.12] text-ash-100',
          ].join(' ')}
        >
          <Timer className="size-[clamp(12px,2.8cqmin,15px)]" />
          {formatClock(timeLeft)}
        </div>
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
            <Star className="size-[clamp(9px,2cqmin,11px)]" fill="currentColor" />
            {p.score}
          </div>
        ))}
      </div>
      {specialsActive > 0 ? (
        <div className="rounded-full border border-ember-500 bg-lava-950 px-2 py-0.5 font-display text-[clamp(8px,1.8cqmin,10px)] font-extrabold uppercase tracking-[0.12em] text-ember-300">
          Monster raksasa +5 poin!
        </div>
      ) : null}
    </div>
  );
}


