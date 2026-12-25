import { DOCK_SPAWN_OFFSETS, PULAU_LABIRIN_CONFIG } from './config';
import type { PulauLabirinConfig } from './config';
import {
  collectSpawnCandidates,
  createHeadlessMask,
  isPositionWalkable,
  sampleSurface,
} from './mapMask';
import type { MapMaskData } from './mapMask';
import { PIRATE_VARIANTS } from './types';
import { colorIdFor, seatFor } from '../../src/utils/playerSetup';
import type {
  GameEvent,
  InputMap,
  PirateVariant,
  PirateVariantId,
  PlayerState,
  PulauLabirinState,
  PulauLabirinUiState,
  TreasureChest,
} from './types';

const MAX_PARTICLES = 180;

export function createEmptyInputs(): InputMap {
  return {
    red: { x: 0, y: 0 },
    yellow: { x: 0, y: 0 },
    green: { x: 0, y: 0 },
    blue: { x: 0, y: 0 },
  };
}

/** Memilih varian warna dan sudut analog sesuai pengaturan pemain saat ini. */
export function activeVariantsFor(playerCount: number): PirateVariant[] {
  const count = Math.max(2, Math.min(4, Math.round(playerCount)));
  const used = new Set<PirateVariantId>();
  const result: PirateVariant[] = [];
  for (let i = 0; i < count; i += 1) {
    const cid = colorIdFor(i);
    let base = PIRATE_VARIANTS.find((v) => v.id === cid && !used.has(v.id));
    if (!base) {
      base = PIRATE_VARIANTS.find((v) => !used.has(v.id)) ?? PIRATE_VARIANTS[i];
    }
    used.add(base.id);
    const corner = seatFor(`player-${i + 1}`, count) ?? base.corner;
    result.push({ ...base, corner });
  }
  return result;
}

/**
 * Engine simulasi murni Pulau Labirin Bajak Laut (2–4 pemain, bebas DOM/Canvas).
 */
export class PulauLabirinEngine {
  readonly config: PulauLabirinConfig;
  private mask: MapMaskData;
  private spawnCandidates: { x: number; y: number }[] = [];
  state: PulauLabirinState;
  private pendingEvents: GameEvent[] = [];

  constructor(
    playerCount = 2,
    mask?: MapMaskData,
    overrides?: Partial<PulauLabirinConfig>,
  ) {
    this.config = { ...PULAU_LABIRIN_CONFIG, ...overrides };
    this.mask = mask ?? createHeadlessMask(this.config);
    this.spawnCandidates = collectSpawnCandidates(this.mask, this.config);
    const clampedCount = Math.max(2, Math.min(4, Math.round(playerCount)));
    this.state = this.createInitialState(clampedCount);
  }

  /** Dipanggil saat map-labirin.jpg selesai dimuat & collision mask riil siap dipakai. */
  setMask(mask: MapMaskData): void {
    this.mask = mask;
    this.spawnCandidates = collectSpawnCandidates(mask, this.config);
    this.placeChestsAndKey();
  }

  getMask(): MapMaskData {
    return this.mask;
  }

  restart(playerCount = this.state.playerCount): void {
    const clampedCount = Math.max(2, Math.min(4, Math.round(playerCount)));
    this.pendingEvents = [];
    this.state = this.createInitialState(clampedCount);
  }

  setPaused(paused: boolean): void {
    if (this.state.phase === 'WON') return;
    this.state.phase = paused ? 'PAUSED' : 'PLAYING';
  }

  drainEvents(): GameEvent[] {
    if (this.pendingEvents.length === 0) return [];
    const copy = this.pendingEvents;
    this.pendingEvents = [];
    return copy;
  }

