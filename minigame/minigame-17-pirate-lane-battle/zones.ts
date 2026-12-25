import { PIRATE_LANE_CONFIG } from './config';
import type { PirateLaneConfig } from './config';
import type { PlayerId, UnitEntity, ZoneTile } from './types';
import { seatFor } from '../../src/utils/playerSetup';
import type { Seat } from '../../src/utils/playerSetup';

/**
 * Membangun graf peta 3-cincin (Outer Perimeter, Middle Ring, Center Square) berbasis data
 * tanpa pengecekan piksel hardcoded. Ukuran cincin tengah & pusat dapat dikonfigurasi via config.ts.
 */
export function createZoneGraph(
  config: PirateLaneConfig = PIRATE_LANE_CONFIG,
  activePlayers: readonly PlayerId[] = ['p1', 'p2', 'p3', 'p4'],
): ZoneTile[] {
  const { left, top, right, bottom } = config.arenaBounds;
  const W = right - left;
  const H = bottom - top;

  const midL = left + W * config.middleRingInsetRatio;
  const midR = right - W * config.middleRingInsetRatio;
  const midT = top + H * config.middleRingInsetRatio;
  const midB = bottom - H * config.middleRingInsetRatio;

  const ctrL = left + W * config.centerZoneInsetRatio;
  const ctrR = right - W * config.centerZoneInsetRatio;
  const ctrT = top + H * config.centerZoneInsetRatio;
  const ctrB = bottom - H * config.centerZoneInsetRatio;

  const midX = (left + right) * 0.5;
  const midY = (top + bottom) * 0.5;

  const ownerIfActive = (id: PlayerId): PlayerId | null =>
    activePlayers.includes(id) ? id : null;

  const tile = (
    id: string,
    label: string,
    ring: ZoneTile['ring'],
    owner: PlayerId | null,
    fortressOf: PlayerId | null,
    x: number,
    y: number,
    w: number,
    h: number,
    adjacency: string[],
  ): ZoneTile => ({
    id,
    label,
    ring,
    owner,
    fortressOf,
    x,
    y,
    w,
    h,
    cx: x + w * 0.5,
    cy: y + h * 0.5,
    adjacency,
  });

  const owL = midL - left;
  const owR = right - midR;
  const ohT = midT - top;
  const ohB = bottom - midB;

  const defaults: Record<Seat, PlayerId> = {
    'top-left': 'p1',
    'top-right': 'p2',
    'bottom-left': 'p3',
    'bottom-right': 'p4',
  };
  const ownerBySeat: Partial<Record<Seat, PlayerId>> = {};
  const usedSlots = new Set<PlayerId>();
  const playerCount = activePlayers.length;
  for (const id of activePlayers) {
    const s = seatFor(id, playerCount);
    if (s && !ownerBySeat[s]) {
      ownerBySeat[s] = id;
      usedSlots.add(id);
    }
  }
  const allSlots: PlayerId[] = ['p1', 'p2', 'p3', 'p4'];
  const fillSeat = (seat: Seat): PlayerId => {
    const direct = ownerBySeat[seat];
    if (direct) return direct;
    const def = defaults[seat];
    if (!usedSlots.has(def)) {
      usedSlots.add(def);
      return def;
    }
    const spare = allSlots.find((id) => !usedSlots.has(id)) ?? def;
    usedSlots.add(spare);
    return spare;
  };
  const slotTL = fillSeat('top-left');
  const slotTR = fillSeat('top-right');
  const slotBL = fillSeat('bottom-left');
  const slotBR = fillSeat('bottom-right');

  return [
    // --- OUTER PERIMETER: 4 Corner Fortresses ---
    tile(`fort-${slotTL}`, `Benteng ${slotTL.toUpperCase()}`, 'outer', ownerIfActive(slotTL), slotTL, left, top, owL, ohT, [
      'outer-top-l',
      'outer-left-t',
      'mid-tl',
    ]),
    tile(`fort-${slotTR}`, `Benteng ${slotTR.toUpperCase()}`, 'outer', ownerIfActive(slotTR), slotTR, midR, top, owR, ohT, [
      'outer-top-r',
      'outer-right-t',
      'mid-tr',
    ]),
    tile(`fort-${slotBL}`, `Benteng ${slotBL.toUpperCase()}`, 'outer', ownerIfActive(slotBL), slotBL, left, midB, owL, ohB, [
      'outer-left-b',
      'outer-bot-l',
      'mid-bl',
    ]),
    tile(`fort-${slotBR}`, `Benteng ${slotBR.toUpperCase()}`, 'outer', ownerIfActive(slotBR), slotBR, midR, midB, owR, ohB, [
      'outer-right-b',
      'outer-bot-r',
      'mid-br',
    ]),

    // --- OUTER PERIMETER: 8 Lane Segments (2 per corner fortress) ---
    tile('outer-top-l', 'Jalur Utara Kiri', 'outer', ownerIfActive(slotTL), null, midL, top, midX - midL, ohT, [
      `fort-${slotTL}`,
      'outer-top-r',
      'mid-tl',
    ]),
    tile('outer-top-r', 'Jalur Utara Kanan', 'outer', ownerIfActive(slotTR), null, midX, top, midR - midX, ohT, [
      `fort-${slotTR}`,
      'outer-top-l',
      'mid-tr',
    ]),
    tile('outer-left-t', 'Jalur Barat Atas', 'outer', ownerIfActive(slotTL), null, left, midT, owL, midY - midT, [
      `fort-${slotTL}`,
      'outer-left-b',
      'mid-tl',
    ]),
    tile('outer-left-b', 'Jalur Barat Bawah', 'outer', ownerIfActive(slotBL), null, left, midY, owL, midB - midY, [
      `fort-${slotBL}`,
      'outer-left-t',
      'mid-bl',
    ]),
    tile('outer-right-t', 'Jalur Timur Atas', 'outer', ownerIfActive(slotTR), null, midR, midT, owR, midY - midT, [
      `fort-${slotTR}`,
      'outer-right-b',
      'mid-tr',
    ]),
    tile('outer-right-b', 'Jalur Timur Bawah', 'outer', ownerIfActive(slotBR), null, midR, midY, owR, midB - midY, [
      `fort-${slotBR}`,
      'outer-right-t',
      'mid-br',
    ]),
    tile('outer-bot-l', 'Jalur Selatan Kiri', 'outer', ownerIfActive(slotBL), null, midL, midB, midX - midL, ohB, [
      `fort-${slotBL}`,
      'outer-bot-r',
      'mid-bl',
    ]),
    tile('outer-bot-r', 'Jalur Selatan Kanan', 'outer', ownerIfActive(slotBR), null, midX, midB, midR - midX, ohB, [
      `fort-${slotBR}`,
      'outer-bot-l',
      'mid-br',
    ]),

    // --- MIDDLE RING: 4 Contested Ring Quadrants ---
    tile('mid-tl', 'Cincin Tengah Barat Laut', 'middle', null, null, midL, midT, midX - midL, midY - midT, [
      `fort-${slotTL}`,
      'outer-top-l',
      'outer-left-t',
      'mid-tr',
      'mid-bl',
      'center',
    ]),
    tile('mid-tr', 'Cincin Tengah Timur Laut', 'middle', null, null, midX, midT, midR - midX, midY - midT, [
      `fort-${slotTR}`,
      'outer-top-r',
      'outer-right-t',
      'mid-tl',
      'mid-br',
      'center',
    ]),
    tile('mid-bl', 'Cincin Tengah Barat Daya', 'middle', null, null, midL, midY, midX - midL, midB - midY, [
      `fort-${slotBL}`,
      'outer-left-b',
      'outer-bot-l',
      'mid-tl',
      'mid-br',
      'center',
    ]),
    tile('mid-br', 'Cincin Tengah Tenggara', 'middle', null, null, midX, midY, midR - midX, midB - midY, [
      `fort-${slotBR}`,
      'outer-right-b',
      'outer-bot-r',
      'mid-tr',
      'mid-bl',
      'center',
    ]),

    // --- CENTER SQUARE: Treasure Island (+1 troop/sec bonus) ---
    tile('center', 'Pulau Harta Tengah', 'center', null, null, ctrL, ctrT, ctrR - ctrL, ctrB - ctrT, [
      'mid-tl',
      'mid-tr',
      'mid-bl',
      'mid-br',
    ]),
  ];
}

