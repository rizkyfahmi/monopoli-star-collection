import { START_GO_SECONDS } from '../startSequence';
import { resolveUnitEngagement } from './combat';
import { PIRATE_LANE_CONFIG } from './config';
import type { PirateLaneConfig } from './config';
import type {
  GameEvent,
  PirateLaneState,
  PirateLaneUiState,
  PlayerId,
  PlayerState,
  UnitEntity,
  UnitType,
  WinReason,
  ZoneTile,
} from './types';
import {
  createZoneGraph,
  findZoneAtPoint,
  getValidTargetZones,
  getZoneById,
  recalculateZoneControl,
  selectTargetZoneByDirection,
} from './zones';

const ALL_PLAYER_IDS: readonly PlayerId[] = ['p1', 'p2', 'p3', 'p4'];

/**
 * Engine simulasi murni & deterministik untuk Pirate Lane Battle (bebas DOM/Canvas):
 * - Tanpa sistem multi-ronde: 1 pertandingan langsung selesai saat waktu habis atau sisa 1 pemain hidup.
 * - Pemain yang mati (benteng hancur) wilayah/poinnya tidak dihitung.
 * - Jika semua lawan mati dan tersisa 1 pemain hidup, pemain tersebut otomatis menang walau wilayahnya sedikit.
 * - Jika waktu habis dan wilayah terbanyak di antara pemain hidup seri, otomatis tambah 1 ronde penentuan khusus pemain yang seri.
 */
export class PirateLaneEngine {
  readonly config: PirateLaneConfig;
  state: PirateLaneState;
  private pendingEvents: GameEvent[] = [];

  constructor(playerCount = 4, overrides?: Partial<PirateLaneConfig>) {
    this.config = { ...PIRATE_LANE_CONFIG, ...overrides };
    const clamped = Math.max(2, Math.min(4, Math.round(playerCount)));
    this.state = this.createMatchState(clamped);
  }

  getActivePlayerIds(): PlayerId[] {
    return ALL_PLAYER_IDS.filter((id) => this.state.players[id].active);
  }

  drainEvents(): GameEvent[] {
    if (this.pendingEvents.length === 0) return [];
    const copy = this.pendingEvents;
    this.pendingEvents = [];
    return copy;
  }

  setPaused(paused: boolean): void {
    if (this.state.phase === 'PLAYING' && paused) {
      this.state.phase = 'PAUSED';
    } else if (this.state.phase === 'PAUSED' && !paused) {
      this.state.phase = 'PLAYING';
    }
  }

  restartMatch(playerCount = this.state.playerCount): void {
    const clamped = Math.max(2, Math.min(4, Math.round(playerCount)));
    this.pendingEvents = [];
    this.state = this.createMatchState(clamped);
  }

  /** Pad hanya aktif bagi pemain yang masih hidup (benteng belum hancur). */
  isPadActive(playerId: PlayerId): boolean {
    const p = this.state.players[playerId];
    return Boolean(p && p.active && p.fortressAlive);
  }

  /**
   * Mengirim pasukan dari pad pemain yang masih hidup menuju zona target yang sah.
   */
  dispatchTroops(playerId: PlayerId, unitType: UnitType, targetZoneId: string): boolean {
    if (this.state.phase !== 'PLAYING') return false;
    const player = this.state.players[playerId];
    if (!player || !player.active || !player.fortressAlive || player.cooldown > 0) return false;
    if (player.reserve < 1) return false;

    const validTargets = getValidTargetZones(this.state.zones, playerId);
    const targetZone = validTargets.find((z) => z.id === targetZoneId);
    if (!targetZone) return false;

    const originZone = this.findDispatchOrigin(playerId, targetZone);
    if (!originZone) return false;

    const batch = Math.min(this.config.dispatchBatchSize, Math.floor(player.reserve));
    if (batch <= 0) return false;

    player.selectedType = unitType;
    player.reserve -= batch;
    player.cooldown = player.maxCooldown;

    const clampInZone = (val: number, min: number, max: number) =>
      Math.max(min + 18, Math.min(max - 18, val));

    for (let i = 0; i < batch; i += 1) {
      const angle = (Math.PI * 2 * i) / Math.max(1, batch);
      const spread = batch > 1 ? 14 : 0;
      const offX = Math.cos(angle) * spread;
      const offY = Math.sin(angle) * spread;
      // Bergerak lurus langsung dari titik asal ke titik tujuan tanpa belok di zona perantara
      const unit: UnitEntity = {
        id: this.state.nextUnitId++,
        owner: playerId,
        type: unitType,
        strength: this.config.unitBaseStrength,
        x: originZone.cx + offX,
        y: originZone.cy + offY,
        currentZoneId: originZone.id,
        targetZoneId: targetZone.id,
        pathQueue: [targetZone.id],
        destX: clampInZone(targetZone.cx + offX, targetZone.x, targetZone.x + targetZone.w),
        destY: clampInZone(targetZone.cy + offY, targetZone.y, targetZone.y + targetZone.h),
        vx: 0,
        vy: 0,
        hitFlash: 0,
      };
      this.state.units.push(unit);
    }

    this.pendingEvents.push({ type: 'dispatch', playerId, unitType });
    this.syncPlayerStats();
    return true;
  }

