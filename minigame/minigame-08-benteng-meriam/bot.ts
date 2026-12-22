import { makeRng, publishStatus, type BotDriver } from '../../src/bot/bridge';
import { BALL_SPEED, FIRE_COOLDOWN } from './config';
import type { Castle, GameState, Monster } from './types';

interface Memory {
  mode: 'wait' | 'aim';
  timer: number;
  angle: number;
}

/**
 * Bot Benteng Meriam: tiap benteng menahan analog ke arah monster (dengan bidikan mendahului gerak
 * monster) beberapa saat, lalu melepasnya sehingga meriam menembak. Skill rendah = bidikan meleset dan
 * jeda antartembakan lebih lama. Monster di dalam hutan tidak dibidik karena terlindung kanopi.
 */
export const createBot = (seed: number, skill: number): BotDriver => {
  const rng = makeRng(seed);
  const memory = new Map<string, Memory>();

  /** Monster raksasa bernilai +5 poin; selain itu pilih yang paling dekat ke benteng mana pun. */
  const pickTarget = (s: GameState, me: Castle): Monster | null => {
    let best: Monster | null = null;
    let bestScore = Infinity;
    for (const m of s.monsters) {
      if (m.kind === 'normal' && m.y < 80) continue;
      if (m.kind === 'special' && (m.x < 20 || m.x > 1580)) continue;
      const own = Math.hypot(m.x - me.x, m.y - me.y);
      let nearestCastle = Infinity;
      for (const c of s.castles) {
        if (c.alive) nearestCastle = Math.min(nearestCastle, Math.hypot(m.x - c.x, m.y - c.y));
      }
      let score = nearestCastle * 0.7 + own * 0.3 + (1 - skill) * rng() * 220;
      if (m.kind === 'special') score -= 140 * (0.4 + skill);
      if (score < bestScore) {
        bestScore = score;
        best = m;
      }
    }
    return best;
  };

  return (state, moves, dt) => {
    const s = state as GameState;
    publishStatus(s.phase, { alive: s.castles.filter((c) => c.alive).length });

    for (const me of s.castles) {
      moves[me.id] = { x: 0, y: 0 };
      if (!me.alive || s.phase !== 'PLAYING' || s.finishing) {
        memory.delete(me.id);
        continue;
      }
      const mem = memory.get(me.id) ?? { mode: 'wait', timer: 0.25 + rng() * 0.6, angle: me.angle };
      memory.set(me.id, mem);
      mem.timer -= dt;

      if (mem.mode === 'wait') {
        if (mem.timer > 0) continue;
        const target = pickTarget(s, me);
        if (!target) {
          mem.timer = 0.25;
          continue;
        }
        const dist = Math.hypot(target.x - me.x, target.y - me.y);
        const lead = (dist / BALL_SPEED) * (0.35 + skill * 0.65);
        const vx = target.kind === 'special' ? target.dir * target.speed : Math.cos(target.heading) * target.speed;
        const vy = target.kind === 'special' ? 0 : Math.sin(target.heading) * target.speed;
        const miss = (rng() - 0.5) * (1 - skill) * 0.45;
        mem.angle = Math.atan2(target.y + vy * lead - me.y, target.x + vx * lead - me.x) + miss;
        mem.mode = 'aim';
        mem.timer = 0.22 + rng() * 0.18 + (1 - skill) * 0.25;
      }

      if (mem.mode === 'aim') {
        if (mem.timer > 0) {
          moves[me.id] = { x: Math.cos(mem.angle), y: Math.sin(mem.angle) };
        } else {
          // Analog dilepas pada frame ini (vektor nol) = tembak.
          mem.mode = 'wait';
          mem.timer = FIRE_COOLDOWN * 0.5 + rng() * (0.25 + (1 - skill) * 0.9);
        }
      }
    }
  };
};

