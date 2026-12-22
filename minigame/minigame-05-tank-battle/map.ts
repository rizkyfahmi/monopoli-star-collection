import { CELL_FLOOR, CELL_VOID, CELL_WALL } from './types';
import type { CellKind, GameMap } from './types';

/**
 * "Reruntuhan Kanyon": dataran pasir berbentuk oktagon membulat yang menggantung di atas
 * jurang. Peta simetris empat arah, jadi keempat pemain mendapat peluang yang sama.
 *
 *  - Tepi dataran adalah jurang: tank yang melewatinya jatuh dan tereliminasi.
 *  - Empat sudut adalah pangkalan (lantai berwarna sesuai tank).
 *  - Reruntuhan batu di tengah memberi tempat berlindung dan memantulkan peluru.
 *  - Dua retakan jurang kecil di kiri dan kanan jadi jebakan di tengah dataran.
 *  - Setelah beberapa lama, dataran runtuh dari pinggir ke tengah ("arena menyusut").
 */
export const COLS = 21;
export const ROWS = 13;

/** Dinding di seperempat kiri-atas (kolom 0..10, baris 0..6); sisanya dicerminkan. */
const WALL_QUARTER: ReadonlyArray<readonly [number, number]> = [
  [6, 1],
  [6, 2],
  [7, 4],
  [8, 4],
  [10, 2],
  [10, 5],
  [10, 6],
  [9, 6],
];

/** Retakan jurang di seperempat kiri-atas. */
const PIT_QUARTER: ReadonlyArray<readonly [number, number]> = [
  [3, 5],
  [3, 6],
  [4, 6],
];

/** Pusat sel pangkalan: kiri-atas, kanan-atas, kiri-bawah, kanan-bawah. */
const SPAWN_CELLS: ReadonlyArray<readonly [number, number]> = [
  [3, 2],
  [17, 2],
  [3, 10],
  [17, 10],
];

const mirrorCells = (cells: ReadonlyArray<readonly [number, number]>): Array<[number, number]> => {
  const out: Array<[number, number]> = [];
  for (const [c, r] of cells) {
    out.push([c, r], [COLS - 1 - c, r], [c, ROWS - 1 - r], [COLS - 1 - c, ROWS - 1 - r]);
  }
  return out;
};

export const cellIndex = (col: number, row: number): number => row * COLS + col;

export function createMap(): GameMap {
  const cells: CellKind[] = new Array<CellKind>(COLS * ROWS).fill(CELL_VOID);
  const edgeScore: number[] = new Array<number>(COLS * ROWS).fill(0);

  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      const dx = (col + 0.5 - COLS / 2) / (COLS / 2);
      const dy = (row + 0.5 - ROWS / 2) / (ROWS / 2);
      // Superellipse: oktagon membulat.
      const score = dx ** 4 + dy ** 4;
      edgeScore[cellIndex(col, row)] = score;
      if (score <= 0.92) cells[cellIndex(col, row)] = CELL_FLOOR;
    }
  }

  for (const [c, r] of mirrorCells(PIT_QUARTER)) cells[cellIndex(c, r)] = CELL_VOID;
  for (const [c, r] of mirrorCells(WALL_QUARTER)) cells[cellIndex(c, r)] = CELL_WALL;

  const spawns = SPAWN_CELLS.map(([c, r]) => {
    cells[cellIndex(c, r)] = CELL_FLOOR;
    return { x: c + 0.5, y: r + 0.5 };
  });

  return {
    cols: COLS,
    rows: ROWS,
    cells,
    edgeScore,
    warning: new Array<number>(COLS * ROWS).fill(0),
    spawns,
  };
}

/** Jenis sel pada koordinat sel; di luar peta dianggap jurang. */
export function cellAt(map: GameMap, col: number, row: number): CellKind {
  if (col < 0 || row < 0 || col >= map.cols || row >= map.rows) return CELL_VOID;
  return map.cells[row * map.cols + col] ?? CELL_VOID;
}

/** Jenis sel pada koordinat dunia. */
export function cellAtPoint(map: GameMap, x: number, y: number): CellKind {
  return cellAt(map, Math.floor(x), Math.floor(y));
}