  /** Helper untuk pad sentuh: pilih target sah berdasarkan arah geser (drag vector) lalu kirim pasukan. */
  dispatchByDirection(
    playerId: PlayerId,
    unitType: UnitType,
    dirX: number,
    dirY: number,
  ): boolean {
    const fort = getZoneById(this.state.zones, `fort-${playerId}`);
    const originX = fort?.cx ?? this.config.worldWidth * 0.5;
    const originY = fort?.cy ?? this.config.worldHeight * 0.5;
    const target = selectTargetZoneByDirection(
      this.state.zones,
      playerId,
      originX,
      originY,
      dirX,
      dirY,
    );
    if (!target) return false;
    return this.dispatchTroops(playerId, unitType, target.id);
  }

  /** Helper untuk kontrol keyboard desktop: geser target tujuan pemain. */
  cycleKeyboardAim(playerId: PlayerId, delta: number): void {
    const p = this.state.players[playerId];
    if (!p || !p.active || !p.fortressAlive) return;
    const targets = getValidTargetZones(this.state.zones, playerId).filter(
      (z) => z.fortressOf !== playerId,
    );
    if (targets.length === 0) return;
    p.aimIndex = (p.aimIndex + delta + targets.length) % targets.length;
  }

  /** Mengambil zona target yang sedang dibidik keyboard pemain. */
  getKeyboardTargetZone(playerId: PlayerId): ZoneTile | null {
    const p = this.state.players[playerId];
    if (!p || !p.active || !p.fortressAlive) return null;
    const targets = getValidTargetZones(this.state.zones, playerId).filter(
      (z) => z.fortressOf !== playerId,
    );
    if (targets.length === 0) return null;
    return targets[p.aimIndex % targets.length];
  }

  /** Simulasi satu langkah waktu deterministik (dt dalam detik). */
  step(rawDt: number): void {
    const dt = Math.min(Math.max(rawDt, 0), 0.1);
    if (dt <= 0) return;

    this.state.elapsed += dt;
    this.updateEffects(dt);

    if (this.state.phase === 'PAUSED' || this.state.phase === 'MATCH_END') {
      return;
    }

    if (this.state.phase === 'COUNTDOWN') {
      this.state.countdown -= dt;
      if (this.state.countdown <= 0) {
        this.state.countdown = 0;
        this.state.phase = 'PLAYING';
        this.state.goFlash = START_GO_SECONDS;
      }
      return;
    }

    if (this.state.goFlash > 0 && this.state.phase === 'PLAYING') {
      this.state.goFlash = Math.max(0, this.state.goFlash - dt);
    }

    if (this.state.phase === 'TIE_BREAKER_BANNER') {
      this.state.bannerTimer -= dt;
      if (this.state.bannerTimer <= 0) {
        this.startTieBreakerRound(this.state.tieBreakerPlayers);
      }
      return;
    }

    // --- FASE PLAYING ---
    const aliveBeforeStep = this.getAlivePlayerIds();
    this.state.roundTimeLeft = Math.max(0, this.state.roundTimeLeft - dt);

    // 1. Update cooldown pad & rekrutmen pasif dari jalur & pulau tengah
    this.updatePlayerCooldownsAndRecruitment(dt);

    // 2. Gerakkan unit menuju target zone
    this.updateUnitMovement(dt);

    // 3. Resolusi pertempuran RPS antar unit musuh yang bertemu
    this.resolveAllCombats();

    // 4. Serangan ke benteng musuh
    this.resolveFortressAssaults();

    // 5. Bersihkan unit yang sudah gugur
    this.state.units = this.state.units.filter((u) => u.strength > 0);

    // 6. Hitung ulang kepemilikan zona
    const captured = recalculateZoneControl(this.state.zones, this.state.units);
    for (const c of captured) {
      this.pendingEvents.push({ type: 'zone-captured', zoneId: c.zoneId, owner: c.owner });
    }

    this.syncPlayerStats();

    // 7. Cek kondisi menang langsung (tinggal 1 hidup) ATAU waktu habis
    this.checkEndConditions(aliveBeforeStep);
  }

