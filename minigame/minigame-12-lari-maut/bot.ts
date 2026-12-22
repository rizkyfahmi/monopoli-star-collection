import { makeRng, publishStatus, type BotDriver } from '../../src/bot/bridge';
import { PLAYER_RADIUS, TRACK_BOTTOM, TRACK_TOP } from './config';
import type { GameState, Player } from './types';

/**
 * Bot Lari Maut: terus berlari ke kanan menjauhi monster, dan mengganti jalur (sumbu y) ke
 * celah yang paling dekat dan bebas dari penghalang serta jebakan duri di depan.
 * Skill rendah = pandangan ke depan lebih pendek dan sering terlambat menghindar.
 */
export const createBot = (seed: number, skill: number): BotDriver => {
  const rng = makeRng(seed);
  const lane = new Map<string, number>();
  const rethink = new Map<string, number>();
  let clock = 0;

  const blocked = (s: GameState, p: Player, y: number, ahead: number): number => {
    // Mengembalikan jarak ke rintangan pertama di jalur y (Infinity bila bebas).
    const pad = PLAYER_RADIUS + 1.5;
    let nearest = Infinity;
    const check = (cx: number, cy: number, w: number, h: number): void => {
      if (Math.abs(y - cy) > h / 2 + pad) return;
      const left = cx - w / 2 - pad;
      const right = cx + w / 2 + pad;
      if (right < p.x - 4 || left > p.x + ahead) return;
      nearest = Math.min(nearest, Math.max(0, left - p.x));
    };
    for (const o of s.obstacles) check(o.x, o.y, o.w, o.h);
    for (const h of s.hazards) check(h.x, h.y, h.w, h.h);
    return nearest;
  };

  return (state, moves, dt) => {
    const s = state as GameState;
    clock += dt;
    publishStatus(s.phase, { alive: s.players.filter((p) => p.alive).length });
    for (const me of s.players) {
      moves[me.id] = { x: 0, y: 0 };
      if (!me.alive || s.phase !== 'PLAYING') continue;

      const ahead = 110 + skill * 130;
      if (clock >= (rethink.get(me.id) ?? 0) || blocked(s, me, lane.get(me.id) ?? me.y, ahead) < 70) {
        rethink.set(me.id, clock + 0.12 + rng() * 0.25 * (1.3 - skill));
        let best = me.y;
        let bestScore = -Infinity;
        for (let y = TRACK_TOP + PLAYER_RADIUS; y <= TRACK_BOTTOM - PLAYER_RADIUS; y += 6) {
          const free = Math.min(blocked(s, me, y, ahead), ahead);
          // Jalur bebas > jalur dengan rintangan jauh; dekat posisi sekarang lebih disukai.
          const v = free * 1.0 - Math.abs(y - me.y) * 0.55 + rng() * (1.1 - skill) * 40;
          if (v > bestScore) {
            bestScore = v;
            best = y;
          }
        }
        lane.set(me.id, best);
      }
      const goal = lane.get(me.id) ?? me.y;
      const dy = goal - me.y;
      // Bila rintangan tepat di depan, utamakan menyamping dulu.
      const front = blocked(s, me, me.y, 60);
      const vx = front < 45 ? 0.25 : 1;
      moves[me.id] = { x: vx, y: Math.max(-1, Math.min(1, dy / 14)) };
    }
  };
};



