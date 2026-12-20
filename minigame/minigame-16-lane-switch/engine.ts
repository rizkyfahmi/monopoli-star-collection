import type {
  Player,
  Enemy,
  GameState,
  GameEvent,
  PlayerId,
  LaneSwitchUiState,
  MoveMap,
} from './types';
import {
  CONFIG,
  PLAYER_BLUEPRINTS,
  randomEnemyColor,
  makeRng,
  clamp,
  lerp,
  LANES,
  LANE_WIDTH,
  laneCenterY,
  createDefaultInput,
} from './config';

const COUNTDOWN_SECONDS = CONFIG.COUNTDOWN_SECONDS;
const GO_FLASH_SECONDS = CONFIG.GO_FLASH_SECONDS;
const PLAYER_SPEED = CONFIG.PLAYER_SPEED;
const LANE_SWITCH_SPEED = CONFIG.LANE_SWITCH_SPEED;
const MAX_TILT = CONFIG.MAX_TILT;
const TILT_RETURN_SPEED = CONFIG.TILT_RETURN_SPEED;
const START_HP = CONFIG.START_HP;
const MAX_HP = CONFIG.MAX_HP;
const CAMERA_MAX_SPEED = CONFIG.CAMERA_MAX_SPEED;
const SPAWN_AHEAD = CONFIG.SPAWN_AHEAD;
const SPAWN_MAX_AHEAD = CONFIG.SPAWN_MAX_AHEAD;
const SPAWN_INTERVAL_BASE = CONFIG.SPAWN_INTERVAL_BASE;
const SPAWN_INTERVAL_MIN = CONFIG.SPAWN_INTERVAL_MIN;
const DIFFICULTY_INCREASE_PER_METER = CONFIG.DIFFICULTY_INCREASE_PER_METER;
const ENEMY_BASE_SPEED = CONFIG.ENEMY_BASE_SPEED;
const ENEMY_MAX_SPEED = CONFIG.ENEMY_MAX_SPEED;
const ENEMY_SPEED_VARIANCE = CONFIG.ENEMY_SPEED_VARIANCE;
const PARTICLE_LIFE = CONFIG.PARTICLE_LIFE;
const PARTICLE_COUNT_CRASH = CONFIG.PARTICLE_COUNT_CRASH;
const SCORE_PER_METER = CONFIG.SCORE_PER_METER;
const SCORE_NEAR_MISS = CONFIG.SCORE_NEAR_MISS;
const CULL_BEHIND = CONFIG.CULL_BEHIND;
const CULL_AHEAD = CONFIG.CULL_AHEAD;
const PLAYER_COLLISION_LENGTH = CONFIG.PLAYER_COLLISION_LENGTH;
const PLAYER_COLLISION_WIDTH = CONFIG.PLAYER_COLLISION_WIDTH;
const COLLISION_MARGIN_X = CONFIG.COLLISION_MARGIN_X;
const COLLISION_MARGIN_Y = CONFIG.COLLISION_MARGIN_Y;
const NEAR_MISS_THRESHOLD = CONFIG.NEAR_MISS_THRESHOLD;
const SPAWN_CLOSING_REF = CONFIG.SPAWN_CLOSING_REF;
const LANE_STEP_COOLDOWN = CONFIG.LANE_STEP_COOLDOWN;
const LANE_HOLD_COOLDOWN = CONFIG.LANE_HOLD_COOLDOWN;
const ANALOG_THRESHOLD = CONFIG.ANALOG_THRESHOLD;

const ENEMY_TYPES = CONFIG.ENEMY_TYPES;

export class LaneSwitchEngine {
  state: GameState;
  private events: GameEvent[] = [];
  private rng: () => number;
  private playerCount: number;
  private spawnTimer: { nextSpawnX: number; nextSpawnDist: number };
  private nextEnemyId = 1;
  private lastMaxDistance = 0;
  private nearMissTracked = new Set<number>();
  private lastPress: Record<PlayerId, -1 | 0 | 1>;
  private moveCooldown: Record<PlayerId, number>;
  private holdTimer: Record<PlayerId, number> = { 'player-1': 0, 'player-2': 0, 'player-3': 0, 'player-4': 0 };

