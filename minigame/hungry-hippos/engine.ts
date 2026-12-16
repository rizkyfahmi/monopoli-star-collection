import type {
  Ball,
  BallKind,
  BotSkill,
  CornerLauncher,
  GameEvent,
  GameState,
  HippoId,
  HippoPlayer,
  HippoSide,
  HungryHipposUiState,
  ParticleKind,
} from './types';

export const POND_RADIUS = 5.0;
export const ROUND_DURATION = 45;
export const FRENZY_THRESHOLD = 10;
export const COUNTDOWN_SECONDS = 3;

const TAU = Math.PI * 2;

// Hippo lunge timing & narrow active catch-window constants
const EXTEND_DURATION = 0.095;
const APEX_DURATION = 0.085; // Fraction-of-a-second active bite window at max reach!
const RETRACT_DURATION = 0.145;

// Seat & head geometry in world units (pond center = 0, 0; rim = 5.0)
export const HIPPO_REST_HEAD_DIST = 4.22;
export const HIPPO_MAX_LUNGE_TRAVEL = 2.48; // Reaches inward to r = 1.74 at full extension
const MOUTH_CATCH_RADIUS = 0.78;
const HEAD_BODY_BLOCK_RADIUS = 0.68;

// Stamina & status durations
const MAX_STAMINA = 100;
const LUNGE_STAMINA_COST = 24;
const STAMINA_REGEN_PER_SEC = 33;
const EXHAUST_STUN_SECONDS = 1.5;
const BOMB_FREEZE_SECONDS = 1.5;

// Ball physics constants
const NORMAL_BALL_RADIUS = 0.28;
const GOLDEN_BALL_RADIUS = 0.31;
const BOMB_BALL_RADIUS = 0.33;

const MAX_ACTIVE_BALLS_NORMAL = 16;
const MAX_ACTIVE_BALLS_FRENZY = 28;
const LAUNCH_INTERVAL_NORMAL = 0.88;
const LAUNCH_INTERVAL_FRENZY = 0.42; // >2x faster during Frenzy Mode!
const MAX_PARTICLES = 320;

const NORMAL_MARBLE_COLORS: ReadonlyArray<readonly [string, string]> = [
  ['#DC2626', '#FECACA'],
  ['#2563EB', '#BFDBFE'],
  ['#16A34A', '#BBF7D0'],
  ['#EA580C', '#FED7AA'],
];

const INV_SQRT2 = Math.SQRT1_2;

interface HippoSlotBlueprint {
  id: HippoId;
  side: HippoSide;
  humanName: string;
  botName: string;
  shortName: string;
  defaultBotSkill: BotSkill;
  color: string;
  deepColor: string;
  lightColor: string;
  seatDirX: number;
  seatDirY: number;
}

/**
 * 4 Sculpted Mechanical Hippos seated at the 4 diagonal corners of the stone oasis pond:
 * - P1 Terracotta Orange (Bottom-Left)
 * - P2 Golden Ochre      (Bottom-Right)
 * - P3 Forest Green      (Top-Left)
 * - P4 Rose Pink         (Top-Right)
 */
