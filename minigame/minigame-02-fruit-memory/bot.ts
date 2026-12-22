import { makeRng, publishStatus, steer, type BotDriver, type Vec } from '../../src/bot/bridge';
import { DROP, SHIPS } from './engine';
import type { FruitKind, GameState } from './types';

/**
 * Bot Buah di Lautan: mengingat buah yang terlihat saat intip, lalu mengantar box
 * ke zona drop. Bot yang kurang lihai lebih sering salah ingat.
 */
export const createBot = (seed: number, skill: number): BotDriver => {
  const rng = makeRng(seed);
  const memory = new Map<string, FruitKind>();
  const still = new Set<string>();

  return (state, moves) => {
    const s = state as GameState;
    publishStatus(s.phase, { round: s.round });
    for (const b of s.boxes) if (b.peek && rng() < 0.01 + skill * 0.1) memory.set(`${s.round}:${b.id}`, b.fruit);

    for (const me of s.players) {
      moves[me.id] = { x: 0, y: 0 };
      if (s.phase !== 'CHOOSE') continue;
      if (s.ships.some((ship) => ship.team === me.team && ship.out)) continue;
      if (s.boxes.some((b) => b.team === me.team && b.dropped)) continue;
      let goal: Vec;
      if (me.carrying !== null) {
        goal = { x: DROP.x, y: DROP.y };
      } else {
        const own = s.boxes.filter((b) => b.team === me.team);
        const box = own.find((b) => memory.get(`${s.round}:${b.id}`) === s.targetFruit) ?? own[s.round % 10];
        // Berdiri di lorong tengah tepat di samping box.
        goal = { x: box.homeX, y: Math.sign(box.homeY) * 0.5 };
      }
      const next = Math.abs(me.x - goal.x) > 0.15 ? { x: goal.x, y: 0 } : goal;
      const local = steer(me, next, 1, 0.1);
      const c = Math.cos(SHIPS[me.team].angle);
      const n = Math.sin(SHIPS[me.team].angle);
      const v = { x: local.x * c - local.y * n, y: local.x * n + local.y * c };
      // Diam satu frame = "lepas analog"; bila belum berhasil, gerak sedikit lalu lepas lagi.
      if (v.x === 0 && v.y === 0 && next.x === goal.x && next.y === goal.y) {
        if (still.has(me.id)) {
          still.delete(me.id);
          moves[me.id] = { x: 0.1, y: 0 };
        } else still.add(me.id);
      } else {
        // Di titik antara jangan "melepas": beri dorongan kecil.
        moves[me.id] = v.x === 0 && v.y === 0 ? { x: 0.1, y: 0.1 } : v;
      }
    }
  };
};

