import { Menu as MenuIcon, RotateCcw, Trophy } from 'lucide-react';
import { useMemo } from 'react';
import type { MatchResult } from './types';
import { formatSeconds } from './format';
import { Confetti } from './Confetti';

const CAUSE_LABEL = {
  caught: 'Diterkam pengejar',
  hazard: 'Terkena duri',
  'left-behind': 'Tertinggal',
} as const;

interface WinBoardProps {
  result: MatchResult;
  onRestart: () => void;
  onMenu: () => void;
}

export function WinBoard({ result, onRestart, onMenu }: WinBoardProps) {
  const [best] = result.standings;
  const color = best.color;
  const confetti = useMemo(
    () => ['#FFD36E', '#FFF3C4', ...result.standings.map((row) => row.color)],
    [result],
  );
  return (
    <div className="absolute inset-0 z-40 flex overflow-y-auto bg-black/70 px-4 py-3 backdrop-blur-sm">
      <Confetti colors={confetti} pieces={60} />
      <div className="relative m-auto w-full max-w-md">
        <div
          className="animate-banner-in -rotate-2 border-y-[3px] bg-[linear-gradient(140deg,rgba(56,31,25,0.99),rgba(15,8,8,0.99))] px-5 py-3 text-center shadow-[0_30px_80px_rgba(0,0,0,0.7)]"
          style={{ borderColor: color }}
        >
          <Trophy size={22} className="mx-auto" style={{ color }} />
          <h2 className="mt-1 font-display text-[clamp(1.8rem,6vw,3rem)] font-extrabold uppercase leading-none tracking-[-0.045em] text-ash-100">
            <span style={{ color }}>{best.name}</span> Winner!
          </h2>
          <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-ash-300">
            Bertahan paling lama · {formatSeconds(best.survivedMs)} · {result.distance} m
          </p>
        </div>

        <ol className="mt-3 space-y-1">
          {result.standings.map((row, index) => (
            <li
              key={row.id}
              className="flex items-center gap-2 border border-white/[0.08] bg-black/40 px-3 py-1 text-[11px] font-semibold text-ash-200"
            >
              <span className="w-3 text-ash-400">{index + 1}</span>
              <span style={{ color: row.color }}>{row.name}</span>
              <span className="ml-auto tabular-nums">
                {row.alive ? 'Bertahan terakhir' : CAUSE_LABEL[row.cause ?? 'caught']}
                {' · '}
                {formatSeconds(row.survivedMs)}
                {best.survivedMs > row.survivedMs
                  ? ` (selisih ${formatSeconds(best.survivedMs - row.survivedMs)})`
                  : ''}
              </span>
            </li>
          ))}
        </ol>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onRestart}
            autoFocus
            className="flex items-center justify-center gap-2 bg-ember-500 px-4 py-3 font-display text-[12px] font-extrabold uppercase tracking-[0.1em] text-lava-950 transition-colors hover:bg-ember-400"
          >
            <RotateCcw size={15} />
            Main lagi
          </button>
          <button
            type="button"
            onClick={onMenu}
            className="flex items-center justify-center gap-2 border border-white/[0.12] bg-white/[0.06] px-4 py-3 font-display text-[12px] font-extrabold uppercase tracking-[0.1em] text-ash-200 transition-colors hover:border-white/[0.28]"
          >
            <MenuIcon size={15} />
            Menu
          </button>
        </div>
      </div>
    </div>
  );
}

