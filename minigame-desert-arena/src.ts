/* ========================================================================
   Desert Bomb Arena — satu file (src.ts).
   Semua mekanik game, karakter, arena, joystick, animasi dan UI ada di sini.
   CSS di-inject dari TypeScript (tidak ada file CSS terpisah).
   ======================================================================== */

/* ---------------- tipe data ---------------- */
type PlayerId = 'player-1' | 'player-2' | 'player-3' | 'player-4';
type GamePhase = 'MENU' | 'COUNTDOWN' | 'PLAYING' | 'EXPLODING' | 'FINISHED';

interface Vec2 { x: number; y: number }
interface Fighter {
  id: PlayerId;
  name: string;
  colorName: string;
  shortName: string;
  isHuman: boolean;
  color: string;
  darkColor: string;
  lightColor: string;
  outline: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  radius: number;
  alive: boolean;
  outAge: number;
  survivedMs: number | null;
  place: number | null;
  hitFlash: number;
  squash: number;
  squashAngle: number;
  bobPhase: number;
  aiStyle: number;
  aiTimer: number;
  aiOffset: number;
  aiHoldTimer: number;
  targeted: boolean;
}
interface Bomb {
  id: string;
  holderId: PlayerId | null;
  targetId: PlayerId | null;
  fuseDuration: number;
  timeLeft: number;
  flying: boolean;
  flightStart: Vec2;
  flightEnd: Vec2;
  flightProgress: number;
  flightDuration: number;
  curX: number;
  curY: number;
}
interface Explosion {
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  victimId: PlayerId | null;
}
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
  kind: 'dust' | 'spark' | 'star' | 'ember' | 'smoke';
  rotation: number;
  spin: number;
}
interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  lineWidth: number;
}
interface Standing {
  id: PlayerId;
  name: string;
  colorName: string;
  shortName: string;
  isHuman: boolean;
  color: string;
  darkColor: string;
  lightColor: string;
  alive: boolean;
  survivedMs: number;
  place: number;
}
interface MatchResult {
  winnerId: PlayerId;
  durationMs: number;
  standings: Standing[];
}
interface GameState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  clockSec: number;
  fighters: Fighter[];
  bomb: Bomb | null;
  selectedTarget: PlayerId | null;
  explosion: Explosion | null;
  particles: Particle[];
  shockwaves: Shockwave[];
  shake: number;
  result: MatchResult | null;
}
type GameEvent =
  | { type: 'countdown'; value: number }
  | { type: 'go' }
  | { type: 'throw' }
  | { type: 'catch'; fighterId: PlayerId }
  | { type: 'tick'; timeLeft: number }
  | { type: 'explode'; victimId: PlayerId }
  | { type: 'eliminated'; fighterId: PlayerId; isHuman: boolean }
  | { type: 'victory'; winnerId: PlayerId };

/* ---------------- konstanta ---------------- */
const ARENA_RADIUS = 3.72;
const ARENA_CX = 8;
const ARENA_CY = 4.55;
const FENCE_SIDES = 12;
const ELIMINATION_MARGIN = 0.12;
const FIGHTER_RADIUS = 0.44;
const PLAYER_MAX_SPEED = 4.65;
const AI_MAX_SPEED = 4.25;
const BOMB_FUSE_MIN = 5;
const BOMB_FUSE_MAX = 10;
const BOMB_THROW_SPEED = 8;
const BOMB_RADIUS = 0.18;
const BOMB_COLOR = '#FFD814';
const BOMB_DARK = '#EF3B2D';
const BOMB_LIGHT = '#FF847A';
const AI_MIN_HOLD = 1.0;
const AI_MAX_HOLD = 3.0;
const COUNTDOWN_SECONDS = 3;
const GO_FLASH_SECONDS = 0.85;
const PLAYER_ID: PlayerId = 'player-1';
const AI_IDS: PlayerId[] = ['player-2', 'player-3', 'player-4'];
const FIGHTER_IDS: PlayerId[] = ['player-1', 'player-2', 'player-3', 'player-4'];
const FIGHTER_NAMES: Record<PlayerId, string> = {
  'player-1': 'Merah', 'player-2': 'Biru', 'player-3': 'Hijau', 'player-4': 'Kuning',
};
const FIGHTER_SHORT: Record<PlayerId, string> = FIGHTER_NAMES;
const FIGHTER_COLORS: Record<PlayerId, string> = {
  'player-1': '#EF4444', 'player-2': '#3B82F6', 'player-3': '#22C55E', 'player-4': '#F59E0B',
};
const FIGHTER_DARK: Record<PlayerId, string> = {
  'player-1': '#B91C1C', 'player-2': '#1D4ED8', 'player-3': '#15803D', 'player-4': '#B45309',
};
const FIGHTER_LIGHT: Record<PlayerId, string> = {
  'player-1': '#FCA5A5', 'player-2': '#93C5FD', 'player-3': '#86EFAC', 'player-4': '#FCD34D',
};
const FIGHTER_OUTLINE: Record<PlayerId, string> = {
  'player-1': '#FECACA', 'player-2': '#BFDBFE', 'player-3': '#BBF7D0', 'player-4': '#FDE68A',
};
const DEFAULT_AI_STYLE: Record<PlayerId, number> = {
  'player-1': 0, 'player-2': 0, 'player-3': 1, 'player-4': 2,
};

function clamp(v: number, lo: number, hi: number): number { return Math.max(lo, Math.min(hi, v)); }
function dist(a: number, b: number, c: number, d: number): number { return Math.hypot(a - c, b - d); }
function lerp(a: number, b: number, t: number): number { return a + (b - a) * t; }
function rand(min: number, max: number): number { return Math.random() * (max - min) + min; }
function randInt(min: number, max: number): number { return Math.floor(Math.random() * (max - min + 1)) + min; }

function clampToArena(x: number, y: number): { x: number; y: number } {
  const dx = x - 8;
  const dy = y - 4.55;
  const d = Math.hypot(dx, dy);
  if (d > ARENA_RADIUS - ELIMINATION_MARGIN) {
    const scale = (ARENA_RADIUS - ELIMINATION_MARGIN) / Math.max(d, 0.001);
    return { x: 8 + dx * scale, y: 4.55 + dy * scale };
  }
  return { x, y };
}

/* ---------------- engine ---------------- */
function newFighter(id: PlayerId, sx: number, sy: number): Fighter {
  return {
    id,
    name: FIGHTER_NAMES[id],
    colorName: id,
    shortName: FIGHTER_SHORT[id],
    isHuman: id === PLAYER_ID,
    color: FIGHTER_COLORS[id],
    darkColor: FIGHTER_DARK[id],
    lightColor: FIGHTER_LIGHT[id],
    outline: FIGHTER_OUTLINE[id],
    x: sx, y: sy, vx: 0, vy: 0, facing: 0, radius: FIGHTER_RADIUS,
    alive: true, outAge: 0, survivedMs: null, place: null,
    hitFlash: 0, squash: 0, squashAngle: 0, bobPhase: rand(0, Math.PI * 2),
    aiStyle: DEFAULT_AI_STYLE[id], aiTimer: 0, aiOffset: rand(0, Math.PI * 2),
    aiHoldTimer: 0, targeted: false,
  };
}

