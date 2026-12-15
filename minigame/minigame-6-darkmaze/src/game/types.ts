export type Screen = 'menu' | 'howto' | 'settings' | 'play' | 'pause' | 'victory';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Pillar {
  x: number;
  y: number;
  r: number;
}

export interface Crystal {
  x: number;
  y: number;
  phase: number;
}

export interface Ruin {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Chest {
  tileX: number;
  tileY: number;
  taken: boolean;
  open: number;
}

export interface ExitDoor {
  tileX: number;
  tileY: number;
  open: number;
}

export interface MazeMap {
  cols: number;
  rows: number;
  tiles: number[];
  start: Vec2;
  exit: ExitDoor;
  chest: Chest;
  pillars: Pillar[];
  crystals: Crystal[];
  ruins: Ruin[];
  torches: Vec2[];
}

export interface Player {
  x: number;
  y: number;
  facing: number;
  bob: number;
  speed: number;
}

export interface Toast {
  text: string;
  until: number;
}

export interface GameSnapshot {
  screen: Screen;
  map: MazeMap;
  player: Player;
  explored: Uint8Array;
  time: number;
  won: boolean;
  toast: Toast | null;
  paused: boolean;
  volume: number;
  lightRadius: number;
}
