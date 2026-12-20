import { makeRng, publishStatus, type BotDriver } from '../../src/bot/bridge';
import { CONFIG } from './config';
import type { GameState } from './types';
import { LANES } from './types';

/**
 * Bot perekam klip. Mengisi vektor pemain seperti analog: x = pindah jalur (-1 kiri, 1 kanan),
 * y = gas (-1) / rem (+1). Bot melihat musuh di jalurnya, lalu pindah ke jalur yang paling lowong.
 */
export const createBot = (seed: number, skill: number): BotDriver => {
  const rng = makeRng(seed);
  const cooldown = new Map<string, number>();
  const holdUntil = new Map<string, number>();
  let clock = 0;

  /** Jarak (meter) ke musuh terdekat di depan pemain pada jalur tertentu; Infinity bila kosong. */
  const gapAhead = (s: GameState, lane: number, from: number): number => {
    let best = Infinity;
    for (const enemy of s.enemies) {
      if (enemy.lane !== lane || enemy.x < -9000) continue;
      const gap = enemy.x - from;
      if (gap > -0.9 && gap < best) best = gap;
    }
    return best;
  };

  return (state, moves, dt) => {
    const s = state as GameState;
    clock += dt;
    publishStatus(s.phase, { distance: Math.round(s.maxDistance) });
    const lookAhead = 5 + skill * 9;

    for (const me of s.players) {
      moves[me.id] = { x: 0, y: 0 };
      if (!me.alive || s.phase !== 'PLAYING') continue;

      const wait = (cooldown.get(me.id) ?? 0) - dt;
      cooldown.set(me.id, wait);

      const here = gapAhead(s, me.targetLane, me.distance);
      if (here < lookAhead && wait <= 0) {
        const options: Array<{ lane: number; gap: number }> = [];
        for (const lane of [me.targetLane - 1, me.targetLane + 1]) {
          if (lane < 0 || lane >= LANES) continue;
          options.push({ lane, gap: gapAhead(s, lane, me.distance) + (rng() - 0.5) * (1 - skill) * 10 });
        }
        options.sort((a, b) => b.gap - a.gap);
        const pick = options[0];
        if (pick && pick.gap > here) {
          moves[me.id] = { x: pick.lane > me.targetLane ? 1 : -1, y: 0 };
          cooldown.set(me.id, 0.32 + rng() * (1 - skill) * 0.5);
        }
      }

      // Gas sedikit saat jalur depan kosong, rem saat sempit; sesekali iseng agar tiap klip berbeda.
      if (moves[me.id].x === 0) {
        const until = holdUntil.get(me.id) ?? 0;
        if (clock > until) {
          holdUntil.set(me.id, clock + 0.6 + rng() * 1.4);
          const roll = rng();
          moves[me.id].y = here > lookAhead * 1.6 && roll < 0.35 * skill ? -1 : here < lookAhead * 0.5 && roll < 0.2 ? 1 : 0;
        } else {
          moves[me.id].y = 0;
        }
      }
    }
    void CONFIG;
  };
};
