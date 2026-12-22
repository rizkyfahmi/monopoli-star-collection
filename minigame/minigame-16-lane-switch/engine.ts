import { paintSlot } from '../slotColors';
import type { SlotColors } from '../slotColors';
import { fx } from '../renderQuality';
import {
  CONFIG,
  PLAYER_BLUEPRINTS,
  clamp,
  createDefaultInput,
  escalation,
  lerp,
  makeRng,
  pickEnemyType,
  shortestAngle,
} from './config';
import type {
  Enemy,
  GameEvent,
  GameState,
  LaneSwitchUiState,
  MoveMap,
  Particle,
  ParticleKind,
  Player,
  PlayerId,
} from './types';
import { ROAD_BOTTOM, ROAD_TOP } from './types';

const TAU = Math.PI * 2;
const SOLVER_ITERATIONS = 3;

/** Status adu dorong satu pasang mobil yang sedang bersentuhan. */
interface PairState {
  /** Indeks pihak yang ngalah: 0 = mobil pertama, 1 = mobil kedua, -1 = belum ada. */
  loser: -1 | 0 | 1;
  /** Sisa penguncian pihak yang ngalah (cooldown agar tidak bolak-balik tiap frame). */
  hold: number;
  /** Sisa jeda efek/suara benturan. */
  bumpCooldown: number;
  /** Nomor sentuhan beruntun; dipakai memutus seri secara bergantian. */
  episode: number;
  contact: boolean;
  touched: boolean;
}

export class LaneSwitchEngine {
  state: GameState;
  private events: GameEvent[] = [];
  private rng: () => number;
  /** RNG efek visual terpisah: pola lalu lintas tidak ikut berubah oleh efek. */
  private fxRng: () => number;
  private playerCount: number;
  /** Warna per slot dari lobi; undefined = warna bawaan game (kuning, biru, merah, hijau). */
  private readonly colors: SlotColors;
  private seed: number;
  private nextEnemyId = 1;
  private nextWaveX = 0;
  /** Titik tengah koridor lolos gelombang terakhir (agar koridor berkelanjutan & dapat dijangkau). */
  private corridorY = 2;
  private lastCameraX = 0;
  private pairs = new Map<number, PairState>();
  private credit: number[] = [0, 0, 0, 0];
  private skidTimer: number[] = [0, 0, 0, 0];

  constructor(playerCount = 4, seed?: number, colors?: SlotColors) {
    this.playerCount = clamp(playerCount, 2, 4);
    // Array warna yang lebih pendek dari jumlah pemain diabaikan seluruhnya agar tidak tercampur dengan warna bawaan.
    this.colors = colors && colors.length >= this.playerCount ? colors : undefined;
    // Tiap pertandingan memakai pola lalu lintas berbeda; seed tetap hanya untuk bot perekam.
    this.seed = (seed ?? Math.random() * 0x7fffffff) >>> 0 || 1;
    this.rng = makeRng(this.seed);
    this.fxRng = makeRng(this.seed ^ 0x9e3779b9);
    this.state = this.createInitialState(null);
  }

  private resetRuntime(): void {
    this.rng = makeRng(this.seed);
    this.fxRng = makeRng(this.seed ^ 0x9e3779b9);
    this.nextEnemyId = 1;
    this.nextWaveX = 0;
    this.corridorY = 2;
    this.lastCameraX = 0;
    this.pairs.clear();
    this.credit = [0, 0, 0, 0];
    this.skidTimer = [0, 0, 0, 0];
  }

