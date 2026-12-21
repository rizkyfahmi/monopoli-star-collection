import type {
  PlayerId,
  Fighter,
  Bomb,
  GameEvent,
  GameState,
  UiState,
} from './types';
import {
  ARENA_CX,
  ARENA_CY,
  ARENA_RADIUS,
  ELIMINATION_MARGIN,
  COUNTDOWN_SECONDS,
  GO_FLASH_SECONDS,
  PLAYER_MAX_SPEED,
  AI_MAX_SPEED,
  BOMB_FUSE_MIN,
  BOMB_FUSE_MAX,
  BOMB_THROW_SPEED,
  AI_MIN_HOLD,
  AI_MAX_HOLD,
} from './config';

export const FIGHTER_IDS: PlayerId[] = [
  'player-1', 'player-2', 'player-3', 'player-4',
];

export const FIGHTER_NAMES: Record<PlayerId, string> = {
  'player-1': 'Merah',
  'player-2': 'Biru',
  'player-3': 'Hijau',
  'player-4': 'Kuning',
};

export const FIGHTER_SHORT: Record<PlayerId, string> = {
  'player-1': 'Merah',
  'player-2': 'Biru',
  'player-3': 'Hijau',
  'player-4': 'Kuning',
};

export const FIGHTER_COLORS: Record<PlayerId, string> = {
  'player-1': '#EF4444',
  'player-2': '#3B82F6',
  'player-3': '#22C55E',
  'player-4': '#F59E0B',
};

export const FIGHTER_DARK: Record<PlayerId, string> = {
  'player-1': '#B91C1C',
  'player-2': '#1D4ED8',
  'player-3': '#15803D',
  'player-4': '#B45309',
};

export const FIGHTER_LIGHT: Record<PlayerId, string> = {
  'player-1': '#FCA5A5',
  'player-2': '#93C5FD',
  'player-3': '#86EFAC',
  'player-4': '#FCD34D',
};

export const FIGHTER_OUTLINE: Record<PlayerId, string> = {
  'player-1': '#FECACA',
  'player-2': '#BFDBFE',
  'player-3': '#BBF7D0',
  'player-4': '#FDE68A',
};

export const PLAYER_ID: PlayerId = 'player-1';

export const AI_IDS: PlayerId[] = ['player-2', 'player-3', 'player-4'];

export const DEFAULT_AI_STYLE: Record<PlayerId, number> = {
  'player-1': 0,
  'player-2': 0,
  'player-3': 1,
  'player-4': 2,
};

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function dist(a: number, b: number, c: number, d: number): number {
  return Math.hypot(a - c, b - d);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function rand(min: number, max: number): number {
  return Math.random() * (max - min) + min;
}

export function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function clampToArena(x: number, y: number): { x: number; y: number } {
  const dx = x - ARENA_CX;
  const dy = y - ARENA_CY;
  const d = Math.hypot(dx, dy);
  if (d > ARENA_RADIUS - ELIMINATION_MARGIN) {
    const scale = (ARENA_RADIUS - ELIMINATION_MARGIN) / Math.max(d, 0.001);
    return { x: ARENA_CX + dx * scale, y: ARENA_CY + dy * scale };
  }
  return { x, y };
}

export function isInsideArena(x: number, y: number): boolean {
  const dx = x - ARENA_CX;
  const dy = y - ARENA_CY;
  return Math.hypot(dx, dy) <= ARENA_RADIUS - 0.05;
}

export function newFighter(id: PlayerId, sx: number, sy: number): Fighter {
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
    x: sx,
    y: sy,
    vx: 0,
    vy: 0,
    facing: 0,
    radius: 0.44,
    alive: true,
    outAge: 0,
    survivedMs: null,
    place: null,
    hitFlash: 0,
    squash: 0,
    squashAngle: 0,
    bobPhase: rand(0, Math.PI * 2),
    aiStyle: DEFAULT_AI_STYLE[id],
    aiTimer: 0,
    aiOffset: rand(0, Math.PI * 2),
    aiHoldTimer: 0,
    targeted: false,
  };
}

