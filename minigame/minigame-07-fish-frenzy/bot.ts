import { makeRng, publishStatus, steer, type BotDriver, type Vec } from '../../src/bot/bridge';
import type { Fish, GameState } from './types';

/**
 * Bot Fish Frenzy: mengejar ikan bebas terdekat (membidik sedikit ke depan karena ikan kabur),
 * membawanya ke kandang sendiri, dan bila ikan bebas habis atau jauh, mencuri ikan dari
 * kandang lawan. Bot kurang lihai lebih sering salah memilih ikan dan telat membidik.
 */
export const createBot = (seed: number, skill: number): BotDriver => {
  const rng = makeRng(seed);
  const goal = new Map<string, number>();
  const think = new Map<string, number>();

  return (state, moves, dt) => {
    const s = state as GameState;
    publishStatus(s.phase, { time: Math.round(s.timeLeft) });
    for (const me of s.players) {
      if (s.phase !== 'PLAYING') {
        moves[me.id] = { x: 0, y: 0 };
        continue;
      }
      const zone = s.zones.find((z) => z.playerId === me.id);
      if (me.carrying !== null && zone) {
        moves[me.id] = steer(me, { x: zone.x, y: zone.y }, 1, 4);
        goal.delete(me.id);
        continue;
      }
      const left = (think.get(me.id) ?? 0) - dt;
      let target: Fish | undefined = s.fish.find((f) => f.id === goal.get(me.id) && f.status !== 'carried');
      if (!target || left <= 0) {
        let best: Fish | undefined;
        let bestScore = Infinity;
        for (const f of s.fish) {
          if (f.status === 'carried') continue;
          if (f.status === 'deposited' && (f.owner === me.id || f.lock > 0)) continue;
          const d = Math.hypot(f.x - me.x, f.y - me.y);
          // Mencuri butuh masuk kandang lawan: dibuat sedikit kurang menarik.
          const v = d + (f.status === 'deposited' ? 90 : 0) + rng() * (150 - skill * 110);
          if (v < bestScore) {
            bestScore = v;
            best = f;
          }
        }
        target = best;
        if (best) goal.set(me.id, best.id);
        think.set(me.id, 0.35 + rng() * 0.5);
      } else {
        think.set(me.id, left);
      }
      if (!target) {
        moves[me.id] = zone ? steer(me, { x: zone.x * 0.6, y: zone.y * 0.6 }, 0.6, 12) : { x: 0, y: 0 };
        continue;
      }
      const lead = 0.18 * skill;
      const aim: Vec = { x: target.x + target.vx * lead, y: target.y + target.vy * lead };
      moves[me.id] = steer(me, aim, 0.7 + 0.3 * skill, 3);
    }
  };
};

