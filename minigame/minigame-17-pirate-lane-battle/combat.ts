import type { UnitEntity, UnitType } from './types';

export type RpsOutcome = 'a' | 'b' | 'tie';

/**
 * Aturan Rock-Paper-Scissors (Gunting-Batu-Kertas) Pirate Lane Battle:
 * - Infantry (persegi) mengalahkan Cavalry (segitiga)
 * - Cavalry (segitiga) mengalahkan Archer (lingkaran)
 * - Archer (lingkaran) mengalahkan Infantry (persegi)
 */
export function getRpsOutcome(a: UnitType, b: UnitType): RpsOutcome {
  if (a === b) return 'tie';
  if (
    (a === 'infantry' && b === 'cavalry') ||
    (a === 'cavalry' && b === 'archer') ||
    (a === 'archer' && b === 'infantry')
  ) {
    return 'a';
  }
  return 'b';
}

/**
 * Menyelesaikan pertemuan pertempuran antara dua unit dari pemain berbeda:
 * - Tipe berbeda: pemenang RPS langsung mengeliminasi pihak kalah (`strength = 0`).
 * - Tipe sama: pengurangan kekuatan timbal balik (`strength -= kekuatan lawan`),
 *   unit dengan kekuatan <= 0 langsung dieliminasi.
 */
export function resolveUnitEngagement(a: UnitEntity, b: UnitEntity): RpsOutcome {
  if (a.owner === b.owner || a.strength <= 0 || b.strength <= 0) return 'tie';

  const outcome = getRpsOutcome(a.type, b.type);
  if (outcome === 'a') {
    b.strength = 0;
    a.hitFlash = 0.25;
    return 'a';
  }
  if (outcome === 'b') {
    a.strength = 0;
    b.hitFlash = 0.25;
    return 'b';
  }

  // Tipe sama -> mutual reduction
  const strA = a.strength;
  const strB = b.strength;
  a.strength = Math.max(0, strA - strB);
  b.strength = Math.max(0, strB - strA);
  a.hitFlash = 0.25;
  b.hitFlash = 0.25;
  return 'tie';
}
