import type { FruitBox, FruitKind, GameEvent, GameState, MemoryArenaUiState, Player, PlayerId, PlayerMoveMap, TeamId, Vec2 } from './types';
import { START_GO_SECONDS } from '../startSequence';
import { seatFor, withPlayerSetup } from '../../src/utils/playerSetup';
import type { Seat } from '../../src/utils/playerSetup';

export const WORLD = { width: 26, height: 19 } as const;
/** Area jalan di dek dalam koordinat lokal kapal (x dari buritan ke arah monster). */
/** Dek dalam koordinat lokal: x dari buritan ke haluan, y menyamping (0 = tengah). */
export const DECK = { minX: 0.2, maxX: 8.7, half: 2.1, length: 10.5 } as const;
export const BOX_SIZE = 1;
export const BOXES_PER_DECK = 10;
/** Dua kolom berisi lima box; di antaranya lorong selebar 1,55 dan celah antarbaris 1,0. */
const BOX_COLUMNS = [1, 2.15, 3.3, 4.45, 5.6] as const;
const BOX_ROWS = [-0.97, 0.97] as const;
export const DROP = { x: 7.5, y: 0, size: 1.3, radius: 0.8 } as const;
export const PICK_RADIUS = 1.15;
export const PLAYER_RADIUS = 0.3;
export const ACTION_COOLDOWN = 0.3;
const GLIDE_SECONDS = 0.25;
/** Empat sudut layar: P1 kiri atas, P2 kanan atas, P3 kiri bawah, P4 kanan bawah. */
const corner = (sx: number, sy: number) => {
  const cx = WORLD.width / 2 + sx * 8.3;
  const cy = WORLD.height / 2 + sy * 3.7;
  const angle = Math.atan2(-sy * 3.7, -sx * 9.6); // haluan menghadap monster
  return { cx, cy, angle, x: cx - Math.cos(angle) * 4.3, y: cy - Math.sin(angle) * 4.3 };
};
const CORNER_BY_SEAT: Record<Seat, ReturnType<typeof corner>> = {
  'top-left': corner(-1, -1),
  'top-right': corner(1, -1),
  'bottom-left': corner(-1, 1),
  'bottom-right': corner(1, 1),
};
const DEFAULT_CORNER_BY_ID: Record<PlayerId, Seat> = {
  'player-1': 'top-left',
  'player-2': 'top-right',
  'player-3': 'bottom-left',
  'player-4': 'bottom-right',
};
let activePlayerCount = 4;

const shipCornerFor = (id: PlayerId): ReturnType<typeof corner> => {
  const fallback: Seat = activePlayerCount === 2 && id === 'player-2' ? 'bottom-right' : DEFAULT_CORNER_BY_ID[id];
  const seat = seatFor(id, activePlayerCount) ?? fallback;
  return CORNER_BY_SEAT[seat];
};

export const SHIPS: Record<PlayerId, ReturnType<typeof corner>> = {
  get 'player-1'() { return shipCornerFor('player-1'); },
  get 'player-2'() { return shipCornerFor('player-2'); },
  get 'player-3'() { return shipCornerFor('player-3'); },
  get 'player-4'() { return shipCornerFor('player-4'); },
};

export const REVEAL = { sinkIdle: 0.25, breakAt: 1.1, sinkWrong: 1.9, sinkDuration: 1.2, total: 3.4 } as const;

export const CONFIG = {
  speed: 3.6,
  countdown: 3,
  roundIntro: 1.6,
  memorize: 15,
  announce: 1,
  choose: 8,
  peekSeconds: 2.1,
  peekGap: 0.35,
  /** Rasio box yang terbuka bersamaan, sama dengan versi lama (6 dari 16 petak). */
  peekRatio: 6 / 16,
  fruitStartCount: 3,
} as const;

export const FRUIT_POOL: readonly FruitKind[] = [
  'watermelon', 'orange', 'banana', 'kiwi', 'grape', 'mango', 'strawberry', 'pineapple', 'apple', 'cherry',
];

export interface PlayerSpec {
  id: PlayerId;
  team: TeamId;
  shortName: string;
  color: string;
  deepColor: string;
  outline: string;
}

/** Tim mengikuti sisi analog: P1 & P3 di kiri, P2 & P4 di kanan. */
const spec = (id: PlayerId, shortName: string, color: string, deepColor: string, outline: string): PlayerSpec =>
  ({ id, team: id, shortName, color, deepColor, outline });
