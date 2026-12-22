import { makeRng, publishStatus, type BotDriver, type Vec } from '../../src/bot/bridge';
import type { GameState, GangsingTop, OctagonWall } from './types';

const segDist = (p: Vec, w: OctagonWall): number => {
  const dx = w.bx - w.ax;
  const dy = w.by - w.ay;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - w.ax) * dx + (p.y - w.ay) * dy) / l2));
  return Math.hypot(p.x - (w.ax + t * dx), p.y - (w.ay + t * dy));
};

/**
 * Bot Gangsing Arena: gasing saling mendorong ke dinding berduri. Bot menjauhi dinding yang
 * durinya sedang bersiap/keluar, mendekati lawan dari sisi seberang dinding berbahaya terdekat
 * lawan itu (agar terdorong ke duri), dan kembali ke tengah bila tak ada sasaran.
 * Skill rendah = bidikan kurang tepat dan lebih sering ragu.
 */
export const createBot = (seed: number, skill: number): BotDriver => {
  const rng = makeRng(seed);
  const targetOf = new Map<string, string>();
  const retarget = new Map<string, number>();
  const jitter = new Map<string, Vec>();
  let clock = 0;

  const dangerous = (w: OctagonWall): boolean => w.spikeState !== 'IDLE';

  return (state, moves, dt) => {
    const s = state as GameState;
    clock += dt;
    publishStatus(s.phase, { alive: s.players.filter((p) => p.alive).length });
    for (const me of s.players) {
      moves[me.id] = { x: 0, y: 0 };
      if (!me.alive || s.phase !== 'PLAYING') continue;

      if (clock >= (retarget.get(me.id) ?? 0) || !s.players.find((p) => p.id === targetOf.get(me.id))?.alive) {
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
        retarget.set(me.id, clock + 1 + rng() * 1.5);
        jitter.set(me.id, { x: (rng() - 0.5) * (1 - skill) * 1.6, y: (rng() - 0.5) * (1 - skill) * 1.6 });
      }
      const target = s.players.find((p) => p.id === targetOf.get(me.id) && p.alive);

      let x = 0;
      let y = 0;
      if (target) {
        // Titik serang: di belakang lawan dilihat dari dinding berbahaya terdekatnya.
        let wallPush: Vec = { x: 0, y: 0 };
        let wallD = Infinity;
        for (const w of s.walls) {
          if (!dangerous(w)) continue;
          const d = segDist(target, w);
          if (d < wallD) {
            wallD = d;
            wallPush = { x: -w.nx, y: -w.ny };
          }
        }
        const j = jitter.get(me.id) ?? { x: 0, y: 0 };
        let tx = target.x + j.x;
        let ty = target.y + j.y;
        if (wallD < 4) {
          tx -= wallPush.x * 0.85 * skill;
          ty -= wallPush.y * 0.85 * skill;
        }
        const dx = tx - me.x;
        const dy = ty - me.y;
        const d = Math.hypot(dx, dy) || 1;
        x += dx / d;
        y += dy / d;
      } else {
        const d = Math.hypot(me.x, me.y) || 1;
        x -= (me.x / d) * 0.6;
        y -= (me.y / d) * 0.6;
      }

      // Jauhi dinding berduri aktif/bersiap dan tetap agak di tengah.
      for (const w of s.walls) {
        const d = segDist(me, w);
        if (dangerous(w) && d < 2.6) {
          const k = ((2.6 - d) / 2.6) * (2.2 + skill);
          x += w.nx * k;
          y += w.ny * k;
        } else if (d < 0.9) {
          x += w.nx * 0.6;
          y += w.ny * 0.6;
        }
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