  getUiState(): PirateLaneUiState {
    const center = getZoneById(this.state.zones, 'center');
    return {
      phase: this.state.phase,
      isTieBreaker: this.state.isTieBreaker,
      tieBreakerPlayers: [...this.state.tieBreakerPlayers],
      roundTimeLeft: this.state.roundTimeLeft,
      countdown: this.state.countdown,
      goFlash: this.state.goFlash,
      players: {
        p1: { ...this.state.players.p1 },
        p2: { ...this.state.players.p2 },
        p3: { ...this.state.players.p3 },
        p4: { ...this.state.players.p4 },
      },
      matchWinnerId: this.state.matchWinnerId,
      winReason: this.state.winReason,
      centerOwner: center?.owner ?? null,
    };
  }

  getAlivePlayerIds(): PlayerId[] {
    return ALL_PLAYER_IDS.filter(
      (id) => this.state.players[id].active && this.state.players[id].fortressAlive,
    );
  }

  /**
   * Mengevaluasi pemimpin wilayah saat waktu habis HANYA di antara pemain yang masih hidup (`fortressAlive`).
   * Pemain yang sudah mati tidak dihitung meskipun wilayahnya banyak.
   * - Jika hanya 1 pemain unggul wilayah -> langsung menang.
   * - Jika >= 2 pemain hidup seri wilayah tertinggi -> kembalikan seluruh pemain yang seri untuk masuk 1 ronde penentuan.
   */
  evaluateTimeUpLeaders(fallbackCandidates?: readonly PlayerId[]): PlayerId[] {
    let survivors = this.getAlivePlayerIds();
    if (survivors.length === 0 && fallbackCandidates && fallbackCandidates.length > 0) {
      survivors = [...fallbackCandidates];
    }
    if (survivors.length <= 1) return survivors;

    let maxZones = -1;
    for (const id of survivors) {
      const zc = this.state.players[id].zonesControlled;
      if (zc > maxZones) maxZones = zc;
    }
    return survivors.filter((id) => this.state.players[id].zonesControlled === maxZones);
  }

  private createMatchState(playerCount: number): PirateLaneState {
    const activeIds = ALL_PLAYER_IDS.slice(0, playerCount);
    return this.buildArenaState(playerCount, activeIds, false);
  }

  private startTieBreakerRound(tiedPlayers: readonly PlayerId[]): void {
    const participants =
      tiedPlayers.length >= 2 ? [...tiedPlayers] : ALL_PLAYER_IDS.slice(0, this.state.playerCount);
    this.state = this.buildArenaState(this.state.playerCount, participants, true);
  }

  private buildArenaState(
    playerCount: number,
    activeIds: readonly PlayerId[],
    isTieBreaker: boolean,
  ): PirateLaneState {
    const startReserve =
      this.config.startingTroops.infantry +
      this.config.startingTroops.cavalry +
      this.config.startingTroops.archer;

    const makePlayer = (id: PlayerId): PlayerState => {
      const active = activeIds.includes(id);
      return {
        id,
        active,
        fortressHp: active ? this.config.fortressMaxHp : 0,
        fortressMaxHp: this.config.fortressMaxHp,
        fortressAlive: active,
        reserve: active ? startReserve : 0,
        reserveCarry: 0,
        selectedType: 'infantry',
        aimIndex: 0,
        cooldown: 0,
        maxCooldown: this.config.padCooldownSeconds,
        zonesControlled: active ? 3 : 0,
        troopsOnField: 0,
      };
    };

    const state: PirateLaneState = {
      phase: this.config.roundBannerSeconds > 0 ? 'COUNTDOWN' : 'PLAYING',
      playerCount,
      isTieBreaker,
      tieBreakerPlayers: isTieBreaker ? [...activeIds] : [],
      roundTimeLeft: isTieBreaker ? this.config.tieBreakerTimeSeconds : this.config.roundTimeSeconds,
      bannerTimer: this.config.roundBannerSeconds,
      countdown: this.config.roundBannerSeconds,
      goFlash: 0,
      elapsed: 0,
      nextUnitId: 1,
      zones: createZoneGraph(this.config, activeIds),
      players: {
        p1: makePlayer('p1'),
        p2: makePlayer('p2'),
        p3: makePlayer('p3'),
        p4: makePlayer('p4'),
      },
      units: [],
      effects: [],
      matchWinnerId: null,
      winReason: null,
    };

    this.state = state;
    this.syncPlayerStats();
    return state;
  }

