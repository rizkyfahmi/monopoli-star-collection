/** Boat Racer — Game simulation engine */

import type { Game, Racer, Mode } from './types';
import { RACER_DEFS, MODE_CONFIG, TAP_IMPULSE, WATER_DRAG, MAX_VELOCITY } from './config';
import { createScenery, generateScenery, getTrackPose } from './scenery';

/** Create a fresh game state. Scenery is generated once and reused across races. */
export function createGame(): Game {
  const scenery = createScenery();
  generateScenery(scenery);
  return {
    mode: '1p',
    state: 'idle',
    countdownStep: 3,
    countdownTimer: 0,
    raceElapsed: 0,
    waterTime: 0,
    racers: [],
    finishOrder: [],
    particles: [],
    lastFrameTime: performance.now(),
    scenery,
  };
}

/** Create racers for current mode */
export function createRacers(mode: Mode): Racer[] {
  const cfg = MODE_CONFIG[mode];
  return RACER_DEFS.map((def, idx) => {
    const isHuman = cfg.humans.has(idx);
    const displayName = cfg.labels[idx] || def.name;
    return {
      index: idx,
      def,
      isHuman,
      displayName,
      progress: 0,
      velocity: 0,
      taps: 0,
      strokeSide: 1 as 1 | -1,
      finished: false,
      finishTime: null,
      finishRank: null,
      paddlePhase: idx * 0.8,
      paddleEnergy: 0,
      bobOffset: idx * 1.4,
      aiCooldown: 0.14 + Math.random() * 0.18,
      aiBaseInterval: 0.165 + Math.random() * 0.055,
    };
  });
}

/** Spawn paddle splash particles */
export function spawnPaddleSplash(game: Game, racer: Racer): void {
  const pose = getTrackPose(game.scenery, racer.index, racer.progress);
  const side = racer.strokeSide;
  racer.strokeSide *= -1;
  const nx = -Math.sin(pose.angle);
  const ny = Math.cos(pose.angle);
  const bx = Math.cos(pose.angle);
  const by = Math.sin(pose.angle);

  for (let i = 0; i < 6; i++) {
    const spread = (Math.random() - 0.5) * 12;
    game.particles.push({
      x: pose.x - bx * 8 + nx * side * (22 + Math.random() * 8) + spread,
      y: pose.y - by * 8 + ny * side * (22 + Math.random() * 8) + spread,
      vx: -bx * (42 + Math.random() * 50) + nx * side * (12 + Math.random() * 24),
      vy: -by * (42 + Math.random() * 50) + ny * side * (12 + Math.random() * 24),
      r: 2.2 + Math.random() * 3.2,
      life: 0.35 + Math.random() * 0.25,
      maxLife: 0.6,
    });
  }
}

/** Apply a tap to a racer */
export function applyTap(game: Game, racerIndex: number, fromHuman: boolean, soundFX: { tap: () => void }): void {
  if (game.state !== 'racing') return;
  const racer = game.racers[racerIndex];
  if (!racer || racer.finished) return;

  racer.taps += 1;
  racer.velocity = Math.min(MAX_VELOCITY, racer.velocity + TAP_IMPULSE);
  racer.paddleEnergy = 1;
  racer.paddlePhase += Math.PI * 0.95;

  spawnPaddleSplash(game, racer);

  if (fromHuman) {
    soundFX.tap();
  }
}