  private createInitialState(rematch: PlayerId[] | null): GameState {
    // Warnai SEMUA slot berdasar indeks aslinya dulu, baru disaring: warna pemain N tidak bergeser
    // saat rematch hanya mengikutsertakan pemain yang seri.
    const painted = PLAYER_BLUEPRINTS.map((bp, index) => paintSlot(bp, this.colors, index));
    const roster = rematch
      ? painted.filter((bp) => rematch.includes(bp.id))
      : painted.slice(0, this.playerCount);
    const n = roster.length;
    const players: Player[] = roster.map((bp, index) => ({
      id: bp.id,
      name: bp.name,
      color: bp.color,
      outline: bp.outline,
      deepColor: bp.deepColor,
      shortName: bp.shortName,
      x: CONFIG.START_REL,
      // Sebar rata dari atas ke bawah jalan.
      y: ((index + 0.5) * (ROAD_BOTTOM - ROAD_TOP)) / n,
      vx: 0,
      vy: 0,
      kx: 0,
      ky: 0,
      angle: 0,
      brake: 0,
      speed: 0,
      slip: 0,
      invuln: 0,
      ix: 0,
      iy: 0,
      mag: 0,
      hp: CONFIG.START_HP,
      maxHp: CONFIG.MAX_HP,
      alive: true,
      distance: CONFIG.START_REL,
      score: 0,
    }));

    return {
      phase: 'COUNTDOWN',
      countdown: CONFIG.COUNTDOWN_SECONDS,
      goFlash: 0,
      players,
      enemies: [],
      particles: [],
      cameraX: 0,
      scrollSpeed: CONFIG.SCROLL_BASE,
      pressure: 0,
      maxDistance: 0,
      elapsed: 0,
      winnerId: null,
      rematch,
      resumePhase: null,
    };
  }