export function getZoneById(zones: readonly ZoneTile[], id: string): ZoneTile | undefined {
  return zones.find((z) => z.id === id);
}

/**
 * Mengembalikan daftar zona sah yang boleh dituju oleh pemain:
 * zona yang dimiliki pemain ATAU zona yang berbatasan langsung (adjacent) dengan zona milik pemain.
 */
export function getValidTargetZones(zones: readonly ZoneTile[], playerId: PlayerId): ZoneTile[] {
  const ownedIds = new Set(zones.filter((z) => z.owner === playerId).map((z) => z.id));
  if (ownedIds.size === 0) {
    // Jika pemain sudah tidak punya zona (mis. benteng hancur), tetap boleh mengarahkan sisa pasukan ke zona mana pun
    return [...zones];
  }
  return zones.filter(
    (z) => ownedIds.has(z.id) || z.adjacency.some((adjId) => ownedIds.has(adjId)),
  );
}

/**
 * Aturan pemilihan target berdasarkan arah geser (drag vector) dari pad:
 * Dari semua zona target yang sah, pilih zona (diutamakan bukan benteng sendiri)
 * yang vektor arahnya dari posisi asal paling sejajar dengan arah geser (dot product tertinggi).
 */
export function selectTargetZoneByDirection(
  zones: readonly ZoneTile[],
  playerId: PlayerId,
  originX: number,
  originY: number,
  dirX: number,
  dirY: number,
): ZoneTile | null {
  const valid = getValidTargetZones(zones, playerId);
  if (valid.length === 0) return null;

  const nonHome = valid.filter((z) => z.fortressOf !== playerId);
  const candidates = nonHome.length > 0 ? nonHome : valid;

  const len = Math.hypot(dirX, dirY);
  if (len < 0.01) {
    return candidates[0];
  }
  const nx = dirX / len;
  const ny = dirY / len;

  let best: ZoneTile = candidates[0];
  let bestScore = -Infinity;

  for (const z of candidates) {
    const dx = z.cx - originX;
    const dy = z.cy - originY;
    const dist = Math.max(1, Math.hypot(dx, dy));
    const dot = (dx / dist) * nx + (dy / dist) * ny;
    // Bonus kecil untuk zona yang sedang diperebutkan (bukan milik sendiri) & lebih dekat
    const contestBonus = z.owner !== playerId ? 0.14 : 0;
    const distPenalty = (dist / 1600) * 0.12;
    const score = dot + contestBonus - distPenalty;
    if (score > bestScore) {
      bestScore = score;
      best = z;
    }
  }
  return best;
}

