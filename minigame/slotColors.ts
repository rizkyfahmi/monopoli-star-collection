import type { PlayerColorInfo } from '../src/utils/playerColors';

/** Warna per slot pemain dari lobi (prop `colors`). Kosong = game memakai warna bawaannya. */
export type SlotColors = readonly PlayerColorInfo[] | undefined;

interface Paint {
  color: string;
  deepColor: string;
  outline: string;
}

/**
 * Pakai warna pilihan untuk slot `index` (0 = pemain 1) pada blueprint pemain.
 * Tanpa pilihan untuk slot itu, blueprint dikembalikan apa adanya.
 */
export function paintSlot<T extends Paint>(blueprint: T, colors: SlotColors, index: number): T {
  const picked = colors?.[index];
  return picked
    ? { ...blueprint, color: picked.color, deepColor: picked.deepColor, outline: picked.outline }
    : blueprint;
}



