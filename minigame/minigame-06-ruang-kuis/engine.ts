import type { Cause, GameEvent, GameState, MatchResult, MoveMap, Player, PlayerId, UiState } from './types';
import {
  COUNTDOWN_SECONDS,
  FLOOR_ROWS,
  FLOOR_TOP,
  OPTION_COUNT,
  PLAYER_BLUEPRINTS,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  REBUILD_RISE,
  REBUILD_START,
  REBUILD_WAVE,
  REVEAL_SECONDS,
  ROOM_H,
  ROOM_W,
  TILE_GAP,
  TILE_H,
  TILE_W,
  TILE_X0,
  TILE_Y,
  isTopHalfPlayer,
  roundSeconds,
  spawnForSeat,
} from './config';
import type { PlayerBlueprint } from './config';
import { makeQuestion } from './questions';
import { START_GO_SECONDS } from '../startSequence';

const TAU = Math.PI * 2;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const tileLeft = (index: number): number => TILE_X0 + index * (TILE_W + TILE_GAP);

/** Petak jawaban yang diinjak (dilihat dari titik tengah badan), -1 bila di luar. */
export const tileAt = (x: number, y: number): number => {
  if (y < TILE_Y || y > TILE_Y + TILE_H) return -1;
  for (let i = 0; i < OPTION_COUNT; i += 1) {
    if (x >= tileLeft(i) && x <= tileLeft(i) + TILE_W) return i;
  }
  return -1;
};

/**
 * Seberapa jauh bagian lantai di ketinggian `centerY` sudah naik lagi (0..1) pada
 * detik ke-`age` fase REVEAL. Bagian paling bawah naik duluan, merambat ke atas.
 */
export const rebuildProgress = (centerY: number, age: number): number => {
  const delay = ((ROOM_H - centerY) / (ROOM_H - FLOOR_TOP)) * REBUILD_WAVE;
  return clamp((age - REBUILD_START - delay) / REBUILD_RISE, 0, 1);
};

/** Titik tengah (sumbu y) baris lantai ke-`row` di luar petak. */
export const floorRowCenter = (row: number): number =>
  FLOOR_TOP + ((row + 0.5) * (ROOM_H - FLOOR_TOP)) / FLOOR_ROWS;

/** Titik tengah petak jawaban (sumbu y), dipakai bersama untuk gambar dan aturan jatuh. */
export const TILE_CENTER_Y = TILE_Y + TILE_H / 2;

const lineup = (playerCount: number): PlayerBlueprint[] =>
  PLAYER_BLUEPRINTS.slice(0, clamp(playerCount, 2, 4));

/** Seluruh aturan permainan. Tidak menyentuh DOM, canvas, ataupun audio. */
export class QuizEngine {
  state: GameState;

  private events: GameEvent[] = [];
  private lastCountdown = 0;
  private lastTick = 0;
  private readonly used = new Set<string>();
  private readonly playerCount: number;

  constructor(playerCount = 4) {
    this.playerCount = playerCount;
    this.state = this.createState(lineup(playerCount), null);
  }

  restart(): void {
    this.state = this.createState(lineup(this.playerCount), null);
  }

  private createState(
    list: PlayerBlueprint[],
    rematch: PlayerId[] | null,
    keep: Map<PlayerId, { x: number; y: number }> | null = null,
  ): GameState {
    this.lastCountdown = 0;
    this.used.clear();
    return {
      phase: 'COUNTDOWN',
      countdown: COUNTDOWN_SECONDS,
      goFlash: 0,
      clockMs: 0,
      round: 1,
      timeLeft: roundSeconds(1),
      duration: roundSeconds(1),
      revealAge: 0,
      question: makeQuestion(1, this.used),
      blown: [],
      players: list.map(({ spawn, ...info }) => {
        const pos = keep?.get(info.id) ?? spawnForSeat(info.id, this.playerCount, spawn);
        return {
          ...info,
          // Rematch: karakter tetap di tempat terakhirnya, tidak dikembalikan ke titik awal.
          x: pos.x,
          y: pos.y,
          vx: 0,
        vy: 0,
        facing: -Math.PI / 2,
        walkPhase: 0,
        alive: true,
        survivedMs: null,
        outRound: null,
        cause: null,
        fallAge: 0,
      };
      }),
      particles: [],
      result: null,
      tied: null,
      rematch,
      shake: 0,
    };
  }

