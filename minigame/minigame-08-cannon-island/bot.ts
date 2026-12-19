import { makeRng, publishStatus, type BotDriver, type Vec } from '../../src/bot/bridge';
import { BULLET_SPEED } from './config';
import type { Cannon, GameState, Monster } from './types';

/**
 * Bot Cannon Island: satu analog membidik sekaligus menembak otomatis, jadi bot cukup
 * mengarahkan analog ke monster terdekat (dengan sedikit bidikan mendahului gerak monster).
 * Skill rendah = bidikan meleset dan sering berganti sasaran.
 */
export const createBot = (seed: number, skill: number): BotDriver => {
  const rng = makeRng(seed);
  const targetOf = new Map<string, number>();
  const retarget = new Map<string, number>();
  const jitter = new Map<string, number>();
  let clock = 0;

  const nearest = (s: GameState, me: Cannon): Monster | undefined => {
    let best: Monster | undefined;
    let bestD = Infinity;
    for (const m of s.monsters) {
      const d = Math.hypot(m.x - me.x, m.y - me.y) - m.radius + (1 - skill) * rng() * 60;
      if (d < bestD) {
        bestD = d;
        best = m;
      }
    }
    return best;
  };

  return (state, moves, dt) => {
    const s = state as GameState;
    clock += dt;
    publishStatus(s.phase, { alive: s.cannons.filter((c) => !c.eliminated).length });
    for (const me of s.cannons) {
      const out: Vec = { x: 0, y: 0 };
      moves[me.id] = out;
      if (me.eliminated || s.phase !== 'PLAYING') continue;

      let target = s.monsters.find((m) => m.id === targetOf.get(me.id));
      if (!target || clock >= (retarget.get(me.id) ?? 0)) {
        target = nearest(s, me);
        if (target) targetOf.set(me.id, target.id);
        retarget.set(me.id, clock + 0.35 + rng() * 0.9);
        jitter.set(me.id, (rng() - 0.5) * (1 - skill) * 0.5);
      }
      if (!target) continue;

      // Bidik mendahului: waktu tempuh peluru ≈ jarak / kecepatan peluru.
      const dist = Math.hypot(target.x - me.x, target.y - me.y);
      const lead = (dist / BULLET_SPEED) * (0.4 + skill * 0.6);
      const tx = target.x + target.vx * lead;
      const ty = target.y + target.vy * lead;
      const angle = Math.atan2(ty - me.y, tx - me.x) + (jitter.get(me.id) ?? 0);
      out.x = Math.cos(angle);
      out.y = Math.sin(angle);
    }
  };
};
