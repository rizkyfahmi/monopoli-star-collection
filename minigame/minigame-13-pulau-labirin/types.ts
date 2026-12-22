import type { CornerSlot } from './config';

export type PirateVariantId = 'red' | 'yellow' | 'green' | 'blue';

export type FacingDir = 'down' | 'up' | 'left' | 'right';

export type GamePhase = 'PLAYING' | 'PAUSED' | 'WON';

export type PlayerActionAnim = 'idle' | 'walk' | 'pickup' | 'open' | 'dead' | 'win';

export type SurfaceKind = 'sand' | 'wood' | 'stone' | 'water-edge';

export interface PirateVariant {
  id: PirateVariantId;
  name: string;
  winLabel: string;
  labelId: string;
  corner: CornerSlot;
  coatColor: string;
  coatDark: string;
  hatColor: string;
  trimColor: string;
  hairColor: string;
  eyeColor: string;
  propName: string;
}

/**
 * 4 varian pemain sesuai warna analog 4 sudut layar:
 * P1 Merah (kiri bawah), P2 Kuning (kanan atas), P3 Hijau (kiri atas), P4 Biru (kanan bawah).
 */
export const PIRATE_VARIANTS: readonly PirateVariant[] = [
  {
    id: 'red',
    name: 'Kapten Merah',
    winLabel: 'PLAYER MERAH',
    labelId: 'Merah',
    corner: 'bottom-left',
    coatColor: '#EF4444',
    coatDark: '#991B1B',
    hatColor: '#1E293B',
    trimColor: '#FACC15',
    hairColor: '#5C2C16',
    eyeColor: '#451A03',
    propName: 'Peta Harta',
  },
  {
    id: 'yellow',
    name: 'Kapten Kuning',
    winLabel: 'PLAYER KUNING',
    labelId: 'Kuning',
    corner: 'top-right',
    coatColor: '#EAB308',
    coatDark: '#A16207',
    hatColor: '#1E293B',
    trimColor: '#FDE047',
    hairColor: '#9A6324',
    eyeColor: '#713F12',
    propName: 'Teropong',
  },
  {
    id: 'green',
    name: 'Kapten Hijau',
    winLabel: 'PLAYER HIJAU',
    labelId: 'Hijau',
    corner: 'top-left',
    coatColor: '#22C55E',
    coatDark: '#166534',
    hatColor: '#15803D',
    trimColor: '#FACC15',
    hairColor: '#B45309',
    eyeColor: '#15803D',
    propName: 'Tas Petualang',
  },
  {
    id: 'blue',
    name: 'Kapten Biru',
    winLabel: 'PLAYER BIRU',
    labelId: 'Biru',
    corner: 'bottom-right',
    coatColor: '#3B82F6',
    coatDark: '#1E40AF',
    hatColor: '#1D4ED8',
    trimColor: '#FACC15',
    hairColor: '#292524',
    eyeColor: '#1C1917',
    propName: 'Kompas Emas',
  },
];

export interface Vec2 {
  x: number;
  y: number;
}

export type InputMap = Record<PirateVariantId, Vec2>;

export interface PlayerState {
  slotIndex: number;
  variant: PirateVariantId;
  spawnX: number;
  spawnY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: FacingDir;
  anim: PlayerActionAnim;
  walkFrame: number; // 0..7 (walk cycle 8 frame)
  walkClock: number;
  animTimer: number;
  blinkTimer: number;
  isBlinking: boolean;
  hasKey: boolean;
  alive: boolean;
  respawnTimer: number;
  needKeyCooldown: number;
  surface: SurfaceKind;
  stepAudioTimer: number;
  dustTimer: number;
  shakeOffset: number;
}

export interface TreasureChest {
  id: number;
  x: number;
  y: number;
  isTreasure: boolean;
  opened: boolean;
  openProgress: number; // 0..1
  exploded: boolean;
}

export interface KeyItem {
  id: number;
  x: number;
  y: number;
  collected: boolean;
  holderVariant: PirateVariantId | null;
  bobPhase: number;
}

export type ParticleKind = 'dust' | 'splash' | 'fire' | 'smoke' | 'coin' | 'sparkle';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  kind: ParticleKind;
  gravity: number;
}

export interface FloatingNotice {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export type GameEvent =
  | { type: 'step'; surface: SurfaceKind }
  | { type: 'pickup-key' }
  | { type: 'need-key' }
  | { type: 'open-chest' }
  | { type: 'explode' }
  | { type: 'respawn' }
  | { type: 'win'; winner: PirateVariantId };

export interface PulauLabirinState {
  phase: GamePhase;
  playerCount: number;
  elapsed: number;
  playElapsed: number;
  players: PlayerState[];
  winnerVariant: PirateVariantId | null;
  chests: TreasureChest[];
  keys: KeyItem[];
  particles: Particle[];
  notices: FloatingNotice[];
  shakeTime: number;
  shakeIntensity: number;
  openedCount: number;
}

export interface PulauLabirinUiState {
  phase: GamePhase;
  playerCount: number;
  keyHolders: PirateVariantId[];
  keysOnGround: number;
  winnerVariant: PirateVariantId | null;
  openedCount: number;
  totalChests: number;
  elapsedSeconds: number;
  debugMask: boolean;
  aliveMap: Record<PirateVariantId, boolean>;
}