function newBomb(holderId: PlayerId | null): Bomb {
  const fuseDuration = rand(BOMB_FUSE_MIN, BOMB_FUSE_MAX);
  return {
    id: 'bomb-1', holderId, targetId: null, fuseDuration, timeLeft: fuseDuration,
    flying: false, flightStart: { x: 0, y: 0 }, flightEnd: { x: 0, y: 0 },
    flightProgress: 0, flightDuration: 1, curX: 0, curY: 0,
  };
}

function newGameState(): GameState {
  const positions: Record<PlayerId, { x: number; y: number }> = {
    'player-1': { x: 8, y: 4.55 + 0.9 },
    'player-2': { x: 7.3, y: 4.55 - 0.9 },
    'player-3': { x: 8.7, y: 4.55 - 0.6 },
    'player-4': { x: 8, y: 4.55 - 0.1 },
  };
  return {
    phase: 'MENU', countdown: COUNTDOWN_SECONDS, goFlash: 0, clockSec: 0,
    fighters: FIGHTER_IDS.map((id) => newFighter(id, positions[id].x, positions[id].y)),
    bomb: null, selectedTarget: null, explosion: null, particles: [],
    shockwaves: [], shake: 0, result: null,
  };
}

function resetFighters(state: GameState): void {
  const positions: Record<PlayerId, { x: number; y: number }> = {
    'player-1': { x: 8, y: 4.55 + 0.9 },
    'player-2': { x: 7.3, y: 4.55 - 0.9 },
    'player-3': { x: 8.7, y: 4.55 - 0.6 },
    'player-4': { x: 8, y: 4.55 - 0.1 },
  };
  state.fighters = FIGHTER_IDS.map((id) => {
    const prev = state.fighters.find((f) => f.id === id);
    const f = newFighter(id, positions[id].x, positions[id].y);
    f.alive = true;
    f.survivedMs = prev ? prev.survivedMs : null;
    f.place = prev ? prev.place : null;
    return f;
  });
}

function resetGame(state: GameState): void {
  state.phase = 'MENU';
  state.countdown = COUNTDOWN_SECONDS;
  state.goFlash = 0;
  state.clockSec = 0;
  state.bomb = null;
  state.selectedTarget = null;
  state.explosion = null;
  state.particles = [];
  state.shockwaves = [];
  state.shake = 0;
  state.result = null;
  resetFighters(state);
}

function startGame(state: GameState): void {
  state.phase = 'COUNTDOWN';
  state.countdown = COUNTDOWN_SECONDS;
  state.goFlash = 0;
  state.clockSec = 0;
  state.bomb = null;
  state.selectedTarget = null;
  state.explosion = null;
  state.particles = [];
  state.shockwaves = [];
  state.shake = 0;
  state.result = null;
  resetFighters(state);
}

function spawnBombAt(state: GameState, holderId: PlayerId | null): void {
  state.bomb = newBomb(holderId);
  if (holderId) {
    const holder = state.fighters.find((f) => f.id === holderId);
    if (holder) { state.bomb.curX = holder.x; state.bomb.curY = holder.y; }
  }
}

function startMatch(state: GameState): void {
  state.phase = 'PLAYING';
  state.clockSec = 0;
  state.bomb = null;
  state.selectedTarget = null;
  state.explosion = null;
  state.particles = [];
  state.shockwaves = [];
  state.shake = 0;
  const living = state.fighters.filter((f) => f.alive);
  const holder = living[randInt(0, living.length - 1)];
  spawnBombAt(state, holder.id);
}

function endGame(state: GameState): void {
  state.phase = 'FINISHED';
  const living = state.fighters.filter((f) => f.alive);
  const winner = living[0] ?? state.fighters.find((f) => f.place === 1);
  state.result = {
    winnerId: winner ? winner.id : 'player-1',
    durationMs: state.clockSec * 1000,
    standings: state.fighters
      .map((f, i) => ({
        id: f.id, name: f.name, colorName: f.colorName, shortName: f.shortName,
        isHuman: f.isHuman, color: f.color, darkColor: f.darkColor,
        lightColor: f.lightColor, alive: f.alive,
        survivedMs: f.survivedMs ?? state.clockSec * 1000,
        place: f.place ?? (f.alive ? 1 : 4 - i),
      }))
      .sort((a, b) => (b.place ?? 999) - (a.place ?? 999)),
  };
}

function advanceTimers(state: GameState, dt: number): GameEvent[] {
  const events: GameEvent[] = [];
  state.clockSec += dt;
  for (const f of state.fighters) {
    if (f.alive) {
      f.bobPhase += dt * 3;
      if (f.bobPhase > Math.PI * 2) f.bobPhase -= Math.PI * 2;
      f.aiTimer += dt;
      if (f.aiHoldTimer > 0) f.aiHoldTimer -= dt;
    } else {
      f.outAge += dt;
    }
  }
  if (state.phase === 'COUNTDOWN') {
    state.countdown -= dt;
    state.goFlash = Math.max(0, state.goFlash - dt * 3);
    if (state.countdown <= 0) {
      state.countdown = 0;
      state.goFlash = GO_FLASH_SECONDS;
      events.push({ type: 'countdown', value: 0 });
      events.push({ type: 'go' });
      startMatch(state);
    } else {
      events.push({ type: 'countdown', value: Math.ceil(state.countdown) });
    }
  }
  if (state.bomb && state.bomb.flying) {
    const b = state.bomb;
    b.flightProgress += dt / b.flightDuration;
    if (b.flightProgress >= 1) {
      b.flightProgress = 1;
      b.curX = b.flightEnd.x;
      b.curY = b.flightEnd.y;
      if (b.targetId) {
        const target = state.fighters.find((f) => f.id === b.targetId);
        if (target && target.alive) {
          const caughtId = b.targetId!;
          b.holderId = caughtId;
          b.flying = false;
          b.targetId = null;
          events.push({ type: 'catch', fighterId: caughtId });
        }
      }
    } else {
      const t = b.flightProgress;
      const arcHeight = Math.sin(t * Math.PI) * 0.9;
      b.curX = lerp(b.flightStart.x, b.flightEnd.x, t);
      b.curY = lerp(b.flightStart.y, b.flightEnd.y, t) - arcHeight;
    }
  }
  if (state.bomb && state.phase === 'PLAYING') {
    const b = state.bomb;
    b.timeLeft -= dt;
    if (b.timeLeft > 0) {
      events.push({ type: 'tick', timeLeft: b.timeLeft });
    }
    if (b.timeLeft <= 0) {
      b.timeLeft = 0;
      events.push(...explodeBomb(state));
    }
  }
  if (state.explosion) {
    const e = state.explosion;
    e.life -= dt;
    e.radius = lerp(0, 2.6, 1 - clamp(e.life / e.maxLife, 0, 1));
    if (e.life <= 0) {
      state.explosion = null;
      const livingCount = state.fighters.filter((f) => f.alive).length;
      if (livingCount <= 1) {
        endGame(state);
      } else {
        const living = state.fighters.filter((f) => f.alive);
        const holder = living[randInt(0, living.length - 1)];
        spawnBombAt(state, holder.id);
        state.phase = 'PLAYING';
      }
    }
  }
  return events;
}

