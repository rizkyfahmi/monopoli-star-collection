/** Tipe data Coin Collector. Semua posisi memakai satuan petak (0..ARENA_W, 0..ARENA_H). */

export type PlayerId = 'player-1' | 'player-2' | 'player-3' | 'player-4';

/** COUNTDOWN -> PLAYING (bisa diperpanjang overtime) -> FINISHED. */
export type GamePhase = 'COUNTDOWN' | 'PLAYING' | 'FINISHED';

export type ItemKind = 'coin' | 'gold' | 'bomb';

export interface Vec2 {
  x: number;
  y: number;
}

export type PlayerMoveMap = Record<PlayerId, Vec2>;

export interface PlayerLook {
  color: string;
  deepColor: string;
}

export interface Player extends PlayerLook {
  id: PlayerId;
  name: string;
  shortName: string;
  outline: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  walkPhase: number;
  score: number;
  /** Titik awal (pojok) pemain; dipakai untuk sorot warna area start. */
  spawnX: number;
  spawnY: number;
  /** Sisa detik kilatan merah setelah terkena bom. */
  hitFlash: number;
  /** Detik sejak skor terakhir berubah, untuk animasi membal. */
  bumpAge: number;
}

export interface Item {
  id: number;
  kind: ItemKind;
  x: number;
  y: number;
  radius: number;
  /** Detik sejak muncul. */
  age: number;
  /** Sisa umur (detik); habis = despawn. */
  life: number;
  maxLife: number;
  /** Baru bisa disentuh setelah `age` melewati nilai ini. */
  arm: number;
  /** Benih visual agar animasi tiap objek tidak serempak. */
  seed: number;
}

export type ParticleKind = 'dot' | 'ring' | 'spark';

export interface Particle {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  /** dot: jari-jari; ring: jari-jari akhir; spark: ukuran. */
  size: number;
  color: string;
}

export interface Popup {
  x: number;
  y: number;
  text: string;
  color: string;
  age: number;
  life: number;
  big: boolean;
}

export interface Standing {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  outline: string;
  score: number;
  /** Peringkat (seri berbagi peringkat yang sama). */
  rank: number;
  isWinner: boolean;
}

export interface MatchResult {
  winnerIds: PlayerId[];
  standings: Standing[];
}

export interface GameState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  /** Jam dinding permainan (detik), dipakai animasi. */
  clock: number;
  /** Sisa waktu ronde (detik). */
  timeLeft: number;
  /** Berapa kali ronde diperpanjang karena seri. */
  overtimes: number;
  /** Papan "Seri! Overtime" sesaat. */
  banner: { names: string[]; timer: number } | null;
  players: Player[];
  items: Item[];
  particles: Particle[];
  popups: Popup[];
  /** Terisi saat waktu habis; papan kemenangan muncul setelah `finishTimer`. */
  result: MatchResult | null;
  finishTimer: number;
  shake: number;
}

export interface PlayerHudInfo {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  outline: string;
  score: number;
}

export interface UiState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  timeLeft: number;
  overtimes: number;
  /** True saat waktu habis dan papan kemenangan belum tampil. */
  timeUp: boolean;
  banner: string[] | null;
  players: PlayerHudInfo[];
  result: MatchResult | null;
}

export type GameEvent =
  | { type: 'countdown'; value: number }
  | { type: 'go' }
  | { type: 'collect'; kind: 'coin' | 'gold'; playerId: PlayerId }
  | { type: 'bomb'; playerId: PlayerId; lost: number }
  | { type: 'spawn'; kind: ItemKind; count: number }
  | { type: 'despawn'; kind: ItemKind }
  | { type: 'tick'; secondsLeft: number }
  | { type: 'overtime' }
  | { type: 'time-up' }
  | { type: 'victory' };


