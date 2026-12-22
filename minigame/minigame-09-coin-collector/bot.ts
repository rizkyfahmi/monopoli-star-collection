import { makeRng, publishStatus, steer, type BotDriver, type Vec } from '../../src/bot/bridge';
import { ARENA_H, ARENA_W, BOMB_RADIUS, GOLD_VALUE, COIN_VALUE } from './config';
import type { GameState, Item, Player } from './types';

/**
 * Bot Coin Collector: memburu koin/emas yang paling menguntungkan (nilai per jarak, dikurangi
 * bila pemain lain lebih dekat) sambil membelok menjauhi bom. Layar StartOverlay hanya hitung
 * mundur; selama itu karakter dikunci engine, jadi bot cukup menunggu fase PLAYING.
 * Skill rendah = pilihan sasaran lebih acak dan jarak aman dari bom lebih tipis.
 */
export const createBot = (seed: number, skill: number): BotDriver => {
  const rng = makeRng(seed);
  const goal = new Map<string, number>();
  const rethink = new Map<string, number>();
  const wander = new Map<string, Vec>();
  let clock = 0;

  const pick = (s: GameState, me: Player): Item | undefined => {
    let best: Item | undefined;
    let bestScore = -Infinity;
    for (const it of s.items) {
      if (it.kind === 'bomb') continue;
      const d = Math.hypot(it.x - me.x, it.y - me.y);
      let v = (it.kind === 'gold' ? GOLD_VALUE : COIN_VALUE) / (d + 0.4);
      // Habis umur sebelum tiba = sia-sia.
      if (it.life < d / 1.9) v *= 0.1;
      for (const o of s.players) {
        if (o.id === me.id) continue;
        if (Math.hypot(it.x - o.x, it.y - o.y) < d - 0.2) v *= 0.55;
      }
      // Dekat bom = berisiko.
      for (const b of s.items) {
        if (b.kind === 'bomb' && Math.hypot(b.x - it.x, b.y - it.y) < 0.8) v *= 0.3;
      }
      v += rng() * (1.1 - skill) * 0.5;
      if (v > bestScore) {
        bestScore = v;
        best = it;
      }
    }
    return best;
  };

  return (state, moves, dt) => {
    const s = state as GameState;
    clock += dt;
    publishStatus(s.phase, { t: Math.round(s.timeLeft) });
    for (const me of s.players) {
      moves[me.id] = { x: 0, y: 0 };
      if (s.phase !== 'PLAYING' || s.result) continue;

      let item = s.items.find((i) => i.id === goal.get(me.id) && i.kind !== 'bomb');
      if (!item || clock >= (rethink.get(me.id) ?? 0)) {
        item = pick(s, me);
        if (item) goal.set(me.id, item.id);
        rethink.set(me.id, clock + 0.25 + rng() * 0.5);
        wander.set(me.id, { x: 0.5 + rng() * (ARENA_W - 1), y: 0.5 + rng() * (ARENA_H - 1) });
      }
      const dest: Vec = item ? { x: item.x, y: item.y } : (wander.get(me.id) ?? { x: ARENA_W / 2, y: ARENA_H / 2 });
      const dir = steer(me, dest, 1, 0.03);

      // Tolak dari bom yang terlalu dekat.
      const safe = 0.55 + BOMB_RADIUS + skill * 0.35;
      let rx = 0;
      let ry = 0;
      for (const b of s.items) {
        if (b.kind !== 'bomb') continue;
        const dx = me.x - b.x;
        const dy = me.y - b.y;
        const d = Math.hypot(dx, dy);
        if (d < safe && d > 0.001) {
          const push = (safe - d) / safe;
          // Komponen menyamping agar tidak macet tepat di belakang bom.
          rx += (dx / d) * push * 2.6 + (-dy / d) * push * 1.1;
          ry += (dy / d) * push * 2.6 + (dx / d) * push * 1.1;
        }
      }
      let x = dir.x + rx;
      let y = dir.y + ry;
      const len = Math.hypot(x, y);
      if (len > 1) {
        x /= len;
        y /= len;
      }
      moves[me.id] = { x, y };
    }
  };
};

