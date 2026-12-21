/** Boat Racer — Canvas rendering engine */

import type { Game, Racer, Scenery } from './types';
import { getTrackPose, getRiverCurveY, getBaseLaneY } from './scenery';
import { MAX_VELOCITY } from './config';

/** Draw the river and banks */
export function drawRiverAndBanks(
  ctx: CanvasRenderingContext2D,
  scenery: Scenery
): void {
  const { width, height, bankHeight, startX, finishX } = scenery;
  const riverTop = bankHeight;
  const riverBottom = height - bankHeight;

  // Jade-emerald & turquoise canyon lagoon gradient
  const waterGrad = ctx.createLinearGradient(0, riverTop, 0, riverBottom);
  waterGrad.addColorStop(0, '#064e5b');
  waterGrad.addColorStop(0.5, '#0d9488');
  waterGrad.addColorStop(1, '#064e5b');
  ctx.fillStyle = waterGrad;
  ctx.fillRect(0, 0, width, height);

  // Curved sunlit turquoise channel along the S-bend
  ctx.save();
  ctx.beginPath();
  const steps = 48;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = startX + t * (finishX - startX);
    const y = (getBaseLaneY(scenery, 1) + getBaseLaneY(scenery, 2)) / 2 + getRiverCurveY(scenery, t);
    if (i === 0) ctx.moveTo(0, y);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(width, (getBaseLaneY(scenery, 1) + getBaseLaneY(scenery, 2)) / 2);
  ctx.lineWidth = Math.max(90, (getBaseLaneY(scenery, 3) - getBaseLaneY(scenery, 0)) * 0.85);
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(45, 212, 191, 0.16)';
  ctx.stroke();
  ctx.restore();

  // Animated S-curved current streamlines inside each lane
  for (let lane = 0; lane < 4; lane++) {
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const pose = getTrackPose(scenery, lane, t);
      const ripple = Math.sin(t * 14 - performance.now() / 1000 * 3.4 + lane * 1.3) * 3.5;
      if (i === 0) ctx.moveTo(0, pose.y + ripple);
      ctx.lineTo(pose.x, pose.y + ripple);
    }
    ctx.lineTo(width, getBaseLaneY(scenery, lane));
    ctx.strokeStyle = 'rgba(167, 243, 208, 0.14)';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }

  // Subtle directional current chevrons along each lane
  ctx.save();
  ctx.strokeStyle = 'rgba(204, 251, 241, 0.18)';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const flowPhase = (performance.now() / 1000 * 0.12) % 0.2;
  for (let lane = 0; lane < 4; lane++) {
    for (let t = 0.08 + flowPhase; t < 0.94; t += 0.2) {
      const pose = getTrackPose(scenery, lane, t);
      ctx.save();
      ctx.translate(pose.x, pose.y);
      ctx.rotate(pose.angle);
      ctx.beginPath();
      ctx.moveTo(-4, -5);
      ctx.lineTo(3, 0);
      ctx.lineTo(-4, 5);
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();

  // Sparkling water glints
  for (let i = 0; i < 24; i++) {
    const t = (i * 0.37) % 1;
    const laneOffset = ((i * 0.73) % 1 - 0.5) * 0.85;
    const phase = (i * 1.37) % (Math.PI * 2);
    const len = 10 + (i * 0.41) % 14;
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 1000 * 3 + phase);
    const midY = (getBaseLaneY(scenery, 0) + getBaseLaneY(scenery, 3)) / 2;
    const spanY = (getBaseLaneY(scenery, 3) - getBaseLaneY(scenery, 0)) * 0.95;
    const x = startX + t * (finishX - startX);
    const y = midY + laneOffset * spanY + getRiverCurveY(scenery, t);
    ctx.strokeStyle = `rgba(236, 253, 245, ${0.12 + pulse * 0.22})`;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - len * 0.5, y);
    ctx.lineTo(x + len * 0.5, y);
    ctx.stroke();
  }

  // Floating S-curve lane divider ropes & regatta marker buoys (4 balanced lanes)
  const laneCount = 4;
  const halfSpacing = (getBaseLaneY(scenery, 1) - getBaseLaneY(scenery, 0)) * 0.5;
  for (let div = 0; div <= laneCount; div++) {
    const isOuter = div === 0 || div === laneCount;
    const yBaseOffset = div === 0 ? -halfSpacing : (div - 1) * (halfSpacing * 2) + halfSpacing;
    const yPosBase = getBaseLaneY(scenery, 0) + yBaseOffset;

    // Dashed divider rope
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i <= 44; i++) {
      const t = i / 44;
      const x = startX + t * (finishX - startX);
      const y = yPosBase + getRiverCurveY(scenery, t);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.setLineDash(isOuter ? [10, 8] : [8, 12]);
    ctx.lineWidth = isOuter ? 2.5 : 2;
    ctx.strokeStyle = isOuter ? 'rgba(251, 191, 36, 0.45)' : 'rgba(240, 253, 250, 0.28)';
    ctx.stroke();
    ctx.restore();

    // Floating buoys along lane ropes
    for (let b = 1; b <= 5; b++) {
      const t = b / 6;
      const bx = startX + t * (finishX - startX);
      const by = yPosBase + getRiverCurveY(scenery, t) + Math.sin(performance.now() / 1000 * 3 + b + div) * 1.2;
      ctx.fillStyle = isOuter ? '#f59e0b' : '#fb7185';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(bx, by, isOuter ? 4.5 : 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
}

/** Draw wake and particles */
export function drawWakeAndParticles(
  ctx: CanvasRenderingContext2D,
  game: Game,
  scenery: Scenery
): void {
  for (const racer of game.racers) {
    const pose = getTrackPose(scenery, racer.index, racer.progress);
    const speedNorm = Math.min(1, racer.velocity / (MAX_VELOCITY * 0.75));
    if (speedNorm <= 0.02) continue;

    const wakeLen = 36 + speedNorm * 135;
    ctx.save();
    ctx.translate(pose.x, pose.y);
    ctx.rotate(pose.angle);

    const wakeGrad = ctx.createLinearGradient(-16, 0, -16 - wakeLen, 0);
    wakeGrad.addColorStop(0, `rgba(204, 251, 241, ${0.46 * speedNorm})`);
    wakeGrad.addColorStop(1, 'rgba(204, 251, 241, 0)');

    ctx.fillStyle = wakeGrad;
    ctx.beginPath();
    ctx.moveTo(-18, -10);
    ctx.lineTo(-18 - wakeLen, -24 * speedNorm - 8);
    ctx.lineTo(-18 - wakeLen, 24 * speedNorm + 8);
    ctx.lineTo(-18, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Water splash droplets
  for (const p of game.particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = `rgba(224, 242, 254, ${alpha * 0.9})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Draw kayak */
export function drawKayak(
  ctx: CanvasRenderingContext2D,
  racer: Racer,
  pose: { x: number; y: number; angle: number },
  waterTime: number
): void {
  const { def } = racer;
  const bobY = Math.sin(waterTime * 3.2 + racer.bobOffset) * 2.2;
  const tilt = Math.sin(racer.paddlePhase) * 0.055 * racer.paddleEnergy;

  ctx.save();
  ctx.translate(pose.x, pose.y + bobY);
  ctx.rotate(pose.angle + tilt);

  // Drop shadow in water
  ctx.fillStyle = 'rgba(6, 20, 62, 0.35)';
  ctx.beginPath();
  ctx.ellipse(2, 6, 36, 20, 0, 0, Math.PI * 2);
  ctx.fill();

  // Paddle shaft & twin blades (strokes dynamically on tap!)
  const strokeAngle = Math.sin(racer.paddlePhase) * 0.42;
  ctx.save();
  ctx.rotate(strokeAngle);
  // Shaft
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(0, -34);
  ctx.lineTo(0, 34);
  ctx.stroke();

  // Top & bottom colored blades
  ctx.fillStyle = def.paddle;
  ctx.strokeStyle = def.hullDark;
  ctx.lineWidth = 1.5;
  [-34, 34].forEach((by) => {
    ctx.beginPath();
    ctx.ellipse(0, by, 5, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });
  ctx.restore();

  // Outer inflatable kayak hull
  ctx.fillStyle = def.hull;
  ctx.strokeStyle = def.hullDark;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(37, 0);
  ctx.quadraticCurveTo(22, -20, -14, -18);
  ctx.quadraticCurveTo(-36, -12, -37, 0);
  ctx.quadraticCurveTo(-36, 12, -14, 18);
  ctx.quadraticCurveTo(22, 20, 37, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Highlight rim
  ctx.strokeStyle = def.hullHighlight;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(28, -4);
  ctx.quadraticCurveTo(8, -15, -22, -10);
  ctx.stroke();

  // Dark cockpit well
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.ellipse(-2, 0, 20, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  // Paddler helmet / head
  ctx.fillStyle = def.hull;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 12.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Expressive determined cartoon eyes facing right (forward)
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(5, -4.5, 3.6, 2.3, 0.35, 0, Math.PI * 2);
  ctx.ellipse(5, 4.5, 3.6, 2.3, -0.35, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/** Draw start marker */
export function drawStartMarker(
  ctx: CanvasRenderingContext2D,
  scenery: Scenery
): void {
  const halfSpacing = (getBaseLaneY(scenery, 1) - getBaseLaneY(scenery, 0)) * 0.5;
  const topY = getBaseLaneY(scenery, 0) - halfSpacing - 4;
  const botY = getBaseLaneY(scenery, 3) + halfSpacing + 4;

  ctx.save();
  // Glowing ivory-gold starting line across all 4 lanes
  ctx.strokeStyle = 'rgba(254, 243, 199, 0.72)';
  ctx.lineWidth = 3.5;
  ctx.setLineDash([10, 7]);
  ctx.beginPath();
  ctx.moveTo(scenery.startX, topY);
  ctx.lineTo(scenery.startX, botY);
  ctx.stroke();
  ctx.setLineDash([]);

  // Twin timber-gold mooring buoys
  [topY - 5, botY + 5].forEach((py) => {
    ctx.fillStyle = '#fef3c7';
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(scenery.startX, py, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });
  ctx.restore();
}

/** Draw finish line */
export function drawFinishLine(
  ctx: CanvasRenderingContext2D,
  scenery: Scenery
): void {
  const halfSpacing = (getBaseLaneY(scenery, 1) - getBaseLaneY(scenery, 0)) * 0.5;
  const topY = getBaseLaneY(scenery, 0) - halfSpacing - 8;
  const botY = getBaseLaneY(scenery, 3) + halfSpacing + 8;
  const gateW = 14;
  const stripeH = 14;
  const rows = Math.ceil((botY - topY) / stripeH);

  ctx.save();
  // Crisp amber-gold & ivory regatta finish banner across all 4 lanes
  for (let r = 0; r < rows; r++) {
    const y = topY + r * stripeH;
    const h = Math.min(stripeH, botY - y);
    ctx.fillStyle = r % 2 === 0 ? '#fef3c7' : '#f59e0b';
    ctx.fillRect(scenery.finishX - gateW / 2, y, gateW, h);
  }
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 2;
  ctx.strokeRect(scenery.finishX - gateW / 2, topY, gateW, botY - topY);

  // Twin finish gate buoys with fluttering coral pennants
  [topY - 6, botY + 6].forEach((py, idx) => {
    const wave = Math.sin(performance.now() / 1000 * 5 + idx) * 3;
    ctx.fillStyle = '#fb7185';
    ctx.beginPath();
    ctx.moveTo(scenery.finishX + 4, py);
    ctx.lineTo(scenery.finishX + 26, py - 5 + wave);
    ctx.lineTo(scenery.finishX + 4, py + 7);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f59e0b';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(scenery.finishX, py, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });
  ctx.restore();
}