  getUiState(debugMask = false): PulauLabirinUiState {
    const aliveMap: Record<PirateVariantId, boolean> = {
      red: false,
      yellow: false,
      green: false,
      blue: false,
    };
    for (const p of this.state.players) {
      aliveMap[p.variant] = p.alive;
    }

    const keyHolders: PirateVariantId[] = [];
    let keysOnGround = 0;
    for (const k of this.state.keys) {
      if (k.collected && k.holderVariant) keyHolders.push(k.holderVariant);
      else if (!k.collected) keysOnGround += 1;
    }

    return {
      phase: this.state.phase,
      playerCount: this.state.playerCount,
      keyHolders,
      keysOnGround,
      winnerVariant: this.state.winnerVariant,
      openedCount: this.state.openedCount,
      totalChests: this.state.chests.length,
      elapsedSeconds: Math.floor(this.state.playElapsed),
      debugMask,
      aliveMap,
    };
  }

  step(rawDt: number, inputs: InputMap): void {
    const dt = Math.min(Math.max(rawDt, 0), 0.05);
    if (dt <= 0) return;

    this.state.elapsed += dt;
    for (const k of this.state.keys) k.bobPhase += dt;

    if (this.state.phase === 'PAUSED') return;

    if (this.state.shakeTime > 0) {
      this.state.shakeTime = Math.max(0, this.state.shakeTime - dt);
    }

    this.updateParticles(dt);
    this.updateNotices(dt);
    this.updateChests(dt);

    if (this.state.phase === 'WON') {
      for (const p of this.state.players) {
        if (p.variant === this.state.winnerVariant) p.anim = 'win';
      }
      return;
    }

    this.state.playElapsed += dt;

    for (const p of this.state.players) {
      this.updatePlayer(p, dt, inputs[p.variant] ?? { x: 0, y: 0 });
    }

    for (const p of this.state.players) {
      if (this.state.phase !== 'PLAYING') break;
      this.checkKeyPickup(p);
      this.checkChestContact(p);
    }
  }

  private createInitialState(playerCount: number): PulauLabirinState {
    const variants = activeVariantsFor(playerCount);
    const players: PlayerState[] = [];
    for (let i = 0; i < playerCount; i += 1) {
      const variant = variants[i];
      const off = DOCK_SPAWN_OFFSETS[i] ?? { dx: 0, dy: 0 };
      const sx = this.config.startX + off.dx;
      const sy = this.config.startY + off.dy;
      players.push({
        slotIndex: i,
        variant: variant.id,
        spawnX: sx,
        spawnY: sy,
        x: sx,
        y: sy,
        vx: 0,
        vy: 0,
        facing: 'right',
        anim: 'idle',
        walkFrame: 0,
        walkClock: 0,
        animTimer: 0,
        blinkTimer: 1.8 + i * 0.6,
        isBlinking: false,
        hasKey: false,
        alive: true,
        respawnTimer: 0,
        needKeyCooldown: 0,
        surface: 'wood',
        stepAudioTimer: 0,
        dustTimer: 0,
        shakeOffset: 0,
      });
    }

    const state: PulauLabirinState = {
      phase: 'PLAYING',
      playerCount,
      elapsed: 0,
      playElapsed: 0,
      players,
      winnerVariant: null,
      chests: [],
      keys: [],
      particles: [],
      notices: [],
      shakeTime: 0,
      shakeIntensity: 0,
      openedCount: 0,
    };

    this.state = state;
    this.placeChestsAndKey();
    return state;
  }

  private placeChestsAndKey(): void {
    const pool = [...this.spawnCandidates];
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }

    const minDistStart = this.config.mapWidth * this.config.minChestDistanceRatio;
    const validPool = pool.filter(
      (pt) => Math.hypot(pt.x - this.config.startX, pt.y - this.config.startY) >= minDistStart,
    );

    const chests: TreasureChest[] = [];
    const treasureIndex = Math.floor(Math.random() * this.config.chestCount);

    // Bagi peta menjadi 5×2 = 10 zona merata (kiri hingga kanan, atas hingga bawah)
    // agar 10 peti tersebar merata di seluruh bagian labirin tanpa menumpuk di satu sisi
    const sectorCols = 5;
    const sectorRows = 2;
    const xMin = 150;
    const xSpan = this.config.mapWidth - 300;
    const yMin = 110;
    const ySpan = this.config.mapHeight - 220;

