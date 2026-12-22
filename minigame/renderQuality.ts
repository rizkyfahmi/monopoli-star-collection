/**
 * Pengatur kualitas render adaptif untuk SEMUA minigame berbasis canvas.
 *
 * Masalah yang diselesaikan: di HP / laptop lemah, canvas beresolusi penuh (2x) membuat
 * penggambaran lebih lambat dari 16 ms sehingga game patah-patah atau terasa freeze.
 *
 * Cara kerja:
 *  - Frame time dipantau (rata-rata bergerak).
 *  - Bila terlalu lambat: kerapatan piksel canvas diturunkan bertahap (HD -> hemat) dan efek mahal
 *    (glow / bayangan blur) dimatikan lewat `fx.level`.
 *  - Bila perangkat ternyata kuat dan stabil: kualitas dinaikkan lagi pelan-pelan, dengan jeda
 *    yang makin panjang jika kenaikan sebelumnya gagal (anti bolak-balik).
 *  - Level terakhir yang stabil diingat per perangkat agar game berikutnya langsung mulai dari situ.
 *
 * Pemakaian di komponen game:
 *   const quality = createQualityGovernor();
 *   // di fungsi resize:   const dpr = quality.dpr(canvas.clientWidth, canvas.clientHeight);
 *   // di awal tiap frame:  if (quality.tick(now)) resize();
 */

/** Skala piksel per level; level 0 = HD penuh. */
const SCALE_STEPS = [1, 0.85, 0.72, 0.62, 0.52] as const;
const MAX_DPR = 2.5;
/** Anggaran piksel canvas. Layar sangat besar diturunkan dulu supaya tidak mulai dari beban ekstrem. */
const PIXEL_BUDGET = 4_200_000;

const STORAGE_KEY = 'star-collection:render-level';
/** Untuk uji: isi 1 agar level kualitas dikunci (tidak berubah otomatis). */
const LOCK_KEY = 'star-collection:render-lock';

const isLocked = (): boolean => {
  try {
    return window.localStorage.getItem(LOCK_KEY) === '1';
  } catch {
    return false;
  }
};

/** Dibaca renderer untuk melewati efek mahal. 2 = penuh, 1 = hemat, 0 = minimal. */
export const fx: { level: 0 | 1 | 2 } = { level: 2 };

export interface QualityGovernor {
  /** Panggil di awal setiap frame (timestamp requestAnimationFrame). true = skala berubah, ubah ukuran canvas. */
  tick(now: number): boolean;
  /** Kerapatan piksel yang dipakai untuk canvas berukuran CSS width x height. */
  dpr(width: number, height: number): number;
  readonly level: number;
  readonly scale: number;
}

const readStoredLevel = (): number => {
  try {
    const value = Number(window.localStorage.getItem(STORAGE_KEY));
    return Number.isInteger(value) && value >= 0 && value < SCALE_STEPS.length ? value : 0;
  } catch {
    return 0;
  }
};

const storeLevel = (level: number): void => {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(level));
  } catch {
    // Penyimpanan tidak tersedia: abaikan.
  }
};

const fxFor = (level: number): 0 | 1 | 2 => (level <= 1 ? 2 : level === 2 ? 1 : 0);

export function createQualityGovernor(): QualityGovernor {
  const locked = isLocked();
  let level = locked ? 0 : readStoredLevel();
  let previous = 0;
  let ema = 16.7;
  let samples = 0;
  let lastChange = 0;
  let stableSince = 0;
  let upDelay = 7000;
  let lastUpAt = -1e9;
  fx.level = fxFor(level);

  const setLevel = (next: number, now: number): boolean => {
    if (next === level) return false;
    level = next;
    lastChange = now;
    stableSince = now;
    samples = 0;
    ema = 16.7;
    fx.level = fxFor(level);
    storeLevel(level);
    return true;
  };

  return {
    tick(now: number): boolean {
      if (locked) return false;
      const gap = now - previous;
      previous = now;
      // Abaikan frame setelah tab tersembunyi / jeda panjang.
      if (gap <= 0 || gap > 250) {
        stableSince = now;
        return false;
      }
      ema = ema * 0.9 + gap * 0.1;
      samples += 1;
      if (samples < 24) return false;

      // Turun: rata-rata di atas ~22 ms (di bawah ~45 fps).
      if (ema > 22 && level < SCALE_STEPS.length - 1 && now - lastChange > 900) {
        // Baru saja naik lalu gagal: tunda percobaan naik berikutnya lebih lama.
        if (now - lastUpAt < 12000) upDelay = Math.min(60000, upDelay * 2);
        return setLevel(level + 1, now);
      }
      // Naik: stabil sangat lancar cukup lama.
      if (ema < 15.2 && level > 0 && now - lastChange > upDelay && now - stableSince > upDelay) {
        lastUpAt = now;
        return setLevel(level - 1, now);
      }
      if (ema >= 15.2) stableSince = now;
      return false;
    },
    dpr(width: number, height: number): number {
      const device = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
      const area = Math.max(1, width * height);
      const base = Math.min(MAX_DPR, device, Math.sqrt(PIXEL_BUDGET / area));
      return Math.max(0.5, base * SCALE_STEPS[level]);
    },
    get level() {
      return level;
    },
    get scale() {
      return SCALE_STEPS[level];
    },
  };
}

