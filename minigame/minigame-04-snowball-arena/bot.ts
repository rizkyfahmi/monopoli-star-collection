import { makeRng, publishStatus, type BotDriver, type Vec } from '../../src/bot/bridge';
import { WORLD_SIZE, arenaRadiusAt } from './engine';
import type { GameState } from './types';

/**
 * Bot Snowball Arena: menggulirkan bola salju sambil bergerak ke arah lawan, lalu melepas
 * analog (diam satu frame) saat bola cukup besar dan lawan sudah searah, persis cara
 * pemain manusia melempar. Menjauhi tepi pulau, dan menjauh dari lawan yang terlalu dekat.
 */
export const createBot = (seed: number, skill: number): BotDriver => {
  const rng = makeRng(seed);
  const targetOf = new Map<string, string>();
  const retarget = new Map<string, number>();
  const want = new Map<string, number>();
  const rest = new Map<string, number>();
  const wobble = new Map<string, number>();
  const centre = WORLD_SIZE / 2;

  const edgeRoom = (p: Vec): number => {
    const a = Math.atan2(p.y - centre, p.x - centre);
    return arenaRadiusAt(a) - Math.hypot(p.x - centre, p.y - centre);
  };

  return (state, moves, dt) => {
    const s = state as GameState;
    publishStatus(s.phase, { alive: s.players.filter((p) => p.alive).length });
    for (const me of s.players) {
      const idle = !me.alive || s.phase !== 'PLAYING' || me.stunTimer > 0 || me.falling || me.flying;
      if (idle) {
        moves[me.id] = { x: 0, y: 0 };
        continue;
      }
      const cool = (rest.get(me.id) ?? 0) - dt;
      if (cool > 0) {
        rest.set(me.id, cool);
        moves[me.id] = { x: 0, y: 0 };
        continue;
      }
      // Pilih lawan: yang terdekat, dengan sedikit acakan; ganti sesekali.
      const tleft = (retarget.get(me.id) ?? 0) - dt;
      let target = s.players.find((p) => p.id === targetOf.get(me.id) && p.alive);
      if (!target || tleft <= 0) {
        let bestD = Infinity;
        for (const o of s.players) {
          if (o.id === me.id || !o.alive) continue;
          const d = Math.hypot(o.x - me.x, o.y - me.y) + rng() * 2.5;
          if (d < bestD) {
            bestD = d;
            target = o;
          }
        }
        if (target) targetOf.set(me.id, target.id);
        retarget.set(me.id, 2 + rng() * 2.5);
        want.set(me.id, 0.3 + rng() * 0.5 + skill * 0.15);
        wobble.set(me.id, (rng() < 0.5 ? -1 : 1) * (0.05 + rng() * (1.1 - skill) * 0.4));
      } else {
        retarget.set(me.id, tleft);
      }
      if (!target) {
        moves[me.id] = { x: 0, y: 0 };
        continue;
      }
      const dx = target.x - me.x;
      const dy = target.y - me.y;
      const dist = Math.hypot(dx, dy);
      let ang = Math.atan2(dy, dx) + (wobble.get(me.id) ?? 0);
      // Dekat tepi: arahkan ke tengah, bukan ke lawan.
      const room = edgeRoom(me);
      if (room < 1.3) {
        const back = Math.atan2(centre - me.y, centre - me.x);
        ang = back + (rng() - 0.5) * 0.4;
        rest.set(me.id, 0);
      } else {
        // Menggulung sambil menjaga jarak: mendekat bila jauh, menjauh bila terlalu dekat,
        // selain itu memutari lawan.
        const base = Math.atan2(dy, dx);
        const side = (wobble.get(me.id) ?? 0) >= 0 ? 1 : -1;
        if (dist > 5) ang = base + (wobble.get(me.id) ?? 0);
        else if (dist < 2.8) ang = base + Math.PI - side * 0.5;
        else ang = base + side * (Math.PI / 2 + 0.25);
      }
      const ready = me.snowballSize >= (want.get(me.id) ?? 0.5);
      const facing = Math.atan2(me.lastAim.y, me.lastAim.x);
      let diff = Math.abs(facing - Math.atan2(dy, dx));
      if (diff > Math.PI) diff = Math.PI * 2 - diff;
      if (ready && room >= 1.0 && diff < 0.28 + (1 - skill) * 0.25 && dist < 7 && dist > 1.4) {
        moves[me.id] = { x: 0, y: 0 }; // lepas = lempar
        rest.set(me.id, 0.35);
        continue;
      }
      moves[me.id] = { x: Math.cos(ang), y: Math.sin(ang) };
    }
  };
};