    const sectorOrder: number[] = [];
    for (let s = 0; s < sectorCols * sectorRows; s += 1) sectorOrder.push(s);
    for (let i = sectorOrder.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = sectorOrder[i];
      sectorOrder[i] = sectorOrder[j];
      sectorOrder[j] = tmp;
    }

    for (const sectorIdx of sectorOrder) {
      if (chests.length >= this.config.chestCount) break;
      const sc = sectorIdx % sectorCols;
      const sr = Math.floor(sectorIdx / sectorCols);
      const sx0 = xMin + (sc / sectorCols) * xSpan;
      const sx1 = xMin + ((sc + 1) / sectorCols) * xSpan;
      const sy0 = yMin + (sr / sectorRows) * ySpan;
      const sy1 = yMin + ((sr + 1) / sectorRows) * ySpan;

      const pick = validPool.find(
        (pt) =>
          pt.x >= sx0 &&
          pt.x < sx1 &&
          pt.y >= sy0 &&
          pt.y < sy1 &&
          !chests.some((c) => Math.hypot(c.x - pt.x, c.y - pt.y) < this.config.minChestSpacing),
      );

      if (pick) {
        chests.push({
          id: chests.length + 1,
          x: pick.x,
          y: pick.y,
          isTreasure: chests.length === treasureIndex,
          opened: false,
          openProgress: 0,
          exploded: false,
        });
      }
    }

    // Lengkapi sisa slot jika ada zona kosong (mis. dekat dermaga) dengan jarak tetap lebar
    for (const spacing of [this.config.minChestSpacing, 150, 90]) {
      if (chests.length >= this.config.chestCount) break;
      for (const pt of validPool) {
        if (chests.length >= this.config.chestCount) break;
        if (chests.some((c) => Math.hypot(c.x - pt.x, c.y - pt.y) < spacing)) continue;
        chests.push({
          id: chests.length + 1,
          x: pt.x,
          y: pt.y,
          isTreasure: chests.length === treasureIndex,
          opened: false,
          openProgress: 0,
          exploded: false,
        });
      }
    }