  private findDispatchOrigin(playerId: PlayerId, targetZone: ZoneTile): ZoneTile | null {
    const fort = getZoneById(this.state.zones, `fort-${playerId}`);
    if (fort && this.state.players[playerId].fortressAlive) {
      return fort;
    }
    const owned = this.state.zones.filter((z) => z.owner === playerId);
    if (owned.length > 0) {
      owned.sort(
        (a, b) =>
          Math.hypot(a.cx - targetZone.cx, a.cy - targetZone.cy) -
          Math.hypot(b.cx - targetZone.cx, b.cy - targetZone.cy),
      );
      return owned[0];
    }
    return fort ?? this.state.zones[0] ?? null;
  }

  private updatePlayerCooldownsAndRecruitment(dt: number): void {
    for (const id of this.getActivePlayerIds()) {
      const p = this.state.players[id];
      if (!p.fortressAlive) continue;

      if (p.cooldown > 0) {
        p.cooldown = Math.max(0, p.cooldown - dt);
      }

      const nonCenterOwned = this.state.zones.filter(
        (z) => z.owner === id && z.ring !== 'center',
      ).length;
      const gainPerSec = nonCenterOwned * this.config.laneRecruitPerSecond;

      if (gainPerSec > 0) {
        p.reserveCarry += gainPerSec * dt;
        const whole = Math.floor(p.reserveCarry);
        if (whole > 0) {
          p.reserve = Math.min(99, p.reserve + whole);
          p.reserveCarry -= whole;
        }
      }
    }
  }

  private updateUnitMovement(dt: number): void {
    const speed = this.config.unitSpeed;

    for (const u of this.state.units) {
      if (u.strength <= 0) continue;
      if (u.hitFlash > 0) u.hitFlash = Math.max(0, u.hitFlash - dt);

      const targetZone = getZoneById(this.state.zones, u.targetZoneId);
      if (!targetZone) continue;

      const goalX = u.destX ?? targetZone.cx;
      const goalY = u.destY ?? targetZone.cy;
      const dx = goalX - u.x;
      const dy = goalY - u.y;
      const dist = Math.hypot(dx, dy);

      if (dist <= 4) {
        u.x = goalX;
        u.y = goalY;
        u.vx = 0;
        u.vy = 0;
      } else {
        const stepDist = Math.min(dist, speed * dt);
        u.vx = (dx / dist) * speed;
        u.vy = (dy / dist) * speed;
        u.x += (dx / dist) * stepDist;
        u.y += (dy / dist) * stepDist;
      }

      const zoneNow = findZoneAtPoint(this.state.zones, u.x, u.y);
      if (zoneNow) {
        u.currentZoneId = zoneNow.id;
      }
    }
  }

  private resolveAllCombats(): void {
    const r = this.config.combatEngageRadius;
    const units = this.state.units;

    for (let i = 0; i < units.length; i += 1) {
      const a = units[i];
      if (a.strength <= 0) continue;
      for (let j = i + 1; j < units.length; j += 1) {
        const b = units[j];
        if (b.strength <= 0 || a.owner === b.owner) continue;
        if (Math.hypot(a.x - b.x, a.y - b.y) <= r) {
          resolveUnitEngagement(a, b);
          const mx = (a.x + b.x) * 0.5;
          const my = (a.y + b.y) * 0.5;
          this.state.effects.push({
            x: mx,
            y: my,
            color: '#FEF08A',
            life: 0.28,
            maxLife: 0.28,
            radius: 26,
          });
          this.pendingEvents.push({ type: 'clash', x: mx, y: my });
          if (a.strength <= 0) break;
        }
      }
    }
  }

