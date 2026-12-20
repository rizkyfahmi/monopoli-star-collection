import { makeRng, publishStatus, steer, type BotDriver, type Vec } from '../../src/bot/bridge';
import type { GameState, GridTile } from './types';

/**
 * Bot Buah di Awan: menjelajah saat menghafal, lalu setelah TV mengumumkan buah aman
 * berlari ke petak yang bergambar buah itu. Bot yang kurang lihai kadang salah ingat
 * dan menuju petak yang keliru (lalu jatuh), jadi ronde tampil wajar.
 */
export const createBot = (seed: number, skill: number): BotDriver => {
  const rng = makeRng(seed);
  const goal = new Map<string, Vec>();
  const wait = new Map<string, number>();
  const pick = new Map<string, { round: number; tile: number }>();

  const centre = (t: GridTile): Vec => ({ x: t.col + 0.5, y: t.row + 0.5 });

  return (state, moves, dt) => {
    const s = state as GameState;
    publishStatus(s.phase, { round: s.round, alive: s.players.filter((p) => p.alive).length });
    const choosing = s.phase === 'ANNOUNCE' || s.phase === 'CHOOSE' || s.phase === 'REVEAL';

    for (const me of s.players) {
      if (!me.alive || s.phase === 'COUNTDOWN' || s.phase === 'FINISHED') {
        moves[me.id] = { x: 0, y: 0 };
        continue;
      }
      if (choosing) {
        const prev = pick.get(me.id);
        if (!prev || prev.round !== s.round) {
          const targets = s.tiles.filter((t) => t.isTarget);
          const others = s.tiles.filter((t) => !t.isTarget);
          const mistake = rng() > 0.55 + skill * 0.45 && others.length > 0;
          const pool = mistake ? others : targets;
          let best = pool[0];
          let bestD = Infinity;
          for (const t of pool) {
            const c = centre(t);
            const d = Math.hypot(c.x - me.x, c.y - me.y) + rng() * 1.2;
            if (d < bestD) {
              bestD = d;
              best = t;
            }
          }
          pick.set(me.id, { round: s.round, tile: best ? best.id : -1 });
        }
        const chosen = s.tiles[pick.get(me.id)?.tile ?? -1];
        if (!chosen) {
          moves[me.id] = { x: 0, y: 0 };
          continue;
        }
        // Sebar sedikit di dalam petak agar pemain tidak bertumpuk.
        const idx = s.players.indexOf(me);
        const c = centre(chosen);
        const spot = { x: c.x + ((idx % 2) - 0.5) * 0.3, y: c.y + (Math.floor(idx / 2) - 0.5) * 0.3 };
        moves[me.id] = steer(me, spot, 1, 0.05);
        continue;
      }
      // Menghafal / intro: berkeliling santai.
      const left = (wait.get(me.id) ?? 0) - dt;
      let g = goal.get(me.id);
      if (!g || left <= 0 || Math.hypot(g.x - me.x, g.y - me.y) < 0.15) {
        g = { x: 0.8 + rng() * (s.gridSize - 1.6), y: 0.8 + rng() * (s.gridSize - 1.6) };
        goal.set(me.id, g);
        wait.set(me.id, 0.8 + rng() * 1.6);
      } else {
        wait.set(me.id, left);
      }
      const v = steer(me, g, 0.55 + 0.3 * skill, 0.1);
      moves[me.id] = v;
    }
  };
};
