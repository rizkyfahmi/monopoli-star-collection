/**
 * Jembatan bot: dipakai untuk merekam klip contoh permainan.
 * Bot HANYA aktif bila alamat halaman memuat ?bot=<seed> (mis. /game/trap-arena?bot=7).
 * Tanpa parameter itu, game berjalan normal dan kode bot tidak dimuat sama sekali.
 */
export interface BotParams {
  on: boolean;
  seed: number;
  /** 0..1: seberapa lihai bot. Dipakai agar tiap klip punya jalan permainan berbeda. */
  skill: number;
}

const read = (): BotParams => {
  if (typeof window === 'undefined') return { on: false, seed: 1, skill: 0.8 };
  const q = new URLSearchParams(window.location.search);
  const raw = q.get('bot');
  const skill = Number.parseFloat(q.get('skill') ?? '0.85');
  return {
    on: raw !== null,
    seed: Number.parseInt(raw ?? '1', 10) || 1,
    skill: Number.isFinite(skill) ? Math.min(1, Math.max(0.1, skill)) : 0.85,
  };
};

export const BOT: BotParams = read();

export interface Vec {
  x: number;
  y: number;
}

/** Pengacak berbenih agar perilaku bot dapat diulang. */
export const makeRng = (seed: number): (() => number) => {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Arah ke target sebagai vektor analog (panjang <= 1). */
export const steer = (from: Vec, to: Vec, strength = 1, deadZone = 0.02): Vec => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const d = Math.hypot(dx, dy);
  if (d < deadZone) return { x: 0, y: 0 };
  return { x: (dx / d) * strength, y: (dy / d) * strength };
};

/** Bot harus mengisi `moves` setiap frame. Mengembalikan nama fase untuk pemantau rekaman. */
export type BotDriver = (state: unknown, moves: Record<string, Vec>, dt: number) => void;

declare global {
  interface Window {
    __botStatus?: { phase: string; t: number; [key: string]: unknown };
  }
}

/** Menerbitkan status ringan agar skrip perekam tahu kapan ronde berakhir. */
export const publishStatus = (phase: string, extra: Record<string, unknown> = {}): void => {
  if (typeof window === 'undefined') return;
  window.__botStatus = { phase, t: performance.now(), ...extra };
};

