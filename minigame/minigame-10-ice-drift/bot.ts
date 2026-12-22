import { makeRng, publishStatus, type BotDriver } from '../../src/bot/bridge';
import { MAX_SPEED, TRACK_CENTERLINE, nearestCenterlinePoint } from './engine';
import type { GameState } from './types';

/**
 * Bot Ice Drift: mengikuti garis tengah lintasan dengan titik pandu di depan (pure pursuit).
 * Indeks garis tengah naik searah putaran. Di tikungan tajam analog dikurangi supaya tidak
 * melebar ke air; skill rendah = pandangan lebih pendek, ngebut lebih nekat, dan sedikit goyang.
 */
const K = 1.9;

export const createBot = (seed: number, skill: number): BotDriver => {
  const rng = makeRng(seed);
  const n = TRACK_CENTERLINE.length;
  const hint = new Map<string, number>();
  const wobble = new Map<string, number>();
  const wobbleAt = new Map<string, number>();
  let clock = 0;

  return (state, moves, dt) => {
    const s = state as GameState;
    clock += dt;
    publishStatus(s.phase, { laps: Math.max(...s.players.map((p) => p.laps)) });
    for (const me of s.players) {
      moves[me.id] = { x: 0, y: 0 };
      if (s.phase !== 'PLAYING' || me.respawnTimer > 0) continue;

      const near = nearestCenterlinePoint(me.x, me.y, hint.get(me.id));
      hint.set(me.id, near.index);
      const speed = Math.hypot(me.vx, me.vy);
      const look = Math.round(4 + (speed / MAX_SPEED) * (2 + skill * 3));
      const carrot = TRACK_CENTERLINE[(near.index + look) % n];

      // Sudut tikungan di depan: selisih arah dekat vs jauh.
      const a = TRACK_CENTERLINE[(near.index + 2) % n];
      const b = TRACK_CENTERLINE[(near.index + 2 + look) % n];
      const c = TRACK_CENTERLINE[(near.index + 2 + look * 2) % n];
      const h1 = Math.atan2(b.y - a.y, b.x - a.x);
      const h2 = Math.atan2(c.y - b.y, c.x - b.x);
      let turn = Math.abs(h2 - h1);
      if (turn > Math.PI) turn = Math.PI * 2 - turn;

      if (clock >= (wobbleAt.get(me.id) ?? 0)) {
        wobble.set(me.id, (rng() - 0.5) * (1 - skill) * 0.7);
        wobbleAt.set(me.id, clock + 0.4 + rng() * 0.8);
      }
      // Koreksi geseran: arahkan ke titik pandu, dikurangi komponen gelincir kecepatan.
      const want = Math.atan2(carrot.y - me.y, carrot.x - me.x);
      let ang = want + (wobble.get(me.id) ?? 0);
      if (speed > 0.6) {
        let slip = Math.atan2(me.vy, me.vx) - want;
        while (slip > Math.PI) slip -= Math.PI * 2;
        while (slip < -Math.PI) slip += Math.PI * 2;
        ang -= Math.max(-0.9, Math.min(0.9, slip * 0.9));
      }
      const brake = Math.max(0.25, 1 - (turn / Math.PI) * K * (speed / MAX_SPEED + 0.25));
      moves[me.id] = { x: Math.cos(ang) * brake, y: Math.sin(ang) * brake };
    }
  };
};

