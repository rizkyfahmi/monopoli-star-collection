import { makeRng, publishStatus, steer, type BotDriver, type Vec } from '../../src/bot/bridge';
import type { Player, Tile, GameState } from './types';

/**
 * Bot Lantai Neraka: tetap berdiri di ubin aman, menjauh dari ubin yang berkedip
 * (WARNING) atau meledak, dan berpindah ke ubin aman terdekat yang jauh dari pemain lain.
 */
export const createBot = (seed: number, skill: number): BotDriver => {
  const rng = makeRng(seed);
  const target = new Map<string, number>();
  const think = new Map<string, number>();

  const tileAt = (s: GameState, p: Vec): Tile | undefined => {
    const col = Math.floor(p.x);
    const row = Math.floor(p.y);
    if (col < 0 || row < 0 || col >= s.gridSize || row >= s.gridSize) return undefined;
    return s.tiles[row * s.gridSize + col];
  };

  const centre = (t: Tile): Vec => ({ x: t.col + 0.5, y: t.row + 0.5 });

  const danger = (t: Tile): number => (t.state === 'SAFE' ? 0 : t.state === 'WARNING' ? 2 : 5);

  const score = (s: GameState, me: Player, t: Tile): number => {
    if (t.state !== 'SAFE') return -Infinity;
    const c = centre(t);
    let value = -Math.hypot(c.x - me.x, c.y - me.y) * 1.2;
    // Jauhi ubin yang bertetangga dengan ubin berbahaya (ledakan beruntun).
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        const n = s.tiles[(t.row + dr) * s.gridSize + (t.col + dc)];
        if (n && n.id !== t.id) value -= danger(n) * 0.45;
      }
    }
    for (const other of s.players) {
      if (other.id === me.id || !other.alive) continue;
      const d = Math.hypot(other.x - c.x, other.y - c.y);
      if (d < 1.4) value -= (1.4 - d) * 1.5;
    }
    return value + rng() * (1.2 - skill);
  };

  return (state, moves, dt) => {
    const s = state as GameState;
    publishStatus(s.phase, { alive: s.players.filter((p) => p.alive).length });
    for (const me of s.players) {
      if (!me.alive || s.phase !== 'PLAYING') {
        moves[me.id] = { x: 0, y: 0 };
        continue;
      }
      const cur = tileAt(s, me);
      const timer = (think.get(me.id) ?? 0) - dt;
      const endangered = !cur || cur.state !== 'SAFE';
      let goal = target.get(me.id);
      const goalTile = goal === undefined ? undefined : s.tiles[goal];
      if (timer <= 0 || endangered || !goalTile || goalTile.state !== 'SAFE') {
        let best: Tile | undefined;
        let bestScore = -Infinity;
        for (const t of s.tiles) {
          const v = score(s, me, t);
          if (v > bestScore) {
            bestScore = v;
            best = t;
          }
        }
        goal = best?.id;
        if (goal !== undefined) target.set(me.id, goal);
        think.set(me.id, (endangered ? 0.1 : 0.5 + rng() * 0.9) / (0.5 + skill));
      } else {
        think.set(me.id, timer);
      }
      const dest = goal === undefined ? undefined : s.tiles[goal];
      if (!dest) {
        moves[me.id] = { x: 0, y: 0 };
        continue;
      }
      moves[me.id] = steer(me, centre(dest), 1, 0.12);
    }
  };
};

