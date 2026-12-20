import { Menu as MenuIcon, RotateCcw, Skull, Star, Trophy } from 'lucide-react';
import { useMemo } from 'react';
import { Confetti } from './Confetti';
import type { PlayerHudInfo } from './types';

interface WinBoardProps {
  players: PlayerHudInfo[];
  winnerId: string | null;
  onRestart: () => void;
  onMenu: () => void;
}

export function WinBoard({ players, winnerId, onRestart, onMenu }: WinBoardProps) {
  const winner = players.find((p) => p.id === winnerId) ?? null;
  const color = winner?.color ?? '#FFB13D';
  const ranking = useMemo(
    () =>
      [...players].sort(
        (a, b) => Number(b.id === winnerId) - Number(a.id === winnerId) || b.score - a.score || b.distance - a.distance,
      ),
    [players, winnerId],
  );
  const confetti = useMemo(() => ['#FFD36E', '#FFF3C4', color], [color]);

  return (
    <div className="absolute inset-0 z-40 flex overflow-y-auto bg-black/70 px-4 py-3 backdrop-blur-sm">
      <Confetti colors={confetti} pieces={64} />
      <div className="relative m-auto w-full max-w-md">
        <div
          className="animate-banner-in border-y-[3px] bg-[linear-gradient(140deg,rgba(56,31,25,0.99),rgba(15,8,8,0.99))] px-5 py-3 text-center shadow-[0_30px_80px_rgba(0,0,0,0.7)]"
          style={{ borderColor: color }}
        >
          <Trophy size={22} className="mx-auto" style={{ color }} />
          <h2 className="mt-1 font-display text-[clamp(1.7rem,6vw,2.8rem)] font-extrabold uppercase leading-none tracking-[-0.045em] text-ash-100">
            <span style={{ color }}>{winner?.name ?? 'Seri'}</span> {winner ? 'Winner!' : '!'}
          </h2>
        </div>
        <ol className="mt-3 flex flex-col gap-1.5">
          {ranking.map((row, index) => (
            <li
              key={row.id}
              className="flex items-center gap-3 border border-white/[0.12] bg-lava-950/90 px-3 py-1.5"
              style={row.id === winnerId ? { borderColor: row.color } : undefined}
            >
              <span className="w-5 text-center font-display text-sm font-extrabold tabular-nums text-ash-300">{index + 1}</span>
              <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: row.color }} />
              <span className="flex-1 font-display text-sm font-extrabold uppercase tracking-[0.04em] text-ash-100">{row.name}</span>
              {row.id === winnerId ? (
                <Trophy size={14} style={{ color: row.outline }} />
              ) : !row.alive ? (
                <Skull size={14} className="text-ash-300" />
              ) : null}
              <span className="flex items-center gap-1 font-display text-sm font-bold tabular-nums text-ash-100">
                <Star size={12} fill="currentColor" />
                {row.score}
              </span>
              <span className="w-14 text-right text-[11px] font-semibold tabular-nums text-ash-300">{Math.floor(row.distance)} m</span>
            </li>
          ))}
        </ol>
        <div className="mt-3 flex flex-col gap-2">
          <button
            type="button"
            onClick={onRestart}
            autoFocus
            className="flex w-full items-center justify-center gap-2 bg-ember-500 px-5 py-3 font-display text-[12px] font-extrabold uppercase tracking-[0.1em] text-lava-950 transition-colors hover:bg-ember-400"
          >
            <RotateCcw size={15} />
            Main lagi
          </button>
          <button
            type="button"
            onClick={onMenu}
            className="flex w-full items-center justify-center gap-2 border border-white/[0.12] bg-white/[0.04] px-5 py-3 font-display text-[12px] font-extrabold uppercase tracking-[0.1em] text-ash-200 transition-colors hover:border-white/[0.28] hover:bg-white/[0.07]"
          >
            <MenuIcon size={15} />
            Menu
          </button>
        </div>
      </div>
    </div>
  );
}