function explodeBomb(state: GameState): GameEvent[] {
  const events: GameEvent[] = [];
  const bomb = state.bomb;
  if (!bomb) return events;
  let ex = ARENA_CX; let ey = ARENA_CY;
  if (bomb.flying) {
    ex = bomb.curX; ey = bomb.curY;
  } else if (bomb.holderId) {
    const h = state.fighters.find((f) => f.id === bomb.holderId);
    if (h) { ex = h.x; ey = h.y; }
  }
  const living = state.fighters.filter((f) => f.alive);
  const victim = living.length > 0 ? living[randInt(0, living.length - 1)] : null;
  if (victim) {
    victim.alive = false;
    victim.survivedMs = state.clockSec * 1000;
    victim.place = state.fighters.filter((f) => !f.alive).length;
    victim.squash = 1;
    victim.squashAngle = rand(0, Math.PI * 2);
    events.push({ type: 'eliminated', fighterId: victim.id, isHuman: victim.isHuman });
  }
  state.explosion = { x: ex, y: ey, radius: 0, life: 0.8, maxLife: 0.8, victimId: victim ? victim.id : null };
  state.shake = 0.35;
  for (let i = 0; i < 36; i++) {
    const angle = (i / 36) * Math.PI * 2;
    const speed = rand(1.2, 3.2);
    state.particles.push({
      x: ex, y: ey, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      life: rand(0.5, 1.1), maxLife: 1.1, size: rand(0.08, 0.22),
      color: ['#FFD814', '#FF847A', '#EF4444', '#F59E0B'][randInt(0, 3)],
      gravity: 2.5, kind: 'ember', rotation: rand(0, Math.PI * 2), spin: rand(-4, 4),
    });
  }
  state.shockwaves.push({
    x: ex, y: ey, radius: 0, maxRadius: 2.4, life: 0, maxLife: 0.5,
    color: '#FFD814', lineWidth: 3,
  });
  events.push({ type: 'tick', timeLeft: 0 });
  events.push({ type: 'explode', victimId: victim ? victim.id : 'player-1' });
  return events;
}

function getAliveCount(state: GameState): number { return state.fighters.filter((f) => f.alive).length; }
function getTotalCount(state: GameState): number { return state.fighters.length; }
function getSelectableTargets(state: GameState): PlayerId[] {
  return state.fighters.filter((f) => f.alive && f.id !== PLAYER_ID).map((f) => f.id);
}
function selectTarget(state: GameState, targetId: PlayerId | null): void {
  for (const f of state.fighters) f.targeted = false;
  state.selectedTarget = targetId;
  if (targetId) {
    const t = state.fighters.find((f) => f.id === targetId);
    if (t) t.targeted = true;
  }
}
function toggleTarget(state: GameState): void {
  const targets = getSelectableTargets(state);
  if (targets.length === 0) return;
  const currentIdx = state.selectedTarget ? targets.indexOf(state.selectedTarget) : -1;
  selectTarget(state, targets[(currentIdx + 1) % targets.length]);
}
function canThrowBomb(state: GameState): boolean {
  const b = state.bomb;
  return !!b && !b.flying && !!b.holderId && b.holderId === PLAYER_ID;
}
function executeThrow(state: GameState): GameEvent[] | undefined {
  if (!canThrowBomb(state)) return undefined;
  const targets = getSelectableTargets(state);
  const targetId = state.selectedTarget ?? (targets.length > 0 ? targets[0] : null);
  if (!targetId) return undefined;
  const b = state.bomb!;
  const holder = state.fighters.find((f) => f.id === b.holderId!);
  const target = state.fighters.find((f) => f.id === targetId);
  if (!holder || !target || !target.alive) return undefined;
  b.flying = true;
  b.targetId = targetId;
  b.holderId = null;
  b.flightStart = { x: holder.x, y: holder.y };
  b.flightEnd = { x: target.x, y: target.y };
  b.flightProgress = 0;
  const distance = dist(holder.x, holder.y, target.x, target.y);
  b.flightDuration = Math.max(0.6, distance / BOMB_THROW_SPEED);
  state.selectedTarget = null;
  for (const f of state.fighters) f.targeted = false;
  return [{ type: 'throw' }];
}

function applyPlayerPhysics(state: GameState, dt: number): void {
  const player = state.fighters.find((f) => f.id === PLAYER_ID);
  if (!player || !player.alive) return;
  player.vx *= Math.pow(3.85, dt);
  player.vy *= Math.pow(3.85, dt);
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  const clamped = clampToArena(player.x, player.y);
  player.x = clamped.x; player.y = clamped.y;
}

function applyPlayerInput(state: GameState, dt: number, jx: number, jy: number, keys: Set<string>): { throwRequested: boolean } {
  const player = state.fighters.find((f) => f.id === PLAYER_ID);
  if (!player || !player.alive || state.phase !== 'PLAYING') return { throwRequested: false };
  let dx = 0, dy = 0;
  if (Math.abs(jx) > 0.1 || Math.abs(jy) > 0.1) {
    dx = jx; dy = jy;
  } else {
    if (keys.has('KeyW') || keys.has('ArrowUp')) dy -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) dy += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) dx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) dx += 1;
    const len = Math.hypot(dx, dy);
    if (len > 0) { dx /= len; dy /= len; }
  }
  if (dx !== 0 || dy !== 0) {
    player.vx += dx * PLAYER_MAX_SPEED * 0.3;
    player.vy += dy * PLAYER_MAX_SPEED * 0.3;
    player.facing = Math.atan2(dy, dx);
  }
  applyPlayerPhysics(state, dt);
  return { throwRequested: (keys.has('Space') || keys.has('KeyT')) && canThrowBomb(state) };
}

function aiUpdate(state: GameState, dt: number): GameEvent[] {
  const events: GameEvent[] = [];
  if (state.phase !== 'PLAYING') return events;
  for (const f of state.fighters) {
    if (!f.isHuman && f.alive) {
      f.aiTimer += dt;
      if (f.aiTimer > 2.0) {
        const angle = rand(0, Math.PI * 2);
        const r = rand(0.5, ARENA_RADIUS - 1.2);
        const tx = 8 + Math.cos(angle) * r;
        const ty = 4.55 + Math.sin(angle) * r;
        const dx = tx - f.x;
        const dy = ty - f.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.05) {
          f.vx = (dx / d) * AI_MAX_SPEED;
          f.vy = (dy / d) * AI_MAX_SPEED;
          f.facing = Math.atan2(dy, dx);
        }
        f.aiTimer = 0;
      } else {
        f.vx *= Math.pow(3.85, dt);
        f.vy *= Math.pow(3.85, dt);
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        const clamped = clampToArena(f.x, f.y);
        f.x = clamped.x; f.y = clamped.y;
      }
    }
  }
  const b = state.bomb;
  if (b && !b.flying && b.holderId && AI_IDS.includes(b.holderId)) {
    const aiFighter = state.fighters.find((f) => f.id === b.holderId);
    if (!aiFighter || !aiFighter.alive) return events;
    if (aiFighter.aiHoldTimer <= 0) {
      const targets = state.fighters.filter((f) => f.alive && f.id !== b.holderId);
      if (targets.length > 0) {
        const target = targets[randInt(0, targets.length - 1)];
        throwBombToAI(state, b, target.id);
        aiFighter.aiHoldTimer = rand(AI_MIN_HOLD, AI_MAX_HOLD);
        events.push({ type: 'throw' });
      }
    }
  }
  return events;
}

