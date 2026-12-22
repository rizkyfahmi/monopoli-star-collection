import { makeRng, publishStatus, steer, type BotDriver, type Vec } from '../../src/bot/bridge';
import type { GameState, Tile } from './types';

/**
 * Bot Jembatan Runtuh: tidak pernah berdiam lama di satu petak (tiap detik diam = retak),
 * selalu pindah ke petak utuh terdekat yang paling sedikit retaknya dan jauh dari lubang
 * serta dari pemain lain.
 */
export const createBot = (seed: number, skill: number): BotDriver => {
  const rng = makeRng(seed);
  const goal = new Map<string, Tile>();
  const timer = new Map<string, number>();

  const centre = (t: Tile): Vec => ({ x: t.col + 0.5, y: t.row + 0.5 });

  return (state, moves, dt) => {
    const s = state as GameState;
    publishStatus(s.phase === 'PLAYING' && s.tied ? 'TIE' : s.phase, {
      alive: s.players.filter((p) => p.alive).length,
    });
    const at = new Map<string, Tile>();
    for (const t of s.tiles) at.set(`${t.col},${t.row}`, t);

    for (const me of s.players) {
      if (!me.alive || s.phase !== 'PLAYING') {
        moves[me.id] = { x: 0, y: 0 };
        continue;
      }
      const left = (timer.get(me.id) ?? 0) - dt;
      const cur = goal.get(me.id);
      const bad = !cur || cur.state !== 'solid';
      if (left <= 0 || bad || Math.hypot(centre(cur).x - me.x, centre(cur).y - me.y) < 0.18) {
        let best: Tile | undefined;
        let bestScore = -Infinity;
        for (const t of s.tiles) {
          if (t.state !== 'solid') continue;
          const c = centre(t);
          const d = Math.hypot(c.x - me.x, c.y - me.y);
          if (d < 0.5 || d > 3.2) continue;
          let v = -d * 0.7 - t.crack * 1.6;
          for (let dr = -1; dr <= 1; dr += 1) {
            for (let dc = -1; dc <= 1; dc += 1) {
              const n = at.get(`${t.col + dc},${t.row + dr}`);
              if (!n || n.state === 'hole') v -= 0.55;
              else if (n.state === 'crumbling') v -= 0.9;
            }
          }
          for (const o of s.players) {
            if (o.id === me.id || !o.alive) continue;
            const od = Math.hypot(o.x - c.x, o.y - c.y);
            if (od < 1.5) v -= (1.5 - od) * 1.2;
          }
          v += rng() * (1.6 - skill * 1.2);
          if (v > bestScore) {
            bestScore = v;
            best = t;
          }
        }
        if (best) goal.set(me.id, best);
        timer.set(me.id, (0.45 + rng() * 0.5) / (0.4 + skill));
      } else {
        timer.set(me.id, left);
      }
      const g = goal.get(me.id);
      moves[me.id] = g ? steer(me, centre(g), 1, 0.08) : { x: 0, y: 0 };
    }
  };
};

