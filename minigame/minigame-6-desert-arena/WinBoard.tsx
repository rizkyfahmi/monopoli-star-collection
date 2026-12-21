import { Crown, Home, RotateCcw } from 'lucide-react';
import { useMemo } from 'react';
import Confetti from './Confetti';
import type { MatchResult } from './types';

interface WinBoardProps {
  result: MatchResult;
  onRestart: () => void;
  onMenu: () => void;
}

const formatDuration = (ms: number): string => {
  const sec = Math.max(0, ms) / 1000;
  return `${sec.toFixed(1)}d`;
};

/** Small comic avatar SVG matching the in-game round helmet brawler. */
function WinnerAvatar({ color, darkColor, lightColor }: { color: string; darkColor: string; lightColor: string }) {
  return (
    <svg viewBox="0 0 80 80" className="h-16 w-16 shrink-0 drop-shadow-[0_4px_0_rgba(30,20,16,0.55)]" aria-hidden="true">
      {/* Curved top-down crescent horns */}
      <ellipse cx="22" cy="22" rx="11" ry="18" transform="rotate(28 22 22)" fill={darkColor} stroke="#1E1410" strokeWidth="3" />
      <ellipse cx="58" cy="22" rx="11" ry="18" transform="rotate(-28 58 22)" fill={darkColor} stroke="#1E1410" strokeWidth="3" />
      <ellipse cx="23" cy="23" rx="7" ry="13" transform="rotate(28 23 23)" fill={color} />
      <ellipse cx="57" cy="23" rx="7" ry="13" transform="rotate(-28 57 23)" fill={color} />
      {/* Main dome */}
      <circle cx="40" cy="44" r="27" fill={darkColor} stroke="#1E1410" strokeWidth="4" />
      <circle cx="38.5" cy="41.5" r="23" fill={color} />
      {/* Sleek white eye-slits */}
      <ellipse cx="30" cy="36" rx="6.5" ry="3.4" transform="rotate(14 30 36)" fill="#FFFFFF" />
      <ellipse cx="50" cy="36" rx="6.5" ry="3.4" transform="rotate(-14 50 36)" fill="#FFFFFF" />
      {/* Glossy highlight */}
      <path d="M23 56 A19 19 0 0 0 54 58" fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="4" strokeLinecap="round" />
      <circle cx="40" cy="54" r="3.5" fill={lightColor} />
    </svg>
  );
}

/**
 * Comic-styled Winner Board inspired directly by the reference video (00:38-00:41):
 * bold WINNER ribbon, winner character badge & identity, survival standings,
 * confetti celebration, MENU & PLAY AGAIN buttons.
 */
export default function WinBoard({ result, onRestart, onMenu }: WinBoardProps) {
  const winner = result.standings[0];
  const confettiColors = useMemo(
    () => ['#FFE066', '#FFFFFF', winner.color, '#FF9F43', '#19C3FF', '#28C93F'],
    [winner.color],
  );

  const identity = winner.isHuman ? `${winner.name} • PEMAIN 1` : `${winner.name} • ${winner.shortName}`;

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-[#23103D]/68 px-3 py-3 backdrop-blur-[3px]">
      <Confetti colors={confettiColors} pieces={72} />

      <div className="desert-comic-card desert-pop-in relative w-full max-w-[350px] px-5 pb-5 pt-4 sm:max-w-[380px]">
        {/* Winner badge header */}
        <div className="flex flex-col items-center text-center">
          <div className="relative flex items-center justify-center">
            <Crown
              size={28}
              fill="#FFD814"
              stroke="#3B210B"
              strokeWidth={2.3}
              className="absolute -top-4 left-1/2 -translate-x-1/2 -rotate-6 drop-shadow-md"
              aria-hidden="true"
            />
            <WinnerAvatar
              color={winner.color}
              darkColor={winner.darkColor}
              lightColor={winner.lightColor}
            />
          </div>

          <div
            className="mt-1 -rotate-2 rounded-md border-[3px] border-[#1E1410] px-4 py-0.5 shadow-[0_4px_0_rgba(30,20,16,0.75)]"
            style={{ backgroundColor: winner.color }}
          >
            <h2 className="desert-comic-stroke font-display text-3xl font-extrabold uppercase leading-none tracking-[0.05em] text-white sm:text-4xl">
              WINNER
            </h2>
          </div>

          <p className="mt-2 font-display text-base font-extrabold uppercase tracking-[0.06em] text-[#FFE875]">
            {identity}
          </p>
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-white/80">
            {winner.isHuman ? 'Kamu berhasil bertahan terakhir!' : 'Bot bertahan terakhir di arena!'}
          </p>
        </div>

        {/* Standings summary */}
        <ol className="mt-3 space-y-1.5 rounded-lg border-2 border-[#2C1052]/80 bg-[#3B1775]/80 p-2">
          {result.standings.map((row) => (
            <li
              key={row.id}
              className="flex items-center gap-2 rounded-md px-2 py-1 text-xs font-bold text-white"
              style={{
                backgroundColor: row.place === 1 ? 'rgba(255, 216, 20, 0.22)' : 'rgba(0, 0, 0, 0.2)',
              }}
            >
              <span className="w-4 text-center font-display text-sm font-extrabold text-[#FFE23B]">
                #{row.place}
              </span>
              <span
                className="h-3.5 w-3.5 shrink-0 rounded-full border-2 border-[#1E1410]"
                style={{ backgroundColor: row.color }}
                aria-hidden="true"
              />
              <span className="truncate uppercase tracking-[0.04em]">
                {row.name}{' '}
                <span className="text-[10px] font-semibold opacity-75">
                  {row.isHuman ? '(Kamu)' : `(${row.shortName})`}
                </span>
              </span>
              <span className="ml-auto shrink-0 tabular-nums text-[11px] text-white/85">
                
                {formatDuration(row.survivedMs)}
              </span>
            </li>
          ))}
        </ol>

        {/* Action buttons matching the reference video */}
        <div className="mt-3.5 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onMenu}
            className="desert-comic-btn bg-[#19C3FF] text-white"
          >
            <span className="desert-btn-icon text-[#0C3552]">
              <Home size={18} strokeWidth={2.6} />
            </span>
            <span className="desert-comic-stroke-sm flex-1 text-left font-display text-lg font-extrabold uppercase tracking-[0.03em]">
              MENU
            </span>
          </button>

          <button
            type="button"
            onClick={onRestart}
            autoFocus
            className="desert-comic-btn bg-[#9B3BFF] text-white"
          >
            <span className="desert-btn-icon text-[#2D1052]">
              <RotateCcw size={18} strokeWidth={2.8} />
            </span>
            <span className="desert-comic-stroke-sm flex-1 text-left font-display text-lg font-extrabold uppercase tracking-[0.03em]">
              PLAY AGAIN
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