  update(deltaSeconds: number, moves: MoveMap): GameEvent[] {
    const dt = clamp(deltaSeconds, 0, 0.05);
    const { state } = this;
    this.events = [];

    if (state.phase === 'COUNTDOWN') {
      // Hitung mundur: semua karakter diam sampai permainan resmi dimulai.
      this.holdPlayers();
      state.countdown = Math.max(0, state.countdown - dt);
      const shown = Math.ceil(state.countdown);
      if (shown > 0 && shown !== this.lastCountdown) {
        this.lastCountdown = shown;
        this.events.push({ type: 'countdown', value: shown });
      }
      if (state.countdown <= 0) {
        state.goFlash = START_GO_SECONDS;
        this.openQuestion();
      }
      return this.events;
    }

    state.goFlash = Math.max(0, state.goFlash - dt);
    state.shake *= Math.exp(-6 * dt);
    this.updateEffects(dt);

    if (state.phase === 'QUESTION') {
      const step = Math.min(dt, state.timeLeft);
      state.clockMs += step * 1000;
      state.timeLeft -= step;
      this.movePlayers(dt, moves);
      this.separatePlayers();
      const second = Math.ceil(state.timeLeft);
      if (second <= 3 && second > 0 && second !== this.lastTick) {
        this.lastTick = second;
        this.events.push({ type: 'tick', value: second });
      }
      if (state.timeLeft <= 1e-9) this.resolveRound();
    } else if (state.phase === 'REVEAL') {
      state.revealAge += dt;
      // Analog tetap hidup: pemain boleh bergerak sambil lantai terbuka dan dibangun ulang.
      this.movePlayers(dt, moves);
      this.separatePlayers();
      this.dropPlayersOverHoles();
      if (state.revealAge >= REVEAL_SECONDS) this.afterReveal();
    }
    return this.events;
  }

  getUiState(): UiState {
    const { state } = this;
    return {
      phase: state.phase,
      countdown: state.countdown,
      goFlash: state.goFlash,
      result: state.result,
      rematch: state.rematch ? state.players.map((p) => p.shortName) : null,
      players: state.players.map(({ id, name, color, outline, alive }) => ({ id, name, color, outline, alive })),
    };
  }

  private openQuestion(): void {
    const { state } = this;
    state.phase = 'QUESTION';
    state.duration = roundSeconds(state.round);
    state.timeLeft = state.duration;
    state.blown = [];
    this.lastTick = 0;
    this.events.push({ type: 'question' });
  }

  /** Waktu habis: petak salah meledak, lantai di luar petak terbuka. */
  private resolveRound(): void {
    const { state } = this;
    state.timeLeft = 0;
    state.phase = 'REVEAL';
    state.revealAge = 0;
    this.events.push({ type: 'floor-open' });
    state.shake = 5;

    let fell = false;
    for (const player of state.players) {
      if (!player.alive) continue;
      const tile = tileAt(player.x, player.y);
      if (tile === state.question.correct) continue;
      const cause: Cause = tile < 0 ? 'fell' : 'exploded';
      player.alive = false;
      player.cause = cause;
      player.survivedMs = state.clockMs;
      player.outRound = state.round;
      player.fallAge = 0;
      if (cause === 'fell') fell = true;
    }

    // Semua petak jawaban yang salah meledak, ada pemainnya ataupun tidak.
    state.blown = Array.from({ length: OPTION_COUNT }, (_, i) => i).filter(
      (i) => i !== state.question.correct,
    );
    for (const tile of state.blown) this.spawnBlast(tile);
    if (state.blown.length > 0) {
      state.shake = 11;
      this.events.push({ type: 'explode' });
    }
    if (fell) this.events.push({ type: 'fall' });
    if (state.players.some((p) => p.alive)) this.events.push({ type: 'survive' });
  }

  private afterReveal(): void {
    const { state } = this;
    const alive = state.players.filter((p) => p.alive);

    if (alive.length === 0) {
      // Semua yang tersisa gugur di detik yang sama: seri, rematch hanya mereka.
      const last = state.players.filter((p) => p.outRound === state.round).map((p) => p.id);
      if (last.length > 1) {
        const list = PLAYER_BLUEPRINTS.filter((p) => last.includes(p.id));
        const keep = new Map(state.players.map((p) => [p.id, { x: p.x, y: p.y }]));
        this.state = this.createState(list, last, keep);
        return;
      }
      this.finish(last[0]);
    } else if (alive.length === 1) {
      this.finish(alive[0].id);
    } else {
      state.round += 1;
      state.question = makeQuestion(state.round, this.used);
      this.openQuestion();
    }
  }

  private finish(winnerId: PlayerId): void {
    this.state.result = this.buildResult(winnerId);
    this.state.phase = 'FINISHED';
    this.events.push({ type: 'victory' });
  }

  private buildResult(winnerId: PlayerId): MatchResult {
    const standings = this.state.players
      .map((p) => ({
        id: p.id,
        name: p.name,
        shortName: p.shortName,
        color: p.color,
        survivedMs: p.survivedMs ?? this.state.clockMs,
        alive: p.alive,
        outRound: p.outRound,
        cause: p.cause,
      }))
      .sort((a, b) => Number(b.id === winnerId) - Number(a.id === winnerId) || b.survivedMs - a.survivedMs);
    return { winnerId, rounds: this.state.round, standings };
  }

