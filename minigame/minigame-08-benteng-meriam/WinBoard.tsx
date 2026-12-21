import { Menu as MenuIcon, RotateCcw, Skull, Star, Trophy } from 'lucide-react';
import { useMemo } from 'react';
import { formatDuration } from './format';
import type { MatchResult } from './types';
import { Confetti } from './Confetti';

interface WinBoardProps {
  result: MatchResult;
  onRestart: () => void;
  onMenu: () => void;
}

const reasonText = (result: MatchResult): string => {
  const [first, second] = result.standings;
  switch (result.decidedBy) {
    case 'draw':
      return 'Skor, waktu bertahan, dan HP benteng sama persis';
    case 'survival': {
      const gap = (first.survivedMs - second.survivedMs) / 1000;
      return `Skor sama ${first.score} · menang karena bertahan ${gap.toFixed(1)} dtk lebih lama`;
    }
    case 'last-standing':
      return 'Benteng terakhir yang bertahan sebelum waktu habis';
    case 'castle':
      return `Skor dan waktu sama · menang karena HP benteng lebih banyak (${first.hp})`;
    default: {
      const gap = first.score - second.score;
      return `Unggul ${gap} poin dari ${second.shortName}`;
    }
  }
};

export function WinBoard({ result, onRestart, onMenu }: WinBoardProps) {
  const winners = result.winners;
  const lead = winners[0];
  const color = result.draw ? '#FFB13D' : lead.color;
  const confetti = useMemo(() => ['#FFD36E', '#FFF3C4', ...winners.map((w) => w.color)], [winners]);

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
            {result.draw ? (
              <>
                {winners.map((w, i) => (
                  <span key={w.id}>
                    {i > 0 ? ' & ' : ''}
                    <span style={{ color: w.color }}>{w.shortName}</span>
                  </span>
                ))}{' '}
                Seri!
              </>
            ) : (
              <>
                <span style={{ color }}>{lead.name}</span> Winner!
              </>
            )}
          </h2>
          <p className="mt-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-ash-300">{reasonText(result)}</p>
          <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-ash-400">
            {result.reason === 'time'
              ? 'Waktu habis'
              : result.reason === 'survivor'
                ? 'Bertahan terakhir'
                : 'Semua benteng hancur'}{' '}
            · {formatDuration(result.durationMs)}
          </p>
        </div>

        <ol className="mt-3 space-y-1">
          {result.standings.map((row, index) => (
            <li
              key={row.id}
              className="flex items-center gap-2 border bg-black px-3 py-1.5 text-[11px] font-semibold text-ash-200"
              style={{ borderColor: row.isWinner ? row.color : '#2c2420' }}
            >
              <span className="w-3 text-ash-400">{index + 1}</span>
              <span className="w-16 font-display font-extrabold" style={{ color: row.color }}>
                {row.name}
              </span>
              <span className="flex items-center gap-1 tabular-nums text-ember-300">
                <Star size={11} fill="currentColor" />
                {row.score}
              </span>
              <span className="text-ash-400">· {row.kills} biasa · {row.specials} raksasa</span>
              <span className="ml-auto flex items-center gap-1 tabular-nums">
                {row.alive ? (
                  <>Bertahan {formatDuration(row.survivedMs)} · HP {row.hp}</>
                ) : (
                  <>
                    <Skull size={11} className="text-ash-400" />
                    Hancur {formatDuration(row.survivedMs)}
                  </>
                )}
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


