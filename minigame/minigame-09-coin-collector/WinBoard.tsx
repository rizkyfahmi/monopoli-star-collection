import { Coins, Menu as MenuIcon, RotateCcw, Trophy } from 'lucide-react';
import type { MatchResult } from './types';

interface WinBoardProps {
  result: MatchResult;
  onRestart: () => void;
  onMenu: () => void;
}

/** Papan pengumuman kemenangan (gaya minigame 1 & 2) lengkap dengan klasemen koin. */
export function WinBoard({ result, onRestart, onMenu }: WinBoardProps) {
  const winners = result.standings.filter((row) => row.isWinner);
  const lead = winners[0];
  const shared = winners.length > 1;
  const winnerColor = shared ? '#ffb13d' : (lead?.color ?? '#ffb13d');
  const winnerOutline = shared ? '#ffe8c2' : (lead?.outline ?? '#ffe8c2');

  return (
    <div className="absolute inset-0 z-40 flex overflow-y-auto bg-black/70 px-4 py-2 backdrop-blur-sm">
      {/* `m-auto` memusatkan papan, tetapi tetap bisa digulir bila layar sangat pendek. */}
      <div className="m-auto grid w-full max-w-3xl items-center gap-x-6 gap-y-4 sm:grid-cols-[1.1fr_1fr]">
        <div className="flex flex-col gap-4">
          <div
            className="animate-banner-in -rotate-3 border-y-[3px] bg-[linear-gradient(140deg,rgba(56,31,25,0.99),rgba(15,8,8,0.99))] px-5 py-4 text-center shadow-[0_30px_80px_rgba(0,0,0,0.7)] sm:px-8 sm:py-5"
            style={{
              borderColor: winnerColor,
              boxShadow: `inset 0 0 0 1px ${winnerColor}35, 0 30px 80px rgba(0,0,0,0.65), 0 0 60px ${winnerColor}22`,
            }}
          >
            <div
              className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border-2"
              style={{
                borderColor: `${winnerOutline}66`,
                background: `radial-gradient(circle at 35% 25%, ${winnerColor}44, rgba(10,5,5,0.6))`,
              }}
            >
              <Trophy size={22} style={{ color: winnerOutline }} />
            </div>
            <h2 className="mt-2 font-display text-[clamp(1.7rem,6.5vw,3rem)] font-extrabold uppercase leading-[0.9] tracking-[-0.045em] text-ash-100 [text-shadow:0_5px_0_rgba(0,0,0,0.28)]">
              {winners.map((row, index) => (
                <span key={row.id}>
                  {index > 0 ? ' & ' : ''}
                  <span style={{ color: row.color }}>{shared ? row.shortName : row.name}</span>
                </span>
              ))}
              <br />
              {shared ? 'Menang Bersama!' : 'Winner!'}
            </h2>
          </div>

          <div className="hidden flex-col gap-2 sm:flex">
            <button
              type="button"
              onClick={onRestart}
              autoFocus
              className="flex items-center justify-center gap-2 bg-ember-500 px-5 py-3 font-display text-[12px] font-extrabold uppercase tracking-[0.1em] text-lava-950 transition-colors hover:bg-ember-400"
            >
              <RotateCcw size={15} />
              Main lagi
            </button>
            <button
              type="button"
              onClick={onMenu}
              className="flex items-center justify-center gap-2 border border-white/[0.12] bg-white/[0.04] px-5 py-3 font-display text-[12px] font-extrabold uppercase tracking-[0.1em] text-ash-200 transition-colors hover:border-white/[0.28] hover:bg-white/[0.07]"
            >
              <MenuIcon size={15} />
              Menu
            </button>
          </div>
        </div>

        <div>
          <ol className="flex flex-col gap-1.5">
            {result.standings.map((row) => (
              <li
                key={row.id}
                className="flex items-center gap-3 border border-white/[0.1] bg-white/[0.04] px-3 py-2"
                style={row.isWinner ? { borderColor: `${row.color}88` } : undefined}
              >
                <span className="w-5 text-center font-display text-sm font-extrabold text-ash-300">
                  {row.rank}
                </span>
                <span
                  className="flex h-6 w-6 items-center justify-center rounded-full font-display text-[10px] font-extrabold text-lava-950"
                  style={{ background: row.color }}
                >
                  {row.shortName.replace('P', '')}
                </span>
                <span className="flex-1 truncate font-display text-sm font-bold text-ash-100">
                  {row.name}
                </span>
                <span className="flex items-center gap-1.5 font-display text-lg font-extrabold tabular-nums text-ash-100">
                  <Coins size={15} className="text-amber-300" aria-hidden />
                  {row.score}
                </span>
              </li>
            ))}
          </ol>

          <div className="mt-4 flex flex-col gap-2 sm:hidden">
            <button
              type="button"
              onClick={onRestart}
              autoFocus
              className="flex flex-1 items-center justify-center gap-2 bg-ember-500 px-5 py-3 font-display text-[12px] font-extrabold uppercase tracking-[0.1em] text-lava-950 transition-colors hover:bg-ember-400"
            >
              <RotateCcw size={15} />
              Main lagi
            </button>
            <button
              type="button"
              onClick={onMenu}
              className="flex flex-1 items-center justify-center gap-2 border border-white/[0.12] bg-white/[0.04] px-5 py-3 font-display text-[12px] font-extrabold uppercase tracking-[0.1em] text-ash-200 transition-colors hover:border-white/[0.28] hover:bg-white/[0.07]"
            >
              <MenuIcon size={15} />
              Menu
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