/** Update simulation for one frame */
export function updateSimulation(
  game: Game,
  dt: number,
  soundFX: { finish: () => void; winFanfare: () => void }
): { newlyFinished: Racer[]; shouldEndRace: boolean } {
  game.waterTime += dt;

  // Update splash particles
  for (let i = game.particles.length - 1; i >= 0; i--) {
    const p = game.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    if (p.life <= 0) game.particles.splice(i, 1);
  }

  if (game.state === 'countdown') {
    game.countdownTimer -= dt;
    if (game.countdownTimer <= 0) {
      if (game.countdownStep > 1) {
        game.countdownStep -= 1;
        game.countdownTimer = 0.85;
        return { newlyFinished: [], shouldEndRace: false };
      } else if (game.countdownStep === 1) {
        game.countdownStep = 0;
        game.countdownTimer = 0.65;
        game.state = 'racing';
        return { newlyFinished: [], shouldEndRace: false };
      }
    }
    return { newlyFinished: [], shouldEndRace: false };
  }

  if (game.state === 'racing') {
    if (game.countdownStep === 0) {
      game.countdownTimer -= dt;
      if (game.countdownTimer <= 0) {
        game.countdownStep = -1;
      }
    }

    const prevElapsed = game.raceElapsed;
    game.raceElapsed += dt;

    const newlyFinished: Racer[] = [];

    for (const racer of game.racers) {
      if (racer.finished) {
        racer.velocity = 0;
        racer.paddleEnergy = Math.max(0, racer.paddleEnergy - dt * 3);
        continue;
      }

      // AI tapping
      if (!racer.isHuman) {
        racer.aiCooldown -= dt;
        if (racer.aiCooldown <= 0) {
          applyTap(game, racer.index, false, { tap: () => {} });
          const jitter = (Math.random() - 0.5) * 0.09;
          racer.aiCooldown = Math.max(0.11, racer.aiBaseInterval + jitter);
        }
      }

      // Smooth velocity integration with exponential water drag
      const prevProgress = racer.progress;
      const dragFactor = Math.exp(-WATER_DRAG * dt);
      const avgVel = racer.velocity * ((1 - dragFactor) / (WATER_DRAG * dt || 1));
      racer.progress += avgVel * dt;
      racer.velocity *= dragFactor;
      if (racer.velocity < 0.001) racer.velocity = 0;

      racer.paddleEnergy = Math.max(0, racer.paddleEnergy - dt * 2.2);
      racer.paddlePhase += dt * (racer.velocity * 48);

      // Check finish line crossing
      if (racer.progress >= 1) {
        const delta = racer.progress - prevProgress;
        const frac = delta > 0 ? (1 - prevProgress) / delta : 1;
        const exactFinishTime = prevElapsed + frac * dt;

        racer.progress = 1;
        racer.velocity = 0;
        racer.finished = true;
        racer.finishTime = exactFinishTime;
        newlyFinished.push(racer);
      }
    }

    // Sort any racers who crossed within the same frame by exact sub-frame crossing time
    if (newlyFinished.length > 0) {
      newlyFinished.sort((a, b) => (a.finishTime ?? 0) - (b.finishTime ?? 0));
      for (const r of newlyFinished) {
        game.finishOrder.push(r);
        r.finishRank = game.finishOrder.length;

        if (r.finishRank === 1) {
          soundFX.winFanfare();
        } else {
          soundFX.finish();
        }
      }
    }

    // End race only when ALL 4 vehicles reach finish
    const shouldEndRace = game.finishOrder.length === game.racers.length;
    if (shouldEndRace) {
      game.state = 'finished';
    }

    return { newlyFinished, shouldEndRace };
  }

  return { newlyFinished: [], shouldEndRace: false };
}

/** Get sorted standings for HUD */
export function getSortedStandings(game: Game): Racer[] {
  return [...game.racers].sort((a, b) => {
    if (a.finished && b.finished) return (a.finishRank ?? 0) - (b.finishRank ?? 0);
    if (a.finished) return -1;
    if (b.finished) return 1;
    if (b.progress !== a.progress) return b.progress - a.progress;
    return a.index - b.index;
  });
}

/** Start a new race, keeping the current scenery. */
export function startNewRace(game: Game, mode: Mode): void {
  game.mode = mode;
  game.racers = createRacers(mode);
  game.finishOrder = [];
  game.particles = [];
  game.raceElapsed = 0;
  game.state = 'countdown';
  game.countdownStep = 3;
  game.countdownTimer = 0.85;
}

/** Open mode menu */
export function openModeMenu(game: Game, mode: Mode): void {
  game.state = 'menu';
  game.racers = createRacers(mode);
  game.finishOrder = [];
  game.particles = [];
  game.raceElapsed = 0;
}

/** Create the opening game for a player count. */
export function createInitialGame(mode: Mode): Game {
  const game = createGame();
  startNewRace(game, mode);
  return game;
}