    this.state.chests = chests;
    this.spawnAllKeys(pool);
  }

  private spawnAllKeys(preShuffled?: { x: number; y: number }[]): void {
    const pool = preShuffled ?? [...this.spawnCandidates];
    if (!preShuffled) {
      for (let i = pool.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = pool[i];
        pool[i] = pool[j];
        pool[j] = tmp;
      }
    }

    const keys: PulauLabirinState['keys'] = [];
    for (let kIdx = 0; kIdx < this.config.keyCount; kIdx += 1) {
      const pos = this.pickRandomKeyPosition(pool, keys);
      keys.push({
        id: kIdx + 1,
        x: pos.x,
        y: pos.y,
        collected: false,
        holderVariant: null,
        bobPhase: kIdx * 1.4,
      });
    }
    this.state.keys = keys;
  }

  private respawnKeyForHolder(variant: PirateVariantId): void {
    const keyItem = this.state.keys.find((k) => k.holderVariant === variant);
    if (!keyItem) return;

    const pool = [...this.spawnCandidates];
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }

    const others = this.state.keys.filter((k) => k.id !== keyItem.id);
    const pos = this.pickRandomKeyPosition(pool, others);
    keyItem.x = pos.x;
    keyItem.y = pos.y;
    keyItem.collected = false;
    keyItem.holderVariant = null;
  }

  private pickRandomKeyPosition(
    pool: { x: number; y: number }[],
    existingKeys: PulauLabirinState['keys'],
  ): { x: number; y: number } {
    for (const pt of pool) {
      const distStart = Math.hypot(pt.x - this.config.startX, pt.y - this.config.startY);
      if (distStart < this.config.minKeyDistanceFromStart) continue;
      if (this.state.chests.some((c) => Math.hypot(c.x - pt.x, c.y - pt.y) < 64)) continue;
      if (
        existingKeys.some(
          (k) => !k.collected && Math.hypot(k.x - pt.x, k.y - pt.y) < this.config.minKeySpacing,
        )
      ) {
        continue;
      }
      return pt;
    }

    for (const pt of pool) {
      const distStart = Math.hypot(pt.x - this.config.startX, pt.y - this.config.startY);
      if (distStart < this.config.minKeyDistanceFromStart * 0.7) continue;
      if (existingKeys.some((k) => Math.hypot(k.x - pt.x, k.y - pt.y) < 80)) continue;
      return pt;
    }

    return pool[0] ?? { x: this.config.startX + 260, y: this.config.startY - 120 };
  }

  private updatePlayer(p: PlayerState, dt: number, rawMove: { x: number; y: number }): void {
    if (p.needKeyCooldown > 0) {
      p.needKeyCooldown = Math.max(0, p.needKeyCooldown - dt);
    }

    if (Math.abs(p.shakeOffset) > 0.1) {
      p.shakeOffset = -p.shakeOffset * Math.exp(-16 * dt);
    } else {
      p.shakeOffset = 0;
    }

    p.blinkTimer -= dt;
    if (p.blinkTimer <= 0) {
      if (p.isBlinking) {
        p.isBlinking = false;
        p.blinkTimer = 2.2 + Math.random() * 2.8;
      } else {
        p.isBlinking = true;
        p.blinkTimer = 0.13;
      }
    }

    // Respawn 2 detik di dermaga kayu setelah mati terkena bom
    if (!p.alive) {
      p.respawnTimer -= dt;
      if (p.respawnTimer <= 0) {
        p.alive = true;
        p.x = p.spawnX;
        p.y = p.spawnY;
        p.vx = 0;
        p.vy = 0;
        p.facing = 'right';
        p.anim = 'idle';
        p.hasKey = false;
        this.pendingEvents.push({ type: 'respawn' });
      }
      return;
    }

    p.surface = sampleSurface(this.mask, p.x, p.y);
    const surfaceMult =
      p.surface === 'wood' || p.surface === 'stone'
        ? this.config.woodStoneSpeedMultiplier
        : this.config.sandSpeedMultiplier;

    const mag = Math.hypot(rawMove.x, rawMove.y);
    const hasInput = mag > 0.12;
    const nx = hasInput ? rawMove.x / Math.max(1, mag) : 0;
    const ny = hasInput ? rawMove.y / Math.max(1, mag) : 0;

    const targetVx = nx * this.config.baseSpeed * surfaceMult;
    const targetVy = ny * this.config.baseSpeed * surfaceMult * this.config.isoVerticalScale;

    const rate = hasInput ? this.config.acceleration : this.config.deceleration;
    const blend = 1 - Math.exp(-rate * dt);
    p.vx += (targetVx - p.vx) * blend;
    p.vy += (targetVy - p.vy) * blend;

    const speed = Math.hypot(p.vx, p.vy);
    if (speed < 4 && !hasInput) {
      p.vx = 0;
      p.vy = 0;
    }

    // Sliding collision terpisah di X & Y + corner-assist kecil agar tidak tersangkut di sudut
    const nextX = p.x + p.vx * dt;
    if (isPositionWalkable(this.mask, nextX, p.y, this.config.playerRadius)) {
      p.x = nextX;
    } else if (Math.abs(p.vx) > 20) {
      const nudge = 3;
      if (isPositionWalkable(this.mask, nextX, p.y - nudge, this.config.playerRadius)) {
        p.x = nextX;
        p.y -= nudge;
      } else if (isPositionWalkable(this.mask, nextX, p.y + nudge, this.config.playerRadius)) {
        p.x = nextX;
        p.y += nudge;
      } else {
        p.vx = 0;
      }
    } else {
      p.vx = 0;
    }

    const nextY = p.y + p.vy * dt;
    if (isPositionWalkable(this.mask, p.x, nextY, this.config.playerRadius)) {
      p.y = nextY;
    } else if (Math.abs(p.vy) > 20) {
      const nudge = 3;
      if (isPositionWalkable(this.mask, p.x - nudge, nextY, this.config.playerRadius)) {
        p.x -= nudge;
        p.y = nextY;
      } else if (isPositionWalkable(this.mask, p.x + nudge, nextY, this.config.playerRadius)) {
        p.x += nudge;
        p.y = nextY;
      } else {
        p.vy = 0;
      }
    } else {
      p.vy = 0;
    }

    if (hasInput) {
      if (Math.abs(nx) >= Math.abs(ny)) {
        p.facing = nx >= 0 ? 'right' : 'left';
      } else {
        p.facing = ny >= 0 ? 'down' : 'up';
      }
    }

    if (p.animTimer > 0) {
      p.animTimer = Math.max(0, p.animTimer - dt);
    } else if (speed > 18) {
      p.anim = 'walk';
      p.walkClock += dt * (speed / 24);
      p.walkFrame = Math.floor(p.walkClock) % 8;

      p.stepAudioTimer -= dt;
      if (p.stepAudioTimer <= 0) {
        p.stepAudioTimer = 0.32;
        this.pendingEvents.push({ type: 'step', surface: p.surface });
      }

      p.dustTimer -= dt;
      if (p.dustTimer <= 0) {
        p.dustTimer = 0.14;
        const isSplash = p.surface === 'water-edge';
        this.spawnParticle({
          x: p.x + (Math.random() - 0.5) * 8,
          y: p.y + 2,
          vx: -p.vx * 0.14 + (Math.random() - 0.5) * 18,
          vy: -10 - Math.random() * 14,
          size: isSplash ? 3.5 : 4.2,
          life: 0.32,
          maxLife: 0.32,
          color: isSplash ? '#E0F7FF' : '#E7C286',
          kind: isSplash ? 'splash' : 'dust',
          gravity: isSplash ? 45 : -10,
        });
      }
    } else {
      p.anim = 'idle';
      p.walkFrame = 0;
    }
  }

  private checkKeyPickup(p: PlayerState): void {
    if (!p.alive || p.hasKey) return;
    for (const keyItem of this.state.keys) {
      if (keyItem.collected) continue;
      if (Math.hypot(p.x - keyItem.x, p.y - keyItem.y) <= this.config.keyPickupRadius) {
        keyItem.collected = true;
        keyItem.holderVariant = p.variant;
        p.hasKey = true;
        p.anim = 'pickup';
        p.animTimer = 0.28;

        for (let i = 0; i < 10; i += 1) {
          const a = (Math.PI * 2 * i) / 10;
          this.spawnParticle({
            x: keyItem.x,
            y: keyItem.y,
            vx: Math.cos(a) * 65,
            vy: Math.sin(a) * 65,
            size: 4,
            life: 0.45,
            maxLife: 0.45,
            color: '#FEF08A',
            kind: 'sparkle',
            gravity: 0,
          });
        }

        this.state.notices.push({
          x: p.x,
          y: p.y - 46,
          text: 'Kunci didapat!',
          color: '#FEF08A',
          life: 1.2,
          maxLife: 1.2,
        });
        this.pendingEvents.push({ type: 'pickup-key' });
        return;
      }
    }
  }

  private checkChestContact(p: PlayerState): void {
    if (!p.alive) return;
    for (const chest of this.state.chests) {
      if (chest.opened) continue;
      if (Math.hypot(p.x - chest.x, p.y - chest.y) <= this.config.chestInteractRadius) {
        if (!p.hasKey) {
          if (p.needKeyCooldown <= 0) {
            p.needKeyCooldown = 1.0;
            p.shakeOffset = 6;
            this.state.notices.push({
              x: chest.x,
              y: chest.y - 34,
              text: 'Butuh kunci!',
              color: '#FEF08A',
              life: this.config.needKeyMessageSeconds,
              maxLife: this.config.needKeyMessageSeconds,
            });
            this.pendingEvents.push({ type: 'need-key' });
          }
          return;
        }
        this.openChest(p, chest);
        return;
      }
    }
  }

  private openChest(p: PlayerState, chest: TreasureChest): void {
    chest.opened = true;
    this.state.openedCount += 1;
    p.anim = 'open';
    p.animTimer = 0.35;
    this.pendingEvents.push({ type: 'open-chest' });

    if (chest.isTreasure) {
      this.state.phase = 'WON';
      this.state.winnerVariant = p.variant;
      p.anim = 'win';
      for (let i = 0; i < 28; i += 1) {
        const a = -Math.PI * 0.5 + (Math.random() - 0.5) * 2.2;
        const spd = 90 + Math.random() * 170;
        this.spawnParticle({
          x: chest.x,
          y: chest.y - 10,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 40,
          size: 5 + Math.random() * 3,
          life: 1.1 + Math.random() * 0.6,
          maxLife: 1.7,
          color: i % 2 === 0 ? '#FACC15' : '#FEF08A',
          kind: 'coin',
          gravity: 260,
        });
      }
      this.pendingEvents.push({ type: 'win', winner: p.variant });
      return;
    }

    // BOM! Pemain yang membuka mati, kunci hilang & muncul acak lagi di labirin
    chest.exploded = true;
    p.alive = false;
    p.hasKey = false;
    p.anim = 'dead';
    p.vx = 0;
    p.vy = 0;
    p.respawnTimer = this.config.respawnDelaySeconds;

    // Kunci milik pemain yang mati muncul kembali di posisi acak baru
    this.respawnKeyForHolder(p.variant);

    this.state.shakeTime = this.config.explosionDurationSeconds * 0.45;
    this.state.shakeIntensity = 10;

    for (let i = 0; i < 18; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const spd = 60 + Math.random() * 140;
      this.spawnParticle({
        x: chest.x,
        y: chest.y - 8,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 20,
        size: 7 + Math.random() * 8,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
        color: i % 3 === 0 ? '#FEF08A' : i % 3 === 1 ? '#FB923C' : '#EF4444',
        kind: 'fire',
        gravity: -20,
      });
    }
    for (let i = 0; i < 12; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const spd = 25 + Math.random() * 75;
      this.spawnParticle({
        x: chest.x,
        y: chest.y - 10,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 35,
        size: 10 + Math.random() * 8,
        life: 0.7 + Math.random() * 0.4,
        maxLife: 1.1,
        color: '#475569',
        kind: 'smoke',
        gravity: -25,
      });
    }

    this.state.notices.push({
      x: chest.x,
      y: chest.y - 44,
      text: 'DUAR! Peti Bom!',
      color: '#FCA5A5',
      life: 1.6,
      maxLife: 1.6,
    });
    this.pendingEvents.push({ type: 'explode' });
  }

  private updateChests(dt: number): void {
    for (const c of this.state.chests) {
      if (c.opened && c.openProgress < 1) {
        c.openProgress = Math.min(1, c.openProgress + dt * 3.5);
      }
    }
  }

  private spawnParticle(p: PulauLabirinState['particles'][number]): void {
    if (this.state.particles.length >= MAX_PARTICLES) {
      this.state.particles.shift();
    }
    this.state.particles.push(p);
  }

  private updateParticles(dt: number): void {
    const next: PulauLabirinState['particles'] = [];
    for (const p of this.state.particles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      next.push(p);
    }
    this.state.particles = next;
  }

  private updateNotices(dt: number): void {
    const next: PulauLabirinState['notices'] = [];
    for (const n of this.state.notices) {
      n.life -= dt;
      if (n.life <= 0) continue;
      n.y -= 22 * dt;
      next.push(n);
    }
    this.state.notices = next;
  }
}
