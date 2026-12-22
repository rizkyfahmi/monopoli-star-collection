import { makeRng, publishStatus, steer, type BotDriver, type Vec } from '../../src/bot/bridge';
import { GRID_COLS, GRID_ROWS } from './engine';
import type { GameState, Player } from './types';

type Mode = 'HOME' | 'OUT' | 'ACROSS' | 'BACK';

interface Brain {
  mode: Mode;
  a: Vec;
  b: Vec;
  /** Detik sampai pilihan berikutnya (di rumah, menunggu sebentar). */
  wait: number;
  timeout: number;
}

const MARGIN = 4;

/**
 * Bot Neon Territory: dari wilayah sendiri membuat "lompatan" berbentuk persegi panjang
 * (keluar -> menyamping -> kembali ke wilayah sendiri) supaya jejak menutup dan wilayah
 * bertambah. Bila jejak lawan/jejak sendiri/mobil lain ada di depan, langsung berbalik pulang.
 * Skill rendah = lompatan lebih kecil dan lebih sering ragu.
 */
export const createBot = (seed: number, skill: number): BotDriver => {
  const rng = makeRng(seed);
  const brains = new Map<string, Brain>();

  const clampPt = (p: Vec): Vec => ({
    x: Math.min(GRID_COLS - MARGIN, Math.max(MARGIN, p.x)),
    y: Math.min(GRID_ROWS - MARGIN, Math.max(MARGIN, p.y)),
  });

  const cellOf = (x: number, y: number): number => {
    const c = Math.floor(x);
    const r = Math.floor(y);
    if (c < 0 || r < 0 || c >= GRID_COLS || r >= GRID_ROWS) return -1;
    return r * GRID_COLS + c;
  };

  /** Petak milik sendiri terdekat (cincin pencarian melebar). */
  const nearestOwned = (s: GameState, me: Player): Vec => {
    const cx = Math.floor(me.x);
    const cy = Math.floor(me.y);
    for (let radius = 1; radius < 70; radius += 1) {
      let best: Vec | null = null;
      let bestD = Infinity;
      for (let dy = -radius; dy <= radius; dy += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
          const idx = cellOf(cx + dx, cy + dy);
          if (idx < 0 || s.ownerGrid[idx] !== me.numId) continue;
          const d = dx * dx + dy * dy;
          if (d < bestD) {
            bestD = d;
            best = { x: cx + dx + 0.5, y: cy + dy + 0.5 };
          }
        }
      }
      if (best) return best;
    }
    return { x: me.homeX, y: me.homeY };
  };

  const hazardAhead = (s: GameState, me: Player, dir: Vec): boolean => {
    for (let k = 2; k <= 7; k += 1) {
      const x = me.x + dir.x * k;
      const y = me.y + dir.y * k;
      const idx = cellOf(x, y);
      if (idx < 0) return true;
      const t = s.trailGrid[idx];
      if (t !== 0 && (t !== me.numId || k >= 3)) return true;
    }
    for (const o of s.players) {
      if (o.id === me.id || o.eliminated || o.respawnTimer > 0) continue;
      const d = Math.hypot(o.x - me.x, o.y - me.y);
      if (d < 8 && ((o.x - me.x) * dir.x + (o.y - me.y) * dir.y) > 0) return true;
    }
    return false;
  };

  const plan = (me: Player, b: Brain): void => {
    const size = 9 + skill * 10 + rng() * 9;
    const width = 8 + skill * 8 + rng() * 8;
    // Arah keluar: menjauh dari tepi terdekat, condong ke tengah arena.
    const toCentre = Math.atan2(GRID_ROWS / 2 - me.y, GRID_COLS / 2 - me.x);
    const heading = toCentre + (rng() - 0.5) * Math.PI * 1.1;
    const dx = Math.cos(heading);
    const dy = Math.sin(heading);
    const side = rng() < 0.5 ? 1 : -1;
    b.a = clampPt({ x: me.x + dx * size, y: me.y + dy * size });
    b.b = clampPt({ x: b.a.x - dy * width * side, y: b.a.y + dx * width * side });
    b.mode = 'OUT';
    b.timeout = 14;
  };

  return (state, moves, dt) => {
    const s = state as GameState;
    publishStatus(s.phase, { pct: Math.round(Math.max(...s.players.map((p) => p.percentage))) });
    for (const me of s.players) {
      moves[me.id] = { x: 0, y: 0 };
      if (s.phase !== 'PLAYING' || me.eliminated || me.respawnTimer > 0 || me.frozenTimer > 0) {
        brains.delete(me.id);
        continue;
      }
      let b = brains.get(me.id);
      if (!b) {
        b = { mode: 'HOME', a: { x: me.x, y: me.y }, b: { x: me.x, y: me.y }, wait: 0.2 + rng() * 0.6, timeout: 0 };
        brains.set(me.id, b);
      }
      const here = cellOf(me.x, me.y);
      const onOwn = here >= 0 && s.ownerGrid[here] === me.numId;

      if (b.mode === 'HOME') {
        if (!onOwn) {
          b.mode = 'BACK';
        } else {
          b.wait -= dt;
          // Menunggu sebentar di wilayah sendiri sambil bergeser ke tepi wilayah.
          if (b.wait <= 0) {
            plan(me, b);
            b.wait = (0.2 + rng() * 0.6) * (1.4 - skill);
          }
          continue;
        }
      }

      b.timeout -= dt;
      let dest: Vec;
      if (b.mode === 'OUT') {
        dest = b.a;
        if (Math.hypot(me.x - b.a.x, me.y - b.a.y) < 1.6) b.mode = 'ACROSS';
      } else if (b.mode === 'ACROSS') {
        dest = b.b;
        if (Math.hypot(me.x - b.b.x, me.y - b.b.y) < 1.6) b.mode = 'BACK';
      } else {
        dest = nearestOwned(s, me);
      }

      const dir = steer(me, dest, 1, 0.05);
      if (b.mode !== 'BACK' && (hazardAhead(s, me, dir) || b.timeout <= 0)) {
        b.mode = 'BACK';
        dest = nearestOwned(s, me);
      }
      if (b.mode === 'BACK' && onOwn && !me.hasTrail) {
        b.mode = 'HOME';
        continue;
      }
      // Saat pulang, bila jalan lurus terhalang jejak sendiri, belok menyamping.
      let out = steer(me, dest, 1, 0.05);
      if (b.mode === 'BACK' && hazardAhead(s, me, out)) {
        out = { x: -out.y, y: out.x };
      }
      moves[me.id] = out;
    }
  };
};