  /** Mulai ulang. `rematch` = hanya pemain yang seri (kosong = semua pemain). */
  restart(rematch: PlayerId[] | null = null): void {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0 || 1;
    this.resetRuntime();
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
      players: this.state.players.map((p) => ({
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

    this.cullEntities();
    return this.events;
  }

  // ------------------------------------------------------------------ fase

  private updateCountdown(dt: number): void {
    const s = this.state;
    // Semua mobil diam selama hitung mundur (input diabaikan sepenuhnya).
    for (const p of s.players) {
      p.vx = p.vy = p.kx = p.ky = p.speed = p.slip = 0;
      p.angle = 0;
      p.brake = 0;
      p.ix = p.iy = p.mag = 0;
    }
    s.countdown -= dt;
    s.elapsed += dt;

    const prevCount = Math.ceil(s.countdown + dt);
    const currCount = Math.ceil(s.countdown);
    if (currCount !== prevCount && currCount >= 1) {
      this.events.push({ type: 'countdown', value: currCount });
    }

    if (s.countdown <= 0) {
      s.phase = 'PLAYING';
      s.goFlash = CONFIG.GO_FLASH_SECONDS;
      this.events.push({ type: 'go' });
      this.nextWaveX = s.cameraX + CONFIG.SPAWN_AHEAD;
      this.corridorY = (ROAD_TOP + ROAD_BOTTOM) / 2;
    }
  }

  private updatePlaying(dt: number, input: MoveMap): void {
    const s = this.state;
    s.elapsed += dt;
    s.goFlash = Math.max(0, s.goFlash - dt);

    // Eskalasi halus: gulir jalan, kepadatan, dan jenis rintangan naik mengikuti satu kurva.
    const playSeconds = Math.max(0, s.elapsed - CONFIG.COUNTDOWN_SECONDS);
    const k = escalation(playSeconds);
    s.pressure = k;
    s.scrollSpeed = lerp(CONFIG.SCROLL_BASE, CONFIG.SCROLL_MAX, k);
    s.cameraX += s.scrollSpeed * dt;

    this.updatePlayers(dt, input);
    this.resolveCarContacts(dt);
    this.spawnEnemies(k);
    this.updateEnemies(dt);
    this.checkEnemyHits();
    this.updateParticles(dt);
    this.updateDistanceAndScore();
    this.checkGameOver();
  }

  // --------------------------------------------------------------- pemain

  private roadBounds(): { yMin: number; yMax: number; xMin: number; xMax: number } {
    const r = CONFIG.BODY_RADIUS + CONFIG.ROAD_MARGIN;
    const cam = this.state.cameraX;
    return {
      yMin: ROAD_TOP + r,
      yMax: ROAD_BOTTOM - r,
      xMin: cam + CONFIG.REL_MIN,
      xMax: cam + CONFIG.REL_MAX,
    };
  }

  private updatePlayers(dt: number, input: MoveMap): void {
    const s = this.state;
    const dead = CONFIG.INPUT_DEADZONE;
    const accelF = 1 - Math.exp(-CONFIG.ACCEL * dt);
    const dampF = 1 - Math.exp(-CONFIG.DAMPING * dt);
    const knockDecay = Math.exp(-CONFIG.KNOCK_DECAY * dt);
    const turnF = clamp(CONFIG.TURN_RATE * dt, 0, 1);
    const coastTurnF = clamp(CONFIG.COAST_TURN_RATE * dt, 0, 1);
    const brakeF = clamp(CONFIG.BRAKE_RESPONSE * dt, 0, 1);

    for (let i = 0; i < this.credit.length; i += 1) {
      this.credit[i] = Math.max(0, this.credit[i] - CONFIG.CREDIT_DECAY * dt);
    }

    for (let index = 0; index < s.players.length; index += 1) {
      const p = s.players[index];
      if (!p.alive) continue;
      p.invuln = Math.max(0, p.invuln - dt);

      // 1. Vektor analog -> arah satuan + tenaga 0..1 (zona mati diskalakan ulang).
      const raw = input[p.id];
      let ix = 0;
      let iy = 0;
      let mag = 0;
      if (raw) {
        const len = Math.hypot(raw.x, raw.y);
        if (Number.isFinite(len) && len > dead) {
          mag = Math.min(1, (len - dead) / (1 - dead));
          ix = raw.x / len;
          iy = raw.y / len;
        }
      }
      p.ix = ix;
      p.iy = iy;
      p.mag = mag;

      // 2. Akselerasi / peredaman berbasis dt menuju kecepatan yang diminta analog (bebas 360 derajat).
      const targetVx = ix * mag * CONFIG.MAX_SPEED;
      const targetVy = iy * mag * CONFIG.MAX_SPEED;
      const f = mag > 0 ? accelF : dampF;
      p.vx += (targetVx - p.vx) * f;
      p.vy += (targetVy - p.vy) * f;
      const speed = Math.hypot(p.vx, p.vy);
      p.speed = speed;

      // 3. Animasi mobil: TIDAK berputar, hanya miring maksimal 45 derajat (MAX_TILT).
      //    - Naik / turun (W / S) -> hidung miring ke atas / bawah, dibatasi 45 derajat.
      //    - Ke kiri (A) -> mobil mengerem: tetap lurus, lampu rem menyala (tidak berputar balik).
      //    - Tanpa input -> mobil kembali lurus.
      const braking = mag > 0 && ix < -CONFIG.BRAKE_THRESHOLD;
      if (mag > 0) {
        // Komponen maju saja (ix < 0 dianggap 0): arah kiri murni = lurus, bukan berbalik arah.
        const raw = Math.atan2(iy, Math.max(0, ix));
        const target = clamp(raw, -CONFIG.MAX_TILT, CONFIG.MAX_TILT);
        p.angle += (target - p.angle) * turnF;
      } else {
        p.angle += (0 - p.angle) * coastTurnF;
      }
      p.angle = clamp(p.angle, -CONFIG.MAX_TILT, CONFIG.MAX_TILT);

      // Lampu rem menyala halus; makin kuat ditekan ke kiri, makin terang.
      const brakeTarget = braking ? clamp(-ix * mag * 1.4, 0.35, 1) : 0;
      p.brake += (brakeTarget - p.brake) * brakeF;

      // Selisih arah hadap vs arah gerak: dasar efek skid (saat rem / belok miring).
      p.slip = speed > 0.2 ? Math.abs(shortestAngle(Math.atan2(p.vy, p.vx) - p.angle)) : 0;

      // 4. Dorongan meluruh sendiri, lalu integrasi posisi (ikut gulir jalan agar relatif terhadap kamera).
      p.kx *= knockDecay;
      p.ky *= knockDecay;
      p.x += (p.vx + p.kx + s.scrollSpeed) * dt;
      p.y += (p.vy + p.ky) * dt;

      this.clampPlayer(p);
      this.emitSkid(index, p, dt);
    }
  }

  private clampPlayer(p: Player): void {
    const b = this.roadBounds();
    if (p.y < b.yMin) {
      p.y = b.yMin;
      if (p.vy < 0) p.vy = 0;
      if (p.ky < 0) p.ky = 0;
    } else if (p.y > b.yMax) {
      p.y = b.yMax;
      if (p.vy > 0) p.vy = 0;
      if (p.ky > 0) p.ky = 0;
    }
    if (p.x < b.xMin) {
      p.x = b.xMin;
      if (p.vx < 0) p.vx = 0;
      if (p.kx < 0) p.kx = 0;
    } else if (p.x > b.xMax) {
      p.x = b.xMax;
      if (p.vx > 0) p.vx = 0;
      if (p.kx > 0) p.kx = 0;
    }
  }

  /** Jarak bebas mobil `p` sebelum menabrak batas, ke arah (dx, dy). */
  private slack(p: Player, dx: number, dy: number): number {
    const b = this.roadBounds();
    let free = 1;
    if (dy < -0.1) free = Math.min(free, p.y - b.yMin);
    else if (dy > 0.1) free = Math.min(free, b.yMax - p.y);
    if (dx < -0.1) free = Math.min(free, p.x - b.xMin);
    else if (dx > 0.1) free = Math.min(free, b.xMax - p.x);
    return Math.max(0, free);
  }

  /**
   * Adu dorong antar-mobil. Urutan: (1) pisahkan overlap bodi (tidak boleh saling menembus),
   * (2) hitung adu dorong dari proyeksi analog masing-masing ke arah normal tabrakan,
   * (3) pihak dengan dorongan lebih lemah terdorong lebih jauh. HP tidak berkurang.
   */
  private resolveCarContacts(dt: number): void {
    const s = this.state;
    const players = s.players;
    const minDist = CONFIG.BODY_RADIUS * 2;

    for (const pair of this.pairs.values()) {
      pair.touched = false;
      pair.hold = Math.max(0, pair.hold - dt);
      pair.bumpCooldown = Math.max(0, pair.bumpCooldown - dt);
    }

    for (let iter = 0; iter < SOLVER_ITERATIONS; iter += 1) {
      for (let i = 0; i < players.length; i += 1) {
        const a = players[i];
        if (!a.alive) continue;
        for (let j = i + 1; j < players.length; j += 1) {
          const b = players[j];
          if (!b.alive) continue;

          let dx = b.x - a.x;
          let dy = b.y - a.y;
          let dist = Math.hypot(dx, dy);
          if (dist >= minDist) continue;

          // Normal tabrakan a -> b (cadangan bila persis berhimpit: arah deterministik).
          if (dist < 1e-4) {
            const ang = (i * 2 + j) * 1.3;
            dx = Math.cos(ang);
            dy = Math.sin(ang);
            dist = 1;
          }
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = minDist - Math.hypot(b.x - a.x, b.y - a.y);

          // (1) Pisahkan overlap dulu. Seimbang 50/50, kecuali salah satu terjepit tepi jalan.
          const freeA = this.slack(a, -nx, -ny);
          const freeB = this.slack(b, nx, ny);
          const total = freeA + freeB;
          const wa = total < 1e-6 ? 0.5 : freeA / total;
          // Di jalan lapang freeA == freeB (maks 1) sehingga pemisahan tepat 50/50.
          const share = wa;
          a.x -= nx * overlap * share;
          a.y -= ny * overlap * share;
          b.x += nx * overlap * (1 - share);
          b.y += ny * overlap * (1 - share);

          if (iter === 0) this.contest(i, j, a, b, nx, ny, dt);

          this.clampPlayer(a);
          this.clampPlayer(b);
        }
      }
    }

    for (const pair of this.pairs.values()) {
      if (!pair.touched) {
        pair.contact = false;
        pair.loser = -1;
      }
    }
  }

  /** Adu dorong satu pasang: tentukan pihak yang ngalah, lalu beri dorongan. */
  private contest(i: number, j: number, a: Player, b: Player, nx: number, ny: number, dt: number): void {
    const key = i * 4 + j;
    let pair = this.pairs.get(key);
    if (!pair) {
      pair = { loser: -1, hold: 0, bumpCooldown: 0, episode: 0, contact: false, touched: false };
      this.pairs.set(key, pair);
    }
    pair.touched = true;
    if (!pair.contact) {
      pair.contact = true;
      pair.episode += 1;
      pair.hold = 0;
      pair.loser = -1;
    }

    // Tenaga dorong = proyeksi analog (tenaga 0..1) ke arah normal tabrakan.
    const pushA = Math.max(0, (a.ix * nx + a.iy * ny) * a.mag);
    const pushB = Math.max(0, -(b.ix * nx + b.iy * ny) * b.mag);
    const advantage = pushA - pushB; // > 0: a unggul (b ngalah)

    if (pair.hold <= 0 || pair.loser < 0) {
      if (Math.abs(advantage) > CONFIG.PUSH_DEADBAND) {
        // Ada yang jelas lebih kuat: yang lebih lemah ngalah (boleh berganti bila keunggulan berpindah).
        pair.loser = advantage > 0 ? 1 : 0;
      } else if (pair.loser < 0) {
        // Deadband / seimbang pada sentuhan baru: balance bias. Siapa yang paling jarang ngalah,
        // ngalah sekarang; bila masih sama, bergantian tiap sentuhan. Pihak ini DIKUNCI selama
        // sentuhan berlanjut dan masih seimbang, supaya dorongan tidak saling meniadakan (lock).
        const ca = this.credit[i];
        const cb = this.credit[j];
        if (Math.abs(ca - cb) > 1e-3) pair.loser = ca < cb ? 0 : 1;
        else pair.loser = pair.episode % 2 === 0 ? 1 : 0;
      }
      pair.hold = CONFIG.YIELD_HOLD;
    }

    const eff = Math.max(Math.abs(advantage), CONFIG.PUSH_BIAS_MIN);
    const knock = CONFIG.KNOCK_BASE + CONFIG.KNOCK_GAIN * Math.min(1, eff);
    const loser = pair.loser === 0 ? a : b;
    const winner = pair.loser === 0 ? b : a;
    const dirX = pair.loser === 0 ? -nx : nx; // arah menjauh dari lawan, untuk yang ngalah
    const dirY = pair.loser === 0 ? -ny : ny;
    this.credit[pair.loser === 0 ? i : j] += dt;

    const response = Math.min(1, CONFIG.KNOCK_RESPONSE * dt);
    loser.kx += (dirX * knock - loser.kx) * response;
    loser.ky += (dirY * knock - loser.ky) * response;
    const recoil = knock * CONFIG.RECOIL;
    winner.kx += (-dirX * recoil - winner.kx) * response;
    winner.ky += (-dirY * recoil - winner.ky) * response;

    // Efek & suara benturan, dibatasi cooldown agar tidak berisik.
    if (pair.bumpCooldown <= 0) {
      const closing = (a.vx + a.kx - b.vx - b.kx) * nx + (a.vy + a.ky - b.vy - b.ky) * ny;
      if (closing > 0.25 || Math.abs(advantage) > 0.3) {
        pair.bumpCooldown = CONFIG.BUMP_COOLDOWN;
        this.events.push({ type: 'bump', id: loser.id, value: Math.min(1, eff) });
        const cx = (a.x + b.x) / 2;
        const cy = (a.y + b.y) / 2;
        for (let n = 0; n < CONFIG.PARTICLE_COUNT_BUMP; n += 1) {
          const ang = this.fxRng() * TAU;
          const sp = 0.8 + this.fxRng() * 1.6;
          this.pushParticle({
            x: cx,
            y: cy,
            vx: Math.cos(ang) * sp,
            vy: Math.sin(ang) * sp,
            life: 0.35,
            maxLife: 0.35,
            color: n % 2 === 0 ? '#ffe9b0' : winner.color,
            size: 2 + this.fxRng() * 2,
            kind: 'spark',
            rot: ang,
          });
        }
      }
    }
  }

  // ------------------------------------------------------------ rintangan

  private activeEnemyCount(): number {
    let count = 0;
    for (const e of this.state.enemies) if (!e.dead) count += 1;
    return count;
  }

  private spawnEnemies(k: number): void {
    const s = this.state;
    const reach = s.cameraX + CONFIG.SPAWN_MAX_AHEAD;
    if (this.nextWaveX < s.cameraX + CONFIG.SPAWN_AHEAD) this.nextWaveX = s.cameraX + CONFIG.SPAWN_AHEAD;

    let guard = 0;
    while (this.nextWaveX <= reach && guard < 4) {
      guard += 1;
      if (this.activeEnemyCount() >= CONFIG.MAX_ENEMIES) break;
      const gap = lerp(CONFIG.WAVE_GAP_START, CONFIG.WAVE_GAP_MIN, k) * (0.8 + this.rng() * 0.4);
      this.spawnWave(this.nextWaveX, k, gap);
      this.nextWaveX += gap;
    }
  }

  /**
   * Satu gelombang rintangan. Selalu menyisakan koridor lolos selebar PASS_GAP; titik tengah koridor
   * hanya boleh bergeser sejauh yang bisa dijangkau mobil sebelum gelombang berikutnya tiba,
   * sehingga kepadatan tinggi tetap bisa dilewati.
   */
  private spawnWave(atX: number, k: number, gapToNext: number): void {
    const s = this.state;
    const closing = Math.max(0.5, s.scrollSpeed * (1 - CONFIG.TRAFFIC_FACTOR));
    const reach = (gapToNext / closing) * CONFIG.MAX_SPEED * 0.55;
    const maxShift = Math.max(0.35, reach);
    const half = CONFIG.PASS_GAP / 2;
    const lo = ROAD_TOP + half + 0.05;
    const hi = ROAD_BOTTOM - half - 0.05;
    this.corridorY = clamp(this.corridorY + (this.rng() * 2 - 1) * maxShift, lo, hi);
    const corridor = this.corridorY;

    const wanted = Math.min(
      CONFIG.WAVE_SIZE_MAX,
      CONFIG.WAVE_SIZE_MIN + Math.floor(k * (CONFIG.WAVE_SIZE_MAX - CONFIG.WAVE_SIZE_MIN + 0.6) + this.rng() * 0.9),
    );
    // Batas keras rintangan aktif: gelombang tidak pernah melampaui MAX_ENEMIES.
    const size = Math.min(wanted, CONFIG.MAX_ENEMIES - this.activeEnemyCount());
    if (size <= 0) return;
    const speed = s.scrollSpeed * CONFIG.TRAFFIC_FACTOR;
    let placed = 0;

    for (let attempt = 0; attempt < size * 5 && placed < size; attempt += 1) {
      const type = pickEnemyType(this.rng, k);
      const data = CONFIG.ENEMY_TYPES[type];
      const hh = data.height / 2;
      const y = lerp(ROAD_TOP + hh + 0.08, ROAD_BOTTOM - hh - 0.08, this.rng());
      const x = atX + this.rng() * 0.5;
      if (Math.abs(y - corridor) < half + hh + 0.05) continue;

      let clash = false;
      for (const other of this.state.enemies) {
        if (other.dead) continue;
        if (
          Math.abs(other.x - x) < (other.width + data.width) / 2 + CONFIG.ENEMY_MARGIN &&
          Math.abs(other.y - y) < (other.height + data.height) / 2 + CONFIG.ENEMY_MARGIN
        ) {
          clash = true;
          break;
        }
      }
      if (clash) continue;

      const enemy: Enemy = {
        id: this.nextEnemyId++,
        x,
        y,
        speed,
        width: data.width,
        height: data.height,
        type,
        color: data.color,
        closeMask: 0,
        doneMask: 0,
        dead: false,
      };
      placed += 1;
      s.enemies.push(enemy);
    }
  }

  private updateEnemies(dt: number): void {
    const s = this.state;
    const speed = s.scrollSpeed * CONFIG.TRAFFIC_FACTOR;
    // Semua lalu lintas sejalan pada kecepatan yang sama: tidak pernah saling menyalip atau menumpuk.
    for (const e of s.enemies) {
      if (e.dead) continue;
      e.speed = speed;
      e.x += speed * dt;
    }
  }

  private checkEnemyHits(): void {
    const s = this.state;
    const hitR = CONFIG.HIT_RADIUS;
    const nearR = hitR + CONFIG.NEAR_MISS_DISTANCE;

    for (let index = 0; index < s.players.length; index += 1) {
      const p = s.players[index];
      if (!p.alive) continue;
      const bit = 1 << index;

      for (const e of s.enemies) {
        if (e.dead) continue;
        const hw = e.width / 2;
        const hh = e.height / 2;
        if (Math.abs(e.x - p.x) > hw + nearR + 0.4) continue;

        const cx = clamp(p.x, e.x - hw, e.x + hw);
        const cy = clamp(p.y, e.y - hh, e.y + hh);
        const ddx = p.x - cx;
        const ddy = p.y - cy;
        const d2 = ddx * ddx + ddy * ddy;

        if (d2 < hitR * hitR) {
          if (p.invuln <= 0) this.handleCrash(p, e, ddx, ddy);
          continue;
        }

        if (d2 < nearR * nearR) e.closeMask |= bit;
        // Dihitung setelah rintangan lewat tanpa tersentuh.
        if ((e.closeMask & bit) !== 0 && (e.doneMask & bit) === 0 && e.x + hw < p.x - 0.05) {
          e.doneMask |= bit;
          p.score += CONFIG.SCORE_NEAR_MISS;
          this.events.push({ type: 'overtake', id: p.id, value: CONFIG.SCORE_NEAR_MISS });
        }
      }
    }
  }

  private handleCrash(player: Player, enemy: Enemy, awayX: number, awayY: number): void {
    player.hp = Math.max(0, player.hp - 1);
    player.invuln = CONFIG.INVULN_SECONDS;
    this.spawnCrashParticles(player.x, player.y, player.color);
    this.events.push({ type: 'crash', id: player.id, value: player.hp, enemyId: enemy.id });
    enemy.dead = true;

    // Terpental menjauhi rintangan (searah normal sentuhan; bila tepat di tengah, ke belakang).
    const len = Math.hypot(awayX, awayY);
    const nx = len > 1e-4 ? awayX / len : -1;
    const ny = len > 1e-4 ? awayY / len : 0;
    player.kx = nx * CONFIG.CRASH_KNOCK;
    player.ky = ny * CONFIG.CRASH_KNOCK;

    if (player.hp <= 0) {
      player.alive = false;
      this.events.push({ type: 'eliminate', id: player.id });
    }
  }

  // ------------------------------------------------------------- partikel

  private pushParticle(p: Particle): boolean {
    if (this.state.particles.length >= CONFIG.MAX_PARTICLES) return false;
    this.state.particles.push(p);
    return true;
  }

  private spawnCrashParticles(x: number, y: number, color: string): void {
    for (let i = 0; i < CONFIG.PARTICLE_COUNT_CRASH; i += 1) {
      const angle = this.fxRng() * TAU;
      // Satuan dunia per detik (1 satuan = tinggi seperempat jalan).
      const speed = 1.4 + this.fxRng() * 3.2;
      const ok = this.pushParticle({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: CONFIG.PARTICLE_LIFE,
        maxLife: CONFIG.PARTICLE_LIFE,
        color: i % 3 === 0 ? '#ffe9b0' : color,
        size: 2 + this.fxRng() * 4,
        kind: 'spark',
        rot: angle,
      });
      if (!ok) break;
    }
  }

  /** Jejak skid + percikan semprotan tipis saat mobil tergelincir / berbelok tajam. */
  private emitSkid(index: number, p: Player, dt: number): void {
    this.skidTimer[index] -= dt;
    if (fx.level < 1) return;
    if (p.slip < CONFIG.SKID_SLIP || p.speed < CONFIG.SKID_MIN_SPEED) return;
    if (this.skidTimer[index] > 0) return;
    this.skidTimer[index] = CONFIG.SKID_INTERVAL;

    const cos = Math.cos(p.angle);
    const sin = Math.sin(p.angle);
    const rear = CONFIG.CAR_LENGTH * 0.32;
    const side = CONFIG.CAR_WIDTH * 0.36;
    for (const sign of [-1, 1]) {
      this.pushParticle({
        x: p.x - cos * rear - sin * side * sign,
        y: p.y - sin * rear + cos * side * sign,
        vx: -p.kx * 0.05,
        vy: 0,
        life: 0.9,
        maxLife: 0.9,
        color: '#05060a',
        size: 2.2,
        kind: 'skid',
        rot: p.angle,
      });
    }
    if (fx.level >= 2) {
      this.pushParticle({
        x: p.x - cos * rear,
        y: p.y - sin * rear,
        vx: -cos * 0.7 + (this.fxRng() - 0.5) * 0.5,
        vy: -sin * 0.7 + (this.fxRng() - 0.5) * 0.5,
        life: 0.45,
        maxLife: 0.45,
        color: '#cbd5e1',
        size: 3 + this.fxRng() * 2,
        kind: 'spray' as ParticleKind,
        rot: 0,
      });
    }
  }

  private updateParticles(dt: number): void {
    const s = this.state;
    const drag = 1 - Math.min(1, 2.2 * dt);
    for (const p of s.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind !== 'skid') {
        p.vx *= drag;
        p.vy *= drag;
      }
      p.life -= dt;
    }
    // Buang partikel mati tanpa membuat array baru tiap frame.
    let write = 0;
    for (let read = 0; read < s.particles.length; read += 1) {
      const p = s.particles[read];
      if (p.life > 0) s.particles[write++] = p;
    }
    s.particles.length = write;
  }

  // ---------------------------------------------------------- skor & akhir

  private updateDistanceAndScore(): void {
    const s = this.state;
    for (const p of s.players) p.distance = p.x;
    const cam = s.cameraX;
    if (cam > this.lastCameraX) {
      const gain = Math.floor(cam) - Math.floor(this.lastCameraX);
      if (gain > 0) {
        for (const p of s.players) if (p.alive) p.score += gain * CONFIG.SCORE_PER_METER;
      }
      this.lastCameraX = cam;
    }
    s.maxDistance = cam;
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
    const limit = s.cameraX - CONFIG.CULL_BEHIND;
    let write = 0;
    for (let read = 0; read < s.enemies.length; read += 1) {
      const e = s.enemies[read];
      if (!e.dead && e.x > limit) s.enemies[write++] = e;
    }
    s.enemies.length = write;
  }

  /** Get game state for bot */
  getState(): GameState {
    return this.state;
  }
}

export { createDefaultInput };



