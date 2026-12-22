/**
 * Konfigurasi tuning Pirate Sumo.
 * Ubah angka di sini untuk menyeimbangkan fisika, ronde, skor, atau mengaktifkan variasi opsional
 * tanpa menyentuh logika inti di engine.ts.
 */
export interface PirateSumoConfig {
  /** Kekuatan dorong maksimum saat jari dilepas dari pad (px/detik). */
  maxPushForce: number;
  /** Batas minimal geseran pada pad (rasio 0..1 terhadap radius pad) agar sentuhan kecil diabaikan. */
  deadZone: number;
  /** Faktor kecepatan geser yang ikut memperkuat dorongan (0..0.45). */
  swipeSpeedBonus: number;
  /** Gesekan/damping sumo saat meluncur di papan kayu (semakin besar semakin cepat berhenti). */
  damping: number;
  /** Koefisien pantulan (restitution) saat dua sumo bertabrakan (0..1). */
  restitution: number;
  /** Massa dasar tiap sumo (sama untuk semua pemain). */
  sumoMass: number;
  /** Radius kolisi tiap sumo di koordinat logis arena. */
  sumoRadius: number;
  /** Radius awal arena lingkaran kayu. */
  arenaRadius: number;
  /** Durasi hitungan mundur awal tiap ronde (detik, 3-2-1). */
  countdownSeconds: number;
  /** Durasi satu ronde (detik). */
  roundDurationSeconds: number;
  /** Jeda tampilan banner pemenang sebelum ronde berikutnya dimulai (detik). */
  roundBannerSeconds: number;
  /** Total ronde dalam satu pertandingan. */
  totalRounds: number;
  /** Poin yang didapat pemenang setiap ronde. */
  winPoints: number;
  /** Bonus poin untuk pengeluar pertama yang menjatuhkan lawan dalam jendela bonus. */
  earlyKoBonusPoints: number;
  /** Batas waktu (detik pertama ronde) untuk mendapatkan bonus pengeluar pertama. */
  earlyKoWindowSeconds: number;
  /** Jumlah pemain default (otomatis mengikuti pilihan dari menu utama: 2, 3, atau 4). */
  defaultPlayers: number;

  // === VARIASI OPSIONAL (default nonaktif, ubah ke true untuk mengaktifkan) ===

  /** Aktifkan titik power-up di arena yang memberi dorongan ekstra saat disentuh sumo. */
  enablePowerUps: boolean;
  /** Pengali kekuatan dorongan saat sumo memiliki power-up aktif. */
  powerUpBoostMultiplier: number;
  /** Interval kemunculan power-up di arena (detik). */
  powerUpSpawnInterval: number;
  /** Radius area sentuh power-up. */
  powerUpRadius: number;

  /** Aktifkan arena menyusut perlahan selama ronde berlangsung. */
  enableShrinkingArena: boolean;
  /** Laju penyusutan radius arena (px/detik). */
  shrinkRatePerSecond: number;
  /** Batas minimum radius arena saat menyusut. */
  minArenaRadius: number;

  /** Aktifkan rintangan pilar/blok tetap di pusat arena. */
  enableCenterObstacle: boolean;
  /** Radius rintangan di pusat arena. */
  centerObstacleRadius: number;
}

export const PIRATE_SUMO_CONFIG: PirateSumoConfig = {
  maxPushForce: 820,
  deadZone: 0.14,
  swipeSpeedBonus: 0.25,
  damping: 3.1,
  restitution: 0.9,
  sumoMass: 1,
  sumoRadius: 34,
  arenaRadius: 232,
  countdownSeconds: 3,
  roundDurationSeconds: 30,
  roundBannerSeconds: 2.3,
  totalRounds: 5,
  winPoints: 1,
  earlyKoBonusPoints: 1,
  earlyKoWindowSeconds: 60,
  defaultPlayers: 4,

  // Variasi opsional (default: mati)
  enablePowerUps: false,
  powerUpBoostMultiplier: 1.45,
  powerUpSpawnInterval: 7,
  powerUpRadius: 18,

  enableShrinkingArena: false,
  shrinkRatePerSecond: 6,
  minArenaRadius: 155,

  enableCenterObstacle: false,
  centerObstacleRadius: 34,
};

export const WORLD_WIDTH = 1600;
export const WORLD_HEIGHT = 900;
export const ARENA_CENTER_X = WORLD_WIDTH / 2;
export const ARENA_CENTER_Y = 446;