  private seed: number;

  constructor(playerCount = 4, seed?: number) {
    this.playerCount = clamp(playerCount, 2, 4);
    // Tiap pertandingan memakai pola lalu lintas berbeda; seed tetap hanya untuk bot perekam.
    this.seed = (seed ?? (Math.random() * 0x7fffffff)) >>> 0 || 1;
    this.rng = makeRng(this.seed);
    this.spawnTimer = { nextSpawnX: 0, nextSpawnDist: 0 };
    this.lastPress = { 'player-1': 0, 'player-2': 0, 'player-3': 0, 'player-4': 0 };
    this.moveCooldown = { 'player-1': 0, 'player-2': 0, 'player-3': 0, 'player-4': 0 };
    this.state = this.createInitialState(null);
  }

  private createInitialState(rematch: PlayerId[] | null): GameState {
    const roster = rematch
      ? PLAYER_BLUEPRINTS.filter((bp) => rematch.includes(bp.id))
      : PLAYER_BLUEPRINTS.slice(0, this.playerCount);
    const players: Player[] = roster.map((bp) => ({
      id: bp.id,
      name: bp.name,
      color: bp.color,
      outline: bp.outline,
      deepColor: bp.deepColor,
      shortName: bp.shortName,
      targetLane: bp.startLane,
      y: laneCenterY(bp.startLane),
      vy: 0,
      tilt: 0,
      hp: START_HP,
      maxHp: MAX_HP,
      alive: true,
      distance: 0,
      score: 0,
    }));

    return {
      phase: 'COUNTDOWN',
      countdown: COUNTDOWN_SECONDS,
      goFlash: 0,
      players,
      enemies: [],
      particles: [],
      cameraX: 0,
      maxDistance: 0,
      elapsed: 0,
      winnerId: null,
      rematch,
      resumePhase: null,
    };
  }

  /** Mulai ulang. `rematch` = hanya pemain yang seri (kosong = semua pemain). */
  restart(rematch: PlayerId[] | null = null): void {
    this.seed = ((this.seed * 1664525 + 1013904223) >>> 0) || 1;
    this.rng = makeRng(this.seed);
    this.nextEnemyId = 1;
    this.lastMaxDistance = 0;
    this.nearMissTracked.clear();
    this.spawnTimer = { nextSpawnX: 0, nextSpawnDist: 0 };
    this.lastPress = { 'player-1': 0, 'player-2': 0, 'player-3': 0, 'player-4': 0 };
    this.moveCooldown = { 'player-1': 0, 'player-2': 0, 'player-3': 0, 'player-4': 0 };
    this.holdTimer = { 'player-1': 0, 'player-2': 0, 'player-3': 0, 'player-4': 0 };
    this.state = this.createInitialState(rematch && rematch.length >= 2 ? rematch : null);
  }

  /** Jeda / lanjut: engine berhenti memperbarui selama PAUSED. */
  pause(): void {
    const s = this.state;
    if (s.phase !== 'PLAYING' && s.phase !== 'COUNTDOWN') return;
    s.resumePhase = s.phase;
    s.phase = 'PAUSED';
  }

  resume(): void {
    const s = this.state;
    if (s.phase !== 'PAUSED') return;
    s.phase = s.resumePhase ?? 'PLAYING';
    s.resumePhase = null;
  }

  getUiState(): LaneSwitchUiState {
    return {
      phase: this.state.phase,
      countdown: this.state.countdown,
      goFlash: this.state.goFlash,
      players: this.state.players.map(p => ({
        id: p.id,
        name: p.name,
        shortName: p.shortName,
        color: p.color,
        outline: p.outline,
        deepColor: p.deepColor,
        hp: p.hp,
        maxHp: p.maxHp,
        alive: p.alive,
        distance: p.distance,
        score: p.score,
      })),
      distance: Math.floor(this.state.maxDistance),
      winnerId: this.state.winnerId,
      rematch: this.state.rematch,
    };
  }

