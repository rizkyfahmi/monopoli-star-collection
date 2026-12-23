import { PIRATE_LANE_CONFIG } from './config';
import type { PirateLaneConfig } from './config';
import type { PlayerId, UnitEntity, ZoneTile } from './types';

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

  return [
    // --- OUTER PERIMETER: 4 Corner Fortresses ---
    tile('fort-p1', 'Benteng P1', 'outer', ownerIfActive('p1'), 'p1', left, top, owL, ohT, [
      'outer-top-l',
      'outer-left-t',
      'mid-tl',
    ]),
    tile('fort-p2', 'Benteng P2', 'outer', ownerIfActive('p2'), 'p2', midR, top, owR, ohT, [
      'outer-top-r',
      'outer-right-t',
      'mid-tr',
    ]),
    tile('fort-p3', 'Benteng P3', 'outer', ownerIfActive('p3'), 'p3', left, midB, owL, ohB, [
      'outer-left-b',
      'outer-bot-l',
      'mid-bl',
    ]),
    tile('fort-p4', 'Benteng P4', 'outer', ownerIfActive('p4'), 'p4', midR, midB, owR, ohB, [
      'outer-right-b',
      'outer-bot-r',
      'mid-br',
    ]),

    // --- OUTER PERIMETER: 8 Lane Segments (2 per corner fortress) ---
    tile('outer-top-l', 'Jalur Utara Kiri', 'outer', ownerIfActive('p1'), null, midL, top, midX - midL, ohT, [
      'fort-p1',
      'outer-top-r',
      'mid-tl',
    ]),
    tile('outer-top-r', 'Jalur Utara Kanan', 'outer', ownerIfActive('p2'), null, midX, top, midR - midX, ohT, [
      'fort-p2',
      'outer-top-l',
      'mid-tr',
    ]),
    tile('outer-left-t', 'Jalur Barat Atas', 'outer', ownerIfActive('p1'), null, left, midT, owL, midY - midT, [
      'fort-p1',
      'outer-left-b',
      'mid-tl',
    ]),
    tile('outer-left-b', 'Jalur Barat Bawah', 'outer', ownerIfActive('p3'), null, left, midY, owL, midB - midY, [
      'fort-p3',
      'outer-left-t',
      'mid-bl',
    ]),
    tile('outer-right-t', 'Jalur Timur Atas', 'outer', ownerIfActive('p2'), null, midR, midT, owR, midY - midT, [
      'fort-p2',
      'outer-right-b',
      'mid-tr',
    ]),
    tile('outer-right-b', 'Jalur Timur Bawah', 'outer', ownerIfActive('p4'), null, midR, midY, owR, midB - midY, [
      'fort-p4',
      'outer-right-t',
      'mid-br',
    ]),
    tile('outer-bot-l', 'Jalur Selatan Kiri', 'outer', ownerIfActive('p3'), null, midL, midB, midX - midL, ohB, [
      'fort-p3',
      'outer-bot-r',
      'mid-bl',
    ]),
    tile('outer-bot-r', 'Jalur Selatan Kanan', 'outer', ownerIfActive('p4'), null, midX, midB, midR - midX, ohB, [
      'fort-p4',
      'outer-bot-l',
      'mid-br',
    ]),

    // --- MIDDLE RING: 4 Contested Ring Quadrants ---
    tile('mid-tl', 'Cincin Tengah Barat Laut', 'middle', null, null, midL, midT, midX - midL, midY - midT, [
      'fort-p1',
      'outer-top-l',
      'outer-left-t',
      'mid-tr',
      'mid-bl',
      'center',
    ]),
    tile('mid-tr', 'Cincin Tengah Timur Laut', 'middle', null, null, midX, midT, midR - midX, midY - midT, [
      'fort-p2',
      'outer-top-r',
      'outer-right-t',
      'mid-tl',
      'mid-br',
      'center',
    ]),
    tile('mid-bl', 'Cincin Tengah Barat Daya', 'middle', null, null, midL, midY, midX - midL, midB - midY, [
      'fort-p3',
      'outer-left-b',
      'outer-bot-l',
      'mid-tl',
      'mid-br',
      'center',
    ]),
    tile('mid-br', 'Cincin Tengah Tenggara', 'middle', null, null, midX, midY, midR - midX, midB - midY, [
      'fort-p4',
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
