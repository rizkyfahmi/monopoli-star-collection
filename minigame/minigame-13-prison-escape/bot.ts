import { makeRng, publishStatus, type BotDriver, type Vec } from '../../src/bot/bridge';
import { MAP_HEIGHT, MAP_WIDTH, hasLineOfSight } from './engine';
import type { GameState, Guard, Player } from './types';

const STEP = 0.5;
const COLS = Math.round(MAP_WIDTH / STEP);
const ROWS = Math.round(MAP_HEIGHT / STEP);
const PLAYER_R = 0.33;

const idxOf = (c: number, r: number): number => r * COLS + c;
const colOf = (x: number): number => Math.min(COLS - 1, Math.max(0, Math.floor(x / STEP)));
const rowOf = (y: number): number => Math.min(ROWS - 1, Math.max(0, Math.floor(y / STEP)));
const centreOf = (c: number, r: number): Vec => ({ x: (c + 0.5) * STEP, y: (r + 0.5) * STEP });

const segDist = (px: number, py: number, ax: number, ay: number, bx: number, by: number): number => {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};

/**
 * Bot Prison Escape: tiap tahanan mengambil kunci terdekat, membawanya ke gerbang sendiri
 * dua kali, lalu keluar lewat gerbang yang terbuka. Rute dicari dengan Dijkstra pada kisi
 * 0,5 petak: dinding (digelembungkan sebesar jari-jari pemain) dan sel/gerbang lawan diblokir,
 * laser yang menyala atau hampir menyala diblokir, area dekat penjaga diberi biaya tinggi.
 * Bila dikejar penjaga, bot lari ke selnya sendiri (penjaga tidak boleh masuk sel).
 * Skill rendah = lebih berani dekat penjaga dan laser, sehingga kadang tertangkap.
 */