  /** Update game state */
  update(dt: number, input: MoveMap): GameEvent[] {
    this.events = [];
    const s = this.state;

    if (s.phase === 'COUNTDOWN') {
      this.updateCountdown(dt);
    } else if (s.phase === 'PLAYING') {
      this.updatePlaying(dt, input);
    }

    // Clean up culled entities
    this.cullEntities();

    return this.events;
  }

  private updateCountdown(dt: number): void {
    const s = this.state;
    s.countdown -= dt;
    s.elapsed += dt;

    const prevCount = Math.ceil(s.countdown + dt);
    const currCount = Math.ceil(s.countdown);

    if (currCount !== prevCount && currCount >= 1) {
      this.events.push({ type: 'countdown', value: currCount });
    }

    if (s.countdown <= 0) {
      s.phase = 'PLAYING';
      s.goFlash = GO_FLASH_SECONDS;
      this.events.push({ type: 'go' });
      // Initialize spawn timer
      this.spawnTimer.nextSpawnX = s.cameraX + SPAWN_AHEAD;
      this.spawnTimer.nextSpawnDist = SPAWN_AHEAD;
    }
  }

  private updatePlaying(dt: number, input: MoveMap): void {
    const s = this.state;
    s.elapsed += dt;
    s.goFlash = Math.max(0, s.goFlash - dt);

    // Update players
    this.updatePlayers(dt, input);

    // Update camera
    this.updateCamera(dt);

    // Spawn enemies
    this.spawnEnemies();

    // Update enemies
    this.updateEnemies(dt);

    // Check collisions
    this.checkCollisions();

    // Update particles
    this.updateParticles(dt);

    // Update max distance & score
    this.updateDistanceAndScore();

    // Check game over
    this.checkGameOver();
  }

  private isLaneSwitchBlocked(player: Player, targetLane: number, dir: -1 | 1): boolean {
    const targetY = laneCenterY(targetLane);
    for (const other of this.state.players) {
      if (other.id === player.id || !other.alive) continue;
      if (Math.abs(other.distance - player.distance) >= PLAYER_COLLISION_LENGTH) continue;

      // Block if another car already targets/claims the destination lane.
      if (other.targetLane === targetLane) return true;
      // Block if another car physically overlaps the destination lane or swept path.
      if (Math.abs(other.y - targetY) < PLAYER_COLLISION_WIDTH) return true;
      if (dir > 0 && other.y > player.y && other.y - PLAYER_COLLISION_WIDTH < targetY) return true;
      if (dir < 0 && other.y < player.y && other.y + PLAYER_COLLISION_WIDTH > targetY) return true;
    }
    return false;
  }