export const ROSTER: readonly PlayerSpec[] = withPlayerSetup([
  spec('player-1', 'P1', '#EF4444', '#A61B1B', '#FFE1DC'),
  spec('player-2', 'P2', '#EAB308', '#9A6A00', '#FFF4C4'),
  spec('player-3', 'P3', '#3B82F6', '#1D4ED8', '#DBEAFE'),
  spec('player-4', 'P4', '#22C55E', '#15803D', '#DCFCE7'),
]);

/** Makin tinggi ronde, makin mirip warna dan bentuk buahnya. Ronde 5+ juga diberi rona seragam. */
const TIERS: readonly (readonly FruitKind[])[] = [
  ['banana', 'grape', 'kiwi'],
  ['banana', 'grape', 'watermelon', 'orange'],
  ['orange', 'mango', 'banana', 'pineapple'],
  ['apple', 'strawberry', 'watermelon', 'orange'],
];
export const fruitTint = (round: number): number => Math.min(0.55, Math.max(0, round - 4) * 0.18);

const shuffle = <T>(items: T[]): T[] => {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
};

const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);

export class MemoryArenaEngine {
  state: GameState;
  private events: GameEvent[] = [];
  private out: GameEvent[] = [];
  private peekQueue: number[] = [];
  private lastTick = 0;
  private lastCount = 0;
  private broke = false;
  private readonly lineup: readonly PlayerSpec[];

  constructor(playerCount = 4) {
    activePlayerCount = Math.min(4, Math.max(2, playerCount));
    this.lineup = ROSTER.slice(0, activePlayerCount);
    this.state = this.freshState();
    this.restart();
  }

  restart(): void {
    activePlayerCount = this.lineup.length;
    this.state = this.freshState();
    this.events = [];
    this.lastTick = 0;
    this.prepareRound();
    this.lastCount = CONFIG.countdown;
    this.events.push({ type: 'countdown', value: CONFIG.countdown });
  }

  private freshState(): GameState {
    return {
      phase: 'COUNTDOWN',
      round: 1,
      phaseTimeLeft: CONFIG.countdown,
      countdown: CONFIG.countdown,
      goFlash: 0,
      revealElapsed: 0,
      targetFruit: 'orange',
      players: this.lineup.map((s) => ({
        id: s.id,
        team: s.team,
        shortName: s.shortName,
        color: s.color,
        deepColor: s.deepColor,
        outline: s.outline,
        x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0,
        facing: 0,
        walkPhase: 0,
        cooldown: 0,
        carrying: null,
      })),
      ships: this.lineup.map((s) => ({ team: s.team, sinkAt: null, out: false })),
      boxes: [],
      rematch: null,
      winner: null,
    };
  }

  /** Pemain kembali ke posisi awal, lalu 10 box per dek diacak dengan algoritma versi lama. */
  private prepareRound(): void {
    const s = this.state;
    for (const p of s.players) {
      p.x = p.px = 6.8;
      p.y = p.py = 0;
      p.vx = p.vy = 0;
      p.facing = 0;
      p.cooldown = 0;
      p.carrying = null;
    }
    for (const ship of s.ships) ship.sinkAt = null;

    // Ronde 1 = 3 jenis buah, bertambah 1 tiap ronde sampai 10.
    const roundFruits = TIERS[Math.min(s.round, TIERS.length) - 1];
    const safe = roundFruits[Math.floor(Math.random() * roundFruits.length)];
    const cells: FruitKind[] = [...roundFruits];
    while (cells.length < BOXES_PER_DECK) cells.push(roundFruits[Math.floor(Math.random() * roundFruits.length)]);
    s.targetFruit = safe;
    s.boxes = [];
    // Kedua dek berisi komposisi buah yang sama (adil), susunannya diacak sendiri-sendiri.
    for (const { team, out } of s.ships) {
      if (out) continue;
      const deck = shuffle([...cells]);
      deck.forEach((fruit, i) => {
        const x = BOX_COLUMNS[i % 5];
        const y = BOX_ROWS[i < 5 ? 0 : 1];
        s.boxes.push({
          id: s.boxes.length,
          team,
          fruit,
          isTarget: fruit === safe,
          homeX: x, homeY: y, x, y,
          carriedBy: null,
          dropped: false,
          glide: 1, fromX: x, fromY: y,
          peek: false,
          revealTimer: 0,
          cooldown: 0,
        });
      });
    }
  }

