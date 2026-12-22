/**
 * Semua angka keseimbangan Coin Collector ada di sini.
 * Satuan dunia permainan adalah "petak" (1 petak = 1 satuan), sama seperti minigame 1 & 2.
 */

/** Ukuran arena (petak). Rasio sengaja lebar agar pas di layar landscape. */
export const ARENA_W = 11;
export const ARENA_H = 6;

/** Kecepatan dan badan karakter, diambil dari minigame 1 & 2. */
export const PLAYER_SPEED = 1.9;
export const PLAYER_RADIUS = 0.3;

/* ---------------------------------------------------------------- Ronde */

export const COUNTDOWN_SECONDS = 3;
/** Durasi teks "GO" kini memakai START_GO_SECONDS (../startSequence) agar sama di semua minigame. */
/** Lama satu ronde. */
export const ROUND_SECONDS = 90;
/** Bila skor tertinggi seri, ronde diperpanjang sekian detik. */
export const OVERTIME_SECONDS = 15;
/** Perpanjangan maksimal; setelah itu pemain yang masih seri menang bersama. */
export const MAX_OVERTIMES = 2;
/** Bunyi tik tiap detik pada sekian detik terakhir. */
export const TICK_FROM_SECONDS = 10;
/** Jeda "waktu habis" sebelum papan kemenangan muncul. */
export const FINISH_DELAY = 1.6;
export const OVERTIME_BANNER_SECONDS = 2.4;

/* ---------------------------------------------------------------- Nilai */

export const COIN_VALUE = 1;
/** Koin khusus: 5x koin biasa, sama besar dengan hukuman bom sehingga satu bom "menghapus" satu koin khusus. */
export const GOLD_VALUE = 5;
export const BOMB_PENALTY = 5;

/* ---------------------------------------------------------------- Objek */

export const COIN_RADIUS = 0.2;
export const GOLD_RADIUS = 0.27;
export const BOMB_RADIUS = 0.27;

/** Umur objek (detik) sebelum menghilang sendiri: [minimum, maksimum]. */
export const COIN_LIFE: readonly [number, number] = [9, 13];
export const GOLD_LIFE: readonly [number, number] = [5.5, 7];
export const BOMB_LIFE: readonly [number, number] = [8, 11];
/** Indikator "segera hilang" (berkedip + cincin waktu) muncul pada sekian detik terakhir. */
export const WARN_SECONDS = 3;

/** Masa tenang setelah muncul sebelum objek bisa disentuh. Bom lebih lama agar tidak langsung menjebak. */
export const COIN_ARM_SECONDS = 0.2;
export const BOMB_ARM_SECONDS = 0.7;

/* ---------------------------------------------------------------- Spawn */

/** Koin (termasuk koin khusus) dan bom punya penjadwal sendiri. */
export const COIN_BURST: readonly [number, number] = [1, 3];
export const COIN_INTERVAL: readonly [number, number] = [1.2, 2.8];
/** Setelah ada yang diambil/hilang, spawn berikutnya dipercepat ke rentang ini. */
export const COIN_RESPAWN: readonly [number, number] = [0.3, 0.9];
export const COIN_MIN_ON_BOARD = 3;
export const COIN_MAX_ON_BOARD = 12;

export const GOLD_CHANCE = 0.1;
export const GOLD_MAX_ON_BOARD = 2;

export const BOMB_BURST: readonly [number, number] = [1, 2];
export const BOMB_INTERVAL: readonly [number, number] = [3.5, 6.5];
export const BOMB_RESPAWN: readonly [number, number] = [1.2, 2.6];
export const BOMB_MAX_ON_BOARD = 5;

/** Jumlah objek saat permainan baru dimulai. */
export const INITIAL_COINS: readonly [number, number] = [5, 7];
export const INITIAL_BOMBS = 1;

/** Jarak aman dari dinding saat memilih titik spawn. */
export const SPAWN_MARGIN = 0.7;
/** Jarak minimum antar objek. */
export const ITEM_GAP = 0.85;
/** Bom tidak muncul sedekat ini dari pemain. */
export const BOMB_PLAYER_CLEARANCE = 1.7;
/** Koin juga tidak muncul tepat di bawah pemain, supaya tidak ada koin gratis. */
export const COIN_PLAYER_CLEARANCE = 0.9;

/* ---------------------------------------------------------------- Bom */

export const BOMB_KNOCKBACK = 3.4;
export const BOMB_FLASH_SECONDS = 0.7;

export const VOLUME_STORAGE_KEY = 'coin-collector:volume';
export const MUTE_STORAGE_KEY = 'coin-collector:muted';