  private resolveFortressAssaults(): void {
    for (const u of this.state.units) {
      if (u.strength <= 0) continue;
      const zone = getZoneById(this.state.zones, u.currentZoneId);
      if (!zone || !zone.fortressOf || zone.fortressOf === u.owner) continue;

      const victim = this.state.players[zone.fortressOf];
      if (!victim || !victim.active || !victim.fortressAlive) continue;

      const hasDefenders = this.state.units.some(
        (d) => d.strength > 0 && d.owner === victim.id && d.currentZoneId === zone.id,
      );
      if (hasDefenders) continue;

      const dmg = u.strength * this.config.fortressDamagePerStrength;
      victim.fortressHp = Math.max(0, victim.fortressHp - dmg);
      u.strength = 0;

      this.state.effects.push({
        x: zone.cx,
        y: zone.cy,
        color: '#FB923C',
        life: 0.4,
        maxLife: 0.4,
        radius: 44,
      });
      this.pendingEvents.push({
        type: 'fortress-hit',
        victimId: victim.id,
        remainingHp: victim.fortressHp,
      });

      if (victim.fortressHp <= 0) {
        victim.fortressAlive = false;
        victim.reserve = 0;
        victim.reserveCarry = 0;
        victim.cooldown = 0;
        // Gugurkan pasukan pemain yang sudah mati & netralkan wilayahnya (kecuali benteng yang direbut penyerang)
        for (const unit of this.state.units) {
          if (unit.owner === victim.id) unit.strength = 0;
        }
        for (const z of this.state.zones) {
          if (z.id === zone.id) z.owner = u.owner;
          else if (z.owner === victim.id) z.owner = null;
        }
        this.pendingEvents.push({ type: 'fortress-destroyed', victimId: victim.id });
      }
    }
  }

  private checkEndConditions(aliveBeforeStep: readonly PlayerId[]): void {
    const aliveNow = this.getAlivePlayerIds();

    // 1. Jika semua lawan mati dan tinggal 1 pemain hidup -> otomatis langsung menang walau wilayahnya sedikit!
    if (aliveNow.length === 1) {
      this.finishMatch(aliveNow[0], 'last-survivor');
      return;
    }

    // Edge case: jika 2 benteng terakhir hancur bersamaan di tick yang sama -> masuk ronde penentuan
    if (aliveNow.length === 0) {
      const tied = aliveBeforeStep.length >= 2 ? [...aliveBeforeStep] : this.getActivePlayerIds();
      this.triggerTieBreaker(tied);
      return;
    }

    // 2. Waktu habis -> cek wilayah terbanyak di antara pemain yang masih hidup
    if (this.state.roundTimeLeft <= 0) {
      const leaders = this.evaluateTimeUpLeaders(aliveBeforeStep);
      if (leaders.length === 1) {
        this.finishMatch(leaders[0], 'most-zones');
      } else {
        this.triggerTieBreaker(leaders);
      }
    }
  }

  private triggerTieBreaker(tiedPlayers: PlayerId[]): void {
    this.state.isTieBreaker = true;
    this.state.tieBreakerPlayers = [...tiedPlayers];
    this.state.phase = 'TIE_BREAKER_BANNER';
    this.state.bannerTimer = this.config.tieBreakerBannerSeconds;
    this.pendingEvents.push({ type: 'tie-breaker', tiedPlayers: [...tiedPlayers] });
  }

  private finishMatch(winnerId: PlayerId, reason: WinReason): void {
    this.state.matchWinnerId = winnerId;
    this.state.winReason = reason;
    this.state.phase = 'MATCH_END';
    this.pendingEvents.push({ type: 'match-end', winnerId, reason });
  }

  private syncPlayerStats(): void {
    for (const id of ALL_PLAYER_IDS) {
      const p = this.state.players[id];
      // Pemain mati tidak terhitung wilayahnya (0)
      p.zonesControlled =
        p.active && p.fortressAlive
          ? this.state.zones.filter((z) => z.owner === id).length
          : 0;
      p.troopsOnField = this.state.units
        .filter((u) => u.owner === id && u.strength > 0)
        .reduce((sum, u) => sum + u.strength, 0);
    }
  }

  private updateEffects(dt: number): void {
    const next: PirateLaneState['effects'] = [];
    for (const ef of this.state.effects) {
      ef.life -= dt;
      if (ef.life > 0) next.push(ef);
    }
    this.state.effects = next;
  }
}
