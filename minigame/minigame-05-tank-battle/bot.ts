import { makeRng, publishStatus, type BotDriver } from '../../src/bot/bridge';
import { COLS, ROWS, cellAtPoint, cellIndex } from './map';
import { CELL_FLOOR, CELL_WALL, type GameState, type Tank } from './types';

/**
 * Bot Tank Battle. Tank hanya punya satu tombol: tahan = maju, lepas = berputar, ketuk = tembak.
 * Karena itu bot tidak "membidik" langsung: ia menunggu laras berputar sampai searah lawan
 * (dan jalur tembak tidak terhalang dinding), lalu mengetuk. Ia menahan tombol untuk maju
 * hanya bila arah laras aman (bukan jurang) dan menuju tujuan.
 *
 * Keluaran per tank memakai Vec sebagai kanal: x = 1 berarti tombol ditahan, y = 1 berarti ketukan baru.
 */
export const createBot = (seed: number, skill: number): BotDriver => {
  const rng = makeRng(seed);
  const targetOf = new Map<string, string>();
  const nextTarget = new Map<string, number>();
  const nextShot = new Map<string, number>();
  const driveFor = new Map<string, number>();
  let clock = 0;

  const wrap = (a: number): number => {
    let v = a;
    while (v > Math.PI) v -= Math.PI * 2;
    while (v < -Math.PI) v += Math.PI * 2;
    return v;
  };

  const clearShot = (s: GameState, a: Tank, b: Tank): boolean => {
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.ceil(d / 0.25);
    for (let i = 1; i < n; i += 1) {
      const t = i / n;
      if (cellAtPoint(s.map, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t) === CELL_WALL) return false;
    }
    return true;
  };

  const safeAhead = (s: GameState, me: Tank, dist: number): boolean => {
    const x = me.x + Math.cos(me.heading) * dist;
    const y = me.y + Math.sin(me.heading) * dist;
    if (cellAtPoint(s.map, x, y) !== CELL_FLOOR) return false;
    const col = Math.floor(x);
    const row = Math.floor(y);
    return (s.map.warning[cellIndex(col, row)] ?? 0) < 0.15;
  };

  return (state, moves, dt) => {
    const s = state as GameState;
    clock += dt;
    publishStatus(s.phase, { alive: s.tanks.filter((t) => t.alive).length });
    for (const me of s.tanks) {
      moves[me.id] = { x: 0, y: 0 };
      if (!me.alive || s.phase !== 'PLAYING') continue;

      let target = s.tanks.find((t) => t.id === targetOf.get(me.id) && t.alive);
      if (!target || clock > (nextTarget.get(me.id) ?? 0)) {
        let bestD = Infinity;
        for (const o of s.tanks) {
          if (o.id === me.id || !o.alive) continue;
          const d = Math.hypot(o.x - me.x, o.y - me.y) + rng() * 4;
          if (d < bestD) {
            bestD = d;
            target = o;
          }
        }
        if (target) targetOf.set(me.id, target.id);
        nextTarget.set(me.id, clock + 2 + rng() * 3);
      }
      if (!target) continue;

      const toTarget = Math.atan2(target.y - me.y, target.x - me.x);
      const dist = Math.hypot(target.x - me.x, target.y - me.y);
      const diff = Math.abs(wrap(toTarget - me.heading));
      const tol = 0.03 + (1 - skill) * 0.12;

      if (!nextShot.has(me.id)) nextShot.set(me.id, clock + 0.5 + rng() * 1.6);
      // Tembak: laras searah lawan, jalur terbuka, masih ada peluru. Waktunya diacak supaya dua
      // tank tidak menembak bersamaan (peluru lawan yang bertemu saling membatalkan).
      if (me.ammo > 0 && diff < tol && dist < 13 && clock >= (nextShot.get(me.id) ?? 0) && clearShot(s, me, target)) {
        if (rng() > 0.4 + skill * 0.45) {
          nextShot.set(me.id, clock + 0.12 + rng() * 0.3);
          continue;
        }
        moves[me.id] = { x: 1, y: 1 };
        nextShot.set(me.id, clock + 0.5 + rng() * (1.6 - skill));
        driveFor.set(me.id, 0);
        continue;
      }

      // Maju: dalam sudden death menuju tengah; selain itu mendekat bila lawan jauh.
      const centreAngle = Math.atan2(ROWS / 2 - me.y, COLS / 2 - me.x);
      const edgy = s.suddenDeath || s.map.warning[cellIndex(Math.floor(me.x), Math.floor(me.y))] > 0;
      let want: number | null = null;
      if (edgy) want = centreAngle;
      else if (dist > 3.4) want = toTarget;
      const driving = (driveFor.get(me.id) ?? 0) > 0;
      if (want !== null && (diff > tol || driving || edgy || dist > 4.5)) {
        const wDiff = Math.abs(wrap(want - me.heading));
        if (wDiff < 0.3 && safeAhead(s, me, 0.9)) {
          moves[me.id] = { x: 1, y: 0 };
          driveFor.set(me.id, Math.max(0, (driveFor.get(me.id) ?? 0) - dt) || 0.4);
          if (wDiff < 0.3 && !safeAhead(s, me, 1.4)) driveFor.set(me.id, 0);
        } else {
          driveFor.set(me.id, 0);
        }
      }
    }
  };
};