  droppedBox(team: TeamId): FruitBox | undefined {
    for (const box of this.state.boxes) if (box.dropped && box.team === team) return box;
    return undefined;
  }

  inDropZone(p: Player): boolean {
    return Math.hypot(p.x - DROP.x, p.y - DROP.y) <= DROP.radius;
  }

  /** Box yang akan terambil bila pemain melepas analog sekarang (null = tidak ada). */
  pickTarget(p: Player): FruitBox | null {
    let best: FruitBox | null = null;
    let bestDistance: number = PICK_RADIUS;
    for (const box of this.state.boxes) {
      if (box.team !== p.team || box.carriedBy !== null) continue;
      const d = Math.hypot(box.x - p.x, box.y - p.y);
      if (d <= bestDistance) {
        best = box;
        bestDistance = d;
      }
    }
    return best;
  }

  private sendHome(box: FruitBox): void {
    box.carriedBy = null;
    box.dropped = false;
    box.fromX = box.x;
    box.fromY = box.y;
    box.x = box.homeX;
    box.y = box.homeY;
    box.glide = 0;
  }

  /** Dipanggil saat analog/tombol dilepas: ambil, taruh, atau tukar box. */
  release(id: PlayerId): void {
    const s = this.state;
    if (s.phase !== 'CHOOSE') return;
    const p = s.players.find((item) => item.id === id);
    if (!p || p.cooldown > 0) return;

    if (p.carrying !== null) {
      const box = s.boxes[p.carrying];
      const submitted = this.inDropZone(p);
      if (submitted) {
        const previous = this.droppedBox(p.team);
        if (previous) this.sendHome(previous);
        box.carriedBy = null;
        box.dropped = true;
        box.glide = 1;
        box.x = DROP.x;
        box.y = DROP.y;
      } else this.sendHome(box);
      p.carrying = null;
      p.cooldown = ACTION_COOLDOWN;
      this.events.push({ type: 'place', submitted });
      return;
    }

    const box = this.pickTarget(p);
    if (!box) return;
    box.carriedBy = id;
    box.dropped = false;
    box.glide = 1;
    p.carrying = box.id;
    p.cooldown = ACTION_COOLDOWN;
    this.events.push({ type: 'pickup' });
  }

  /**
   * Satu langkah simulasi berdurasi tetap. Array hasil dipakai ulang,
   * jadi harus habis dibaca sebelum update() berikutnya.
   */
  update(dt: number, moves: PlayerMoveMap): readonly GameEvent[] {
    const s = this.state;
    this.out.length = 0;

    if (s.phase !== 'FINISHED') {
      s.goFlash = Math.max(0, s.goFlash - dt);
      for (const p of s.players) {
        p.px = p.x;
        p.py = p.y;
        p.cooldown = Math.max(0, p.cooldown - dt);
      }
      for (const box of s.boxes) if (box.glide < 1) box.glide = Math.min(1, box.glide + dt / GLIDE_SECONDS);

      switch (s.phase) {
        case 'COUNTDOWN': {
          s.countdown = Math.max(0, s.countdown - dt);
          const n = Math.ceil(s.countdown);
          if (n >= 1 && n !== this.lastCount) {
            this.lastCount = n;
            this.events.push({ type: 'countdown', value: n });
          }
          if (s.countdown <= 0) {
            s.goFlash = START_GO_SECONDS;
            this.enter('ROUND_INTRO', CONFIG.roundIntro, { type: 'round-intro' });
          }
          break;
        }
        case 'ROUND_INTRO':
          this.movePlayers(dt, moves);
          if (this.elapse(dt)) this.beginMemorize();
          break;
        case 'MEMORIZE':
          this.movePlayers(dt, moves);
          this.updatePeek(dt);
          this.tick(5);
          if (this.elapse(dt)) {
            for (const b of s.boxes) b.peek = false;
            this.enter('ANNOUNCE', CONFIG.announce, { type: 'announce-start' });
          }
          break;
        case 'ANNOUNCE':
          this.movePlayers(dt, moves);
          if (this.elapse(dt)) this.enter('CHOOSE', CONFIG.choose, { type: 'choose-start' });
          break;
        case 'CHOOSE':
          this.movePlayers(dt, moves);
          this.tick(3);
          if (this.elapse(dt)) this.beginReveal();
          break;
        case 'REVEAL':
          this.updateReveal(dt);
          break;
      }
    }

    // Pindahkan event tertunda ke array keluaran tanpa membuat array baru.
    for (const event of this.events) this.out.push(event);
    this.events.length = 0;
    return this.out;
  }