  /**
   * Selama lantai terbuka / dibangun ulang, hanya petak jawaban yang benar yang kokoh.
   * Bagian lain baru bisa diinjak setelah naik cukup tinggi; sebelum itu pemain jatuh.
   */
  private dropPlayersOverHoles(): void {
    const { state } = this;
    let fell = false;
    for (const player of state.players) {
      if (!player.alive) continue;
      const tile = tileAt(player.x, player.y);
      if (tile === state.question.correct) continue;
      const centerY =
        tile >= 0
          ? TILE_CENTER_Y
          : floorRowCenter(
              clamp(
                Math.floor(((player.y - FLOOR_TOP) / (ROOM_H - FLOOR_TOP)) * FLOOR_ROWS),
                0,
                FLOOR_ROWS - 1,
              ),
            );
      if (rebuildProgress(centerY, state.revealAge) >= 0.5) continue;
      player.alive = false;
      player.cause = 'fell';
      player.survivedMs = state.clockMs;
      player.outRound = state.round;
      player.fallAge = 0;
      fell = true;
    }
    if (fell) this.events.push({ type: 'fall' });
  }

  /** Mengunci semua karakter di tempat (dipakai selama hitung mundur). */
  private holdPlayers(): void {
    for (const player of this.state.players) {
      player.vx = 0;
      player.vy = 0;
    }
  }

  private movePlayers(dt: number, moves: MoveMap): void {
    for (const player of this.state.players) {
      if (!player.alive) continue;
      const move = moves[player.id];
      const length = Math.hypot(move.x, move.y);
      const scale = length > 1 ? 1 / length : 1;
      const blend = 1 - Math.exp(-(length > 0.02 ? 9 : 11) * dt);
      player.vx += (move.x * scale * PLAYER_SPEED - player.vx) * blend;
      player.vy += (move.y * scale * PLAYER_SPEED - player.vy) * blend;
      player.x += player.vx * dt;
      player.y += player.vy * dt;
      this.keepInside(player);

      const speed = Math.hypot(player.vx, player.vy);
      if (speed > 0.15) {
        let delta = (Math.atan2(player.vy, player.vx) - player.facing) % TAU;
        if (delta > Math.PI) delta -= TAU;
        if (delta < -Math.PI) delta += TAU;
        player.facing += delta * (1 - Math.exp(-12 * dt));
        player.walkPhase += speed * dt * 3.8;
      }
    }
  }

  private keepInside(player: Player): void {
    player.x = clamp(player.x, PLAYER_RADIUS, ROOM_W - PLAYER_RADIUS);
    player.y = clamp(player.y, FLOOR_TOP + PLAYER_RADIUS * 0.6, ROOM_H - PLAYER_RADIUS);
  }

  private separatePlayers(): void {
    const alive = this.state.players.filter((p) => p.alive);
    for (let i = 0; i < alive.length; i += 1) {
      for (let j = i + 1; j < alive.length; j += 1) {
        const a = alive[i];
        const b = alive[j];
        // Pemain layar atas dan layar bawah berada di layar terpisah sehingga tidak saling dorong.
        if (isTopHalfPlayer(a.id, this.playerCount) !== isTopHalfPlayer(b.id, this.playerCount)) {
          continue;
        }
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distance = Math.hypot(dx, dy);
        const overlap = PLAYER_RADIUS * 1.7 - distance;
        if (overlap <= 0 || distance < 0.0001) continue;
        const push = overlap / 2 / distance;
        a.x -= dx * push;
        a.y -= dy * push;
        b.x += dx * push;
        b.y += dy * push;
        this.keepInside(a);
        this.keepInside(b);
      }
    }
  }

  private spawnBlast(tile: number): void {
    const cx = tileLeft(tile) + TILE_W / 2;
    const cy = TILE_Y + TILE_H / 2;
    const colors = ['#FFF3C4', '#FFB13D', '#F2541B', '#4B5563'];
    for (let i = 0; i < 46; i += 1) {
      const angle = Math.random() * TAU;
      const speed = 1 + Math.random() * 5;
      const life = 0.5 + Math.random() * 0.7;
      this.state.particles.push({
        x: cx + (Math.random() - 0.5) * TILE_W * 0.6,
        y: cy + (Math.random() - 0.5) * TILE_H * 0.6,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life,
        maxLife: life,
        size: 0.06 + Math.random() * 0.14,
        color: colors[i % colors.length],
      });
    }
  }

  private updateEffects(dt: number): void {
    const { state } = this;
    for (const player of state.players) if (!player.alive) player.fallAge += dt;
    for (const particle of state.particles) {
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= Math.exp(-2.6 * dt);
      particle.vy *= Math.exp(-2.6 * dt);
    }
    state.particles = state.particles.filter((p) => p.life > 0);
  }
}
