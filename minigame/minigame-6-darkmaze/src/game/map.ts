import type { MazeMap, Vec2 } from './types';

/**
 * Ancient Underground Ruins — original layout.
 * 0 floor, 1 wall.
 * Start west, chest in a sealed north-east vault, exit south-east.
 * Every floor tile is reachable from the start.
 */
const ROWS = [
  '##############################',
  '#S....#......#......#.......##',
  '#.###.#.####.#.####.#.####..##',
  '#.#...#.#....#.#....#.#.....##',
  '#.#.###.#.##.#.#.##.#.#.##..##',
  '#.#.....#.#..#.#.#..#.#.#...##',
  '#.#######.#.##.#.#.##.#.#.#.##',
  '#.........#....#.#....#.#.#.##',
  '###.#.###.######.######.##..##',
  '#...#...#........#........#.##',
  '#.###...#.######.#.######.#.##',
  '#.#...#.#.#....#.#.#......#.##',
  '#.#.###.#.#.##.#.#.#.####.#.##',
  '#.#.....#.#.#..#.#.#.#....#.##',
  '#.#######.#.#.##.#.#.#.##.#.##',
  '#.........#.#....#.#.#.#....##',
  '#######.###.####.#.#.#.#.#.#.#',
  '#.....#.....#....#.#.#.#.#.#.#',
  '#.###.#####.#.##.#.#.#.##.#..#',
  '#.#.......#.#.#..#.#.#.....#.#',
  '#.#.#####.#.#.#.##.#.####..#.#',
  '#.#.#...#.#.#.#....#.#.....#.#',
  '#.#.#.#.#.#.#.######.#.##..#.#',
  '#...#.#...#.#........#.#...#.#',
  '###.#.#####.##########.#.#.#.#',
  '#...#................#.#.#.#.#',
  '#.################...#.##..#.#',
  '#.#..............#.#.#.#C..#.#',
  '#.#.############.#.#.#.#.#.#.#',
  '#.#.#..........#.#.#.#.#.#.#.#',
  '#.#.#.########.#.#.#.#.##..#.#',
  '#.#.#.#......#.#...#.#.....#.#',
  '#.#.#.#.####.#.#####.####..#.#',
  '#.#...#.#....#...............#',
  '#.#####.#.##################.#',
  '#.......#..................#.#',
  '#################E############',
];

export const TILE = 48;

export function createMap(): MazeMap {
  const rows = ROWS.length;
  const cols = ROWS[0].length;
  const tiles = new Array<number>(cols * rows).fill(1);
  let start: Vec2 = { x: 1, y: 1 };
  let chest = { tileX: 1, tileY: 1, taken: false, open: 0 };
  let exit = { tileX: cols - 2, tileY: rows - 2, open: 0 };

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const ch = ROWS[y][x];
      const i = y * cols + x;
      if (ch === '#') tiles[i] = 1;
      else tiles[i] = 0;
      if (ch === 'S') start = { x, y };
      if (ch === 'C') chest = { tileX: x, tileY: y, taken: false, open: 0 };
      if (ch === 'E') exit = { tileX: x, tileY: y, open: 0 };
    }
  }

  const floor = (x: number, y: number) => tiles[y * cols + x] === 0;
  const pillars: MazeMap['pillars'] = [];
  const crystals: MazeMap['crystals'] = [];
  const ruins: MazeMap['ruins'] = [];
  const torches: Vec2[] = [];

  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (!floor(x, y)) continue;
      const walls =
        Number(!floor(x - 1, y)) +
        Number(!floor(x + 1, y)) +
        Number(!floor(x, y - 1)) +
        Number(!floor(x, y + 1));
      const seed = (x * 17 + y * 31) % 11;
      if (walls <= 1 && seed === 3 && !(x === start.x && y === start.y)) {
        pillars.push({ x: x + 0.5, y: y + 0.5, r: 0.22 });
      }
      if (walls >= 2 && seed === 1 && Math.abs(x - chest.tileX) + Math.abs(y - chest.tileY) > 2) {
        crystals.push({ x: x + 0.5, y: y + 0.5, phase: (x + y) * 0.7 });
      }
      if (walls >= 3 && seed === 5) {
        ruins.push({ x: x + 0.18, y: y + 0.55, w: 0.64, h: 0.28 });
      }
      if (walls >= 1 && seed === 7 && (x + y) % 5 === 0) {
        torches.push({ x: x + 0.5, y: y + 0.5 });
      }
    }
  }

  return {
    cols,
    rows,
    tiles,
    start,
    exit,
    chest,
    pillars,
    crystals,
    ruins,
    torches,
  };
}

export function isWall(map: MazeMap, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= map.cols || ty >= map.rows) return true;
  return map.tiles[ty * map.cols + tx] === 1;
}

export function circleHitsWall(map: MazeMap, x: number, y: number, radius: number): boolean {
  const minX = Math.floor(x - radius);
  const maxX = Math.floor(x + radius);
  const minY = Math.floor(y - radius);
  const maxY = Math.floor(y + radius);
  for (let ty = minY; ty <= maxY; ty++) {
    for (let tx = minX; tx <= maxX; tx++) {
      if (!isWall(map, tx, ty)) continue;
      const cx = Math.max(tx, Math.min(x, tx + 1));
      const cy = Math.max(ty, Math.min(y, ty + 1));
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy < radius * radius) return true;
    }
  }
  for (const pillar of map.pillars) {
    const dx = x - pillar.x;
    const dy = y - pillar.y;
    const reach = radius + pillar.r;
    if (dx * dx + dy * dy < reach * reach) return true;
  }
  return false;
}