export function newBomb(holderId: PlayerId | null): Bomb {
  const fuseDuration = rand(BOMB_FUSE_MIN, BOMB_FUSE_MAX);
  return {
    id: 'bomb-1',
    holderId,
    targetId: null,
    fuseDuration,
    timeLeft: fuseDuration,
    flying: false,
    flightStart: { x: 0, y: 0 },
    flightEnd: { x: 0, y: 0 },
    flightProgress: 0,
    flightDuration: 1.0,
    curX: 0,
    curY: 0,
  };
}

export function newGameState(): GameState {
  const positions: Record<PlayerId, { x: number; y: number }> = {
    'player-1': { x: ARENA_CX, y: ARENA_CY + 0.9 },
    'player-2': { x: ARENA_CX - 0.7, y: ARENA_CY - 0.9 },
    'player-3': { x: ARENA_CX + 0.7, y: ARENA_CY - 0.6 },
    'player-4': { x: ARENA_CX, y: ARENA_CY - 0.1 },
  };
  return {
    phase: 'MENU',
    countdown: COUNTDOWN_SECONDS,
    goFlash: 0,
    clockSec: 0,
    fighters: FIGHTER_IDS.map((id) => newFighter(id, positions[id].x, positions[id].y)),
    bomb: null,
    selectedTarget: null,
    explosion: null,
    particles: [],
    shockwaves: [],
    shake: 0,
    result: null,
  };
}

export function resetFighters(state: GameState): void {
  const positions: Record<PlayerId, { x: number; y: number }> = {
    'player-1': { x: ARENA_CX, y: ARENA_CY + 0.9 },
    'player-2': { x: ARENA_CX - 0.7, y: ARENA_CY - 0.9 },
    'player-3': { x: ARENA_CX + 0.7, y: ARENA_CY - 0.6 },
    'player-4': { x: ARENA_CX, y: ARENA_CY - 0.1 },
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

export function resetGame(state: GameState): void {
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

function spawnBombAt(state: GameState, holderId: PlayerId | null): void {
  state.bomb = newBomb(holderId);
  if (holderId) {
    const holder = state.fighters.find((f) => f.id === holderId);
    if (holder) {
      state.bomb.curX = holder.x;
      state.bomb.curY = holder.y;
    }
  }
}

export function startGame(state: GameState): void {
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

function startMatch(state: GameState): void {
  state.phase = 'PLAYING';
  state.clockSec = 0;
  state.bomb = null;
  state.selectedTarget = null;
  state.explosion = null;
  state.particles = [];
  state.shockwaves = [];
  state.shake = 0;
  // Give bomb to a random living fighter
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
        id: f.id,
        name: f.name,
        colorName: f.colorName,
        shortName: f.shortName,
        isHuman: f.isHuman,
        color: f.color,
        darkColor: f.darkColor,
        lightColor: f.lightColor,
        alive: f.alive,
        survivedMs: f.survivedMs ?? state.clockSec * 1000,
        place: f.place ?? (f.alive ? 1 : 4 - i),
      }))
      .sort((a, b) => (b.place ?? 999) - (a.place ?? 999)),
  };
}