  private updatePlayers(dt: number, input: MoveMap): void {
    const s = this.state;
    const alive = s.players.filter((p) => p.alive);
    const minDist = Math.max(0, s.cameraX - 1.8);
    const maxDist = s.cameraX + 5.6;

    // 1. Longitudinal movement (forward/backward) with solid bumper-to-bumper blocking.
    const prevDist = new Map<PlayerId, number>();
    const desiredDist = new Map<PlayerId, number>();
    for (const player of alive) {
      const move = input[player.id];
      let forward = PLAYER_SPEED;
      if (move) {
        if (move.y < -ANALOG_THRESHOLD) forward = PLAYER_SPEED * 1.8;
        else if (move.y > ANALOG_THRESHOLD) forward = -PLAYER_SPEED * 0.75;
      }
      prevDist.set(player.id, player.distance);
      desiredDist.set(player.id, clamp(player.distance + forward * dt, minDist, maxDist));
    }

    // Order cars back-to-front so chains of cars stack cleanly against road bounds.
    const ordered = [...alive].sort((a, b) => {
      const da = prevDist.get(a.id)!;
      const db = prevDist.get(b.id)!;
      if (da !== db) return da - db;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });

    const lowerBound = new Map<PlayerId, number>();
    const upperBound = new Map<PlayerId, number>();
    for (const p of ordered) {
      lowerBound.set(p.id, minDist);
      upperBound.set(p.id, maxDist);
    }

    for (let i = 0; i < ordered.length; i++) {
      const behind = ordered[i];
      for (let j = i + 1; j < ordered.length; j++) {
        const front = ordered[j];
        if (Math.abs(behind.y - front.y) >= PLAYER_COLLISION_WIDTH) continue;
        lowerBound.set(front.id, Math.max(lowerBound.get(front.id)!, lowerBound.get(behind.id)! + PLAYER_COLLISION_LENGTH));
      }
    }
    for (let i = ordered.length - 1; i >= 0; i--) {
      const front = ordered[i];
      for (let j = i - 1; j >= 0; j--) {
        const behind = ordered[j];
        if (Math.abs(behind.y - front.y) >= PLAYER_COLLISION_WIDTH) continue;
        upperBound.set(behind.id, Math.min(upperBound.get(behind.id)!, upperBound.get(front.id)! - PLAYER_COLLISION_LENGTH));
      }
    }
    for (const p of ordered) {
      desiredDist.set(p.id, clamp(desiredDist.get(p.id)!, lowerBound.get(p.id)!, upperBound.get(p.id)!));
    }

    const cruise = PLAYER_SPEED * dt;
    for (let iter = 0; iter < ordered.length; iter++) {
      let changed = false;
      for (let i = 0; i < ordered.length; i++) {
        for (let j = i + 1; j < ordered.length; j++) {
          const behind = ordered[i];
          const front = ordered[j];
          if (Math.abs(behind.y - front.y) >= PLAYER_COLLISION_WIDTH) continue;

          const bDist = desiredDist.get(behind.id)!;
          const fDist = desiredDist.get(front.id)!;
          const overlap = PLAYER_COLLISION_LENGTH - (fDist - bDist);
          if (overlap <= 1e-6) continue;

          const bLow = lowerBound.get(behind.id)!;
          const bHigh = upperBound.get(behind.id)!;
          const fLow = lowerBound.get(front.id)!;
          const fHigh = upperBound.get(front.id)!;

          // Attribute closing motion relative to cruising speed so a faster/reversing car
          // stops at the other car's bumper instead of passing through or shoving it.
          const bClose = Math.max(0, (bDist - prevDist.get(behind.id)!) - cruise);
          const fClose = Math.max(0, cruise - (fDist - prevDist.get(front.id)!));
          const totalClose = bClose + fClose;
          const bShare = totalClose > 1e-6 ? bClose / totalClose : 0.5;
          const fShare = 1 - bShare;

          let nextB = bDist - overlap * bShare;
          let nextF = fDist + overlap * fShare;

          if (nextB < bLow) {
            nextF += bLow - nextB;
            nextB = bLow;
          }
          if (nextF > fHigh) {
            nextB -= nextF - fHigh;
            nextF = fHigh;
          }
          nextB = clamp(nextB, bLow, bHigh);
          nextF = clamp(nextF, fLow, fHigh);

          if (Math.abs(nextB - bDist) > 1e-6 || Math.abs(nextF - fDist) > 1e-6) {
            desiredDist.set(behind.id, nextB);
            desiredDist.set(front.id, nextF);
            changed = true;
          }
        }
      }
      if (!changed) break;
    }

    for (const player of alive) {
      player.distance = desiredDist.get(player.id)!;
    }

    // 2. Lane switch input (blocked if another car occupies the destination lane/path).
    for (const player of alive) {
      const move = input[player.id];
      const desired = (move && move.x > ANALOG_THRESHOLD ? 1 : move && move.x < -ANALOG_THRESHOLD ? -1 : 0) as -1 | 0 | 1;

      this.moveCooldown[player.id] = Math.max(0, this.moveCooldown[player.id] - dt);

      // Step one lane per trigger; holding steps repeatedly with cooldown (no multi-lane jump).
      const prev = this.lastPress[player.id];
      const risingEdge = desired !== 0 && prev !== desired;
      const holdStep = desired !== 0 && prev === desired;
      // Tekan baru: langsung pindah satu jalur. Ditahan: lanjut satu jalur lagi tiap jeda lebih panjang.
      const holdReady = holdStep && this.holdTimer[player.id] <= 0;
      this.holdTimer[player.id] = desired === 0 || risingEdge ? LANE_HOLD_COOLDOWN : Math.max(0, this.holdTimer[player.id] - dt);
      if ((risingEdge || holdReady) && this.moveCooldown[player.id] <= 0) {
        if (holdReady) this.holdTimer[player.id] = LANE_HOLD_COOLDOWN;
        const newTarget = clamp(player.targetLane + desired, 0, LANES - 1);
        if (newTarget !== player.targetLane) {
          if (this.isLaneSwitchBlocked(player, newTarget, desired as -1 | 1)) {
            player.tilt = desired * MAX_TILT * 0.3;
            this.moveCooldown[player.id] = LANE_STEP_COOLDOWN;
          } else {
            player.targetLane = newTarget;
            player.tilt = desired * MAX_TILT;
            this.moveCooldown[player.id] = LANE_STEP_COOLDOWN;
            this.events.push({ type: 'lane-change', id: player.id, lane: newTarget });
          }
        } else if (risingEdge) {
          this.moveCooldown[player.id] = LANE_STEP_COOLDOWN;
        }
      }
      this.lastPress[player.id] = desired;
    }

    // 3. Smooth lateral movement with solid blocking so cars cannot cross through each other.
    for (const player of alive) {
      const targetY = laneCenterY(player.targetLane);
      const dy = targetY - player.y;

      if (Math.abs(dy) > 0.01) {
        const step = Math.sign(dy) * Math.min(Math.abs(dy), LANE_SWITCH_SPEED * dt);
        let nextY = player.y + step;
        let blocker: Player | null = null;

        for (const other of alive) {
          if (other.id === player.id) continue;
          if (Math.abs(other.distance - player.distance) >= PLAYER_COLLISION_LENGTH) continue;

          if (step > 0 && (other.y > player.y || (other.y === player.y && other.id > player.id))) {
            const limit = other.y - PLAYER_COLLISION_WIDTH;
            if (nextY > limit) {
              nextY = Math.max(player.y, limit);
              blocker = other;
            }
          } else if (step < 0 && (other.y < player.y || (other.y === player.y && other.id < player.id))) {
            const limit = other.y + PLAYER_COLLISION_WIDTH;
            if (nextY < limit) {
              nextY = Math.min(player.y, limit);
              blocker = other;
            }
          }
        }

        nextY = clamp(nextY, laneCenterY(0), laneCenterY(LANES - 1));
        player.vy = dt > 0 ? (nextY - player.y) / dt : 0;
        player.y = nextY;

        if (blocker) {
          const dir = step > 0 ? 1 : -1;
          const blockerMovingAway =
            dir > 0 ? blocker.targetLane > player.targetLane : blocker.targetLane < player.targetLane;
          if (!blockerMovingAway) {
            // Return cleanly to the previous lane instead of staying pinned between lanes.
            player.targetLane = clamp(player.targetLane - dir, 0, LANES - 1);
          }
        }
      } else {
        player.y = targetY;
        player.vy = 0;
      }

      // Return tilt to 0
      if (Math.abs(player.tilt) > 0.01) {
        player.tilt = lerp(player.tilt, 0, TILT_RETURN_SPEED * dt);
      } else {
        player.tilt = 0;
      }
    }
  }

