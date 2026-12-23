export type PlayerId = 'p1' | 'p2' | 'p3' | 'p4';

export type UnitType = 'infantry' | 'cavalry' | 'archer';

export type ZoneRing = 'outer' | 'middle' | 'center';

export type MatchPhase =
  | 'COUNTDOWN'
  | 'PLAYING'
  | 'PAUSED'
  | 'TIE_BREAKER_BANNER'
  | 'MATCH_END';

export type WinReason = 'last-survivor' | 'most-zones';

export interface ZoneTile {
  id: string;
  label: string;
  ring: ZoneRing;
  owner: PlayerId | null;
  fortressOf: PlayerId | null;
  /** Bounding box & center in logical world coordinates. */
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  adjacency: readonly string[];
}

export interface UnitEntity {
  id: number;
  owner: PlayerId;
  type: UnitType;
  strength: number;
  x: number;
  y: number;
  currentZoneId: string;
  targetZoneId: string;
  pathQueue: string[];
  destX?: number;
  destY?: number;
  vx: number;
  vy: number;
  hitFlash: number;
}

export interface PlayerState {
  id: PlayerId;
  active: boolean;
  fortressHp: number;
  fortressMaxHp: number;
  fortressAlive: boolean;
  /** Available reserve pool ready to dispatch. */
  reserve: number;
  reserveCarry: number;
  /** Selected unit type on HUD / keyboard. */
  selectedType: UnitType;
  /** Selected target zone index among valid targets for keyboard fallback. */
  aimIndex: number;
  cooldown: number;
  maxCooldown: number;
  zonesControlled: number;
  troopsOnField: number;
}

export interface ClashEffect {
  x: number;
  y: number;
  color: string;
  life: number;
  maxLife: number;
  radius: number;
}

export type GameEvent =
  | { type: 'dispatch'; playerId: PlayerId; unitType: UnitType }
  | { type: 'clash'; x: number; y: number }
  | { type: 'fortress-hit'; victimId: PlayerId; remainingHp: number }
  | { type: 'fortress-destroyed'; victimId: PlayerId }
  | { type: 'zone-captured'; zoneId: string; owner: PlayerId }
  | { type: 'tie-breaker'; tiedPlayers: PlayerId[] }
  | { type: 'match-end'; winnerId: PlayerId; reason: WinReason };

export interface PirateLaneState {
  phase: MatchPhase;
  playerCount: number;
  isTieBreaker: boolean;
  tieBreakerPlayers: PlayerId[];
  roundTimeLeft: number;
  bannerTimer: number;
  countdown: number;
  goFlash: number;
  elapsed: number;
  nextUnitId: number;
  zones: ZoneTile[];
  players: Record<PlayerId, PlayerState>;
  units: UnitEntity[];
  effects: ClashEffect[];
  matchWinnerId: PlayerId | null;
  winReason: WinReason | null;
}

export interface PirateLaneUiState {
  phase: MatchPhase;
  isTieBreaker: boolean;
  tieBreakerPlayers: PlayerId[];
  roundTimeLeft: number;
  countdown: number;
  goFlash: number;
  players: Record<PlayerId, PlayerState>;
  matchWinnerId: PlayerId | null;
  winReason: WinReason | null;
  centerOwner: PlayerId | null;
}