export function advanceTimers(state: GameState, dt: number): GameEvent[] {
  const events: GameEvent[] = [];
  state.clockSec += dt;
  for (const f of state.fighters) {
    if (f.alive) {
      f.bobPhase += dt * 3;
      if (f.bobPhase > Math.PI * 2) f.bobPhase -= Math.PI * 2;
      f.aiTimer += dt;
      if (f.aiHoldTimer > 0) {
        f.aiHoldTimer -= dt;
      }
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

  let ex: number, ey: number;
  if (bomb.flying) {
    ex = bomb.curX;
    ey = bomb.curY;
  } else if (bomb.holderId) {
    const h = state.fighters.find((f) => f.id === bomb.holderId);
    ex = h ? h.x : ARENA_CX;
    ey = h ? h.y : ARENA_CY;
  } else {
    ex = ARENA_CX;
    ey = ARENA_CY;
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

  state.explosion = {
    x: ex,
    y: ey,
    radius: 0,
    life: 0.8,
    maxLife: 0.8,
    victimId: victim ? victim.id : null,
  };

  state.shake = 0.35;

  const particleCount = 36;
  for (let i = 0; i < particleCount; i++) {
    const angle = (i / particleCount) * Math.PI * 2;
    const speed = rand(1.2, 3.2);
    state.particles.push({
      x: ex,
      y: ey,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: rand(0.5, 1.1),
      maxLife: 1.1,
      size: rand(0.08, 0.22),
      color: ['#FFD814', '#FF847A', '#EF4444', '#F59E0B'][randInt(0, 3)],
      gravity: 2.5,
      kind: 'ember',
      rotation: rand(0, Math.PI * 2),
      spin: rand(-4, 4),
    });
  }

  state.shockwaves.push({
    x: ex,
    y: ey,
    radius: 0,
    maxRadius: 2.4,
    life: 0,
    maxLife: 0.5,
    color: '#FFD814',
    lineWidth: 3,
  });

  events.push({ type: 'tick', timeLeft: 0 });
  events.push({ type: 'explode', victimId: victim ? victim.id : 'player-1' });

  return events;
}

export function getBombHolderName(state: GameState): string | null {
  if (!state.bomb || !state.bomb.holderId) return null;
  const f = state.fighters.find((f) => f.id === state.bomb!.holderId);
  return f ? f.shortName : null;
}

export function getAliveCount(state: GameState): number {
  return state.fighters.filter((f) => f.alive).length;
}

export function getTotalCount(state: GameState): number {
  return state.fighters.length;
}

export function getPlayerId(): PlayerId {
  return PLAYER_ID;
}

export function getPlayer(state: GameState): Fighter | undefined {
  return state.fighters.find((f) => f.id === PLAYER_ID);
}

export function getLivingIds(state: GameState): PlayerId[] {
  return state.fighters.filter((f) => f.alive).map((f) => f.id);
}

export function getSelectableTargets(state: GameState): PlayerId[] {
  const me = PLAYER_ID;
  return state.fighters.filter((f) => f.alive && f.id !== me).map((f) => f.id);
}

export function selectTarget(state: GameState, targetId: PlayerId | null): void {
  for (const f of state.fighters) f.targeted = false;
  state.selectedTarget = targetId;
  if (targetId) {
    const t = state.fighters.find((f) => f.id === targetId);
    if (t) t.targeted = true;
  }
}

export function toggleTarget(state: GameState): void {
  const targets = getSelectableTargets(state);
  if (targets.length === 0) return;
  const currentIdx = state.selectedTarget ? targets.indexOf(state.selectedTarget) : -1;
  const nextIdx = (currentIdx + 1) % targets.length;
  selectTarget(state, targets[nextIdx]);
}

export function canThrowBomb(state: GameState): boolean {
  const b = state.bomb;
  return !!b && !b.flying && !!b.holderId && b.holderId === PLAYER_ID;
}

export function throwBombToTarget(state: GameState, targetId: PlayerId): void {
  const b = state.bomb;
  if (!b || b.flying || !b.holderId || b.holderId !== PLAYER_ID) return;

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
  eventsPush(state, { type: 'throw' });
  state.selectedTarget = null;
  for (const f of state.fighters) f.targeted = false;
}

function eventsPush(state: GameState, event: GameEvent): void {
  // Events are returned by advanceTimers; this is a placeholder for direct calls
  // In the component loop we collect events from advanceTimers return value.
  // For direct throw calls outside the loop, we store on state temporarily.
  (state as GameState & { __pendingEvent?: GameEvent }).__pendingEvent = event;
}

export function popPendingEvent(state: GameState): GameEvent | undefined {
  const s = state as GameState & { __pendingEvent?: GameEvent };
  const e = s.__pendingEvent;
  s.__pendingEvent = undefined;
  return e;
}

export function aiUpdate(state: GameState, dt: number): GameEvent[] {
  const events: GameEvent[] = [];
  if (state.phase !== 'PLAYING') return events;

  for (const f of state.fighters) {
    if (!f.isHuman && f.alive) {
      f.aiTimer += dt;
      if (f.aiTimer > 2.0) {
        const angle = rand(0, Math.PI * 2);
        const r = rand(0.5, ARENA_RADIUS - 1.2);
        const tx = ARENA_CX + Math.cos(angle) * r;
        const ty = ARENA_CY + Math.sin(angle) * r;
        const speed = AI_MAX_SPEED;
        const dx = tx - f.x;
        const dy = ty - f.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.05) {
          f.vx = (dx / d) * speed;
          f.vy = (dy / d) * speed;
          f.facing = Math.atan2(dy, dx);
        }
        f.aiTimer = 0;
      } else {
        f.vx *= Math.pow(3.85, dt);
        f.vy *= Math.pow(3.85, dt);
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        const clamped = clampToArena(f.x, f.y);
        f.x = clamped.x;
        f.y = clamped.y;
      }
    }
  }

  const b = state.bomb;
  if (b && !b.flying && b.holderId) {
    if (AI_IDS.includes(b.holderId)) {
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

export function applyPlayerPhysics(state: GameState, dt: number): void {
  const player = state.fighters.find((f) => f.id === PLAYER_ID);
  if (!player || !player.alive) return;
  player.vx *= Math.pow(3.85, dt);
  player.vy *= Math.pow(3.85, dt);
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  const clamped = clampToArena(player.x, player.y);
  player.x = clamped.x;
  player.y = clamped.y;
}

export function applyPlayerInput(
  state: GameState,
  dt: number,
  joystickVx: number,
  joystickVy: number,
  keys: Set<string>,
): { throwRequested: boolean } {
  const player = state.fighters.find((f) => f.id === PLAYER_ID);
  if (!player || !player.alive || state.phase !== 'PLAYING') {
    return { throwRequested: false };
  }

  let dx = 0, dy = 0;
  if (Math.abs(joystickVx) > 0.1 || Math.abs(joystickVy) > 0.1) {
    dx = joystickVx;
    dy = joystickVy;
  } else {
    if (keys.has('KeyW') || keys.has('ArrowUp')) dy -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) dy += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) dx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) dx += 1;
    const len = Math.hypot(dx, dy);
    if (len > 0) { dx /= len; dy /= len; }
  }

  if (dx !== 0 || dy !== 0) {
    const speed = PLAYER_MAX_SPEED;
    player.vx += dx * speed * 0.3;
    player.vy += dy * speed * 0.3;
    player.facing = Math.atan2(dy, dx);
  }

  applyPlayerPhysics(state, dt);

  const throwRequested = (keys.has('Space') || keys.has('KeyT')) && canThrowBomb(state);
  return { throwRequested };
}

export function executeThrow(state: GameState): GameEvent[] | undefined {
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

export function getUiState(state: GameState): UiState {
  const b = state.bomb;
  return {
    phase: state.phase,
    countdown: state.countdown,
    goFlash: state.goFlash,
    aliveCount: getAliveCount(state),
    totalCount: getTotalCount(state),
    bombTimeLeft: b ? b.timeLeft : null,
    bombFuseDuration: b ? b.fuseDuration : null,
    bombHolderId: b ? b.holderId : null,
    bombFlying: b ? b.flying : false,
    fighters: state.fighters.map((f) => ({
      id: f.id,
      name: f.name,
      colorName: f.colorName,
      shortName: f.shortName,
      isHuman: f.isHuman,
      color: f.color,
      darkColor: f.darkColor,
      alive: f.alive,
      targeted: f.targeted,
      holdingBomb: b ? b.holderId === f.id : false,
    })),
    selectedTarget: state.selectedTarget,
    result: state.result,
    playerAlive: state.fighters.find((f) => f.id === PLAYER_ID)?.alive ?? false,
  };
}