  private enter(phase: GameState['phase'], seconds: number, event: GameEvent): void {
    this.state.phase = phase;
    this.state.phaseTimeLeft = seconds;
    this.lastTick = 0;
    this.events.push(event);
  }

  private elapse(dt: number): boolean {
    this.state.phaseTimeLeft = Math.max(0, this.state.phaseTimeLeft - dt);
    return this.state.phaseTimeLeft <= 0;
  }

  private tick(threshold: number): void {
    const left = Math.ceil(this.state.phaseTimeLeft);
    if (left > 0 && left <= threshold && left !== this.lastTick) {
      this.lastTick = left;
      this.events.push({ type: 'tick', secondsLeft: left });
    }
  }

  private beginMemorize(): void {
    this.peekQueue = shuffle(this.state.boxes.map((b) => b.id));
    this.enter('MEMORIZE', CONFIG.memorize, { type: 'memorize-start' });
  }

  private updatePeek(dt: number): void {
    let opened = false;
    for (const b of this.state.boxes) {
      b.cooldown = Math.max(0, b.cooldown - dt);
      if (!b.peek) continue;
      b.revealTimer -= dt;
      if (b.revealTimer <= 0) {
        b.peek = false;
        b.cooldown = CONFIG.peekGap;
      }
    }
    const max = Math.round(BOXES_PER_DECK * CONFIG.peekRatio);
    for (const { team } of this.state.ships) {
      let open = 0;
      for (const b of this.state.boxes) if (b.peek && b.team === team) open += 1;
      while (open < max) {
        const box = this.takeNextPeek(team);
        if (!box) break;
        box.peek = true;
        box.revealTimer = CONFIG.peekSeconds;
        open += 1;
        opened = true;
      }
    }
    if (opened) this.events.push({ type: 'peek' });
  }

  private takeNextPeek(team: TeamId): FruitBox | null {
    for (let i = 0; i < this.peekQueue.length; i += 1) {
      const box = this.state.boxes[this.peekQueue[i]];
      if (box.team !== team) continue;
      this.peekQueue.splice(i, 1);
      i -= 1;
      if (!box.peek && box.cooldown <= 0) return box;
    }
    const candidates = this.state.boxes.filter((b) => b.team === team && !b.peek && b.cooldown <= 0);
    return candidates[Math.floor(Math.random() * candidates.length)] ?? null;
  }

  /** Waktu habis: input terkunci, isi zona drop menjadi pilihan final tiap tim. */
  private beginReveal(): void {
    const s = this.state;
    s.revealElapsed = 0;
    this.broke = false;
    for (const p of s.players) {
      p.vx = p.vy = 0;
      if (p.carrying === null) continue;
      this.sendHome(s.boxes[p.carrying]);
      p.carrying = null;
    }
    this.state.phase = 'REVEAL';
    this.state.phaseTimeLeft = REVEAL.total;
  }

  private updateReveal(dt: number): void {
    const s = this.state;
    s.revealElapsed += dt;
    const t = s.revealElapsed;
    for (const ship of s.ships) {
      if (ship.out || ship.sinkAt !== null) continue;
      const box = this.droppedBox(ship.team);
      const at = !box ? REVEAL.sinkIdle : box.isTarget ? null : REVEAL.sinkWrong;
      if (at !== null && t >= at) {
        ship.sinkAt = at;
        this.events.push({ type: 'sink' });
      }
    }
    if (!this.broke && t >= REVEAL.breakAt) {
      this.broke = true;
      if (s.boxes.some((b) => b.dropped)) this.events.push({ type: 'break' });
    }
    if (this.elapse(dt)) this.resolveRound();
  }

  private resolveRound(): void {
    const s = this.state;
    const playing = s.ships.filter((ship) => !ship.out);
    const survivors = playing.filter((ship) => ship.sinkAt === null);
    if (survivors.length === 1) {
      s.phase = 'FINISHED';
      s.winner = survivors[0].team;
      this.events.push({ type: 'victory' });
      return;
    }
    // Semua yang tersisa tenggelam bersamaan: rematch di antara mereka.
    s.rematch = survivors.length === 0 ? playing.map((ship) => ship.team) : null;
    if (!s.rematch) {
      for (const ship of playing) if (ship.sinkAt !== null) ship.out = true;
      this.events.push({ type: 'round-clear' });
    }
    s.round += 1;
    this.prepareRound();
    this.enter('ROUND_INTRO', CONFIG.roundIntro + (s.rematch ? 1 : 0), { type: 'round-intro' });
  }

