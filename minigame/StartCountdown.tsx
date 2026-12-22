import type { ReactNode } from 'react';
import { startLabel } from './startSequence';

interface StartCountdownProps {
  phase: string;
  countdown: number;
  goFlash: number;
  /** Teks kecil pelengkap di bawah angka (opsional). Tidak mengubah urutan 3-2-1-GO. */
  hint?: ReactNode;
  /** Sembunyikan overlay (mis. layar portrait atau dialog terbuka). */
  hidden?: boolean;
}

/** CSS sendiri supaya tampilan sama di semua minigame, apa pun tema game-nya. */
const CSS = `
@keyframes start-countdown-pop {
  0% { transform: scale(0.55); opacity: 0; }
  35% { transform: scale(1.08); opacity: 1; }
  100% { transform: scale(1); opacity: 1; }
}
.start-countdown-label {
  font-family: 'Bricolage Grotesque', Impact, system-ui, sans-serif;
  font-size: clamp(4.5rem, 24vmin, 10rem);
  font-weight: 800;
  line-height: 1;
  letter-spacing: -0.04em;
  text-transform: uppercase;
  color: #f4e7d7;
  text-shadow: 0 8px 0 rgba(0, 0, 0, 0.35), 0 0 70px rgba(255, 122, 47, 0.35);
  animation: start-countdown-pop 0.9s cubic-bezier(0.22, 1, 0.36, 1) both;
}
@media (prefers-reduced-motion: reduce) {
  .start-countdown-label { animation: none; }
}
`;

/**
 * Satu-satunya tampilan start game: "3", "2", "1", "GO".
 * Warna, ukuran, font, dan animasi sama untuk keempat tahap (tidak ada warna khusus per angka).
 */
export function StartCountdown({ phase, countdown, goFlash, hint, hidden }: StartCountdownProps) {
  const label = hidden ? null : startLabel(phase, countdown, goFlash);
  if (!label) return null;
  return (
    <div
      className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center gap-3"
      style={{
        background:
          phase === 'COUNTDOWN'
            ? 'radial-gradient(circle at center, rgba(0,0,0,0.32), transparent 62%)'
            : undefined,
      }}
      aria-live="polite"
    >
      <style>{CSS}</style>
      <span key={label} className="start-countdown-label">
        {label}
      </span>
      {hint && phase === 'COUNTDOWN' ? <div>{hint}</div> : null}
    </div>
  );
}

/** Pil teks petunjuk standar untuk prop `hint` (opsional). */
export function StartHint({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-full bg-black/45 px-4 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-[#f4e7d7]">
      {children}
    </p>
  );
}

