import { makeRng, publishStatus, steer, type BotDriver, type Vec } from '../../src/bot/bridge';
import { TILE_GAP, TILE_H, TILE_W, TILE_X0, TILE_Y, FLOOR_TOP } from './config';
import type { GameState } from './types';

/**
 * Bot Ruang Kuis: setelah soal muncul, bot "berpikir" sebentar (lebih lama bila kurang lihai),
 * lalu berlari ke ubin jawaban. Bot lihai hampir selalu memilih jawaban benar, yang kurang
 * lihai kadang salah hitung dan lari ke ubin yang keliru (lalu meledak).
 */
export const createBot = (seed: number, skill: number): BotDriver => {
  const rng = makeRng(seed);
  const memo = new Map<string, { round: number; thinkUntil: number; pick: number }>();
  let clock = 0;

  const tileCentre = (i: number): Vec => ({
    x: TILE_X0 + i * (TILE_W + TILE_GAP) + TILE_W / 2,
    y: TILE_Y + TILE_H / 2,
  });

  return (state, moves, dt) => {
    const s = state as GameState;
    clock += dt;
    publishStatus(s.phase, { round: s.round, alive: s.players.filter((p) => p.alive).length });
    for (const me of s.players) {
      if (!me.alive || s.phase === 'COUNTDOWN' || s.phase === 'FINISHED') {
        moves[me.id] = { x: 0, y: 0 };
        continue;
      }
      let m = memo.get(me.id);
      if (!m || m.round !== s.round) {
        const wrong = rng() > 0.5 + skill * 0.48;
        let pick = s.question.correct;
        if (wrong) {
          const others = s.question.options.map((_, i) => i).filter((i) => i !== s.question.correct);
          pick = others[Math.floor(rng() * others.length)] ?? pick;
        }
        m = { round: s.round, thinkUntil: clock + 0.5 + rng() * s.duration * 0.4 * (1.25 - skill), pick };
        memo.set(me.id, m);
      }
      if (s.phase === 'QUESTION' && clock < m.thinkUntil) {
        // Berpikir: berjalan pelan di dekat tengah lantai.
        const t = clock * 0.9 + s.players.indexOf(me) * 1.7;
        const home = { x: 8 + Math.sin(t) * 2.2, y: FLOOR_TOP - 0.1 + Math.cos(t * 0.8) * 0.3 };
        moves[me.id] = steer(me, home, 0.45, 0.15);
        continue;
      }
      const c = tileCentre(m.pick);
      const idx = s.players.indexOf(me);
      const spot = { x: c.x + ((idx % 2) - 0.5) * 0.9, y: c.y + (Math.floor(idx / 2) - 0.5) * 0.7 };
      moves[me.id] = steer(me, spot, 1, 0.1);
    }
  };
};

