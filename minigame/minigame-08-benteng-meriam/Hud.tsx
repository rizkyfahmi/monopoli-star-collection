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
    <div className="pointer-events-none absolute left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-1.5" style={{ top }}>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onPause}
          disabled={disabled}
          aria-label="Jeda permainan"
          className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full border border-white/[0.12] bg-lava-950 text-ash-200 transition-colors hover:border-white/30 hover:text-ash-100 disabled:pointer-events-none disabled:text-ash-400 sm:h-11 sm:w-11"
        >
          <Pause size={18} />
        </button>
        <div
          className={[
            'flex h-10 items-center gap-1.5 rounded-full border bg-lava-950 px-3.5 font-display text-lg font-extrabold tabular-nums sm:h-11',
            urgent ? 'border-ember-600 text-ember-400' : 'border-white/[0.12] text-ash-100',
          ].join(' ')}
        >
          <Timer size={15} />
          {formatClock(timeLeft)}
        </div>
      </div>
      <div className="flex items-center gap-1.5">
        {players.map((p) => (
          <div
            key={p.id}
            className="flex h-7 items-center gap-1.5 rounded-full border-2 bg-lava-950 px-2.5 text-[12px] font-bold tabular-nums"
            style={{ borderColor: p.alive ? p.color : '#5b524b', color: p.alive ? p.outline : '#8a7f76' }}
          >
            <span className="font-display text-[11px]" style={{ color: p.alive ? p.color : '#8a7f76' }}>
              {p.shortName}
            </span>
            <Star size={11} fill="currentColor" />
            {p.score}
          </div>
        ))}
      </div>
      {specialsActive > 0 ? (
        <div className="rounded-full border border-ember-500 bg-lava-950 px-2.5 py-0.5 font-display text-[10px] font-extrabold uppercase tracking-[0.14em] text-ember-300">
          Monster raksasa +5 poin!
        </div>
      ) : null}
    </div>
  );
}