  private updateCamera(dt: number): void {
    const s = this.state;
    // Constant auto-scroll; players control their own position on screen.
    const targetX = s.cameraX + PLAYER_SPEED * dt;

    const dx = targetX - s.cameraX;
    const maxMove = CAMERA_MAX_SPEED * dt;
    if (Math.abs(dx) > maxMove) {
      s.cameraX += Math.sign(dx) * maxMove;
    } else {
      s.cameraX = targetX;
    }
  }

  private spawnEnemies(): void {
    const s = this.state;
    const camX = s.cameraX;

    while (this.spawnTimer.nextSpawnX <= camX + SPAWN_MAX_AHEAD) {
      this.spawnEnemy(this.spawnTimer.nextSpawnX);
      
      // Next spawn distance increases with difficulty
      const difficulty = 1 + s.maxDistance * DIFFICULTY_INCREASE_PER_METER;
      const interval = Math.max(SPAWN_INTERVAL_MIN, SPAWN_INTERVAL_BASE / difficulty);
      const distance = interval * SPAWN_CLOSING_REF; // jarak antar-musuh = selang waktu kedatangan x kecepatan mendekat
      
      this.spawnTimer.nextSpawnX += distance * (0.7 + this.rng() * 0.6); // Variance
    }
  }

  private spawnEnemy(atX: number): void {
    const s = this.state;
    
    // Pick random lane
    const lane = Math.floor(this.rng() * LANES);
    
    // Only cars come from the opposite direction
    const type = 'car' as const;
    const typeData = ENEMY_TYPES[type];
    
    // Speed based on difficulty
    const difficulty = 1 + s.maxDistance * DIFFICULTY_INCREASE_PER_METER;
    const baseSpeed = lerp(ENEMY_BASE_SPEED, ENEMY_MAX_SPEED, Math.min(1, difficulty * 0.3));
    const speed = baseSpeed + (this.rng() - 0.5) * 2 * ENEMY_SPEED_VARIANCE;
    
    const enemy: Enemy = {
      id: this.nextEnemyId++,
      lane,
      x: atX,
      y: laneCenterY(lane),
      speed,
      width: typeData.width,
      height: typeData.height,
      type,
      color: randomEnemyColor(this.rng, typeData.color),
    };
    
    s.enemies.push(enemy);
    this.events.push({ type: 'spawn-enemy', enemyId: enemy.id, lane });
  }

