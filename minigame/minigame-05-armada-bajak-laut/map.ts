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
 * Equidistant open-water spawns near each corner matching exact colors & map layout:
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
    spawnX: 485,
    spawnY: 235,
    spawnAngle: Math.atan2(CENTER_Y - 235, CENTER_X - 485),
  },
  {
    id: 'p2',
    colorName: 'Kuning',
    color: '#FACC15',
    deepColor: '#B45309',
    outline: '#FEF9C3',
    corner: 'top-right',
    spawnX: 1095,
    spawnY: 235,
    spawnAngle: Math.atan2(CENTER_Y - 235, CENTER_X - 1095),
  },
  {
    id: 'p3',
    colorName: 'Biru',
    color: '#3B82F6',
    deepColor: '#1D4ED8',
    outline: '#DBEAFE',
    corner: 'bottom-left',
    spawnX: 485,
    spawnY: 645,
    spawnAngle: Math.atan2(CENTER_Y - 645, CENTER_X - 485),
  },
  {
    id: 'p4',
    colorName: 'Merah',
    color: '#EF4444',
    deepColor: '#B91C1C',
    outline: '#FEE2E2',
    corner: 'bottom-right',
    spawnX: 1095,
    spawnY: 645,
    spawnAngle: Math.atan2(CENTER_Y - 645, CENTER_X - 1095),
  },
];

/**
 * Colliders calibrated 1:1 against src/assets/armada-map.jpg (2000x1125 -> 1600x900).
 */
export const ARMADA_MAP: GameMap = {
  width: WORLD_WIDTH,
  height: WORLD_HEIGHT,
  islands: [
    // Large central island (palm trees, barrel, anchor, coastal rocks)
    {
      id: 'island-center',
      x: 800,
      y: 412,
      rx: 155,
      ry: 86,
      colliders: [
        { x: 785, y: 405, r: 76 },
        { x: 712, y: 422, r: 56 },
        { x: 896, y: 410, r: 64 },
      ],
      prop: 'central',
    },
    // Top-left island (watchtower + skull flag + crates + barrel)
    {
      id: 'island-tl',
      x: 185,
      y: 130,
      rx: 200,
      ry: 130,
      colliders: [
        { x: 95, y: 120, r: 130 },
        { x: 255, y: 132, r: 112 },
        { x: 332, y: 152, r: 48 },
      ],
      prop: 'watchtower',
    },
    // Mid-left small shoreline island
    {
      id: 'island-ml',
      x: 52,
      y: 530,
      rx: 90,
      ry: 84,
      colliders: [
        { x: 42, y: 530, r: 78 },
        { x: 96, y: 544, r: 40 },
      ],
      prop: 'central',
    },
    // Top-right island (wooden dock + palms + barrel)
    {
      id: 'island-tr',
      x: 1385,
      y: 178,
      rx: 140,
      ry: 92,
      colliders: [
        { x: 1388, y: 174, r: 90 },
        { x: 1312, y: 205, r: 52 },
        { x: 1468, y: 194, r: 48 },
      ],
      prop: 'dock-top',
    },
    // Bottom-left island (rocky cliff + palms + wooden dock)
    {
      id: 'island-bl',
      x: 185,
      y: 815,
      rx: 205,
      ry: 115,
      colliders: [
        { x: 125, y: 832, r: 122 },
        { x: 245, y: 825, r: 84 },
        { x: 335, y: 784, r: 54 },
      ],
      prop: 'dock-bottom',
    },
    // Bottom-right island (cliff + palm + treasure chest)
    {
      id: 'island-br',
      x: 1445,
      y: 775,
      rx: 185,
      ry: 120,
      colliders: [
        { x: 1502, y: 792, r: 130 },
        { x: 1385, y: 764, r: 86 },
        { x: 1312, y: 746, r: 44 },
      ],
      prop: 'treasure',
    },
  ],
  rocks: [
    { id: 'rock-tl-1', x: 78, y: 364, r: 20, seed: 1.1 },
    { id: 'rock-tl-2', x: 140, y: 348, r: 28, seed: 1.7 },
    { id: 'rock-ml', x: 228, y: 462, r: 20, seed: 2.3 },
    { id: 'rock-top', x: 912, y: 112, r: 28, seed: 4.5 },
    { id: 'rock-tr', x: 1475, y: 262, r: 24, seed: 5.9 },
    { id: 'rock-mr-1', x: 1198, y: 356, r: 20, seed: 6.1 },
    { id: 'rock-mr-2', x: 1254, y: 400, r: 18, seed: 6.8 },
    { id: 'rock-bot', x: 678, y: 778, r: 30, seed: 7.4 },
    { id: 'rock-bl', x: 428, y: 865, r: 18, seed: 8.1 },
  ],
  whirlpools: [],
  wreck: {
    x: 1495,
    y: 440,
    angle: 0.24,
    colliders: [
      { x: 1485, y: 435, r: 74 },
      { x: 1556, y: 472, r: 66 },
      { x: 1418, y: 402, r: 42 },
    ],
  },
};
