/** Boat Racer — Scenery generation & track geometry */

import type { Scenery, TrackPose } from './types';
import { BASE_WIDTH, BASE_HEIGHT } from './config';

/** Create initial scenery state */
export function createScenery(): Scenery {
  return {
    width: BASE_WIDTH,
    height: BASE_HEIGHT,
    dpr: 1,
    bankHeight: 74,
    startX: 200,
    finishX: 1060,
    curveAmp: 38,
    shrubs: [],
    canyonRocks: [],
    riverIslets: [],
    lilyPads: [],
    shimmerDots: [],
  };
}

/** Seeded random for deterministic scenery */
function createRand(seed = 8371): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** River S-curve vertical offset at progress t (0..1) */
export function getRiverCurveY(scenery: Scenery, t: number): number {
  if (t <= 0 || t >= 1) return 0;
  return -scenery.curveAmp * Math.sin(2 * Math.PI * t) * Math.sin(Math.PI * t);
}

/** Base Y for a lane index (0..3) */
export function getBaseLaneY(scenery: Scenery, index: number): number {
  const riverTop = scenery.bankHeight;
  const riverH = scenery.height - scenery.bankHeight * 2;
  const usableH = Math.max(180, riverH - scenery.curveAmp * 2.2);
  const laneSpacing = usableH / 4.2;
  const firstLaneY = riverTop + (riverH - laneSpacing * 3) / 2;
  return firstLaneY + index * laneSpacing;
}

/** Get track pose (x, y, angle) for a lane at progress */
export function getTrackPose(scenery: Scenery, laneIndex: number, progress: number): TrackPose {
  const span = scenery.finishX - scenery.startX;
  const x = scenery.startX + progress * span;
  const y = getBaseLaneY(scenery, laneIndex) + getRiverCurveY(scenery, progress);
  const eps = 0.008;
  const p1 = Math.max(0, progress - eps);
  const p2 = Math.min(1, progress + eps);
  const dx = (p2 - p1) * span;
  const dy = getRiverCurveY(scenery, p2) - getRiverCurveY(scenery, p1);
  const angle = dx > 0 ? Math.atan2(dy, dx) : 0;
  return { x, y, angle };
}

/** Contour Y for canyon banks */
export function getContourY(scenery: Scenery, x: number, isTop: boolean): number {
  const t = (x - scenery.startX) / (scenery.finishX - scenery.startX);
  const curveY = getRiverCurveY(scenery, t);
  const wave = Math.sin(x * 0.022 + (isTop ? 0.5 : 2.3)) * 5;
  return isTop
    ? scenery.bankHeight + curveY * 0.72 + wave
    : scenery.height - scenery.bankHeight + curveY * 0.72 - wave;
}

