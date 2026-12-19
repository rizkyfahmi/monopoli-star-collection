import { makeRng, publishStatus, type BotDriver } from '../../src/bot/bridge';
import type { Ball, GameState, HippoPlayer } from './types';

/** Jarak mulut hippo ke pusat kolam saat leher terjulur penuh (4,22 − 2,48 − 0,26). */
const APEX_DIST = 1.48;
const CATCH_RADIUS = 0.78;
/** Selang antara memicu terkaman dan mulut mencapai puncak (detik). */
const LEAD = 0.1;

/**
 * Bot Hungry Hippos: game ini hanya punya satu ketukan per hippo. Bot "mengetuk" dengan
 * mengisi moves[id].x = 1 (Game.tsx lalu memanggil engine.triggerChomp). Ia menunggu bola
 * (normal/emas) diperkirakan melewati titik gigitan, dan menghindari bom. Layar INTRO
 * ditangani Game.tsx (langsung memulai pertandingan saat mode bot aktif).
 * Skill rendah = waktu ketuk kurang tepat dan kadang menyambar asal.
 */
export const createBot = (seed: number, skill: number): BotDriver => {
  const rng = makeRng(seed);
  const cooldown = new Map<string, number>();
  let clock = 0;

  const worth = (b: Ball): number => (b.kind === 'golden' ? 3 : b.kind === 'normal' ? 1 : -4);

  return (state, moves, dt) => {
    const s = state as GameState;
    clock += dt;
    publishStatus(s.phase, { t: Math.round(s.timeLeft) });
    for (const h of s.hippos as HippoPlayer[]) {
      moves[h.id] = { x: 0, y: 0 };
      if (s.phase !== 'PLAYING') continue;
      if (h.lungeStage !== 'IDLE' || h.frozenTimer > 0 || h.exhaustedTimer > 0) continue;
      if (h.stamina < 30 + (1 - skill) * 25) continue;
      if (clock < (cooldown.get(h.id) ?? 0)) continue;

      const ax = h.seatDirX * APEX_DIST;
      const ay = h.seatDirY * APEX_DIST;
      let gain = 0;
      for (const b of s.balls) {
        const px = b.x + b.vx * LEAD;
        const py = b.y + b.vy * LEAD;
        const reach = CATCH_RADIUS + b.radius * 0.5 - (1 - skill) * 0.35;
        if (Math.hypot(px - ax, py - ay) < reach) gain += worth(b);
      }
      const hungry = gain > 0 || (skill < 0.6 && rng() < 0.01);
      if (hungry) {
        moves[h.id] = { x: 1, y: 0 };
        cooldown.set(h.id, clock + 0.25 + rng() * (1.2 - skill) * 0.6);
      }
    }
  };
};