  private updateEnemies(dt: number): void {
    const s = this.state;

    // Move enemies per lane from front to back so faster traffic cannot pass through slower cars ahead.
    for (let lane = 0; lane < LANES; lane++) {
      const inLane = s.enemies
        .filter((e) => e.lane === lane && e.x > -9000)
        .sort((a, b) => b.x - a.x);

      let ahead: Enemy | null = null;
      for (const enemy of inLane) {
        enemy.x += enemy.speed * dt;
        enemy.y = laneCenterY(enemy.lane); // Keep centered in lane

        if (ahead) {
          const minGap = (ahead.width + enemy.width) / 2 + 0.2;
          if (enemy.x > ahead.x - minGap) {
            enemy.x = ahead.x - minGap;
            enemy.speed = Math.min(enemy.speed, ahead.speed);
          }
        }
        ahead = enemy;
      }
    }
  }

  private checkCollisions(): void {
    const s = this.state;

    for (const player of s.players) {
      if (!player.alive) continue;

      for (const enemy of s.enemies) {
        const dx = Math.abs(enemy.x - player.distance);
        const dy = Math.abs(enemy.y - player.y);

        // Use actual positions so mid-lane-switch collisions are detected.
        if (dx < (enemy.width / 2 + 0.38 + COLLISION_MARGIN_X) &&
            dy < (enemy.height / 2 + 0.28 + COLLISION_MARGIN_Y)) {
          this.handleCrash(player, enemy);
          continue;
        }

        if (dx < NEAR_MISS_THRESHOLD &&
            dy < LANE_WIDTH * 0.55 &&
            !this.nearMissTracked.has(enemy.id) &&
            enemy.x < player.distance) {
          this.nearMissTracked.add(enemy.id);
          player.score += SCORE_NEAR_MISS;
          this.events.push({ type: 'overtake', id: player.id, value: SCORE_NEAR_MISS });
        }
      }
    }
  }

