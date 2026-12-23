import { makeRng, publishStatus, type BotDriver, type Vec } from '../../src/bot/bridge';
import type { GameState, GangsingTop } from './types';

/**
 * Bot Gangsing Arena (Pulau Tropis): mendorong lawan keluar dari pulau pasir menuju air laut,
 * sambil menghindari air dan batu/pohon kelapa di tengah pulau.
 */
export const createBot = (seed: number, skill: number): BotDriver => {
  const rng = makeRng(seed);
  const targetOf = new Map<string, string>();
  const retarget = new Map<string, number>();
  const jitter = new Map<string, Vec>();
  let clock = 0;

  return (state, moves, dt) => {
    const s = state as GameState;
    clock += dt;
    publishStatus(s.phase, { alive: s.players.filter((p) => p.alive).length });

    for (const me of s.players) {
      moves[me.id] = { x: 0, y: 0 };
      if (!me.alive || s.phase !== 'PLAYING') continue;

      if (
        clock >= (retarget.get(me.id) ?? 0) ||
        !s.players.find((p) => p.id === targetOf.get(me.id))?.alive
      ) {
        let best: GangsingTop | undefined;
        let bestD = Infinity;
        for (const o of s.players) {
          if (o.id === me.id || !o.alive) continue;
          const d = Math.hypot(o.x - me.x, o.y - me.y) + rng() * 3 * (1.2 - skill);
          if (d < bestD) {
            bestD = d;
            best = o;
          }
        }
        if (best) targetOf.set(me.id, best.id);
        retarget.set(me.id, clock + 1 + rng() * 1.4);
        jitter.set(me.id, {
          x: (rng() - 0.5) * (1 - skill) * 1.4,
          y: (rng() - 0.5) * (1 - skill) * 1.4,
        });
      }

      const target = s.players.find((p) => p.id === targetOf.get(me.id) && p.alive);
      let x = 0;
      let y = 0;

      const myDist = Math.hypot(me.x, me.y) || 0.001;
      if (me.inWater || myDist > s.islandRadius - 0.85) {
        // Prioritas utama: segera kembali ke daratan pasir pulau!
        const urgency = me.inWater ? 3.2 : 1.8;
        x -= (me.x / myDist) * urgency;
        y -= (me.y / myDist) * urgency;
      }

      if (target) {
        const j = jitter.get(me.id) ?? { x: 0, y: 0 };
        const tDist = Math.hypot(target.x, target.y) || 0.001;
        // Ambil posisi sedikit di sisi dalam lawan agar dorongan mengarah ke air laut
        const tx = target.x - (target.x / tDist) * 0.65 * skill + j.x;
        const ty = target.y - (target.y / tDist) * 0.65 * skill + j.y;
        const dx = tx - me.x;
        const dy = ty - me.y;
        const d = Math.hypot(dx, dy) || 1;
        x += dx / d;
        y += dy / d;
      }

      // Hindari pangkal pohon kelapa di tengah
      if (myDist < s.centerObstacleRadius + 1.1) {
        x += (me.x / myDist) * 1.1;
        y += (me.y / myDist) * 1.1;
      }

      const len = Math.hypot(x, y);
      if (len > 1) {
        x /= len;
        y /= len;
      }
      moves[me.id] = { x, y };
    }
  };
};