export const createBot = (seed: number, skill: number): BotDriver => {
  const rng = makeRng(seed);
  let staticBlock: Uint8Array | null = null;
  let clock = 0;
  const think = new Map<string, number>();
  const path = new Map<string, Vec[]>();
  const stuck = new Map<string, number>();
  const boldUntil = new Map<string, number>();

  const buildStatic = (s: GameState): Uint8Array => {
    const blocked = new Uint8Array(COLS * ROWS);
    const pad = PLAYER_R + 0.08;
    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS; c += 1) {
        const p = centreOf(c, r);
        let hit = p.x < 0.5 || p.y < 0.5 || p.x > MAP_WIDTH - 0.5 || p.y > MAP_HEIGHT - 0.5;
        for (const w of s.walls) {
          const nx = Math.min(w.x + w.w, Math.max(w.x, p.x));
          const ny = Math.min(w.y + w.h, Math.max(w.y, p.y));
          if (Math.hypot(p.x - nx, p.y - ny) < pad) {
            hit = true;
            break;
          }
        }
        if (hit) blocked[idxOf(c, r)] = 1;
      }
    }
    return blocked;
  };

  const laserDanger = (s: GameState, x: number, y: number): boolean => {
    for (const l of s.lasers) {
      const cycle = (s.elapsed + l.phaseOffset) % l.period;
      const soon = cycle < l.onDuration || cycle >= l.period - (1.1 - skill * 0.5);
      if (soon && segDist(x, y, l.x1, l.y1, l.x2, l.y2) < 0.5) return true;
    }
    return false;
  };

  /** Biaya melewati titik: kerucut pandang penjaga (dengan garis lurus tanpa dinding) sangat mahal. */
  const guardCost = (s: GameState, x: number, y: number): number => {
    let cost = 0;
    const margin = 0.6 + skill * 0.5;
    for (const g of s.guards) {
      const dx = x - g.x;
      const dy = y - g.y;
      const d = Math.hypot(dx, dy);
      if (d < 1.6 + margin * 0.6) cost += 40;
      if (d < g.visionRange + margin) {
        let da = Math.atan2(dy, dx) - g.facing;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        if (Math.abs(da) < g.visionHalfAngle + 0.3 + skill * 0.2 && hasLineOfSight(g.x, g.y, x, y, s.walls)) cost += 40;
      }
    }
    return cost;
  };

  /** Dijkstra dari (sx,sy) ke sel tujuan; mengembalikan rute titik atau null. */
  const route = (s: GameState, me: Player, goal: Vec, bold: boolean): Vec[] | null => {
    if (!staticBlock) staticBlock = buildStatic(s);
    const dist = new Float32Array(COLS * ROWS).fill(Infinity);
    const prev = new Int32Array(COLS * ROWS).fill(-1);
    const done = new Uint8Array(COLS * ROWS);
    const solid = new Uint8Array(staticBlock);
    // Sel & gerbang pemain lain tertutup; gerbang sendiri tertutup sampai terbuka.
    for (const cell of s.cells) {
      if (cell.ownerId === me.id) continue;
      for (let r = rowOf(cell.y); r <= rowOf(cell.y + cell.h); r += 1) {
        for (let c = colOf(cell.x); c <= colOf(cell.x + cell.w); c += 1) solid[idxOf(c, r)] = 1;
      }
    }
    for (const ex of s.exits) {
      if (ex.ownerId === me.id && ex.isOpen) continue;
      for (let r = rowOf(ex.y - 0.3); r <= rowOf(ex.y + ex.h + 0.3); r += 1) {
        for (let c = colOf(ex.x - 0.2); c <= colOf(ex.x + ex.w + 0.2); c += 1) solid[idxOf(c, r)] = 1;
      }
    }
    const start = idxOf(colOf(me.x), rowOf(me.y));
    const goalIdx = idxOf(colOf(goal.x), rowOf(goal.y));
    dist[start] = 0;
    const open: number[] = [start];
    while (open.length) {
      let bi = 0;
      for (let i = 1; i < open.length; i += 1) if (dist[open[i]] < dist[open[bi]]) bi = i;
      const cur = open.splice(bi, 1)[0];
      if (done[cur]) continue;
      done[cur] = 1;
      if (cur === goalIdx) break;
      const cc = cur % COLS;
      const cr = Math.floor(cur / COLS);
      for (let dr = -1; dr <= 1; dr += 1) {
        for (let dc = -1; dc <= 1; dc += 1) {
          if (!dc && !dr) continue;
          const nc = cc + dc;
          const nr = cr + dr;
          if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) continue;
          const ni = idxOf(nc, nr);
          if (solid[ni] || done[ni]) continue;
          // Larangan memotong sudut dinding.
          if (dc && dr && (solid[idxOf(cc + dc, cr)] || solid[idxOf(cc, cr + dr)])) continue;
          const p = centreOf(nc, nr);
          if (laserDanger(s, p.x, p.y)) continue;
          const gc = guardCost(s, p.x, p.y);
          // Daerah pandang penjaga ditutup, kecuali tepat di sekitar posisi bot (agar bisa lolos).
          if (!bold && gc >= 40 && Math.hypot(p.x - me.x, p.y - me.y) > 1.1) continue;
          const step = (dc && dr ? 1.414 : 1) + gc;
          const nd = dist[cur] + step;
          if (nd < dist[ni]) {
            dist[ni] = nd;
            prev[ni] = cur;
            open.push(ni);
          }
        }
      }
    }
    if (!done[goalIdx]) return null;
    const out: Vec[] = [];
    for (let at = goalIdx; at !== -1 && at !== start; at = prev[at]) out.push(centreOf(at % COLS, Math.floor(at / COLS)));
    out.reverse();
    out.push({ x: goal.x, y: goal.y });
    return out;
  };

  const threat = (s: GameState, me: Player): Guard | null => {
    for (const g of s.guards) {
      const d = Math.hypot(g.x - me.x, g.y - me.y);
      if ((g.mode === 'CHASE' && g.targetPlayerId === me.id && d < 4.2) || d < 1.0 + (1 - skill) * 0.6) return g;
    }
    return null;
  };
  // Setelah bersembunyi, bot keluar lagi dan sementara tidak mudah terpancing.
  const hideUntil = new Map<string, number>();
  const calmUntil = new Map<string, number>();

  return (state, moves, dt) => {
    const s = state as GameState;
    clock += dt;
    publishStatus(s.phase, { keys: s.players.reduce((a, p) => a + p.keysDelivered, 0) });
    for (const me of s.players) {
      moves[me.id] = { x: 0, y: 0 };
      if (s.phase !== 'PLAYING' || me.stunTimer > 0) {
        path.delete(me.id);
        continue;
      }
      const cell = s.cells.find((c) => c.ownerId === me.id);
      const gate = s.exits.find((e) => e.ownerId === me.id);
      if (!cell || !gate) continue;

      if (clock >= (think.get(me.id) ?? 0)) {
        think.set(me.id, clock + 0.16 + rng() * 0.08);
        let goal: Vec | null = null;
        const chaser = clock >= (calmUntil.get(me.id) ?? 0) ? threat(s, me) : null;
        if (chaser && skill > 0.25 && clock >= (hideUntil.get(me.id) ?? 0)) {
          hideUntil.set(me.id, clock + 1.1);
          calmUntil.set(me.id, clock + 1.1 + 2.5);
        }
        if (clock < (hideUntil.get(me.id) ?? 0)) {
          goal = { x: cell.spawnX, y: cell.spawnY };
        } else if (gate.isOpen) {
          goal = { x: gate.x + gate.w / 2, y: gate.side === 'top' ? 0.05 : MAP_HEIGHT - 0.05 };
        } else if (me.hasKey) {
          goal = { x: gate.x + gate.w / 2, y: gate.side === 'top' ? gate.y + gate.h + 0.42 : gate.y - 0.42 };
        } else {
          let best = Infinity;
          for (const k of s.keys) {
            if (k.carrierId !== null) continue;
            const d = Math.hypot(k.x - me.x, k.y - me.y) + rng() * (1 - skill) * 4;
            if (d < best) {
              best = d;
              goal = { x: k.x, y: k.y };
            }
          }
          if (!goal) goal = { x: cell.spawnX, y: cell.spawnY };
        }
        const bold = clock < (boldUntil.get(me.id) ?? 0);
        let r = route(s, me, goal, bold);
        if (!r) {
          // Terhalang penjaga: tunggu dulu; kalau sudah lama, nekat menerobos beberapa detik.
          const waited = (stuck.get(me.id) ?? 0) + 0.2;
          stuck.set(me.id, waited);
          if (waited > 2.2 - skill * 1.2) {
            boldUntil.set(me.id, clock + 3.2);
            stuck.set(me.id, 0);
          }
          r = route(s, me, { x: cell.spawnX, y: cell.spawnY }, bold);
        } else {
          stuck.set(me.id, 0);
        }
        if (r) path.set(me.id, r);
        else path.delete(me.id);
      }

      const p = path.get(me.id);
      if (!p || !p.length) continue;
      while (p.length > 1 && Math.hypot(p[0].x - me.x, p[0].y - me.y) < 0.35) p.shift();
      // Pandang agak ke depan supaya gerak halus.
      const look = p[Math.min(p.length - 1, 1)];
      const target = Math.hypot(p[0].x - me.x, p[0].y - me.y) < 0.55 ? look : p[0];
      const dx = target.x - me.x;
      const dy = target.y - me.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.03) moves[me.id] = { x: dx / d, y: dy / d };
    }
  };
};