  private handleCrash(player: Player, enemy: Enemy): void {
    player.hp = Math.max(0, player.hp - 1);
    this.spawnCrashParticles(player.distance, player.y, player.color);

    this.events.push({
      type: 'crash',
      id: player.id,
      value: player.hp,
      enemyId: enemy.id,
    });

    // Remove enemy and give brief invulnerability by nudging player back without passing through cars behind.
    enemy.x = -9999;
    const minDist = Math.max(0, this.state.cameraX - 1.8);
    let knockbackDist = Math.max(minDist, player.distance - 2.5);
    for (const other of this.state.players) {
      if (other.id === player.id || !other.alive) continue;
      if (Math.abs(other.y - player.y) < PLAYER_COLLISION_WIDTH && other.distance <= player.distance) {
        knockbackDist = Math.max(knockbackDist, other.distance + PLAYER_COLLISION_LENGTH);
      }
    }
    player.distance = knockbackDist;

    if (player.hp <= 0) {
      player.alive = false;
      this.events.push({ type: 'eliminate', id: player.id });
    }
  }

  private spawnCrashParticles(x: number, y: number, color: string): void {
    const s = this.state;
    for (let i = 0; i < PARTICLE_COUNT_CRASH; i++) {
      const angle = this.rng() * Math.PI * 2;
      // Satuan dunia per detik (1 jalur = 1 satuan); sebelumnya dalam "piksel" sehingga percikan lenyap seketika.
      const speed = 1.4 + this.rng() * 3.2;
      s.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: PARTICLE_LIFE,
        maxLife: PARTICLE_LIFE,
        color,
        size: 2 + this.rng() * 4,
      });
    }
  }

  private updateParticles(dt: number): void {
    const s = this.state;
    for (const p of s.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - Math.min(1, 2.2 * dt);
      p.vy *= 1 - Math.min(1, 2.2 * dt);
      p.life -= dt;
    }
    // Remove dead particles
    s.particles = s.particles.filter(p => p.life > 0);
  }

  private updateDistanceAndScore(): void {
    const s = this.state;
    let maxDist = 0;
    
    for (const player of s.players) {
      if (player.alive) {
        maxDist = Math.max(maxDist, player.distance);
        // Score per meter
        // Just track distance for score
      }
    }
    
    if (maxDist > this.lastMaxDistance) {
      const gain = Math.floor(maxDist - this.lastMaxDistance);
      for (const player of s.players) {
        if (player.alive) {
          player.score += gain * SCORE_PER_METER;
        }
      }
      this.lastMaxDistance = maxDist;
    }
    s.maxDistance = maxDist;
  }

  private checkGameOver(): void {
    const s = this.state;
    const alivePlayers = s.players.filter((p) => p.alive);
    if (alivePlayers.length > 1) return;

    s.phase = 'GAME_OVER';
    s.rematch = null;
    if (alivePlayers.length === 1) {
      // Pemain terakhir yang bertahan menang, berapa pun skornya.
      s.winnerId = alivePlayers[0].id;
      this.events.push({ type: 'victory', id: s.winnerId });
      return;
    }

    // Semua gugur bersamaan: skor tertinggi menang, lalu jarak terjauh. Seri sungguhan -> rematch pemain yang seri.
    const ranked = [...s.players].sort((a, b) => b.score - a.score || b.distance - a.distance);
    const best = ranked[0];
    const tied = ranked.filter((p) => p.score === best.score && Math.abs(p.distance - best.distance) < 0.05);
    if (tied.length > 1) {
      s.winnerId = null;
      s.rematch = tied.map((p) => p.id);
    } else {
      s.winnerId = best.id;
      this.events.push({ type: 'victory', id: best.id });
    }
  }

  private cullEntities(): void {
    const s = this.state;
    const camX = s.cameraX;
    
    // Cull enemies behind camera
    s.enemies = s.enemies.filter(e => e.x > camX - CULL_BEHIND);
    
    // Cull particles
    s.particles = s.particles.filter(p => 
      p.x > camX - CULL_BEHIND && p.x < camX + CULL_AHEAD
    );
  }

  /** Get game state for bot */
  getState(): GameState {
    return this.state;
  }
}

export { createDefaultInput };