export const HIPPO_BLUEPRINTS: readonly HippoSlotBlueprint[] = [
  {
    id: 'hippo-1',
    side: 'bottom',
    humanName: 'Pemain 1',
    botName: 'Bot Normal',
    shortName: 'P1',
    defaultBotSkill: 'balanced',
    color: '#E06322',
    deepColor: '#8C320B',
    lightColor: '#FDBA74',
    seatDirX: -INV_SQRT2,
    seatDirY: INV_SQRT2,
  },
  {
    id: 'hippo-2',
    side: 'right',
    humanName: 'Pemain 2',
    botName: 'Bot Hard',
    shortName: 'P2',
    defaultBotSkill: 'aggressive',
    color: '#DFAD32',
    deepColor: '#8A6210',
    lightColor: '#FEF08A',
    seatDirX: INV_SQRT2,
    seatDirY: INV_SQRT2,
  },
  {
    id: 'hippo-3',
    side: 'left',
    humanName: 'Pemain 3',
    botName: 'Bot Hard',
    shortName: 'P3',
    defaultBotSkill: 'aggressive',
    color: '#3D8C36',
    deepColor: '#1E521A',
    lightColor: '#BBF7D0',
    seatDirX: -INV_SQRT2,
    seatDirY: -INV_SQRT2,
  },
  {
    id: 'hippo-4',
    side: 'top',
    humanName: 'Pemain 4',
    botName: 'Bot Normal',
    shortName: 'P4',
    defaultBotSkill: 'balanced',
    color: '#D85B8E',
    deepColor: '#88234E',
    lightColor: '#FBCFE8',
    seatDirX: INV_SQRT2,
    seatDirY: -INV_SQRT2,
  },
];

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export class HungryHipposEngine {
  state: GameState;

  private humanCount: number;
  private pendingEvents: GameEvent[] = [];
  private queuedTriggers: Set<HippoId> = new Set();
  private nextBallId = 1;
  private nextPopupId = 1;
  private nextParticleId = 1;
  private launchTimer = 0.35;
  private launcherCursor = 0;
  private lastCountdownNumber = COUNTDOWN_SECONDS + 1;
  private lastUrgentSecond = 6;

  constructor(initialPlayers: number, startWithIntro = true) {
    this.humanCount = clamp(Math.round(initialPlayers) || 2, 1, 4);
    this.state = this.createInitialState(startWithIntro ? 'INTRO' : 'COUNTDOWN');
  }

  startMatch(): void {
    this.resetCounters();
    this.state = this.createInitialState('PLAYING');
    this.state.goFlash = 0.9;
  }

  restart(): void {
    this.resetCounters();
    this.state = this.createInitialState('PLAYING');
    this.state.goFlash = 0.9;
  }

  pause(): void {
    if (this.state.phase !== 'PLAYING' && this.state.phase !== 'COUNTDOWN') return;
    this.state.phaseBeforePause = this.state.phase;
    this.state.phase = 'PAUSED';
  }

  resume(): void {
    if (this.state.phase !== 'PAUSED') return;
    this.state.phase = this.state.phaseBeforePause ?? 'PLAYING';
    this.state.phaseBeforePause = null;
  }

  /** Queues a chomp/lunge action for a human player (processed on next simulation tick). */
  triggerChomp(hippoId: HippoId): void {
    if (this.state.phase !== 'PLAYING') return;
    const hippo = this.state.hippos.find((h) => h.id === hippoId);
    if (!hippo || hippo.isBot) return;
    this.queuedTriggers.add(hippoId);
  }

  getUiState(): HungryHipposUiState {
    const { state } = this;
    return {
      phase: state.phase,
      humanCount: state.humanCount,
      countdown: state.countdown,
      goFlash: state.goFlash,
      timeLeft: state.timeLeft,
      frenzy: state.frenzy,
      frenzyFlash: state.frenzyFlash,
      suddenDeath: state.suddenDeath,
      suddenDeathFlash: state.suddenDeathFlash,
      hippos: state.hippos.map((h) => ({
        id: h.id,
        side: h.side,
        name: h.name,
        shortName: h.shortName,
        isBot: h.isBot,
        botSkill: h.botSkill,
        color: h.color,
        deepColor: h.deepColor,
        lightColor: h.lightColor,
        score: h.score,
        stamina: h.stamina,
        maxStamina: h.maxStamina,
        exhausted: h.exhaustedTimer > 0,
        frozen: h.frozenTimer > 0,
      })),
      standings: state.standings.map((s) => ({ ...s })),
      isTie: state.isTie,
    };
  }

  update(deltaSeconds: number): GameEvent[] {
    const dt = clamp(deltaSeconds, 0, 0.05);
    this.pendingEvents = [];

    if (this.state.phase === 'PAUSED' || this.state.phase === 'INTRO') {
      this.queuedTriggers.clear();
      return this.pendingEvents;
    }

    if (this.state.phase === 'COUNTDOWN') {
      this.queuedTriggers.clear();
      this.state.countdown = Math.max(0, this.state.countdown - dt);
      const shown = Math.ceil(this.state.countdown);
      if (shown >= 1 && shown !== this.lastCountdownNumber) {
        this.lastCountdownNumber = shown;
        this.pendingEvents.push({ type: 'countdown', value: shown });
      }
      this.updateBalls(dt * 0.45);
      this.updatePopupsAndParticles(dt);
      if (this.state.countdown <= 0) {
        this.state.phase = 'PLAYING';
        this.state.goFlash = 0.85;
        this.pendingEvents.push({ type: 'go' });
      }
      return this.pendingEvents;
    }

    if (this.state.phase === 'FINISHED') {
      this.queuedTriggers.clear();
      this.state.goFlash = Math.max(0, this.state.goFlash - dt);
      this.state.frenzyFlash = Math.max(0, this.state.frenzyFlash - dt);
      this.state.suddenDeathFlash = Math.max(0, this.state.suddenDeathFlash - dt);
      this.state.screenShake = Math.max(0, this.state.screenShake - dt * 2.4);
      this.updateBalls(dt * 0.35);
      this.updatePopupsAndParticles(dt);
      return this.pendingEvents;
    }

    // PLAYING phase (including Sudden Death Overtime if tied at 00s!)
    this.state.elapsed += dt;
    this.state.goFlash = Math.max(0, this.state.goFlash - dt);
    this.state.frenzyFlash = Math.max(0, this.state.frenzyFlash - dt);
    this.state.suddenDeathFlash = Math.max(0, this.state.suddenDeathFlash - dt);
    this.state.screenShake = Math.max(0, this.state.screenShake - dt * 2.8);

    if (!this.state.suddenDeath) {
      this.state.timeLeft = Math.max(0, this.state.timeLeft - dt);

      // Trigger Frenzy Mode in the final 10 seconds!
      if (!this.state.frenzy && this.state.timeLeft <= FRENZY_THRESHOLD && this.state.timeLeft > 0) {
        this.state.frenzy = true;
        this.state.frenzyFlash = 1.6;
        this.launchTimer = Math.min(this.launchTimer, 0.08);
        this.pendingEvents.push({ type: 'frenzy' });
        // Burst-launch 4 bonus balls from all 4 corners right as Frenzy kicks in!
        for (let i = 0; i < this.state.launchers.length; i += 1) {
          this.fireLauncher(this.state.launchers[i], i === 0 ? 'golden' : undefined);
        }
      }

      // Last 5 seconds tick alert
      const secCeil = Math.ceil(this.state.timeLeft);
      if (secCeil >= 1 && secCeil <= 5 && secCeil < this.lastUrgentSecond) {
        this.lastUrgentSecond = secCeil;
        this.pendingEvents.push({ type: 'tick-urgent' });
      }
    }

    this.updateLaunchers(dt);
    this.updateBotDecisions(dt);
    this.processQueuedLunges();
    this.updateHippos(dt);
    this.updateBalls(dt);
    this.checkMouthCaptures();
    this.updatePopupsAndParticles(dt);

    // Check end-of-regulation or Sudden Death resolution
    if (this.state.phase === 'PLAYING' && this.state.timeLeft <= 0) {
      const soleLeader = this.getSoleLeader();
      if (soleLeader) {
        this.finishMatch(soleLeader.id);
      } else if (!this.state.suddenDeath) {
        this.enterSuddenDeath();
      }
    }

    return this.pendingEvents;
  }

  private resetCounters(): void {
    this.pendingEvents = [];
    this.queuedTriggers.clear();
    this.nextBallId = 1;
    this.nextPopupId = 1;
    this.nextParticleId = 1;
    this.launchTimer = 0.25;
    this.launcherCursor = 0;
    this.lastCountdownNumber = COUNTDOWN_SECONDS + 1;
    this.lastUrgentSecond = 6;
  }

  private createInitialState(initialPhase: 'INTRO' | 'COUNTDOWN' | 'PLAYING'): GameState {
    // Assign varied AI bot skills when there are multiple bots (e.g. 1P vs 3 Bots!)
    const botSkillPool: readonly BotSkill[] = ['aggressive', 'balanced', 'relaxed'];
    let botIndex = 0;

    const hippos: HippoPlayer[] = HIPPO_BLUEPRINTS.map((bp, idx) => {
      const isBot = idx >= this.humanCount;
      const skill = isBot ? botSkillPool[botIndex++ % botSkillPool.length] : bp.defaultBotSkill;
      const botLabel =
        skill === 'aggressive'
          ? 'Bot Cepat'
          : skill === 'balanced'
            ? 'Bot Sedang'
            : 'Bot Santai';

      return {
        id: bp.id,
        side: bp.side,
        name: isBot ? botLabel : bp.humanName,
        shortName: bp.shortName,
        isBot,
        botSkill: skill,
        botReactionTimer: 0.25 + idx * 0.12,
        color: bp.color,
        deepColor: bp.deepColor,
        lightColor: bp.lightColor,
        seatDirX: bp.seatDirX,
        seatDirY: bp.seatDirY,
        inwardX: -bp.seatDirX,
        inwardY: -bp.seatDirY,
        score: 0,
        normalEaten: 0,
        goldenEaten: 0,
        bombsEaten: 0,
        stamina: MAX_STAMINA,
        maxStamina: MAX_STAMINA,
        lungeStage: 'IDLE',
        lungeTimer: 0,
        extension: 0,
        hitboxActive: false,
        exhaustedTimer: 0,
        frozenTimer: 0,
        chewTimer: 0,
        shakeTimer: 0,
        leverPress: 0,
      };
    });

    // 4 Carved Stone Spillway Marble Launchers at the 4 cardinal gaps between the diagonal Hippos
    const rim = POND_RADIUS - 0.14;
    const launchers: CornerLauncher[] = [
      { id: 1, x: 0, y: -rim, aimAngle: Math.PI * 0.5, recoil: 0, queuedKind: 'normal' },
      { id: 2, x: rim, y: 0, aimAngle: Math.PI, recoil: 0, queuedKind: 'normal' },
      { id: 3, x: 0, y: rim, aimAngle: -Math.PI * 0.5, recoil: 0, queuedKind: 'golden' },
      { id: 4, x: -rim, y: 0, aimAngle: 0, recoil: 0, queuedKind: 'normal' },
    ];

    const state: GameState = {
      phase: initialPhase,
      phaseBeforePause: null,
      humanCount: this.humanCount,
      pondRadius: POND_RADIUS,
      countdown: COUNTDOWN_SECONDS,
      goFlash: 0,
      timeLeft: ROUND_DURATION,
      elapsed: 0,
      frenzy: false,
      frenzyFlash: 0,
      suddenDeath: false,
      suddenDeathFlash: 0,
      screenShake: 0,
      hippos,
      balls: [],
      launchers,
      popups: [],
      particles: [],
      standings: [],
      isTie: false,
    };

    this.state = state;

    // Seed 6 lively marbles already rolling in the pond at match start
    for (let i = 0; i < 6; i += 1) {
      const ang = (i / 6) * TAU + 0.35;
      const dist = 0.85 + (i % 3) * 0.55;
      const speed = 2.1 + (i % 2) * 0.65;
      const vAng = ang + 1.25;
      this.spawnBall(
        'normal',
        Math.cos(ang) * dist,
        Math.sin(ang) * dist,
        Math.cos(vAng) * speed,
        Math.sin(vAng) * speed,
      );
    }

    return state;
  }

  private rollNextBallKind(frenzy: boolean): BallKind {
    const r = Math.random();
    if (frenzy) {
      if (r < 0.22) return 'golden';
      if (r < 0.39) return 'bomb';
      return 'normal';
    }
    if (r < 0.14) return 'golden';
    if (r < 0.3) return 'bomb';
    return 'normal';
  }

  private spawnBall(
    kind: BallKind,
    x: number,
    y: number,
    vx: number,
    vy: number,
  ): void {
    let radius = NORMAL_BALL_RADIUS;
    let color = '#EF4444';
    let highlight = '#FECACA';

    if (kind === 'golden') {
      radius = GOLDEN_BALL_RADIUS;
      color = '#F59E0B';
      highlight = '#FEF9C3';
    } else if (kind === 'bomb') {
      radius = BOMB_BALL_RADIUS;
      color = '#1E293B';
      highlight = '#FB7185';
    } else {
      const pair = NORMAL_MARBLE_COLORS[this.nextBallId % NORMAL_MARBLE_COLORS.length];
      color = pair[0];
      highlight = pair[1];
    }

    const ball: Ball = {
      id: this.nextBallId++,
      kind,
      x,
      y,
      vx,
      vy,
      radius,
      color,
      highlight,
      spin: Math.random() * TAU,
      spinRate: (Math.random() - 0.5) * 7,
      spawnAge: 0,
    };
    this.state.balls.push(ball);
  }

  private updateLaunchers(dt: number): void {
    for (const launcher of this.state.launchers) {
      launcher.recoil = Math.max(0, launcher.recoil - dt * 3.4);
    }

    const maxBalls = this.state.frenzy ? MAX_ACTIVE_BALLS_FRENZY : MAX_ACTIVE_BALLS_NORMAL;
    const interval = this.state.frenzy ? LAUNCH_INTERVAL_FRENZY : LAUNCH_INTERVAL_NORMAL;

    this.launchTimer -= dt;
    if (this.launchTimer <= 0) {
      this.launchTimer = interval * (0.82 + Math.random() * 0.36);

      if (this.state.balls.length < maxBalls) {
        const count = this.state.frenzy && this.state.balls.length + 1 < maxBalls ? 2 : 1;
        for (let c = 0; c < count; c += 1) {
          const launcher =
            this.state.launchers[this.launcherCursor % this.state.launchers.length];
          this.launcherCursor += 1;
          this.fireLauncher(launcher);
        }
      }
    }
  }

  private fireLauncher(launcher: CornerLauncher, forcedKind?: BallKind): void {
    const kind = forcedKind ?? launcher.queuedKind;
    launcher.queuedKind = this.rollNextBallKind(this.state.frenzy);
    launcher.recoil = 1;

    const spread = (Math.random() - 0.5) * 0.52;
    const angle = launcher.aimAngle + spread;
    const baseSpeed = this.state.frenzy ? 4.85 : 3.95;
    const speed = baseSpeed + Math.random() * 1.35;

    const spawnX = launcher.x + Math.cos(launcher.aimAngle) * 0.42;
    const spawnY = launcher.y + Math.sin(launcher.aimAngle) * 0.42;

    this.spawnBall(kind, spawnX, spawnY, Math.cos(angle) * speed, Math.sin(angle) * speed);
    this.spawnParticle('ring', spawnX, spawnY, 0, 0, 0.32, 0.22, '#BAE6FD');
    this.pendingEvents.push({ type: 'launch-ball', kind });
  }

  /**
   * Varied reaction AI for Bot Hippos:
   * - 'aggressive' (Bot Cepat): fast reaction, targets golden & normal balls eagerly, avoids bombs, keeps 1 lunge buffer so it rarely exhausts.
   * - 'balanced'   (Bot Sedang): solid medium timing when balls pass through apex chomp zone.
   * - 'relaxed'    (Bot Santai): slower reaction window, occasional eager chomp.
   */
  private updateBotDecisions(dt: number): void {
    for (const hippo of this.state.hippos) {
      if (!hippo.isBot) continue;
      if (
        hippo.lungeStage !== 'IDLE' ||
        hippo.exhaustedTimer > 0 ||
        hippo.frozenTimer > 0
      ) {
        continue;
      }

      hippo.botReactionTimer -= dt;
      if (hippo.botReactionTimer > 0) continue;

      // Bots manage stamina so they don't blindly stun themselves (reserve buffer)
      const staminaFloor =
        hippo.botSkill === 'aggressive'
          ? LUNGE_STAMINA_COST + 4
          : hippo.botSkill === 'balanced'
            ? LUNGE_STAMINA_COST + 12
            : LUNGE_STAMINA_COST + 20;
      if (hippo.stamina < staminaFloor) {
        hippo.botReactionTimer = 0.16;
        continue;
      }

      // Predict where balls will be in ~0.10s (when head reaches APEX!)
      const apexCenterDist = HIPPO_REST_HEAD_DIST - HIPPO_MAX_LUNGE_TRAVEL; // ~1.74 from center
      const apexX = hippo.seatDirX * apexCenterDist;
      const apexY = hippo.seatDirY * apexCenterDist;

      let bestDesire = 0;
      let bombDanger = false;

      for (const ball of this.state.balls) {
        const predX = ball.x + ball.vx * 0.1;
        const predY = ball.y + ball.vy * 0.1;
        const d = Math.hypot(predX - apexX, predY - apexY);

        if (ball.kind === 'bomb' && d < MOUTH_CATCH_RADIUS * 1.15) {
          bombDanger = true;
        } else if (ball.kind === 'golden' && d < MOUTH_CATCH_RADIUS * 1.12) {
          bestDesire = Math.max(bestDesire, 3.0);
        } else if (ball.kind === 'normal' && d < MOUTH_CATCH_RADIUS * 0.96) {
          bestDesire = Math.max(bestDesire, 1.0);
        }
      }

      const mistakeChance = hippo.botSkill === 'relaxed' ? 0.16 : 0.04;
      if (bestDesire > 0 && (!bombDanger || Math.random() < mistakeChance)) {
        this.queuedTriggers.add(hippo.id);
        const cooldownBase =
          hippo.botSkill === 'aggressive'
            ? 0.16
            : hippo.botSkill === 'balanced'
              ? 0.28
              : 0.44;
        hippo.botReactionTimer = cooldownBase + Math.random() * 0.18;
      } else {
        hippo.botReactionTimer = 0.07 + Math.random() * 0.07;
      }
    }
  }

  private processQueuedLunges(): void {
    for (const hippoId of this.queuedTriggers) {
      const hippo = this.state.hippos.find((h) => h.id === hippoId);
      if (!hippo) continue;

      if (
        hippo.lungeStage !== 'IDLE' ||
        hippo.exhaustedTimer > 0 ||
        hippo.frozenTimer > 0
      ) {
        continue;
      }

      // Deduct stamina; if button-mashing drains stamina to 0, trigger 1.5s Exhaustion Stun!
      hippo.stamina = Math.max(0, hippo.stamina - LUNGE_STAMINA_COST);
      hippo.leverPress = 1;

      if (hippo.stamina <= 0) {
        hippo.exhaustedTimer = EXHAUST_STUN_SECONDS;
        hippo.lungeStage = 'IDLE';
        hippo.extension = 0;
        hippo.hitboxActive = false;
        const headPos = this.getHippoHeadCenter(hippo);
        this.spawnPopup(headPos.x, headPos.y, 'LELAH!', '#FBBF24', 0.95);
        this.spawnBurst(headPos.x, headPos.y, 'spark', '#FDE047', 10);
        this.pendingEvents.push({ type: 'exhausted', hippoId: hippo.id });
        continue;
      }

      hippo.lungeStage = 'EXTENDING';
      hippo.lungeTimer = 0;
      hippo.extension = 0.05;
      hippo.hitboxActive = false;
      this.pendingEvents.push({ type: 'lunge', hippoId: hippo.id });
    }
    this.queuedTriggers.clear();
  }

  private updateHippos(dt: number): void {
    for (const hippo of this.state.hippos) {
      hippo.leverPress = Math.max(0, hippo.leverPress - dt * 4.5);
      hippo.chewTimer = Math.max(0, hippo.chewTimer - dt);
      hippo.shakeTimer = Math.max(0, hippo.shakeTimer - dt);

      if (hippo.frozenTimer > 0) {
        hippo.frozenTimer = Math.max(0, hippo.frozenTimer - dt);
        hippo.hitboxActive = false;
        hippo.extension = Math.max(0, hippo.extension - dt * 5);
        if (hippo.extension === 0) hippo.lungeStage = 'IDLE';
        continue;
      }

      if (hippo.exhaustedTimer > 0) {
        hippo.exhaustedTimer = Math.max(0, hippo.exhaustedTimer - dt);
        hippo.hitboxActive = false;
        hippo.extension = Math.max(0, hippo.extension - dt * 4);
        // Slowly recover initial stamina while stunned so hippo has ~45% upon waking
        hippo.stamina = Math.min(
          hippo.maxStamina,
          hippo.stamina + (hippo.maxStamina * 0.45 / EXHAUST_STUN_SECONDS) * dt,
        );
        continue;
      }

      if (hippo.lungeStage === 'IDLE') {
        hippo.extension = 0;
        hippo.hitboxActive = false;
        hippo.stamina = Math.min(
          hippo.maxStamina,
          hippo.stamina + STAMINA_REGEN_PER_SEC * dt,
        );
        continue;
      }

      hippo.lungeTimer += dt;

      if (hippo.lungeStage === 'EXTENDING') {
        const t = clamp(hippo.lungeTimer / EXTEND_DURATION, 0, 1);
        // Fast ease-out snap forward
        hippo.extension = 1 - (1 - t) * (1 - t);
        // Active catch hitbox opens only right as the jaws reach peak extension!
        hippo.hitboxActive = hippo.extension >= 0.82;
        if (hippo.lungeTimer >= EXTEND_DURATION) {
          hippo.lungeStage = 'APEX';
          hippo.lungeTimer = 0;
          hippo.extension = 1;
          hippo.hitboxActive = true;
          const mouth = this.getHippoMouthCenter(hippo);
          this.spawnParticle('ring', mouth.x, mouth.y, 0, 0, 0.24, 0.35, 'rgba(255,255,255,0.75)');
        }
      } else if (hippo.lungeStage === 'APEX') {
        hippo.extension = 1;
        hippo.hitboxActive = true; // Narrow ~85ms peak bite window!
        if (hippo.lungeTimer >= APEX_DURATION) {
          hippo.lungeStage = 'RETRACTING';
          hippo.lungeTimer = 0;
          hippo.hitboxActive = false;
        }
      } else if (hippo.lungeStage === 'RETRACTING') {
        hippo.hitboxActive = false;
        const t = clamp(hippo.lungeTimer / RETRACT_DURATION, 0, 1);
        hippo.extension = 1 - t * t;
        if (hippo.lungeTimer >= RETRACT_DURATION) {
          hippo.lungeStage = 'IDLE';
          hippo.lungeTimer = 0;
          hippo.extension = 0;
        }
      }
    }
  }

  getHippoHeadCenter(hippo: HippoPlayer): { x: number; y: number } {
    const dist = HIPPO_REST_HEAD_DIST - hippo.extension * HIPPO_MAX_LUNGE_TRAVEL;
    return {
      x: hippo.seatDirX * dist,
      y: hippo.seatDirY * dist,
    };
  }

  getHippoMouthCenter(hippo: HippoPlayer): { x: number; y: number } {
    const dist = HIPPO_REST_HEAD_DIST - hippo.extension * HIPPO_MAX_LUNGE_TRAVEL - 0.26;
    return {
      x: hippo.seatDirX * dist,
      y: hippo.seatDirY * dist,
    };
  }

  private updateBalls(dt: number): void {
    const { balls, hippos } = this.state;

    for (const ball of balls) {
      ball.spawnAge += dt;
      ball.spin = (ball.spin + ball.spinRate * dt) % TAU;

      // Gentle concave pond bowl gravity + subtle water current swirl keeps balls active in center!
      const distFromCenter = Math.hypot(ball.x, ball.y);
      if (distFromCenter > 0.35) {
        const nx = ball.x / distFromCenter;
        const ny = ball.y / distFromCenter;
        const bowlPull = 1.45 * (distFromCenter / POND_RADIUS);
        ball.vx -= nx * bowlPull * dt;
        ball.vy -= ny * bowlPull * dt;

        // Subtle tangential water current
        ball.vx += -ny * 0.42 * dt;
        ball.vy += nx * 0.42 * dt;
      }

      // Light fluid damping + minimum lively roll speed
      const drag = Math.exp(-0.22 * dt);
      ball.vx *= drag;
      ball.vy *= drag;

      const speed = Math.hypot(ball.vx, ball.vy);
      const minSpeed = this.state.frenzy ? 2.1 : 1.55;
      if (speed > 1e-4 && speed < minSpeed) {
        const boost = (minSpeed - speed) * 1.8 * dt;
        ball.vx += (ball.vx / speed) * boost;
        ball.vy += (ball.vy / speed) * boost;
      }

      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;

      // Circular Pond Wall Bounce
      const maxR = POND_RADIUS - ball.radius;
      const rNow = Math.hypot(ball.x, ball.y);
      if (rNow > maxR && rNow > 1e-5) {
        const nx = ball.x / rNow;
        const ny = ball.y / rNow;
        ball.x = nx * maxR;
        ball.y = ny * maxR;

        const dot = ball.vx * nx + ball.vy * ny;
        if (dot > 0) {
          ball.vx -= 1.88 * dot * nx;
          ball.vy -= 1.88 * dot * ny;
        }
      }

      // Physical deflection off non-biting Hippo heads (when hitboxActive is FALSE!)
      for (const hippo of hippos) {
        if (hippo.hitboxActive) continue;
        const head = this.getHippoHeadCenter(hippo);
        const dx = ball.x - head.x;
        const dy = ball.y - head.y;
        const d = Math.hypot(dx, dy);
        const minDist = ball.radius + HEAD_BODY_BLOCK_RADIUS;
        if (d > 1e-5 && d < minDist) {
          const nx = dx / d;
          const ny = dy / d;
          ball.x = head.x + nx * minDist;
          ball.y = head.y + ny * minDist;
          const dot = ball.vx * nx + ball.vy * ny;
          if (dot < 0) {
            ball.vx -= 1.75 * dot * nx;
            ball.vy -= 1.75 * dot * ny;
          }
          // Extra forward knock when retracting/extending
          if (hippo.lungeStage === 'EXTENDING') {
            ball.vx += hippo.inwardX * 1.4;
            ball.vy += hippo.inwardY * 1.4;
          }
        }
      }
    }

    // Pairwise 2D Elastic Ball-to-Ball Collisions
    for (let i = 0; i < balls.length; i += 1) {
      for (let j = i + 1; j < balls.length; j += 1) {
        const a = balls[i];
        const b = balls[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minDist = a.radius + b.radius;
        if (dist > 1e-5 && dist < minDist) {
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = (minDist - dist) * 0.5;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const velAlongNormal = rvx * nx + rvy * ny;
          if (velAlongNormal < 0) {
            const restitution = 0.92;
            const impulse = -(1 + restitution) * velAlongNormal * 0.5;
            a.vx -= impulse * nx;
            a.vy -= impulse * ny;
            b.vx += impulse * nx;
            b.vy += impulse * ny;
          }
        }
      }
    }
  }

  private checkMouthCaptures(): void {
    const { balls, hippos } = this.state;

    for (let bIdx = balls.length - 1; bIdx >= 0; bIdx -= 1) {
      const ball = balls[bIdx];
      let capturedBy: HippoPlayer | null = null;
      let bestDist = Number.POSITIVE_INFINITY;

      for (const hippo of hippos) {
        if (!hippo.hitboxActive) continue;
        const mouth = this.getHippoMouthCenter(hippo);
        const d = Math.hypot(ball.x - mouth.x, ball.y - mouth.y);
        if (d <= MOUTH_CATCH_RADIUS + ball.radius * 0.65 && d < bestDist) {
          bestDist = d;
          capturedBy = hippo;
        }
      }

      if (!capturedBy) continue;

      // Consume the ball!
      balls.splice(bIdx, 1);

      if (ball.kind === 'normal') {
        capturedBy.score += 1;
        capturedBy.normalEaten += 1;
        capturedBy.chewTimer = 0.38;
        this.spawnPopup(ball.x, ball.y, '+1', '#E0F2FE', 1.05);
        this.spawnBurst(ball.x, ball.y, 'crumb', ball.color, 9);
        this.pendingEvents.push({ type: 'eat-normal', hippoId: capturedBy.id });
      } else if (ball.kind === 'golden') {
        capturedBy.score += 5;
        capturedBy.goldenEaten += 1;
        capturedBy.chewTimer = 0.52;
        this.spawnPopup(ball.x, ball.y, '+5 GOLD!', '#FDE047', 1.25);
        this.spawnBurst(ball.x, ball.y, 'spark', '#FACC15', 18);
        this.spawnParticle('ring', ball.x, ball.y, 0, 0, 0.42, 0.3, '#FEF08A');
        this.pendingEvents.push({ type: 'eat-golden', hippoId: capturedBy.id });
      } else {
        // Spiky Bomb Ball: -3 points, 1.5s freeze, and screen/hippo shake!
        capturedBy.score = Math.max(0, capturedBy.score - 3);
        capturedBy.bombsEaten += 1;
        capturedBy.frozenTimer = BOMB_FREEZE_SECONDS;
        capturedBy.shakeTimer = 0.65;
        capturedBy.hitboxActive = false;
        capturedBy.lungeStage = 'RETRACTING';
        this.state.screenShake = 0.55;
        this.spawnPopup(ball.x, ball.y, '-3', '#FB7185', 1.28);
        this.spawnBurst(ball.x, ball.y, 'ice', '#38BDF8', 14);
        this.spawnBurst(ball.x, ball.y, 'spark', '#F97316', 14);
        this.spawnParticle('ring', ball.x, ball.y, 0, 0, 0.45, 0.35, '#38BDF8');
        this.pendingEvents.push({ type: 'eat-bomb', hippoId: capturedBy.id });
      }

      // In Sudden Death Overtime, the exact instant a single sole leader emerges, end immediately!
      if (this.state.suddenDeath) {
        const soleLeader = this.getSoleLeader();
        if (soleLeader) {
          this.finishMatch(soleLeader.id);
          return;
        }
      }
    }
  }

  /** Returns the single unique highest-scoring Hippo, or null if 2+ Hippos are tied at the top. */
  private getSoleLeader(): HippoPlayer | null {
    let maxScore = -1;
    let count = 0;
    let sole: HippoPlayer | null = null;
    for (const h of this.state.hippos) {
      if (h.score > maxScore) {
        maxScore = h.score;
        count = 1;
        sole = h;
      } else if (h.score === maxScore) {
        count += 1;
        sole = null;
      }
    }
    return count === 1 ? sole : null;
  }

  private enterSuddenDeath(): void {
    this.state.suddenDeath = true;
    this.state.suddenDeathFlash = 1.9;
    this.state.frenzy = true;
    this.state.frenzyFlash = 0;
    this.launchTimer = 0.06;
    this.pendingEvents.push({ type: 'sudden-death' });

    // Launch a dramatic wave of Golden & Normal tie-breaker marbles from all 4 corners!
    for (let i = 0; i < this.state.launchers.length; i += 1) {
      this.fireLauncher(
        this.state.launchers[i],
        i % 2 === 0 ? 'golden' : 'normal',
      );
    }
  }

  private finishMatch(winnerId: HippoId): void {
    this.state.phase = 'FINISHED';
    this.state.timeLeft = 0;
    this.state.isTie = false;

    // Winner is guaranteed #1; sort remaining places by score -> golden balls -> fewest bombs
    const sorted = [...this.state.hippos].sort((a, b) => {
      if (a.id === winnerId) return -1;
      if (b.id === winnerId) return 1;
      if (b.score !== a.score) return b.score - a.score;
      if (b.goldenEaten !== a.goldenEaten) return b.goldenEaten - a.goldenEaten;
      return a.bombsEaten - b.bombsEaten;
    });

    this.state.standings = sorted.map((h, index) => ({
      id: h.id,
      rank: index + 1,
      name: h.name,
      shortName: h.shortName,
      isBot: h.isBot,
      color: h.color,
      deepColor: h.deepColor,
      lightColor: h.lightColor,
      score: h.score,
      normalEaten: h.normalEaten,
      goldenEaten: h.goldenEaten,
      bombsEaten: h.bombsEaten,
      isWinner: h.id === winnerId,
    }));

    // Celebratory confetti burst from center of pond!
    const colors = ['#FACC15', '#38BDF8', '#F97316', '#4ADE80', '#F472B6'];
    for (let i = 0; i < 48; i += 1) {
      const ang = Math.random() * TAU;
      const spd = 1.5 + Math.random() * 4.5;
      this.spawnParticle(
        'confetti',
        0,
        0,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        1.4 + Math.random() * 0.8,
        0.14 + Math.random() * 0.08,
        colors[i % colors.length],
      );
    }

    this.pendingEvents.push({ type: 'finish' });
  }

  private spawnPopup(
    x: number,
    y: number,
    text: string,
    color: string,
    scale: number,
  ): void {
    this.state.popups.push({
      id: this.nextPopupId++,
      x,
      y,
      vy: -1.65,
      text,
      color,
      life: 0.9,
      maxLife: 0.9,
      scale,
    });
  }

  private spawnBurst(
    x: number,
    y: number,
    kind: ParticleKind,
    color: string,
    count: number,
  ): void {
    for (let i = 0; i < count; i += 1) {
      const ang = (i / count) * TAU + Math.random() * 0.4;
      const spd = 1.4 + Math.random() * 3.4;
      this.spawnParticle(
        kind,
        x,
        y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        0.38 + Math.random() * 0.26,
        0.09 + Math.random() * 0.07,
        color,
      );
    }
  }

  private spawnParticle(
    kind: ParticleKind,
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    size: number,
    color: string,
  ): void {
    if (this.state.particles.length >= MAX_PARTICLES) {
      this.state.particles.shift();
    }
    this.state.particles.push({
      id: this.nextParticleId++,
      kind,
      x,
      y,
      vx,
      vy,
      life,
      maxLife: life,
      size,
      color,
      rotation: Math.random() * TAU,
    });
  }

  private updatePopupsAndParticles(dt: number): void {
    for (let i = this.state.popups.length - 1; i >= 0; i -= 1) {
      const p = this.state.popups[i];
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) {
        this.state.popups.splice(i, 1);
      }
    }

    for (let i = this.state.particles.length - 1; i >= 0; i -= 1) {
      const p = this.state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-2.8 * dt);
      p.vy *= Math.exp(-2.8 * dt);
      p.rotation += dt * 4.5;
      p.life -= dt;
      if (p.life <= 0) {
        this.state.particles.splice(i, 1);
      }
    }
  }
}
