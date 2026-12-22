import { makeRng, publishStatus, type BotDriver } from '../../src/bot/bridge';
import { CONFIG, clamp } from './config';
import type { GameState, Player } from './types';
import { ROAD_BOTTOM, ROAD_TOP } from './types';

/** Kandidat posisi lintang yang dinilai bot (satuan dunia). */
const SAMPLE_STEP = 0.15;

interface Brain {
  targetY: number;
  /** Detik sampai bot boleh menilai ulang jalur terbaiknya. */
  think: number;
  /** Sampai kapan bot iseng mendorong lawan (detik jam bot). */
  aggroUntil: number;
  rival: number;
  /** Offset posisi maju-mundur yang disukai bot relatif kamera. */
  slot: number;
}

/**
 * Bot perekam klip. Mengisi vektor analog bebas 360 derajat: menilai jalur lintang paling lowong
 * di depan, menuju ke sana, dan sesekali iseng mendorong lawan (adu analog) saat jalan sepi.
 */
export const createBot = (seed: number, skill: number): BotDriver => {
  const rng = makeRng(seed);
  const brains = new Map<string, Brain>();
  let clock = 0;

  const brainFor = (p: Player, index: number): Brain => {
    let b = brains.get(p.id);
    if (!b) {
      b = { targetY: p.y, think: rng() * 0.2, aggroUntil: 0, rival: -1, slot: 2.6 + index * 0.55 };
      brains.set(p.id, b);
    }
    return b;
  };

  /** Biaya (makin kecil makin aman) berdiri di lintang `y` untuk pemain `me`. */
  const costAt = (s: GameState, me: Player, y: number, lookAhead: number, closing: number): number => {
    let cost = Math.abs(y - me.y) * 0.35;
    const margin = CONFIG.ROAD_MARGIN + CONFIG.BODY_RADIUS;
    if (y < ROAD_TOP + margin + 0.05 || y > ROAD_BOTTOM - margin - 0.05) cost += 0.8;

    for (const e of s.enemies) {
      if (e.dead) continue;
      const ahead = e.x - e.width / 2 - me.x;
      if (ahead < -0.9 || ahead > lookAhead) continue;
      const weight = 1 - clamp(ahead / lookAhead, 0, 1);
      const clear = Math.abs(e.y - y) - (e.height / 2 + CONFIG.HIT_RADIUS + 0.12);
      if (clear < 0) {
        // Bisakah sempat bergeser ke sana sebelum rintangan tiba?
        const arrive = Math.max(0.05, ahead) / closing;
        const travel = Math.abs(y - me.y) / CONFIG.MAX_SPEED;
        cost += 8 * weight + (travel > arrive ? 6 : 0);
      } else if (clear < 0.25) {
        cost += (0.25 - clear) * 4 * weight;
      }
    }

    for (const o of s.players) {
      if (o.id === me.id || !o.alive) continue;
      if (Math.abs(o.x - me.x) < 1.2 && Math.abs(o.y - y) < 0.7) cost += 0.8;
    }
    return cost;
  };

  return (state, moves, dt) => {
    const s = state as GameState;
    clock += dt;
    publishStatus(s.phase, { distance: Math.round(s.maxDistance) });

    const lookAhead = 4 + skill * 5;
    const closing = Math.max(0.5, s.scrollSpeed * (1 - CONFIG.TRAFFIC_FACTOR));

    for (let index = 0; index < s.players.length; index += 1) {
      const me = s.players[index];
      moves[me.id] = { x: 0, y: 0 };
      if (!me.alive || s.phase !== 'PLAYING') continue;
      const brain = brainFor(me, index);

      // Menilai ulang jalur terbaik; baru pindah bila jelas lebih baik (hindari bolak-balik).
      brain.think -= dt;
      if (brain.think <= 0) {
        brain.think = 0.1 + (1 - skill) * 0.25 + rng() * 0.08;
        const noise = (1 - skill) * 1.5;
        let bestY = brain.targetY;
        let bestCost = costAt(s, me, brain.targetY, lookAhead, closing) - 0.4;
        for (let y = ROAD_TOP + 0.45; y <= ROAD_BOTTOM - 0.45; y += SAMPLE_STEP) {
          const c = costAt(s, me, y, lookAhead, closing) + (rng() - 0.5) * noise;
          if (c < bestCost) {
            bestCost = c;
            bestY = y;
          }
        }
        brain.targetY = bestY;
      }

      // Tidak ada ancaman dekat: sesekali kejar lawan untuk adu dorong (tiap klip jadi berbeda).
      let threatened = false;
      for (const e of s.enemies) {
        if (e.dead) continue;
        const ahead = e.x - e.width / 2 - me.x;
        if (ahead > -0.6 && ahead < lookAhead * 0.7 && Math.abs(e.y - me.y) < 0.9) {
          threatened = true;
          break;
        }
      }
      if (!threatened && clock > brain.aggroUntil && rng() < 0.004 * (1.2 - skill)) {
        const rivals = s.players.filter((o) => o.id !== me.id && o.alive);
        if (rivals.length > 0) {
          const pick = rivals[Math.floor(rng() * rivals.length)];
          brain.rival = s.players.indexOf(pick);
          brain.aggroUntil = clock + 1.5 + rng() * 2;
        }
      }

      let tx = s.cameraX + brain.slot + Math.sin(clock * 0.4 + index) * 0.6;
      let ty = brain.targetY;
      if (!threatened && clock < brain.aggroUntil && brain.rival >= 0) {
        const rival = s.players[brain.rival];
        if (rival && rival.alive) {
          tx = rival.x;
          ty = rival.y;
        }
      }

      const cx = clamp((tx - me.x) * 1.1, -1, 1);
      const cy = clamp((ty - me.y) * 3, -1, 1);
      const len = Math.hypot(cx, cy);
      if (len < 0.08) continue;
      const scale = len > 1 ? 1 / len : 1;
      moves[me.id] = { x: cx * scale, y: cy * scale };
    }
  };
};

