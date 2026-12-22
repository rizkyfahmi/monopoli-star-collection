import { Bomb, Coins, Star } from 'lucide-react';
import { COIN_VALUE, BOMB_PENALTY, GOLD_VALUE } from './config';

/**
 * Kartu ringkas arti tiap objek, ditampilkan di bawah angka hitung mundur.
 * Angka 3-2-1-GO sendiri digambar oleh ../StartCountdown (sama untuk semua minigame).
 */
export function StartLegend() {
  return (
    <>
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
    </>
  );
}


