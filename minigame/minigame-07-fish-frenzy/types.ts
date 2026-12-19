/**
 * Tipe data Fish Frenzy. Semua posisi memakai piksel dunia: pusat arena = (0, 0).
 */

export type PlayerId = 'player-1' | 'player-2' | 'player-3' | 'player-4';

export type GamePhase = 'COUNTDOWN' | 'PLAYING' | 'FINISHED';

export interface Vec2 {
  x: number;
  y: number;
}

/** Status efek air tiap perenang: dipakai pemain DAN ikan (struktur yang sama). */
export interface SwimFx {
  /** Lama diam di air (detik); jadi jam fase gelombang diam. 0 saat sedang bergerak. */
  idle: number;
  /** 0..1: seberapa terlihat gelombang diam (naik halus saat berhenti, turun cepat saat bergerak). */
  idleFade: number;
  /** Jarak tempuh yang belum dipakai untuk memunculkan riak jejak berikutnya. */
  wakeDist: number;
}

/**
 * Tubuh bersama pemain dan ikan: posisi, kecepatan, arah hadap, fase langkah, warna.
 * Pemain dan ikan sama-sama digambar dengan sprite stickman yang sama dan memakai efek air yang sama.
 */
export interface Swimmer {
  color: string;
  deepColor: string;
  outline: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  walkPhase: number;
  /** Sedang berenang di air kolam (bukan di kandang / bukan sedang dibawa). */
  inWater: boolean;
  fx: SwimFx;
}

export interface Player extends Swimmer {
  id: PlayerId;
  name: string;
  shortName: string;
  /** Id ikan yang sedang dibawa (maksimal satu). */
  carrying: number | null;
  score: number;
}

export type FishStatus = 'free' | 'carried' | 'deposited';

export interface Fish extends Swimmer {
  id: number;
  status: FishStatus;
  carrier: PlayerId | null;
  owner: PlayerId | null;
  /** Arah jalan acak saat santai di kandang / berenang bebas. */
  wander: number;
  /** Jeda singkat setelah masuk kandang / dicuri supaya tidak langsung dicuri lagi. */
  lock: number;
  /** Titik tujuan renang bebas. */
  tx: number;
  ty: number;
  /** Sisa waktu menjelang ganti tujuan. */
  retarget: number;
  /** Sisa waktu panik setelah terpicu pemain. */
  panic: number;
  /** Pengali kecepatan khas tiap ikan. */
  mul: number;
  /** Sisa waktu terjebak (macet di tepi / sudut). */
  stuck: number;
  /** Arah geser di dinding saat dikejar (+1 / -1). */
  slide: number;
}

/**
 * Elemen efek air saat bergerak.
 *  - 'ring'  : riak busur yang tertinggal di belakang perenang (menghadap kebalikan arah gerak).
 *  - 'drop'  : percikan kecil yang terlempar ke belakang dan ke samping.
 */
export interface WakeBit {
  kind: 'ring' | 'drop';
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  /** Sudut arah belakang (kebalikan gerak), dipakai menggambar busur riak. */
  angle: number;
}

export interface Zone {
  playerId: PlayerId;
  x: number;
  y: number;
  half: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

export interface Standing {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  score: number;
}

export interface MatchResult {
  winnerId: PlayerId;
  /** Urut dari skor tertinggi. */
  standings: Standing[];
  /** Semua ikan sudah disetor sebelum waktu habis. */
  cleared: boolean;
}

export interface GameState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  timeLeft: number;
  players: Player[];
  fish: Fish[];
  zones: Zone[];
  particles: Particle[];
  wake: WakeBit[];
  result: MatchResult | null;
  /** Diisi saat pertandingan ini adalah rematch. */
  rematch: PlayerId[] | null;
  /** Detik sejak selesai, untuk animasi. */
  finishAge: number;
}

export interface UiState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  timeLeft: number;
  result: MatchResult | null;
  rematch: string[] | null;
  players: Array<Pick<Player, 'id' | 'name' | 'color' | 'outline'>>;
}

export type GameEvent =
  | { type: 'countdown'; value: number }
  | { type: 'go' }
  | { type: 'catch' }
  | { type: 'deposit' }
  | { type: 'steal' }
  | { type: 'splash' }
  | { type: 'tick'; value: number }
  | { type: 'victory' };

export type MoveMap = Record<PlayerId, Vec2>;


