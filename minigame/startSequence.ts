/**
 * Urutan start game yang dipakai SEMUA minigame (satu-satunya sumber kebenaran).
 *
 *   "3" -> "2" -> "1" -> "GO"   (urutan tetap, tidak ada varian per game)
 *
 * Modul ini murni logika (tanpa React/DOM) supaya bisa dipakai engine maupun komponen UI:
 *  - startLabel()     : teks apa yang tampil sekarang (3 / 2 / 1 / GO / tidak ada)
 *  - gateMoves()      : aturan gerak karakter selama hitung mundur
 *  - controlsActive() : kapan analog/joystick boleh menerima sentuhan
 *  - clampStartX()    : batas gerak untuk game yang boleh bergerak saat hitung mundur
 *
 * Tampilan teks ada di ./StartCountdown.tsx.
 */

export const START_STEPS = ['3', '2', '1', 'GO'] as const;
export type StartLabel = (typeof START_STEPS)[number];

/** Berapa detik teks "GO" ditahan di layar (dipakai engine yang menyetel goFlash). */
export const START_GO_SECONDS = 0.85;

/**
 * Aturan gerak karakter selama fase "3", "2", "1":
 *  - 'locked'          : karakter dikunci total sampai "GO" (semua minigame, kecuali di bawah).
 *  - 'free-until-line' : karakter boleh digerakkan, tetapi dibatasi garis start
 *                        (hanya "Lari dari Raksasa": garis 10 m). Pembatasnya dipasang engine
 *                        lewat clampStartX().
 */
export type StartPolicy = 'locked' | 'free-until-line';

/** Fase di mana teks "GO" TIDAK boleh muncul walau goFlash masih tersisa (jeda, selesai, dll). */
const NO_GO_PHASES: ReadonlySet<string> = new Set([
  'COUNTDOWN',
  'PAUSED',
  'FINISHED',
  'GAME_OVER',
  'MENU',
  'INTRO',
]);

/** Teks start yang harus tampil: "3"/"2"/"1" saat COUNTDOWN, "GO" sesaat setelahnya, selain itu null. */
export function startLabel(phase: string, countdown: number, goFlash: number): StartLabel | null {
  if (phase === 'COUNTDOWN') {
    const step = Math.min(3, Math.max(1, Math.ceil(countdown)));
    return String(step) as StartLabel;
  }
  if (goFlash > 0 && !NO_GO_PHASES.has(phase)) return 'GO';
  return null;
}

/** True selama fase hitung mundur. */
export const isCountingDown = (phase: string): boolean => phase === 'COUNTDOWN';

/**
 * Analog/joystick aktif sejak hitung mundur (bukan hanya saat PLAYING). Dengan begitu jari yang
 * sudah menyentuh analog sebelum "GO" langsung terbaca saat "GO"; tidak perlu angkat lalu sentuh
 * ulang, dan multi-touch antarpemain tidak saling mengganggu. Yang mengunci gerak adalah
 * gateMoves()/engine, bukan analognya.
 */
export const controlsActive = (phase: string): boolean => phase === 'PLAYING' || phase === 'COUNTDOWN';

type Vec = { x: number; y: number };

/**
 * Terapkan aturan gerak start pada peta input pemain. Dipanggil tepat sebelum engine.update():
 *  - COUNTDOWN + 'locked'          -> semua input dinolkan (salinan baru, input asli tak diubah).
 *  - COUNTDOWN + 'free-until-line' -> input diteruskan apa adanya (engine yang membatasi posisi).
 *  - fase lain ("GO" dan sesudahnya) -> input diteruskan apa adanya.
 */
export function gateMoves<M extends Record<string, Vec>>(phase: string, policy: StartPolicy, moves: M): M {
  if (phase !== 'COUNTDOWN' || policy !== 'locked') return moves;
  const locked: Record<string, Vec> = {};
  for (const id of Object.keys(moves)) locked[id] = { x: 0, y: 0 };
  return locked as M;
}

/** Batasi posisi x pemain ke garis start selama hitung mundur; setelah "GO" tidak ada batas tambahan. */
export function clampStartX(x: number, phase: string, policy: StartPolicy, maxX: number): number {
  return phase === 'COUNTDOWN' && policy === 'free-until-line' ? Math.min(x, maxX) : x;
}

