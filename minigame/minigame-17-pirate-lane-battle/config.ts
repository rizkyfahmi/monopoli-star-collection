import type { PlayerId, UnitType } from './types';
import { withPlayerSetup } from '../../src/utils/playerSetup';

export interface PlayerKeyBindings {
  infantry: string;
  cavalry: string;
  archer: string;
  aimPrev: string;
  aimNext: string;
}

export interface PirateLaneConfig {
  /** Logical world dimensions matching pirate-lane-map.jpg (1671x941). */
  worldWidth: number;
  worldHeight: number;

  /** Match & tie-breaker timer settings. */
  roundTimeSeconds: number;
  tieBreakerTimeSeconds: number;
  roundBannerSeconds: number;
  tieBreakerBannerSeconds: number;

  /** Fortress & combat tuning. */
  fortressMaxHp: number;
  /** Damage dealt per surviving enemy unit strength when assaulting a fortress. */
  fortressDamagePerStrength: number;
  unitBaseStrength: number;
  unitSpeed: number;
  combatEngageRadius: number;
  /** Number of troops sent per pad dispatch (clamped by available reserve). */
  dispatchBatchSize: number;

  /** Starting reserve per player at round start. */
  startingTroops: Record<UnitType, number>;
  /** Passive bonus troops/sec to the owner of the center zone. */
  centerBonusPerSecond: number;
  /** Passive reinforcement troops/sec per controlled non-center zone (for active fortresses). */
  laneRecruitPerSecond: number;

  /** Pad cooldown after sending troops (seconds). */
  padCooldownSeconds: number;

  /** Configurable relative sizes of the 3 concentric rings inside the square arena. */
  arenaBounds: { left: number; top: number; right: number; bottom: number };
  middleRingInsetRatio: number;
  centerZoneInsetRatio: number;

  /** Desktop keyboard fallback bindings per player (lowercase KeyboardEvent.key). */
  keyboardBindings: Record<PlayerId, PlayerKeyBindings>;
}

export const PIRATE_LANE_CONFIG: PirateLaneConfig = {
  worldWidth: 2000,
  worldHeight: 1125,

  roundTimeSeconds: 60, // 01:00
  tieBreakerTimeSeconds: 30, // 00:30
  roundBannerSeconds: 3,
  tieBreakerBannerSeconds: 2.6,

  fortressMaxHp: 100,
  fortressDamagePerStrength: 10,
  unitBaseStrength: 1,
  unitSpeed: 135,
  combatEngageRadius: 34,
  dispatchBatchSize: 3,

  // Starting troops: 10 infantry, 0 cavalry, 0 archers (can recruit all 3 types via lanes/center)
  startingTroops: {
    infantry: 10,
    cavalry: 0,
    archer: 0,
  },
  centerBonusPerSecond: 0,
  laneRecruitPerSecond: 0.22,

  padCooldownSeconds: 2.0,

  // Inner playable square matching pirate-lane-map.jpg (2000x1125)
  arenaBounds: {
    left: 446,
    top: 158,
    right: 1554,
    bottom: 966,
  },
  middleRingInsetRatio: 0.145,
  centerZoneInsetRatio: 0.37,

  keyboardBindings: {
    p1: { infantry: 'q', cavalry: 'w', archer: 'e', aimPrev: 'a', aimNext: 'd' },
    p2: { infantry: 'u', cavalry: 'i', archer: 'o', aimPrev: 'j', aimNext: 'l' },
    p3: { infantry: 'z', cavalry: 'x', archer: 'c', aimPrev: 'v', aimNext: 'b' },
    p4: { infantry: '1', cavalry: '2', archer: '3', aimPrev: 'arrowleft', aimNext: 'arrowright' },
  },
};

export interface PlayerMeta {
  id: PlayerId;
  label: string;
  colorName: string;
  color: string;
  deepColor: string;
  tintRgba: string;
  corner: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
  /** Rotation in degrees so each player reads HUD & pad from their side of the table. */
  hudRotationDeg: number;
  spriteCol: number; // Column index in 3x4 pirate-lane-units.png (0=red, 1=blue, 2=green, 3=yellow)
}

export const PLAYER_META: readonly PlayerMeta[] = withPlayerSetup([
  {
    id: 'p1',
    label: 'P1',
    colorName: 'Merah',
    color: '#EF4444',
    deepColor: '#991B1B',
    tintRgba: 'rgba(239, 68, 68, 0.28)',
    corner: 'top-left',
    hudRotationDeg: 180,
    spriteCol: 0,
  },
  {
    id: 'p2',
    label: 'P2',
    colorName: 'Biru',
    color: '#3B82F6',
    deepColor: '#1E40AF',
    tintRgba: 'rgba(59, 130, 246, 0.28)',
    corner: 'top-right',
    hudRotationDeg: 180,
    spriteCol: 1,
  },
  {
    id: 'p3',
    label: 'P3',
    colorName: 'Hijau',
    color: '#22C55E',
    deepColor: '#166534',
    tintRgba: 'rgba(34, 197, 94, 0.28)',
    corner: 'bottom-left',
    hudRotationDeg: 0,
    spriteCol: 2,
  },
  {
    id: 'p4',
    label: 'P4',
    colorName: 'Kuning',
    color: '#FACC15',
    deepColor: '#A16207',
    tintRgba: 'rgba(250, 204, 21, 0.28)',
    corner: 'bottom-right',
    hudRotationDeg: 0,
    spriteCol: 3,
  },
]);

export const UNIT_SPRITE_ROW: Record<UnitType, number> = {
  infantry: 0,
  cavalry: 1,
  archer: 2,
};

export const UNIT_LABELS: Record<UnitType, string> = {
  infantry: 'Infanteri',
  cavalry: 'Kavaleri',
  archer: 'Pemanah',
};