function throwBombToAI(state: GameState, b: Bomb, targetId: PlayerId): void {
  const holder = state.fighters.find((f) => f.id === b.holderId);
  const target = state.fighters.find((f) => f.id === targetId);
  if (!holder || !target || !target.alive) return;
  b.flying = true;
  b.targetId = targetId;
  b.holderId = null;
  b.flightStart = { x: holder.x, y: holder.y };
  b.flightEnd = { x: target.x, y: target.y };
  b.flightProgress = 0;
  const distance = dist(holder.x, holder.y, target.x, target.y);
  b.flightDuration = Math.max(0.6, distance / BOMB_THROW_SPEED);
}

function updateParticles(state: GameState, dt: number): void {
  for (const p of state.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += p.gravity * dt;
    p.life -= dt;
    p.rotation += p.spin * dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
}
function updateShockwaves(state: GameState): void {
  for (const w of state.shockwaves) w.life += 0.05; // approximated per frame by caller via dt
  state.shockwaves = state.shockwaves.filter((w) => w.life < w.maxLife);
}
/* note: shockwave life advanced in loop below with real dt */
function tickShockwaves(state: GameState, dt: number): void {
  for (const w of state.shockwaves) w.life += dt;
  state.shockwaves = state.shockwaves.filter((w) => w.life < w.maxLife);
}

function getUiState(state: GameState) {
  const b = state.bomb;
  return {
    phase: state.phase,
    countdown: state.countdown,
    goFlash: state.goFlash,
    aliveCount: getAliveCount(state),
    totalCount: getTotalCount(state),
    bombTimeLeft: b ? b.timeLeft : null,
    bombHolderId: b ? b.holderId : null,
    bombFlying: b ? b.flying : false,
    fighters: state.fighters.map((f) => ({
      id: f.id, name: f.name, colorName: f.colorName, shortName: f.shortName,
      isHuman: f.isHuman, color: f.color, darkColor: f.darkColor,
      lightColor: f.lightColor, alive: f.alive, targeted: f.targeted,
      holdingBomb: b ? b.holderId === f.id : false,
    })),
    selectedTarget: state.selectedTarget,
    result: state.result,
    playerAlive: state.fighters.find((f) => f.id === PLAYER_ID)?.alive ?? false,
  };
}

/* ---------------- audio (Web Audio API, tanpa file eksternal) ---------------- */
class Synth {
  private ctx: AudioContext | null = null;
  private getContext(): AudioContext {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    return this.ctx;
  }
  private playTone(freq: number, durationSec: number, type: OscillatorType = 'sine', volume = 0.12): void {
    try {
      const ctx = this.getContext();
      if (ctx.state === 'suspended') ctx.resume();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec);
    } catch { /* audio blocked — abaikan */ }
  }
  private playNoise(durationSec: number, volume = 0.08): void {
    try {
      const ctx = this.getContext();
      if (ctx.state === 'suspended') ctx.resume();
      const now = ctx.currentTime;
      const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
      noise.connect(gain);
      gain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + durationSec);
    } catch { /* abaikan */ }
  }
  play(kind: string): void {
    switch (kind) {
      case 'bomb-throw': this.playTone(600, 0.12, 'square', 0.1); this.playTone(900, 0.08, 'square', 0.08); break;
      case 'bomb-catch': this.playTone(1200, 0.1, 'sine', 0.1); break;
      case 'bomb-explode': this.playNoise(0.35, 0.14); this.playTone(150, 0.5, 'sawtooth', 0.1); break;
      case 'eliminated': this.playTone(220, 0.4, 'sawtooth', 0.1); this.playTone(160, 0.4, 'sawtooth', 0.08); break;
      case 'victory': this.playTone(523, 0.18, 'sine', 0.12); this.playTone(659, 0.18, 'sine', 0.12); this.playTone(784, 0.18, 'sine', 0.12); this.playTone(1046, 0.35, 'sine', 0.15); break;
      case 'ui-click': this.playTone(800, 0.05, 'sine', 0.05); break;
      case 'countdown': this.playTone(600, 0.1, 'square', 0.06); break;
    }
  }
  tick(timeLeft: number, fuseDuration: number): void {
    try {
      const ctx = this.getContext();
      if (ctx.state === 'suspended') ctx.resume();
      const pct = timeLeft / Math.max(fuseDuration, 0.01);
      const freq = 440 + (1 - pct) * 600;
      const vol = 0.04 + (1 - pct) * 0.06;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.04);
    } catch { /* abaikan */ }
  }
  resume(): void { try { this.getContext().resume(); } catch { /* abaikan */ } }
}
const synth = new Synth();
const audio = {
  play: (kind: string) => synth.play(kind),
  tick: (timeLeft: number, fuseDuration: number) => synth.tick(timeLeft, fuseDuration),
  resume: () => synth.resume(),
};