  private movePlayers(dt: number, moves: PlayerMoveMap): void {
    const s = this.state;
    const blend = 1 - Math.exp(-12 * dt);
    for (const p of s.players) {
      // Arah analog (layar) diputar ke koordinat dek.
      const input: Vec2 = moves[p.id];
      const out = s.ships.some((ship) => ship.team === p.team && ship.out);
      const c = Math.cos(SHIPS[p.team].angle);
      const n = Math.sin(SHIPS[p.team].angle);
      const move: Vec2 = out ? { x: 0, y: 0 } : { x: input.x * c + input.y * n, y: input.y * c - input.x * n };
      const length = Math.max(1, Math.hypot(move.x, move.y));
      p.vx += ((move.x / length) * CONFIG.speed - p.vx) * blend;
      p.vy += ((move.y / length) * CONFIG.speed - p.vy) * blend;
      const speed = Math.hypot(p.vx, p.vy);
      if (speed > 0.2) {
        p.facing = Math.atan2(p.vy, p.vx);
        p.walkPhase += speed * dt * 3.2;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
    }
    // Saling dorong hanya dengan teman sedek.
    for (let i = 0; i < s.players.length; i += 1) {
      for (let j = i + 1; j < s.players.length; j += 1) {
        const a = s.players[i];
        const b = s.players[j];
        if (a.team !== b.team) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const overlap = PLAYER_RADIUS * 2 - d;
        if (overlap <= 0 || d < 1e-4) continue;
        const nx = (dx / d) * overlap * 0.5;
        const ny = (dy / d) * overlap * 0.5;
        a.x -= nx;
        a.y -= ny;
        b.x += nx;
        b.y += ny;
      }
    }
    for (const p of s.players) this.confine(p);
    for (const box of s.boxes) {
      if (box.carriedBy === null) continue;
      const owner = s.players.find((p) => p.id === box.carriedBy);
      if (!owner) continue;
      box.x = owner.x;
      box.y = owner.y;
    }
  }

  /** Tabrakan dengan box di dek, lalu tembok dek (tidak mungkin keluar atau pindah kapal). */
  private confine(p: Player): void {
    const half = BOX_SIZE / 2;
    for (const box of this.state.boxes) {
      if (box.team !== p.team || box.carriedBy !== null || box.dropped) continue;
      const nx = clamp(p.x, box.homeX - half, box.homeX + half);
      const ny = clamp(p.y, box.homeY - half, box.homeY + half);
      const dx = p.x - nx;
      const dy = p.y - ny;
      const d = Math.hypot(dx, dy);
      if (d >= PLAYER_RADIUS) continue;
      if (d > 1e-4) {
        p.x = nx + (dx / d) * PLAYER_RADIUS;
        p.y = ny + (dy / d) * PLAYER_RADIUS;
      } else {
        // Titik tengah di dalam box (box baru kembali): geser ke arah lorong.
        p.x = box.homeX + (p.x < box.homeX ? -1 : 1) * (half + PLAYER_RADIUS);
      }
    }
    p.x = clamp(p.x, DECK.minX + PLAYER_RADIUS, DECK.maxX - PLAYER_RADIUS);
    const rail = DECK.half - Math.max(0, p.x - 7.6) * 0.7; // lambung menyempit di haluan
    p.y = clamp(p.y, -rail + PLAYER_RADIUS, rail - PLAYER_RADIUS);
  }

  getUiState(): MemoryArenaUiState {
    const s = this.state;
    return {
      phase: s.phase,
      countdown: s.countdown,
      goFlash: s.goFlash,
      rematch: s.rematch ? s.players.filter((p) => s.rematch?.includes(p.team)).map((p) => p.shortName) : null,
      players: s.players.map((p) => ({ id: p.id, shortName: p.shortName, color: p.color, outline: p.outline })),
      winner: s.winner,
    };
  }

  teamLabel(team: TeamId): string {
    return this.state.players.find((p) => p.team === team)?.shortName ?? '';
  }
}

export const createDefaultMoves = (): PlayerMoveMap => ({
  'player-1': { x: 0, y: 0 },
  'player-2': { x: 0, y: 0 },
  'player-3': { x: 0, y: 0 },
  'player-4': { x: 0, y: 0 },
});
