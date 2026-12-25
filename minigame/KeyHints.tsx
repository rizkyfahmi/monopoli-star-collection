import { KEY_LEGEND } from './keyboardControls';
import type { PlayerSlot } from './keyboardControls';
import { colorFor, seatFor } from '../src/utils/playerSetup';

const COLORS: Record<PlayerSlot, string> = {
  'player-1': '#FACC15',
  'player-2': '#3B82F6',
  'player-3': '#EF4444',
  'player-4': '#22C55E',
};

interface Props {
  playerCount: number;
  /** Tampilkan tombol aksi (Spasi / Enter) selain tombol arah. */
  withAction?: boolean;
  /** Jarak dari tepi layar (px); biasanya area aman. */
  inset?: { top: number; right: number; bottom: number; left: number };
}

/**
 * Petunjuk tombol keyboard di pojok layar tiap pemain. Hanya tampil di perangkat tanpa layar sentuh
 * (aturannya di index.css: `html[data-touch="1"] .key-hints { display: none }`), menggantikan analog.
 * Posisi pojok sama dengan analog: P1 kiri atas, P2 kanan atas (kanan bawah bila berdua),
 * P3 kiri bawah, P4 kanan bawah.
 */
export function KeyHints({ playerCount, withAction = false, inset }: Props) {
  const safe = inset ?? { top: 0, right: 0, bottom: 0, left: 0 };
  const slots = (['player-1', 'player-2', 'player-3', 'player-4'] as const).slice(0, Math.min(4, Math.max(2, playerCount)));
  return (
    <>
      {slots.map((id, idx) => {
        const seat = seatFor(id, playerCount);
        const left = seat ? seat.endsWith('left') : id === 'player-1' || id === 'player-3';
        const top = seat ? seat.startsWith('top') : id === 'player-1' || (id === 'player-2' && playerCount > 2);
        const color = colorFor(idx)?.color ?? COLORS[id];
        const legend = KEY_LEGEND[id];
        return (
          <div
            key={id}
            className="key-hints pointer-events-none absolute z-20 flex flex-col items-center gap-1 rounded-xl border border-white/15 bg-black/35 px-3 py-2 backdrop-blur-sm"
            style={{
              ...(left ? { left: safe.left + 16 } : { right: safe.right + 16 }),
              ...(top ? { top: safe.top + 56 } : { bottom: safe.bottom + 16 }),
              borderColor: `${color}88`,
            }}
            aria-hidden="true"
          >
            <span className="font-display text-[11px] font-extrabold uppercase tracking-[0.14em]" style={{ color }}>
              P{id.slice(-1)}
            </span>
            <div className="flex gap-1">
              {legend.move.map((key) => (
                <kbd
                  key={key}
                  className="flex h-6 min-w-6 items-center justify-center rounded-md border border-white/30 bg-white/10 px-1 font-sans text-[11px] font-bold text-white"
                >
                  {key}
                </kbd>
              ))}
            </div>
            {withAction ? <span className="text-[10px] font-bold uppercase text-white/70">{legend.action}</span> : null}
          </div>
        );
      })}
    </>
  );
}
