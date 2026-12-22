/** Player ID type */
export type PlayerId = 'player-1' | 'player-2' | 'player-3' | 'player-4';

/** Tinggi jalan (satuan dunia). Mobil bergerak bebas di dalamnya; tidak ada jalur terkunci. */
export const WORLD_H = 4;
export const ROAD_TOP = 0;
export const ROAD_BOTTOM = WORLD_H;

export interface Vec2 {
  x: number;
  y: number;
}

export interface Player {
  id: PlayerId;
  name: string;
  color: string;
  outline: string;
  deepColor: string;
  shortName: string;
  /** Posisi dunia (x = jarak tempuh searah jalan, y = lintang jalan). */
  x: number;
  y: number;
  /** Kecepatan kendali relatif terhadap kamera (satuan/dtk), mengikuti vektor analog. */
  vx: number;
  vy: number;
  /** Kecepatan dorongan (adu dorong / tabrakan rintangan); meluruh sendiri. */
  kx: number;
  ky: number;
  /** Kemiringan badan mobil (radian). Mobil TIDAK berputar: hanya miring, dibatasi +-MAX_TILT (45 derajat). 0 = lurus ke kanan. */
  angle: number;
  /** Intensitas rem 0..1 (tombol A / analog ke kiri): lampu rem menyala. */
  brake: number;
  /** Laju kendali saat ini (|vx,vy|), untuk efek visual. */
  speed: number;
  /** Selisih arah hadap vs arah gerak (radian, 0..PI): dasar efek skid. */
  slip: number;
  /** Sisa waktu kebal setelah menabrak rintangan (detik). */
  invuln: number;
  /** Input analog terakhir yang sudah diolah (arah satuan, besar 0..1). */
  ix: number;
  iy: number;
  mag: number;
  /** Nyawa tersisa */
  hp: number;
  maxHp: number;
  /** Apakah masih hidup */
  alive: boolean;
  /** Jarak tempuh (meter) = x */
  distance: number;
  /** Score */
  score: number;
}

export type EnemyType = 'car' | 'truck' | 'motorcycle';

export interface Enemy {
  id: number;
  /** Posisi tengah (dunia). */
  x: number;
  y: number;
  /** Kecepatan lalu lintas saat ini (satuan/dtk, searah jalan). */
  speed: number;
  /** Panjang (searah x) dan lebar (searah y). */
  width: number;
  height: number;
  type: EnemyType;
  color: string;
  /** Bitmask per pemain: sempat lewat sangat dekat / sudah dihitung poin. */
  closeMask: number;
  doneMask: number;
  /** Sudah tertabrak / dihapus. */
  dead: boolean;
}

export type ParticleKind = 'spark' | 'skid' | 'spray';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
  kind: ParticleKind;
  /** Arah goresan (skid). */
  rot: number;
}

export type GamePhase = 'COUNTDOWN' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export interface GameState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  players: Player[];
  enemies: Enemy[];
  particles: Particle[];
  cameraX: number;
  /** Kecepatan gulir jalan saat ini (satuan/dtk). */
  scrollSpeed: number;
  /** Tingkat eskalasi 0..1 (kurva halus). */
  pressure: number;
  /** Jarak terjauh (meter) */
  maxDistance: number;
  /** Waktu permainan */
  elapsed: number;
  /** Winner ID */
  winnerId: PlayerId | null;
  /** Rematch players */
  rematch: PlayerId[] | null;
  /** Fase sebelum jeda. */
  resumePhase: 'COUNTDOWN' | 'PLAYING' | null;
}

/** Vektor analog tiap pemain (analog sentuh atau keyboard, sudah digabung): arah & besar = arah & tenaga gerak. */
export type MoveMap = Record<PlayerId, Vec2>;

export interface GameEvent {
  type: 'countdown' | 'go' | 'bump' | 'crash' | 'overtake' | 'victory' | 'eliminate';
  value?: number;
  id?: PlayerId;
  enemyId?: number;
}

/** Player info untuk HUD */
export interface PlayerHudInfo {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  outline: string;
  deepColor: string;
  hp: number;
  maxHp: number;
  alive: boolean;
  distance: number;
  score: number;
}

/** UI State dengan PlayerHudInfo */
export interface LaneSwitchUiState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  players: PlayerHudInfo[];
  distance: number;
  winnerId: PlayerId | null;
  rematch: PlayerId[] | null;
}


