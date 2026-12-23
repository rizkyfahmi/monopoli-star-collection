import type { CornerSlot, GameMap, PlayerId } from './types';

export const WORLD_WIDTH = 1600;
export const WORLD_HEIGHT = 900;

export interface ShipBlueprint {
  id: PlayerId;
  colorName: string;
  color: string;
  deepColor: string;
  outline: string;
  corner: CornerSlot;
  spawnX: number;
  spawnY: number;
  /** Facing angle in radians toward the center of the sea. */
  spawnAngle: number;
}

const CENTER_X = WORLD_WIDTH / 2;
const CENTER_Y = WORLD_HEIGHT / 2;

/**
 * Equidistant open-water spawns near each corner matching exact colors & island layout:
 * - P1 Hijau  (top-left)
 * - P2 Kuning (top-right)
 * - P3 Biru   (bottom-left)
 * - P4 Merah  (bottom-right)
 */
export const SHIP_BLUEPRINTS: readonly ShipBlueprint[] = [
  {
    id: 'p1',
    colorName: 'Hijau',
    color: '#22C55E',
    deepColor: '#15803D',
    outline: '#DCFCE7',
    corner: 'top-left',
    spawnX: 430,
    spawnY: 220,
    spawnAngle: Math.atan2(CENTER_Y - 220, CENTER_X - 430),
  },
  {
    id: 'p2',
    colorName: 'Kuning',
    color: '#FACC15',
    deepColor: '#B45309',
    outline: '#FEF9C3',
    corner: 'top-right',
    spawnX: 1140,
    spawnY: 230,
    spawnAngle: Math.atan2(CENTER_Y - 230, CENTER_X - 1140),
  },
  {
    id: 'p3',
    colorName: 'Biru',
    color: '#3B82F6',
    deepColor: '#1D4ED8',
    outline: '#DBEAFE',
    corner: 'bottom-left',
    spawnX: 445,
    spawnY: 660,
    spawnAngle: Math.atan2(CENTER_Y - 660, CENTER_X - 445),
  },
  {
    id: 'p4',
    colorName: 'Merah',
    color: '#EF4444',
    deepColor: '#B91C1C',
    outline: '#FEE2E2',
    corner: 'bottom-right',
    spawnX: 1155,
    spawnY: 660,
    spawnAngle: Math.atan2(CENTER_Y - 660, CENTER_X - 1155),
  },
];

/**
 * Colliders calibrated 1:1 against the 3/4 top-down islands drawn in drawIslands.ts
 * over the HD ocean background (src/assets/armada-ocean-bg.jpg).
 */
export const ARMADA_MAP: GameMap = {
  width: WORLD_WIDTH,
  height: WORLD_HEIGHT,
  islands: [
    // Central Pirate Atoll (palms, boulder, barrel, anchor, pirate flag)
    {
      id: 'island-center',
      x: 800,
      y: 450,
      rx: 118,
      ry: 82,
      colliders: [
        { x: 800, y: 450, r: 78 },
        { x: 742, y: 454, r: 54 },
        { x: 858, y: 448, r: 54 },
      ],
      prop: 'central',
    },
    // Top-left tropical palm island
    {
      id: 'island-tl',
      x: 138,
      y: 112,
      rx: 165,
      ry: 130,
      colliders: [
        { x: 112, y: 102, r: 128 },
        { x: 215, y: 122, r: 86 },
      ],
      prop: 'watchtower',
    },
    // Top-right pirate pier & thatched hut island
    {
      id: 'island-tr',
      x: 1435,
      y: 138,
      rx: 182,
      ry: 136,
      colliders: [
        { x: 1465, y: 126, r: 136 },
        { x: 1352, y: 162, r: 84 },
        { x: 1338, y: 232, r: 34 }, // wooden pier tip
      ],
      prop: 'dock-top',
    },
    // Bottom-left waterfall cliff & pirate cave island
    {
      id: 'island-bl',
      x: 148,
      y: 784,
      rx: 182,
      ry: 140,
      colliders: [
        { x: 118, y: 802, r: 138 },
        { x: 236, y: 794, r: 88 },
        { x: 326, y: 742, r: 26 }, // offshore boulder islet
      ],
      prop: 'dock-bottom',
    },
    // Bottom-right treasure cove island
    {
      id: 'island-br',
      x: 1468,
      y: 782,
      rx: 166,
      ry: 134,
      colliders: [
        { x: 1488, y: 792, r: 132 },
        { x: 1384, y: 774, r: 78 },
      ],
      prop: 'treasure',
    },
  ],
  rocks: [
    { id: 'rock-n', x: 800, y: 146, r: 26, seed: 2.3 },
    { id: 'rock-s', x: 800, y: 758, r: 26, seed: 4.1 },
    { id: 'rock-w1', x: 188, y: 448, r: 28, seed: 5.7 },
    { id: 'rock-w2', x: 242, y: 492, r: 18, seed: 6.4 },
    { id: 'rock-e1', x: 1412, y: 452, r: 28, seed: 7.9 },
    { id: 'rock-e2', x: 1358, y: 412, r: 18, seed: 8.6 },
  ],
  whirlpools: [],
  wreck: {
    x: 1560,
    y: 450,
    angle: 0,
    colliders: [],
  },
};