/**
 * BFS jalur terpendek antar zona dalam graf adjacency untuk pergerakan otomatis pasukan.
 */
export function findZonePath(
  zones: readonly ZoneTile[],
  fromZoneId: string,
  toZoneId: string,
): string[] {
  if (fromZoneId === toZoneId) return [toZoneId];
  const byId = new Map(zones.map((z) => [z.id, z]));
  const visited = new Set<string>([fromZoneId]);
  const parent = new Map<string, string>();
  const queue: string[] = [fromZoneId];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur === toZoneId) break;
    const tile = byId.get(cur);
    if (!tile) continue;
    for (const next of tile.adjacency) {
      if (!visited.has(next)) {
        visited.add(next);
        parent.set(next, cur);
        queue.push(next);
      }
    }
  }

  if (!parent.has(toZoneId)) return [toZoneId];
  const path: string[] = [];
  let step: string | undefined = toZoneId;
  while (step && step !== fromZoneId) {
    path.unshift(step);
    step = parent.get(step);
  }
  return path;
}

/** Menentukan zona mana yang menaungi koordinat (x, y) (prioritas: center -> middle -> outer). */
export function findZoneAtPoint(zones: readonly ZoneTile[], x: number, y: number): ZoneTile | null {
  const order: ZoneTile['ring'][] = ['center', 'middle', 'outer'];
  for (const ring of order) {
    for (const z of zones) {
      if (z.ring !== ring) continue;
      if (x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h) {
        return z;
      }
    }
  }
  // Fallback ke zona terdekat
  let nearest: ZoneTile | null = null;
  let bestD = Infinity;
  for (const z of zones) {
    const d = Math.hypot(x - z.cx, y - z.cy);
    if (d < bestD) {
      bestD = d;
      nearest = z;
    }
  }
  return nearest;
}

/**
 * Menghitung ulang kepemilikan setiap zona berdasarkan total kekuatan pasukan di dalamnya.
 * Aturan:
 * - Pemain dengan total kekuatan pasukan terbanyak di dalam zona menguasainya.
 * - Seri (tie) mempertahankan pemilik saat ini.
 * - Zona benteng tetap dikuasai pemiliknya selama tidak ada pasukan musuh yang unggul di dalamnya.
 * Mengembalikan daftar zona yang baru berpindah tangan.
 */
export function recalculateZoneControl(
  zones: ZoneTile[],
  units: readonly UnitEntity[],
): { zoneId: string; owner: PlayerId }[] {
  const captured: { zoneId: string; owner: PlayerId }[] = [];

  for (const zone of zones) {
    const totals = new Map<PlayerId, number>();
    for (const u of units) {
      if (u.strength <= 0) continue;
      if (u.currentZoneId !== zone.id) continue;
      totals.set(u.owner, (totals.get(u.owner) ?? 0) + u.strength);
    }

    if (totals.size === 0) continue;

    let topOwner: PlayerId | null = null;
    let topStrength = 0;
    let isTie = false;

    for (const [owner, str] of totals.entries()) {
      if (str > topStrength) {
        topStrength = str;
        topOwner = owner;
        isTie = false;
      } else if (str === topStrength) {
        isTie = true;
      }
    }

    // Seri mempertahankan pemilik saat ini
    if (isTie || !topOwner) continue;

    if (zone.owner !== topOwner) {
      zone.owner = topOwner;
      captured.push({ zoneId: zone.id, owner: topOwner });
    }
  }

  return captured;
}
