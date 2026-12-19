import { Bomb, Coins, Star } from 'lucide-react';
import { COIN_VALUE, BOMB_PENALTY, GOLD_VALUE } from './config';

interface StartOverlayProps {
  countdown: number;
}

/**
 * Layar sebelum game dimulai (gaya minigame 1 & 2): hitung mundur besar,
 * ditambah kartu ringkas arti tiap objek. Tidak ada pengaturan apa pun.
 */
export function StartOverlay({ countdown }: StartOverlayProps) {
  const number = Math.max(1, Math.ceil(countdown));
  return (
    <div className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-[radial-gradient(circle_at_center,rgba(0,0,0,0.38),transparent_64%)]">
      <span
        key={number}
        className="animate-countdown-pop font-display text-[clamp(5rem,22vw,10rem)] font-extrabold leading-none tracking-[-0.06em] text-ash-100 [text-shadow:0_8px_0_rgba(0,0,0,0.35),0_0_70px_rgba(255,122,47,0.35)]"
      >
        {number}
      </span>
      <div className="flex items-center gap-2 rounded-full border border-white/[0.14] bg-lava-950/70 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.1em] text-ash-100 backdrop-blur-md sm:text-xs">
        <span className="flex items-center gap-1 text-amber-300">
          <Coins size={14} aria-hidden /> +{COIN_VALUE}
        </span>
        <span className="text-white/25">•</span>
        <span className="flex items-center gap-1 text-fuchsia-300">
          <Star size={14} aria-hidden fill="currentColor" /> +{GOLD_VALUE}
        </span>
        <span className="text-white/25">•</span>
        <span className="flex items-center gap-1 text-rose-400">
          <Bomb size={14} aria-hidden /> −{BOMB_PENALTY}
        </span>
      </div>
    </div>
  );
}