/* ---------------- renderer canvas ---------------- */
class GameRenderer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  width = 0;
  height = 0;
  dpr = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context tidak tersedia');
    this.ctx = ctx;
  }

  resize(w: number, h: number): void {
    this.dpr = Math.min(window.devicePixelRatio ?? 1, 2);
    this.width = w;
    this.height = h;
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  worldToScreen(worldW: number, worldH: number): { sx: number; sy: number; scale: number } {
    const scale = Math.min(this.width / worldW, this.height / worldH);
    const sx = (this.width - worldW * scale) / 2;
    const sy = (this.height - worldH * scale) / 2;
    return { sx, sy, scale };
  }

  drawArena(ctx: CanvasRenderingContext2D, scale: number, sx: number, sy: number): void {
    const cx = 8 * scale + sx;
    const cy = 4.55 * scale + sy;
    ctx.beginPath();
    ctx.arc(cx, cy, ARENA_RADIUS * scale, 0, Math.PI * 2);
    ctx.fillStyle = '#E7D3B0';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, (ARENA_RADIUS + 0.35) * scale, 0, Math.PI * 2);
    ctx.fillStyle = '#C9B89E';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, (ARENA_RADIUS - 0.18) * scale, 0, Math.PI * 2);
    ctx.fillStyle = '#D9C9B2';
    ctx.fill();
    const postCount = FENCE_SIDES;
    const postRadius = 0.09 * scale;
    const postHeight = 0.5 * scale;
    for (let i = 0; i < postCount; i++) {
      const angle = (i / postCount) * Math.PI * 2;
      const px = 8 + Math.cos(angle) * (ARENA_RADIUS - 0.28);
      const py = 4.55 + Math.sin(angle) * (ARENA_RADIUS - 0.28);
      ctx.beginPath();
      ctx.arc(px * scale + sx, py * scale + sy, postRadius, 0, Math.PI * 2);
      ctx.fillStyle = '#8B6F5E';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo((px - postRadius * 0.6) * scale + sx, (py - postHeight) * scale + sy);
      ctx.lineTo((px + postRadius * 0.6) * scale + sx, (py - postHeight) * scale + sy);
      ctx.lineTo(px * scale + sx, (py - postHeight + 0.12) * scale + sy);
      ctx.closePath();
      ctx.fillStyle = '#6B5448';
      ctx.fill();
    }
  }

  drawFighter(ctx: CanvasRenderingContext2D, f: Fighter, scale: number, sx: number, sy: number, holdingBomb: boolean): void {
    if (!f.alive) {
      const cx = f.x * scale + sx;
      const cy = f.y * scale + sy;
      const r = FIGHTER_RADIUS * scale;
      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = '#9CA3AF';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.6, 0, Math.PI * 2);
      ctx.fillStyle = '#6B7280';
      ctx.fill();
      ctx.restore();
      return;
    }
    const cx = f.x * scale + sx;
    const cy = f.y * scale + sy;
    const r = FIGHTER_RADIUS * scale;
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.35, r * 0.85, r * 0.35, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fill();
    const bob = Math.sin(f.bobPhase) * 0.03 * scale;
    ctx.beginPath();
    ctx.arc(cx, cy + bob, r + 4 * scale, 0, Math.PI * 2);
    ctx.fillStyle = f.outline;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy + bob, r, 0, Math.PI * 2);
    ctx.fillStyle = f.color;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx - r * 0.28, cy + bob - r * 0.22, r * 0.62, 0, Math.PI * 2);
    ctx.fillStyle = f.darkColor;
    ctx.globalAlpha = 0.75;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(cx + r * 0.22, cy + bob - r * 0.28, r * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = f.lightColor;
    ctx.globalAlpha = 0.85;
    ctx.fill();
    ctx.globalAlpha = 1;
    if (f.targeted) {
      ctx.beginPath();
      ctx.arc(cx, cy + bob, r + 10 * scale, 0, Math.PI * 2);
      ctx.strokeStyle = '#FBBF24';
      ctx.lineWidth = 3 * scale;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy + bob, r + 10 * scale, 0, Math.PI / 3);
      ctx.stroke();
    }
    if (holdingBomb) {
      ctx.beginPath();
      ctx.arc(cx, cy + bob - r - 8 * scale, 3 * scale, 0, Math.PI * 2);
      ctx.fillStyle = BOMB_COLOR;
      ctx.fill();
    }
    if (f.hitFlash > 0) {
      ctx.beginPath();
      ctx.arc(cx, cy + bob, r * 1.15, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,255,255,${f.hitFlash})`;
      ctx.lineWidth = 4 * scale;
      ctx.stroke();
    }
    ctx.fillStyle = '#1F2937';
    ctx.font = `bold ${10 * scale}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(f.shortName, cx, cy + bob - r - 14 * scale);
  }

  drawBomb(ctx: CanvasRenderingContext2D, b: Bomb, scale: number, sx: number, sy: number): void {
    const cx = b.curX * scale + sx;
    const cy = b.curY * scale + sy;
    const r = BOMB_RADIUS * scale;
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.4, r * 0.75, r * 0.25, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fill();
    const pulse = Math.sin(Date.now() / 120) * 0.3 + 0.7;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = BOMB_COLOR;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx - r * 0.22, cy - r * 0.18, r * 0.5, 0, Math.PI * 2);
    ctx.fillStyle = BOMB_DARK;
    ctx.globalAlpha = 0.8;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(cx + r * 0.2, cy - r * 0.22, r * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = BOMB_LIGHT;
    ctx.globalAlpha = 0.9;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.moveTo(cx + r * 0.25, cy - r * 0.25);
    ctx.lineTo(cx + r * 0.55, cy - r * 0.7);
    ctx.lineWidth = 3 * scale;
    ctx.strokeStyle = '#92400E';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + r * 0.55, cy - r * 0.7, r * 0.25 * pulse, 0, Math.PI * 2);
    ctx.fillStyle = '#FBBF24';
    ctx.fill();
    if (b.timeLeft > 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, r + 6 * scale, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.5)';
      ctx.lineWidth = 2 * scale;
      ctx.stroke();
      const pct = b.timeLeft / Math.max(b.fuseDuration, 0.01);
      ctx.beginPath();
      ctx.arc(cx, cy, r + 6 * scale, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
      ctx.strokeStyle = pct > 0.5 ? '#22C55E' : pct > 0.25 ? '#F59E0B' : '#EF4444';
      ctx.lineWidth = 3 * scale;
      ctx.stroke();
    }
  }

  drawThrowArc(ctx: CanvasRenderingContext2D, b: Bomb, scale: number, sx: number, sy: number): void {
    if (!b.flying) return;
    ctx.beginPath();
    const segments = 20;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const arcHeight = Math.sin(t * Math.PI) * 0.9;
      const x = lerp(b.flightStart.x, b.flightEnd.x, t) * scale + sx;
      const y = (lerp(b.flightStart.y, b.flightEnd.y, t) - arcHeight) * scale + sy;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#FBBF24';
    ctx.lineWidth = 2 * scale;
    ctx.setLineDash([6 * scale, 4 * scale]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  drawExplosion(ctx: CanvasRenderingContext2D, e: Explosion | null, scale: number, sx: number, sy: number): void {
    if (!e) return;
    const cx = e.x * scale + sx;
    const cy = e.y * scale + sy;
    const r = e.radius * scale;
    const alpha = clamp(e.life / e.maxLife, 0, 1);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.3, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(251, 191, 36, ${0.35 * alpha})`;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    grad.addColorStop(0, `rgba(255, 216, 20, ${0.9 * alpha})`);
    grad.addColorStop(0.5, `rgba(239, 68, 68, ${0.6 * alpha})`);
    grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.85, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 216, 20, ${0.8 * alpha})`;
    ctx.lineWidth = 4 * scale;
    ctx.stroke();
  }

  drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[], scale: number, sx: number, sy: number): void {
    for (const p of particles) {
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      const cx = p.x * scale + sx;
      const cy = p.y * scale + sy;
      const size = p.size * scale;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(cx, cy);
      ctx.rotate(p.rotation);
      if (p.kind === 'ember') {
        ctx.beginPath();
        ctx.moveTo(0, -size);
        ctx.lineTo(size * 0.4, size * 0.4);
        ctx.lineTo(0, 0);
        ctx.lineTo(-size * 0.4, size * 0.4);
        ctx.closePath();
        ctx.fillStyle = p.color;
        ctx.fill();
      } else if (p.kind === 'spark' || p.kind === 'smoke' || p.kind === 'dust') {
        ctx.beginPath();
        ctx.arc(0, 0, size * (p.kind === 'spark' ? 0.5 : 1), 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
      } else {
        ctx.beginPath();
        for (let i = 0; i < 5; i++) {
          const ang = (i / 5) * Math.PI * 2 - Math.PI / 2;
          const x1 = Math.cos(ang) * size;
          const y1 = Math.sin(ang) * size;
          const ang2 = ((i + 0.5) / 5) * Math.PI * 2 - Math.PI / 2;
          const x2 = Math.cos(ang2) * size * 0.4;
          const y2 = Math.sin(ang2) * size * 0.4;
          if (i === 0) ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.lineTo(x1, y1);
        }
        ctx.closePath();
        ctx.fillStyle = p.color;
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawShockwaves(ctx: CanvasRenderingContext2D, waves: Shockwave[], scale: number, sx: number, sy: number): void {
    for (const w of waves) {
      const alpha = 1 - clamp(w.life / w.maxLife, 0, 1);
      const cx = w.x * scale + sx;
      const cy = w.y * scale + sy;
      const r = w.radius * scale;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(251, 191, 36, ${0.6 * alpha})`;
      ctx.lineWidth = w.lineWidth * scale;
      ctx.stroke();
    }
  }

  render(state: GameState): void {
    const { ctx } = this;
    const { sx, sy, scale } = this.worldToScreen(16, 9);
    ctx.clearRect(0, 0, this.width, this.height);
    const sky = ctx.createLinearGradient(0, 0, 0, this.height);
    sky.addColorStop(0, '#FEF3C7');
    sky.addColorStop(1, '#FDE68A');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, this.width, this.height);
    let ox = 0, oy = 0;
    if (state.shake > 0) {
      ox = (Math.random() - 0.5) * state.shake * 24;
      oy = (Math.random() - 0.5) * state.shake * 24;
    }
    ctx.save();
    ctx.translate(ox, oy);
    this.drawArena(ctx, scale, sx, sy);
    if (state.bomb && state.bomb.flying) this.drawThrowArc(ctx, state.bomb, scale, sx, sy);
    const fighters = [...state.fighters].sort((a, b) => (a.alive && !b.alive) ? 1 : (!a.alive && b.alive) ? -1 : 0);
    for (const f of fighters) {
      const holdingBomb = !!state.bomb && !state.bomb.flying && state.bomb.holderId === f.id;
      this.drawFighter(ctx, f, scale, sx, sy, holdingBomb);
    }
    if (state.bomb) this.drawBomb(ctx, state.bomb, scale, sx, sy);
    this.drawExplosion(ctx, state.explosion, scale, sx, sy);
    this.drawParticles(ctx, state.particles, scale, sx, sy);
    this.drawShockwaves(ctx, state.shockwaves, scale, sx, sy);
    ctx.restore();
  }
}

/* ---------------- CSS (di-inject dari TypeScript) ---------------- */
const gameCSS = `
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; overflow: hidden; background: #FDE68A; font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; touch-action: none; -webkit-tap-highlight-color: transparent; }
#game { width: 100%; height: 100%; display: block; background: #FEF3C7; }
#ui { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: space-between; padding: 12px; pointer-events: none; box-sizing: border-box; }
.hidden { display: none !important; }
.screen { pointer-events: auto; display: flex; flex-direction: column; align-items: center; }
.card { background: repeating-linear-gradient(-45deg, rgba(255,255,255,0.045) 0, rgba(255,255,255,0.045) 14px, rgba(0,0,0,0.05) 14px, rgba(0,0,0,0.05) 28px), linear-gradient(155deg, #7B2CF0 0%, #571EB8 62%, #441694 100%); border: 4px solid #240B45; border-radius: 14px; transform: rotate(-1.5deg); box-shadow: 0 12px 0 rgba(36,11,69,0.85), 0 24px 54px rgba(0,0,0,0.52), inset 0 2px 0 rgba(255,255,255,0.28); padding: 20px 22px; text-align: center; width: min(92%, 360px); }
.card h1 { color: #fff; font-size: 30px; margin: 0 0 8px; text-transform: uppercase; letter-spacing: 2px; text-shadow: -2px -2px 0 #1E1410, 2px -2px 0 #1E1410, -2px 2px 0 #1E1410, 2px 2px 0 #1E1410; }
.card p { color: #fff; font-size: 15px; margin: 0 0 16px; opacity: 0.95; text-shadow: 0 1px 0 #000; }
.btn { pointer-events: auto; border: 3px solid #1E1410; border-radius: 10px; padding: 10px 16px; font-weight: 800; font-size: 16px; text-transform: uppercase; letter-spacing: 1px; cursor: pointer; box-shadow: 0 5px 0 #1E1410, inset 0 3px 0 rgba(255,255,255,0.35); transition: transform 90ms ease, filter 90ms ease, box-shadow 90ms ease; transform: skewX(-6deg); display: inline-flex; align-items: center; justify-content: center; width: 100%; max-width: 220px; color: #111827; background: #F3F4F6; }
.btn.primary { background: #22C55E; color: #fff; }
.btn.danger { background: #EF4444; color: #fff; }
.btn.warn { background: #F59E0B; color: #fff; }
.btn:active { transform: skewX(-6deg) translateY(3px); box-shadow: 0 2px 0 #1E1410, inset 0 2px 0 rgba(255,255,255,0.25); }
.btn:disabled { opacity: 0.6; cursor: not-allowed; filter: grayscale(0.5); }
.stack { display: flex; flex-direction: column; gap: 10px; align-items: center; width: 100%; pointer-events: auto; }
.hud { pointer-events: auto; display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
@media (max-width: 560px) { .hud { flex-direction: column; align-items: stretch; } }
.chip { display: inline-flex; align-items: center; gap: 8px; padding: 7px 14px; border-radius: 20px; font-weight: 800; font-size: 14px; box-shadow: 0 4px 0 rgba(0,0,0,0.15); }
.alive { background: #22C55E; color: #fff; border: 2px solid #15803D; }
.timer { background: #F59E0B; color: #fff; border: 2px solid #B45309; font-size: 16px; }
.holder { background: rgba(255,255,255,0.2); border: 2px solid rgba(255,255,255,0.4); color: #fff; font-size: 13px; padding: 5px 12px; border-radius: 14px; }
.throw-wrap { display: flex; flex-direction: column; align-items: center; gap: 6px; pointer-events: auto; }
#btnThrow { max-width: 150px; font-size: 15px; padding: 10px; }
.target-picker { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; pointer-events: auto; }
.target-btn { width: 44px; height: 44px; border-radius: 50%; border: 3px solid transparent; background: rgba(255,255,255,0.2); color: #111; font-weight: 800; font-size: 13px; cursor: pointer; box-shadow: 0 4px 0 rgba(0,0,0,0.15); }
.target-btn.active { background: #fff; box-shadow: 0 0 0 4px rgba(255,255,255,0.6); border-color: #1E1410; }
#joystick { position: absolute; left: max(12px, env(safe-area-inset-left)); bottom: max(12px, env(safe-area-inset-bottom)); width: 130px; height: 130px; pointer-events: auto; touch-action: none; z-index: 20; }
.joy-base { width: 100%; height: 100%; border: 3px solid rgba(255,255,255,0.85); border-radius: 50%; background: rgba(255,255,255,0.18); backdrop-filter: blur(2px); box-shadow: 0 8px 24px rgba(68,38,8,0.32), inset 0 0 18px rgba(255,255,255,0.22); position: relative; }
.joy-ring { position: absolute; inset: 16%; border: 1.5px solid rgba(255,255,255,0.4); border-radius: 50%; pointer-events: none; }
.joy-thumb { position: absolute; left: 50%; top: 50%; width: 56px; height: 56px; border-radius: 50%; border: 2.5px solid #fff; box-shadow: 0 5px 12px rgba(90,14,10,0.45), inset 0 3px 6px rgba(255,168,160,0.65); transform: translate(-50%,-50%); pointer-events: none; transition: transform 110ms ease-out; }
.joy-thumb.active { transition: none; transform: translate(-50%,-50%) scale(0.94); }
.standing { display: flex; justify-content: space-between; padding: 6px 10px; border-bottom: 1px solid rgba(255,255,255,0.2); color: #fff; font-size: 14px; }
.countdown { font-size: 64px; font-weight: 900; color: #1A4D09; text-shadow: -3px -3px 0 #111, 3px -3px 0 #111, -3px 3px 0 #111, 3px 3px 0 #111; pointer-events: none; }
.go { color: #5CE61E; text-shadow: -3px -3px 0 #1A4D09, 3px -3px 0 #1A4D09, -3px 3px 0 #1A4D09, 3px 3px 0 #1A4D09, 0 6px 0 #246E0D, 0 10px 0 #143B07; animation: goPop 0.85s cubic-bezier(0.18,1.35,0.32,1) forwards; }
@keyframes goPop { 0%{opacity:0;transform:scale(0.35) rotate(-8deg);} 24%{opacity:1;transform:scale(1.16) rotate(-2deg);} 42%{opacity:1;transform:scale(1) rotate(-3deg);} 78%{opacity:1;transform:scale(1.04) rotate(-2deg);} 100%{opacity:0;transform:scale(1.38) rotate(2deg);} `
;

/* ---------------- DOM & inisialisasi ---------------- */
function el(tag: string, cls?: string): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  return e;
}

const styleEl = el('style');
styleEl.textContent = gameCSS;
document.head.appendChild(styleEl);

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ui = el('div', 'ui'); ui.id = 'ui';
document.body.appendChild(ui);

const startScreen = el('div', 'screen');
const startCard = el('div', 'card');
const title = el('h1'); title.textContent = 'Desert Bomb Arena';
const subtitle = el('p'); subtitle.textContent = 'Oper-operan bom di arena gurun. Pelempar bom yang tersisa sebagai pemenang terakhir.';
const btnPlay = el('button', 'btn primary'); btnPlay.textContent = 'MULAI';
startCard.append(title, subtitle, btnPlay);
startScreen.append(startCard);
ui.append(startScreen);

const countScreen = el('div', 'screen hidden'); countScreen.id = 'countdown-screen';
const countBig = el('div', 'countdown'); countBig.id = 'countdown-number';
countScreen.append(countBig);
ui.append(countScreen);

const hud = el('div', 'hud hidden'); hud.id = 'hud';
const hudLeft = el('div');
const chipAlive = el('div', 'chip alive'); chipAlive.textContent = 'Hidup: 4 / 4';
const chipTimer = el('div', 'chip timer hidden'); chipTimer.textContent = 'Bom: 0.0s';
const chipHolder = el('div', 'holder'); chipHolder.textContent = '';
hudLeft.append(chipAlive, chipTimer, chipHolder);
const hudRight = el('div');
const btnPause = el('button', 'btn danger'); btnPause.textContent = 'PAUSE';
const throwWrap = el('div', 'throw-wrap');
const btnThrow = el('button', 'btn warn'); btnThrow.id = 'btnThrow'; btnThrow.textContent = 'THROW';
const targetPicker = el('div', 'target-picker');
throwWrap.append(btnThrow, targetPicker);
hudRight.append(btnPause, throwWrap);
hud.append(hudLeft, hudRight);
ui.append(hud);

const pauseMenu = el('div', 'screen hidden');
const pauseCard = el('div', 'card');
const pauseTitle = el('h1'); pauseTitle.textContent = 'DIJEDA';
const btnResume = el('button', 'btn primary'); btnResume.textContent = 'LANJUTKAN';
const btnRestart = el('button', 'btn warn'); btnRestart.textContent = 'MAIN LAGI';
const btnMenu = el('button', 'btn secondary'); btnMenu.textContent = 'KE MENU';
pauseCard.append(pauseTitle, btnResume, btnRestart, btnMenu);
pauseMenu.append(pauseCard);
ui.append(pauseMenu);

const winBoard = el('div', 'screen hidden'); winBoard.id = 'win-board';
const winCard = el('div', 'card');
const winTitle = el('h1'); winTitle.textContent = 'PEMENANG';
const winWinner = el('p'); winWinner.style.fontSize = '20px'; winWinner.style.fontWeight = '800'; winWinner.style.margin = '8px 0 4px';
const winTime = el('p'); winTime.style.fontSize = '14px'; winTime.style.opacity = '0.9';
const winList = el('div'); winList.style.textAlign = 'left'; winList.style.marginTop = '10px';
const winBtns = el('div', 'stack');
const winBtnRestart = el('button', 'btn warn'); winBtnRestart.textContent = 'MAIN LAGI';
const winBtnMenu = el('button', 'btn secondary'); winBtnMenu.textContent = 'KE MENU';
winBtns.append(winBtnRestart, winBtnMenu);
winCard.append(winTitle, winWinner, winTime, winList, winBtns);
winBoard.append(winCard);
ui.append(winBoard);

const joystick = el('div', ''); joystick.id = 'joystick';
const joyBase = el('div', 'joy-base');
const joyRing = el('div', 'joy-ring');
const joyThumb = el('div', 'joy-thumb');
joyBase.append(joyRing, joyThumb);
joystick.append(joyBase);
document.body.appendChild(joystick);

/* ---------------- state & input ---------------- */
const state = newGameState();
const renderer = new GameRenderer(canvas);
renderer.resize(canvas.clientWidth || 960, canvas.clientHeight || 540);

let raf = 0;
let lastTime = performance.now();
let paused = false;
let throwRequested = false;
let joystickVec = { x: 0, y: 0 };
let keys = new Set<string>();
let lastTickTime = -1;
let audioStarted = false;

function startAudio(): void {
  if (!audioStarted) { audio.resume(); audioStarted = true; }
}
document.body.addEventListener('pointerdown', startAudio, { once: true });
document.body.addEventListener('keydown', startAudio, { once: true });

function hideAll(): void {
  [startScreen, countScreen, hud, pauseMenu, winBoard].forEach((e) => e.classList.add('hidden'));
}

function buildTargetButtons(): void {
  targetPicker.innerHTML = '';
  const targets = getSelectableTargets(state);
  for (const id of targets) {
    const b = el('button', 'target-btn');
    b.textContent = FIGHTER_SHORT[id];
    if (id === state.selectedTarget) b.classList.add('active');
    if (!canThrowBomb(state)) (b as HTMLButtonElement).disabled = true;
    b.addEventListener('click', () => {
      audio.play('ui-click');
      selectTarget(state, id);
      syncUI();
    });
    targetPicker.append(b);
  }
}

function syncUI(): void {
  const uiState = getUiState(state);
  hideAll();
  if (uiState.phase === 'MENU' && !paused) {
    startScreen.classList.remove('hidden');
  } else if (uiState.phase === 'COUNTDOWN' || uiState.goFlash > 0) {
    countScreen.classList.remove('hidden');
    countBig.className = uiState.countdown > 0 ? 'countdown' : 'countdown go';
    countBig.textContent = uiState.countdown > 0 ? String(Math.ceil(uiState.countdown)) : 'GO!';
  }
  if ((uiState.phase === 'PLAYING' || uiState.phase === 'EXPLODING') && !paused) {
    hud.classList.remove('hidden');
    chipAlive.textContent = `Hidup: ${uiState.aliveCount} / ${uiState.totalCount}`;
    if (uiState.bombTimeLeft != null) {
      chipTimer.classList.remove('hidden');
      chipTimer.textContent = `Bom: ${uiState.bombTimeLeft.toFixed(1)}s`;
    } else {
      chipTimer.classList.add('hidden');
    }
    if (uiState.bombHolderId) {
      chipHolder.textContent = `Pegang bom: ${FIGHTER_SHORT[uiState.bombHolderId]}`;
      chipHolder.style.borderColor = FIGHTER_COLORS[uiState.bombHolderId];
      chipHolder.style.color = FIGHTER_COLORS[uiState.bombHolderId];
    } else {
      chipHolder.textContent = '';
    }
    (btnThrow as HTMLButtonElement).disabled = !canThrowBomb(state);
    buildTargetButtons();
  }
  if (paused && uiState.phase !== 'MENU' && uiState.phase !== 'FINISHED') {
    pauseMenu.classList.remove('hidden');
  }
  if (uiState.phase === 'FINISHED' && uiState.result) {
    const r = uiState.result;
    winWinner.textContent = r.winnerId ? `${FIGHTER_SHORT[r.winnerId]} menang!` : 'Pemenang';
    winWinner.style.color = FIGHTER_COLORS[r.winnerId] ?? '#fff';
    const sec = Math.max(0, Math.round(r.durationMs / 1000));
    winTime.textContent = `Waktu: ${sec} detik`;
    winList.innerHTML = '';
    for (const s of r.standings) {
      const row = el('div', 'standing');
      row.innerHTML = `<span style="color:${s.color};font-weight:800">${s.place}. ${s.shortName}</span> <span style="opacity:0.8">${s.alive ? 'selamat' : 'tamat'}</span>`;
      winList.append(row);
    }
    winBoard.classList.remove('hidden');
  }
}

function setPaused(p: boolean): void {
  paused = p;
  if (p) audio.resume();
  syncUI();
}

/* input: keyboard */
window.addEventListener('keydown', (e) => {
  if (paused) { if (e.code === 'Escape') { setPaused(false); } return; }
  if (e.code === 'Escape') { audio.play('ui-click'); setPaused(true); return; }
  keys.add(e.code);
  if (e.code === 'Space') { e.preventDefault(); throwRequested = true; }
  if (e.code === 'KeyT') { throwRequested = true; }
  if (e.code === 'KeyQ' || e.code === 'Tab') {
    e.preventDefault();
    audio.play('ui-click');
    toggleTarget(state);
    syncUI();
  }
});
window.addEventListener('keyup', (e) => { keys.delete(e.code); });

/* input: joystick (touch + mouse, pointer capture) */
let activePointerId: number | null = null;
function updateJoystick(clientX: number, clientY: number): void {
  const r = joyBase.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const max = r.width * 0.31;
  let dx = clientX - cx;
  let dy = clientY - cy;
  const d = Math.hypot(dx, dy);
  if (d > max) { dx = (dx / d) * max; dy = (dy / d) * max; }
  const vx = dx / max;
  const vy = -(dy / max); // layar y bawah, world y atas
  joyThumb.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  joyThumb.classList.add('active');
  joystickVec = { x: vx, y: vy };
}
function releaseJoystick(): void {
  activePointerId = null;
  joyThumb.style.transform = 'translate(-50%,-50%)';
  joyThumb.classList.remove('active');
  joystickVec = { x: 0, y: 0 };
}
joyBase.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  startAudio();
  joyBase.setPointerCapture(e.pointerId);
  activePointerId = e.pointerId;
  updateJoystick(e.clientX, e.clientY);
});
window.addEventListener('pointermove', (e) => {
  if (activePointerId === null || e.pointerId !== activePointerId) return;
  e.preventDefault();
  updateJoystick(e.clientX, e.clientY);
});
joyBase.addEventListener('pointerup', (e) => {
  if (activePointerId !== null && e.pointerId === activePointerId) {
    if (joyBase.hasPointerCapture(e.pointerId)) joyBase.releasePointerCapture(e.pointerId);
    releaseJoystick();
  }
});
joyBase.addEventListener('pointercancel', releaseJoystick);
joyBase.addEventListener('lostpointercapture', releaseJoystick);
joyBase.addEventListener('contextmenu', (e) => e.preventDefault());

/* tombol UI */
btnPlay.addEventListener('click', () => {
  audio.play('ui-click');
  startAudio();
  resetGame(state);
  startGame(state);
  paused = false;
  syncUI();
});
btnPause.addEventListener('click', () => { audio.play('ui-click'); setPaused(true); });
btnResume.addEventListener('click', () => { audio.play('ui-click'); setPaused(false); });
btnRestart.addEventListener('click', () => {
  audio.play('ui-click');
  resetGame(state);
  startGame(state);
  paused = false;
  syncUI();
});
btnMenu.addEventListener('click', () => {
  audio.play('ui-click');
  resetGame(state);
  paused = false;
  syncUI();
});
btnThrow.addEventListener('click', () => {
  audio.play('ui-click');
  throwRequested = true;
});
winBtnRestart.addEventListener('click', () => {
  audio.play('ui-click');
  resetGame(state);
  startGame(state);
  paused = false;
  syncUI();
});
winBtnMenu.addEventListener('click', () => {
  audio.play('ui-click');
  resetGame(state);
  paused = false;
  syncUI();
});

/* loop */
function handleEvent(ev: GameEvent): void {
  switch (ev.type) {
    case 'throw': audio.play('bomb-throw'); break;
    case 'catch': audio.play('bomb-catch'); break;
    case 'explode': audio.play('bomb-explode'); state.shake = 0.35; break;
    case 'eliminated': audio.play('eliminated'); break;
    case 'victory': audio.play('victory'); break;
    case 'countdown': if (ev.value > 0) audio.play('countdown'); break;
    case 'go': break;
  }
}

function loop(now: number): void {
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  if (!paused) {
    if (throwRequested) {
      throwRequested = false;
      const evs = executeThrow(state);
      if (evs) evs.forEach(handleEvent);
    }
    for (const ev of aiUpdate(state, dt)) handleEvent(ev);
    for (const ev of advanceTimers(state, dt)) handleEvent(ev);
    applyPlayerInput(state, dt, joystickVec.x, joystickVec.y, keys);
    updateParticles(state, dt);
    tickShockwaves(state, dt);
    const b = state.bomb;
    if (b && !b.flying && b.holderId) {
      const holder = state.fighters.find((f) => f.id === b.holderId);
      if (holder) { b.curX = holder.x; b.curY = holder.y; }
    }
    if (b && state.phase === 'PLAYING' && b.timeLeft > 0 && b.fuseDuration > 0) {
      const t = Math.ceil(b.timeLeft);
      if (t !== lastTickTime) { lastTickTime = t; audio.tick(b.timeLeft, b.fuseDuration); }
    } else {
      lastTickTime = -1;
    }
    state.shake = Math.max(0, state.shake - dt * 2.5);
  }
  renderer.render(state);
  syncUI();
  raf = requestAnimationFrame(loop);
}

renderer.render(state);
syncUI();
raf = requestAnimationFrame(loop);

/* resize responsive */
window.addEventListener('resize', () => {
  renderer.resize(canvas.clientWidth, canvas.clientHeight);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) setPaused(true);
});