/** Generate all procedural scenery elements */
export function generateScenery(scenery: Scenery): void {
  const { width, height } = scenery;
  const rand = createRand();

  // Flowering canyon shrubs along upper & lower cliff edges
  scenery.shrubs = [];
  const shrubCount = Math.max(6, Math.floor(width / 155));
  for (let i = 0; i < shrubCount; i++) {
    const topX = (i + 0.25 + rand() * 0.5) * (width / shrubCount);
    const topEdge = getContourY(scenery, topX, true);
    scenery.shrubs.push({
      x: topX,
      y: Math.max(14, topEdge * (0.35 + rand() * 0.28)),
      scale: 0.75 + rand() * 0.4,
      hasFlowers: rand() > 0.35,
      flowerColor: rand() > 0.5 ? '#fb7185' : '#fbbf24',
    });

    const botX = (i + 0.2 + rand() * 0.55) * (width / shrubCount);
    const botEdge = getContourY(scenery, botX, false);
    scenery.shrubs.push({
      x: botX,
      y: Math.min(height - 14, botEdge + (height - botEdge) * (0.42 + rand() * 0.28)),
      scale: 0.75 + rand() * 0.4,
      hasFlowers: rand() > 0.35,
      flowerColor: rand() > 0.5 ? '#fb7185' : '#fbbf24',
    });
  }

  // Terracotta canyon boulders along the cliffs
  scenery.canyonRocks = [];
  for (let i = 0; i < 20; i++) {
    const isTop = i % 2 === 0;
    const x = rand() * width;
    const edge = getContourY(scenery, x, isTop);
    const y = isTop
      ? Math.max(10, edge * (0.25 + rand() * 0.55))
      : Math.min(height - 10, edge + (height - edge) * (0.22 + rand() * 0.55));
    scenery.canyonRocks.push({
      x,
      y,
      rx: 8 + rand() * 14,
      ry: 6 + rand() * 10,
      rot: rand() * Math.PI,
      color: rand() > 0.45 ? '#7c3f2c' : '#5c2d20',
    });
  }

  // Decorative canyon rock islets & foaming reefs safely outside the 4 lanes in the wide S-bend pockets
  const halfSpacing = (getBaseLaneY(scenery, 1) - getBaseLaneY(scenery, 0)) * 0.5;
  const outerTop0 = getBaseLaneY(scenery, 0) - halfSpacing;
  const outerBot3 = getBaseLaneY(scenery, 3) + halfSpacing;
  const xIsletTop = scenery.startX + (scenery.finishX - scenery.startX) * 0.72;
  const xIsletBot = scenery.startX + (scenery.finishX - scenery.startX) * 0.28;
  scenery.riverIslets = [
    {
      x: xIsletTop,
      y: (getContourY(scenery, xIsletTop, true) + outerTop0 + getRiverCurveY(scenery, 0.72)) * 0.5,
      rx: 20,
      ry: 11,
      rot: -0.15,
    },
    {
      x: xIsletBot,
      y: (getContourY(scenery, xIsletBot, false) + outerBot3 + getRiverCurveY(scenery, 0.28)) * 0.5,
      rx: 20,
      ry: 11,
      rot: 0.2,
    },
  ];

  // Floating lily pads tucked in the calm inner-bend eddies
  scenery.lilyPads = [
    { x: scenery.startX + (scenery.finishX - scenery.startX) * 0.16, y: getContourY(scenery, scenery.startX, true) + 18, r: 10, rot: 0.4, lotus: true },
    { x: scenery.startX + (scenery.finishX - scenery.startX) * 0.52, y: getContourY(scenery, width * 0.5, true) + 20, r: 11, rot: 1.8, lotus: false },
    { x: scenery.startX + (scenery.finishX - scenery.startX) * 0.62, y: getContourY(scenery, width * 0.6, false) - 20, r: 10, rot: 2.5, lotus: true },
    { x: scenery.startX + (scenery.finishX - scenery.startX) * 0.88, y: getContourY(scenery, scenery.finishX, false) - 18, r: 9, rot: 0.9, lotus: false },
  ];

  // Shimmering sunlight glints on water
  scenery.shimmerDots = [];
  for (let i = 0; i < 24; i++) {
    scenery.shimmerDots.push({
      t: rand(),
      laneOffset: (rand() - 0.5) * 0.85,
      phase: rand() * Math.PI * 2,
      len: 10 + rand() * 14,
    });
  }
}

/** Resize canvas and regenerate responsive scenery */
export function resizeCanvas(scenery: Scenery, canvas: HTMLCanvasElement): void {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.floor(rect.width * dpr));
  canvas.height = Math.max(1, Math.floor(rect.height * dpr));
  scenery.width = rect.width;
  scenery.height = rect.height;
  scenery.dpr = dpr;
  scenery.bankHeight = Math.max(46, Math.min(82, rect.height * 0.115));
  scenery.startX = Math.max(105, rect.width * 0.16);
  scenery.finishX = Math.min(rect.width - 95, rect.width * 0.84);
  const riverH = rect.height - scenery.bankHeight * 2;
  scenery.curveAmp = Math.max(18, Math.min(44, riverH * 0.095));
  generateScenery(scenery);
}