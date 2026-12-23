import { seatFor } from '../../src/utils/playerSetup';
import { Coins, Pause, Timer } from 'lucide-react';
import type { PlayerHudInfo, PlayerId } from './types';

interface HudProps {
  top: number;
  safeLeft: number;
  safeRight: number;
  players: PlayerHudInfo[];
  timeLeft: number;
  overtime: boolean;
  /** Pemain dengan skor tertinggi (tanpa seri), untuk sorotan. */
  leaderId: PlayerId | null;
  pauseDisabled: boolean;
  onPause: () => void;
}

export const formatClock = (seconds: number): string => {
  const total = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(total / 60);
  return `${minutes}:${String(total % 60).padStart(2, '0')}`;
};

function ScoreChip({ player, leader }: { player: PlayerHudInfo; leader: boolean }) {
  return (
    <div
      className="flex items-center gap-1.5 rounded-full border bg-lava-950/80 py-1 pl-1.5 pr-2.5"
      style={{ borderColor: leader ? '#facc15' : `${player.color}66` }}
    >
      <span
        className="flex h-6 w-6 items-center justify-center rounded-full font-display text-[10px] font-extrabold text-lava-950"
        style={{ background: player.color }}
      >
        {player.shortName.replace('P', '')}
      </span>
      <Coins size={13} className="text-amber-300" aria-hidden />
      {/* `key` memicu animasi membal setiap skor berubah. */}
      <span
        key={player.score}
        className="animate-score-bump min-w-[1.4ch] text-right font-display text-base font-extrabold tabular-nums leading-none text-ash-100"
      >
        {player.score}
      </span>
    </div>
  );
}

/**
 * Baris atas: skor P1/P3 di kiri, tombol jeda + timer di tengah, skor P2/P4 di kanan.
 * Tombol jeda sama dengan minigame 1 & 2.
 */
export function Hud({
  top,
  safeLeft,
  safeRight,
  players,
  timeLeft,
  overtime,
  leaderId,
  pauseDisabled,
  onPause,
}: HudProps) {
  const onLeft = (id: string) => seatFor(id)?.endsWith('left') ?? (id === 'player-1' || id === 'player-3');
  const left = players.filter((p) => onLeft(p.id));
  const right = players.filter((p) => !onLeft(p.id));
  const urgent = timeLeft <= 10;

  return (
    <div
      className="pointer-events-none absolute inset-x-0 z-30 flex items-start justify-between gap-2"
      style={{ top, paddingLeft: safeLeft + 12, paddingRight: safeRight + 12 }}
    >
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        {left.map((player) => (
          <ScoreChip key={player.id} player={player} leader={player.id === leaderId} />
        ))}
      </div>

      <div className="pointer-events-auto flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={onPause}
          disabled={pauseDisabled}
          aria-label="Jeda permainan"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-white/[0.12] bg-lava-950/55 text-ash-200 backdrop-blur-md transition-colors hover:border-white/30 hover:text-ash-100 disabled:pointer-events-none disabled:opacity-25"
        >
          <Pause size={18} />
        </button>
        <div
          className={`flex h-10 items-center gap-1.5 rounded-full border bg-lava-950/80 px-3 sm:h-11 ${
            urgent ? 'animate-timer-pulse border-rose-400/70 text-rose-300' : 'border-white/[0.12] text-ash-100'
          }`}
        >
          <Timer size={15} aria-hidden className={urgent ? 'text-rose-300' : 'text-ember-400'} />
          <span className="font-display text-lg font-extrabold tabular-nums leading-none">
            {formatClock(timeLeft)}
          </span>
          {overtime ? (
            <span className="rounded bg-ember-500 px-1 py-0.5 font-display text-[9px] font-extrabold uppercase leading-none tracking-wider text-lava-950">
              OT
            </span>
          ) : null}
        </div>
      </div>

      <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
        {right.map((player) => (
          <ScoreChip key={player.id} player={player} leader={player.id === leaderId} />
        ))}
      </div>
    </div>
  );
}



