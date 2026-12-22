import { OCTAGON_VERTICES, OCT_HALF_H, OCT_HALF_W, SPIKE_LENGTH } from './engine';
import type {
  ArenaViewport,
  GameState,
  GangsingTop,
  OctagonWall,
  Particle,
  PlayerId,
  Vec2,
} from './types';

export interface GangsingArenaRenderOptions {
  width: number;
  height: number;
  time: number;
  topInset: number;
  bottomInset: number;
  leftInset: number;
  rightInset: number;
  reducedMotion: boolean;
}

const TAU = Math.PI * 2;
const WORLD_SPAN_X = (OCT_HALF_W + 1.55) * 2;
const WORLD_SPAN_Y = (OCT_HALF_H + 1.25) * 2;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const hash = (seed: number): number => {
  const v = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

interface StarSpec {
  nx: number;
  ny: number;
  r: number;
  alpha: number;
  flare: boolean;
  phase: number;
}

const STARFIELD: readonly StarSpec[] = Array.from({ length: 165 }, (_, i) => ({
  nx: hash(i * 17 + 5),
  ny: hash(i * 31 + 11),
  r: 0.5 + hash(i * 43 + 7) * 1.35,
  alpha: 0.25 + hash(i * 59 + 13) * 0.75,
  flare: i % 27 === 0,
  phase: hash(i * 71 + 19) * TAU,
}));

const TURBINE_SPOTS: ReadonlyArray<{
  x: number;
  y: number;
  glow: string;
  outX: number;
  outY: number;
}> = [
  { x: -5.32, y: -3.68, glow: '#38BDF8', outX: -0.75, outY: -0.66 },
  { x: 5.32, y: -3.68, glow: '#38BDF8', outX: 0.75, outY: -0.66 },
  { x: 5.32, y: 3.68, glow: '#34D399', outX: 0.75, outY: 0.66 },
  { x: -5.32, y: 3.68, glow: '#38BDF8', outX: -0.75, outY: 0.66 },
];

export class GangsingArenaRenderer {
  private staticCanvas: HTMLCanvasElement | null = null;
  private cachedKey = '';
  private trailHistory: Map<PlayerId, Vec2[]> = new Map();

  computeViewport(options: GangsingArenaRenderOptions): ArenaViewport {
    const availW = Math.max(160, options.width - options.leftInset - options.rightInset);
    const availH = Math.max(140, options.height - options.topInset - options.bottomInset);
    const scale = Math.min(availW / WORLD_SPAN_X, availH / WORLD_SPAN_Y);

    return {
      centerX: options.leftInset + availW * 0.5,
      centerY: options.topInset + availH * 0.5,
      scale,
      width: options.width,
      height: options.height,
    };
  }

  draw(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    options: GangsingArenaRenderOptions,
  ): void {
    const { width, height, time, reducedMotion } = options;
    if (width <= 0 || height <= 0) return;

    const vp = this.computeViewport(options);
    const transform = ctx.getTransform();
    const dpr = clamp(Math.hypot(transform.a, transform.b) || 1, 1, 2);

    this.ensureStaticLayer(vp, dpr);
    if (this.staticCanvas) {
      ctx.drawImage(this.staticCanvas, 0, 0, width, height);
    }

    // Subtle twinkling flare stars in outer space
    this.drawSpaceFlareStars(ctx, vp, time, reducedMotion);

    ctx.save();
    if (state.screenShake > 0 && !reducedMotion) {
      const mag = state.screenShake * vp.scale * 0.18;
      ctx.translate(Math.sin(time * 68) * mag, Math.cos(time * 59) * mag);
    }

    // 1. Drifting Exhaust Steam/Smoke Wisps & Rotating Industrial Corner Fans
    this.drawCornerSteamAndFanBlades(ctx, vp, time, reducedMotion);

    // 2. Colored Neon Floor Light Spill from the 4 Diagonal Plasma Tubes
    this.drawDiagonalNeonFloorSpill(ctx, state.walls, vp, time, reducedMotion);

    // 3. Dynamic 3D Brushed-Steel Spikes & Warning Hazard Glow
    this.drawWallSpikes(ctx, state.walls, vp, time, reducedMotion);

    // 4. Heavy Industrial Steel Girders, Hazard Stripes & Blazing Neon Plasma Tubes
    this.drawIndustrialWallsAndPlasmaTubes(ctx, state.walls, vp, time, reducedMotion);

    // 5. Sweeping Curved Glowing Ribbon Trails & Background Spark Motes
    this.updateAndDrawRibbonTrails(ctx, state, vp, reducedMotion);
    this.drawParticlesLayer(ctx, state.particles, vp, true);

    // 6. Hyper-Detailed 3D Metallic Beyblade Gangsing
    for (const top of state.players) {
      if (!top.alive) continue;
      this.drawRealisticMetallicGangsing(ctx, top, vp, time, reducedMotion);
    }

    // 7. High-Velocity Fiery Clash Sparks, Blade Shards & Explosions
    this.drawParticlesLayer(ctx, state.particles, vp, false);

    ctx.restore();
  }

  private ensureStaticLayer(vp: ArenaViewport, dpr: number): void {
    if (typeof document === 'undefined') return;
    const pw = Math.max(1, Math.round(vp.width * dpr));
    const ph = Math.max(1, Math.round(vp.height * dpr));
    const key = `${pw}x${ph}:${vp.centerX.toFixed(1)}:${vp.centerY.toFixed(1)}:${vp.scale.toFixed(2)}`;
    if (this.staticCanvas && this.cachedKey === key) return;

    if (!this.staticCanvas) {
      this.staticCanvas = document.createElement('canvas');
    }
    this.staticCanvas.width = pw;
    this.staticCanvas.height = ph;
    this.cachedKey = key;

    const off = this.staticCanvas.getContext('2d');
    if (!off) return;

    off.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.renderStaticScene(off, vp);
  }

  private renderStaticScene(ctx: CanvasRenderingContext2D, vp: ArenaViewport): void {
    const { width, height, centerX, centerY, scale: s } = vp;

    // 1. Deep Cosmic Void & Diagonal Dusty Milky Way Nebula
    const spaceGrad = ctx.createRadialGradient(
      centerX,
      centerY,
      Math.min(width, height) * 0.1,
      centerX,
      centerY,
      Math.max(width, height) * 0.85,
    );
    spaceGrad.addColorStop(0, '#0D172A');
    spaceGrad.addColorStop(0.55, '#070C18');
    spaceGrad.addColorStop(1, '#03050B');
    ctx.fillStyle = spaceGrad;
    ctx.fillRect(0, 0, width, height);

    // Diagonal Milky Way dust clouds running bottom-left to top-right
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.rotate(-0.46);
    const nebulaGrad = ctx.createLinearGradient(0, -height * 0.28, 0, height * 0.28);
    nebulaGrad.addColorStop(0, 'rgba(30, 58, 95, 0)');
    nebulaGrad.addColorStop(0.35, 'rgba(56, 98, 148, 0.14)');
    nebulaGrad.addColorStop(0.5, 'rgba(125, 168, 212, 0.2)');
    nebulaGrad.addColorStop(0.65, 'rgba(45, 82, 128, 0.13)');
    nebulaGrad.addColorStop(1, 'rgba(30, 58, 95, 0)');
    ctx.fillStyle = nebulaGrad;
    ctx.fillRect(-width, -height * 0.28, width * 2, height * 0.56);

    for (let c = 0; c < 24; c += 1) {
      const cx = (hash(c * 19 + 3) - 0.5) * width * 1.25;
      const cy = (hash(c * 29 + 7) - 0.5) * height * 0.34;
      const cr = (0.9 + hash(c * 41 + 11) * 2.2) * s;
      const puff = ctx.createRadialGradient(cx, cy, 0, cx, cy, cr);
      puff.addColorStop(0, 'rgba(148, 185, 225, 0.09)');
      puff.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = puff;
      ctx.beginPath();
      ctx.ellipse(cx, cy, cr * 1.5, cr * 0.75, 0.15, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // Crisp pinpoint background stars
    for (const st of STARFIELD) {
      if (st.flare) continue;
      ctx.fillStyle = `rgba(226, 236, 255, ${st.alpha * 0.75})`;
      ctx.beginPath();
      ctx.arc(st.nx * width, st.ny * height, st.r, 0, TAU);
      ctx.fill();
    }

    // 2. Curved Steel Conduit Pipes & 4 Corner Turbine Fan Shrouds
    this.drawStaticTurbineHousings(ctx, vp);

    // 3. Brushed Dark-Steel Octagon Stadium Floor, Seams, Spiral Grooves & Crown Medallion
    this.drawStaticMetallicFloorAndMedallion(ctx, vp);
  }

  private drawStaticTurbineHousings(ctx: CanvasRenderingContext2D, vp: ArenaViewport): void {
    const { centerX, centerY, scale: s } = vp;

    for (const pod of TURBINE_SPOTS) {
      const px = centerX + pod.x * s;
      const py = centerY + pod.y * s;
      const r = s * 1.08;
      const sx = pod.x < 0 ? -1 : 1;
      const sy = pod.y < 0 ? -1 : 1;

      ctx.save();

      // Heavy curved ribbed steel pipes linking fan housing to octagon frame joints
      ctx.strokeStyle = '#1E2530';
      ctx.lineWidth = s * 0.34;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px - sx * r * 0.82, py + sy * r * 0.3);
      ctx.quadraticCurveTo(
        px - sx * r * 0.95,
        py + sy * r * 1.15,
        centerX + sx * 6.2 * s,
        centerY + sy * 1.85 * s,
      );
      ctx.moveTo(px + sx * r * 0.3, py - sy * r * 0.82);
      ctx.quadraticCurveTo(
        px + sx * r * 1.15,
        py - sy * r * 0.95,
        centerX + sx * 2.95 * s,
        centerY + sy * 4.55 * s,
      );
      ctx.stroke();

      ctx.strokeStyle = '#525E70';
      ctx.lineWidth = s * 0.2;
      ctx.stroke();

      ctx.strokeStyle = '#8996A8';
      ctx.lineWidth = s * 0.06;
      ctx.stroke();

      // Outer cast-steel circular fan housing
      ctx.translate(px, py);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.beginPath();
      ctx.arc(s * 0.08, s * 0.12, r * 1.05, 0, TAU);
      ctx.fill();

      const shroudGrad = ctx.createLinearGradient(-r, -r, r, r);
      shroudGrad.addColorStop(0, '#788496');
      shroudGrad.addColorStop(0.45, '#434D5C');
      shroudGrad.addColorStop(1, '#1C222B');
      ctx.fillStyle = shroudGrad;
      ctx.strokeStyle = '#0F141C';
      ctx.lineWidth = Math.max(1.5, s * 0.05);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();
      ctx.stroke();

      // Deep dark turbine well + colored internal reactor glow
      const wellGrad = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r * 0.82);
      wellGrad.addColorStop(0, `${pod.glow}66`);
      wellGrad.addColorStop(0.65, '#0F1B2D');
      wellGrad.addColorStop(1, '#060A12');
      ctx.fillStyle = wellGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.8, 0, TAU);
      ctx.fill();

      // 8 Perimeter rivets on fan bezel
      ctx.fillStyle = '#9AA6B8';
      for (let b = 0; b < 8; b += 1) {
        const ba = (b / 8) * TAU + 0.2;
        ctx.beginPath();
        ctx.arc(Math.cos(ba) * r * 0.9, Math.sin(ba) * r * 0.9, Math.max(1.2, s * 0.04), 0, TAU);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  private traceOctagonPath(ctx: CanvasRenderingContext2D, vp: ArenaViewport): void {
    const { centerX, centerY, scale } = vp;
    ctx.beginPath();
    for (let i = 0; i < OCTAGON_VERTICES.length; i += 1) {
      const v = OCTAGON_VERTICES[i];
      const px = centerX + v.x * scale;
      const py = centerY + v.y * scale;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  private drawStaticMetallicFloorAndMedallion(
    ctx: CanvasRenderingContext2D,
    vp: ArenaViewport,
  ): void {
    const { centerX, centerY, scale: s } = vp;
    const maxR = OCT_HALF_W * s * 1.08;

    ctx.save();
    this.traceOctagonPath(ctx, vp);
    ctx.clip();

    // 1. Brushed Dark Navy-Slate Steel Stadium Bowl
    const bowlGrad = ctx.createRadialGradient(
      centerX - s * 0.6,
      centerY - s * 0.5,
      s * 0.4,
      centerX,
      centerY,
      maxR,
    );
    bowlGrad.addColorStop(0, '#274366');
    bowlGrad.addColorStop(0.42, '#1A2F4A');
    bowlGrad.addColorStop(0.8, '#112034');
    bowlGrad.addColorStop(1, '#091220');
    ctx.fillStyle = bowlGrad;
    ctx.fillRect(centerX - maxR, centerY - maxR, maxR * 2, maxR * 2);

    // 2. Crosshair Steel Plate Seams (horizontal & vertical panel joints + rivets)
    ctx.strokeStyle = 'rgba(5, 10, 20, 0.82)';
    ctx.lineWidth = Math.max(1.4, s * 0.045);
    ctx.beginPath();
    ctx.moveTo(centerX - maxR, centerY);
    ctx.lineTo(centerX + maxR, centerY);
    ctx.moveTo(centerX, centerY - maxR);
    ctx.lineTo(centerX, centerY + maxR);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(148, 186, 230, 0.16)';
    ctx.lineWidth = Math.max(1, s * 0.025);
    ctx.beginPath();
    ctx.moveTo(centerX - maxR, centerY + 1.5);
    ctx.lineTo(centerX + maxR, centerY + 1.5);
    ctx.moveTo(centerX + 1.5, centerY - maxR);
    ctx.lineTo(centerX + 1.5, centerY + maxR);
    ctx.stroke();

    // Small recessed rivets flanking the steel floor seams
    ctx.fillStyle = 'rgba(12, 20, 34, 0.85)';
    for (let d = 1.6; d <= 5.6; d += 0.95) {
      for (const sign of [-1, 1]) {
        for (const offset of [-0.14, 0.14]) {
          ctx.beginPath();
          ctx.arc(centerX + sign * d * s, centerY + offset * s, Math.max(1, s * 0.03), 0, TAU);
          ctx.arc(centerX + offset * s, centerY + sign * d * s, Math.max(1, s * 0.03), 0, TAU);
          ctx.fill();
        }
      }
    }

    // 3. 6 Engraved Spiral Vortex Grooves carved into the steel floor (matching Reference!)
    ctx.save();
    ctx.translate(centerX, centerY);
    for (let arm = 0; arm < 6; arm += 1) {
      const baseAng = (arm / 6) * TAU + 0.25;

      // Dark recessed groove channel
      ctx.strokeStyle = 'rgba(6, 13, 24, 0.72)';
      ctx.lineWidth = Math.max(2, s * 0.085);
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let step = 0; step <= 28; step += 1) {
        const t = step / 28;
        const rad = s * (1.18 + t * 5.2);
        const ang = baseAng + t * 1.48;
        const px = Math.cos(ang) * rad;
        const py = Math.sin(ang) * rad * 0.86;
        if (step === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // Specular metallic bevel lip right beside each groove
      ctx.strokeStyle = 'rgba(135, 178, 224, 0.2)';
      ctx.lineWidth = Math.max(1, s * 0.03);
      ctx.beginPath();
      for (let step = 0; step <= 28; step += 1) {
        const t = step / 28;
        const rad = s * (1.22 + t * 5.2);
        const ang = baseAng + t * 1.48 + 0.018;
        const px = Math.cos(ang) * rad;
        const py = Math.sin(ang) * rad * 0.86;
        if (step === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // 4. Fine Brushed-Metal Battle Scratches & Scorched Gouges
    for (let i = 0; i < 68; i += 1) {
      const rArc = s * (1.35 + hash(i * 13 + 7) * 4.4);
      const aStart = hash(i * 29 + 3) * TAU;
      const aSpan = 0.18 + hash(i * 37 + 11) * 0.48;
      ctx.strokeStyle =
        i % 4 === 0 ? 'rgba(8, 15, 26, 0.5)' : 'rgba(180, 210, 245, 0.11)';
      ctx.lineWidth = Math.max(0.7, s * (0.015 + hash(i * 19) * 0.02));
      ctx.beginPath();
      ctx.arc(0, 0, rArc, aStart, aStart + aSpan);
      ctx.stroke();
    }

    // Perforated side floor grates near left & right walls
    for (const side of [-1, 1]) {
      const gx = side * 5.55 * s - s * 0.22;
      const gy = -s * 1.25;
      ctx.fillStyle = 'rgba(9, 17, 29, 0.72)';
      ctx.strokeStyle = 'rgba(100, 125, 155, 0.28)';
      ctx.lineWidth = Math.max(1, s * 0.025);
      ctx.fillRect(gx, gy, s * 0.44, s * 2.5);
      ctx.strokeRect(gx, gy, s * 0.44, s * 2.5);

      ctx.fillStyle = 'rgba(4, 8, 16, 0.9)';
      for (let r = 0; r < 10; r += 1) {
        for (let c = 0; c < 2; c += 1) {
          ctx.beginPath();
          ctx.arc(
            gx + s * (0.14 + c * 0.16),
            gy + s * (0.18 + r * 0.24),
            Math.max(1.1, s * 0.035),
            0,
            TAU,
          );
          ctx.fill();
        }
      }
    }

    // 5. Realistic Central 4-Color Glowing Glass & Machined Silver Crown Medallion!
    const outerBezelR = s * 1.24;
    const ledOuterR = s * 1.09;
    const ledInnerR = s * 0.56;
    const hubR = s * 0.5;

    // Drop shadow around center medallion
    ctx.fillStyle = 'rgba(3, 8, 16, 0.75)';
    ctx.beginPath();
    ctx.arc(s * 0.04, s * 0.07, outerBezelR * 1.04, 0, TAU);
    ctx.fill();

    // Brushed gunmetal-silver outer collar ring
    const bezelGrad = ctx.createLinearGradient(-outerBezelR, -outerBezelR, outerBezelR, outerBezelR);
    bezelGrad.addColorStop(0, '#94A3B8');
    bezelGrad.addColorStop(0.5, '#475569');
    bezelGrad.addColorStop(1, '#1E293B');
    ctx.fillStyle = bezelGrad;
    ctx.strokeStyle = '#0B111E';
    ctx.lineWidth = Math.max(1.5, s * 0.045);
    ctx.beginPath();
    ctx.arc(0, 0, outerBezelR, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Dark recessed channel housing the 4 glowing glass segments
    ctx.fillStyle = '#0B1320';
    ctx.beginPath();
    ctx.arc(0, 0, ledOuterR + s * 0.03, 0, TAU);
    ctx.fill();

    const gap = 0.055;
    const quadrants: ReadonlyArray<{
      a0: number;
      a1: number;
      core: string;
      mid: string;
      edge: string;
      mx: number;
      my: number;
    }> = [
      {
        a0: Math.PI + gap,
        a1: Math.PI * 1.5 - gap,
        core: '#FEF9C3',
        mid: '#FACC15',
        edge: '#B45309',
        mx: -0.58,
        my: -0.58,
      },
      {
        a0: Math.PI * 1.5 + gap,
        a1: TAU - gap,
        core: '#E0F2FE',
        mid: '#38BDF8',
        edge: '#0369A1',
        mx: 0.58,
        my: -0.58,
      },
      {
        a0: gap,
        a1: Math.PI * 0.5 - gap,
        core: '#DCFCE7',
        mid: '#22C55E',
        edge: '#15803D',
        mx: 0.58,
        my: 0.58,
      },
      {
        a0: Math.PI * 0.5 + gap,
        a1: Math.PI - gap,
        core: '#FEE2E2',
        mid: '#EF4444',
        edge: '#991B1B',
        mx: -0.58,
        my: 0.58,
      },
    ];

    for (const q of quadrants) {
      const gx = q.mx * s;
      const gy = q.my * s;
      const qGrad = ctx.createRadialGradient(gx, gy, s * 0.04, gx, gy, s * 0.85);
      qGrad.addColorStop(0, q.core);
      qGrad.addColorStop(0.45, q.mid);
      qGrad.addColorStop(1, q.edge);

      ctx.save();
      ctx.shadowColor = q.mid;
      ctx.shadowBlur = s * 0.25;
      ctx.fillStyle = qGrad;
      ctx.beginPath();
      ctx.arc(0, 0, ledOuterR, q.a0, q.a1);
      ctx.arc(0, 0, ledInnerR, q.a1, q.a0, true);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Glossy curved glass highlight line
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = Math.max(1, s * 0.035);
      ctx.beginPath();
      ctx.arc(0, 0, ledOuterR - s * 0.07, q.a0 + 0.06, q.a1 - 0.06);
      ctx.stroke();
    }

    // Center Brushed Gunmetal Hub Cap
    const hubGrad = ctx.createLinearGradient(-hubR, -hubR, hubR, hubR);
    hubGrad.addColorStop(0, '#64748B');
    hubGrad.addColorStop(0.5, '#334155');
    hubGrad.addColorStop(1, '#1E293B');
    ctx.fillStyle = hubGrad;
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = Math.max(1.2, s * 0.04);
    ctx.beginPath();
    ctx.arc(0, 0, hubR, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Sculpted 3D Silver Metallic Crown Emblem in exact center!
    const cw = hubR * 0.56;
    const ch = hubR * 0.44;
    const crownGrad = ctx.createLinearGradient(-cw, -ch, cw, ch);
    crownGrad.addColorStop(0, '#F8FAFC');
    crownGrad.addColorStop(0.5, '#CBD5E1');
    crownGrad.addColorStop(1, '#64748B');

    ctx.fillStyle = 'rgba(5, 10, 20, 0.65)';
    ctx.beginPath();
    ctx.moveTo(-cw * 0.85, ch * 0.48 + 1.5);
    ctx.lineTo(-cw, -ch * 0.35 + 1.5);
    ctx.lineTo(-cw * 0.42, ch * 0.08 + 1.5);
    ctx.lineTo(0, -ch * 0.58 + 1.5);
    ctx.lineTo(cw * 0.42, ch * 0.08 + 1.5);
    ctx.lineTo(cw, -ch * 0.35 + 1.5);
    ctx.lineTo(cw * 0.85, ch * 0.48 + 1.5);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = crownGrad;
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = Math.max(0.9, s * 0.025);
    ctx.beginPath();
    ctx.moveTo(-cw * 0.85, ch * 0.36);
    ctx.lineTo(-cw, -ch * 0.38);
    ctx.lineTo(-cw * 0.42, ch * 0.06);
    ctx.lineTo(0, -ch * 0.6);
    ctx.lineTo(cw * 0.42, ch * 0.06);
    ctx.lineTo(cw, -ch * 0.38);
    ctx.lineTo(cw * 0.85, ch * 0.36);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Crown base band
    ctx.fillRect(-cw * 0.84, ch * 0.44, cw * 1.68, ch * 0.18);
    ctx.strokeRect(-cw * 0.84, ch * 0.44, cw * 1.68, ch * 0.18);

    ctx.restore(); // end center translation

    // Deep ambient inner wall shadow around octagon perimeter
    ctx.strokeStyle = 'rgba(2, 6, 15, 0.78)';
    ctx.lineWidth = s * 0.36;
    this.traceOctagonPath(ctx, vp);
    ctx.stroke();

    ctx.restore(); // end octagon clip
  }

  private drawSpaceFlareStars(
    ctx: CanvasRenderingContext2D,
    vp: ArenaViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    const { width, height } = vp;
    ctx.save();
    for (const st of STARFIELD) {
      if (!st.flare) continue;
      const sx = st.nx * width;
      const sy = st.ny * height;
      const pulse = reducedMotion
        ? 0.85
        : 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(time * 2.2 + st.phase));
      const len = (6 + st.r * 5) * pulse;

      const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, len);
      glow.addColorStop(0, `rgba(255, 255, 255, ${0.9 * pulse})`);
      glow.addColorStop(0.35, `rgba(186, 230, 253, ${0.35 * pulse})`);
      glow.addColorStop(1, 'rgba(186, 230, 253, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(sx, sy, len, 0, TAU);
      ctx.fill();

      ctx.strokeStyle = `rgba(255, 255, 255, ${0.75 * pulse})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx - len, sy);
      ctx.lineTo(sx + len, sy);
      ctx.moveTo(sx, sy - len);
      ctx.lineTo(sx, sy + len);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawCornerSteamAndFanBlades(
    ctx: CanvasRenderingContext2D,
    vp: ArenaViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    const { centerX, centerY, scale: s } = vp;

    for (let idx = 0; idx < TURBINE_SPOTS.length; idx += 1) {
      const pod = TURBINE_SPOTS[idx];
      const px = centerX + pod.x * s;
      const py = centerY + pod.y * s;
      const r = s * 1.08;

      // 1. Soft Drifting Exhaust Steam / Smoke Wisps puffing out from the corner vents
      ctx.save();
      for (let w = 0; w < 4; w += 1) {
        const cycle = reducedMotion
          ? (w + 0.3) / 4
          : ((time * 0.28 + idx * 0.31 + w * 0.25) % 1);
        const dist = s * (0.65 + cycle * 1.45);
        const spread = (w - 1.5) * 0.28;
        const wx = px + (pod.outX + spread * -pod.outY) * dist;
        const wy = py + (pod.outY + spread * pod.outX) * dist;
        const puffR = s * (0.45 + cycle * 0.72);
        const alpha = Math.sin(cycle * Math.PI) * 0.16;

        const steamGrad = ctx.createRadialGradient(wx, wy, 0, wx, wy, puffR);
        steamGrad.addColorStop(0, `rgba(203, 213, 225, ${alpha})`);
        steamGrad.addColorStop(1, 'rgba(148, 163, 184, 0)');
        ctx.fillStyle = steamGrad;
        ctx.beginPath();
        ctx.arc(wx, wy, puffR, 0, TAU);
        ctx.fill();
      }
      ctx.restore();

      // 2. Rotating 9-Blade Metallic Industrial Fan + Bronze Center Hubcap
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(reducedMotion ? idx * 0.4 : time * 2.6 * (idx % 2 === 0 ? 1 : -1));

      const blades = 9;
      for (let b = 0; b < blades; b += 1) {
        ctx.save();
        ctx.rotate((b / blades) * TAU);
        const bGrad = ctx.createLinearGradient(0, -r * 0.14, r * 0.74, r * 0.16);
        bGrad.addColorStop(0, '#94A3B8');
        bGrad.addColorStop(0.55, '#64748B');
        bGrad.addColorStop(1, '#334155');
        ctx.fillStyle = bGrad;
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = Math.max(0.9, s * 0.025);
        ctx.beginPath();
        ctx.moveTo(r * 0.16, -r * 0.06);
        ctx.quadraticCurveTo(r * 0.52, -r * 0.22, r * 0.75, -r * 0.04);
        ctx.quadraticCurveTo(r * 0.54, r * 0.16, r * 0.16, r * 0.08);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Bronze/Copper Industrial Hubcap
      const hubGrad = ctx.createRadialGradient(-r * 0.06, -r * 0.06, r * 0.02, 0, 0, r * 0.22);
      hubGrad.addColorStop(0, '#FCD34D');
      hubGrad.addColorStop(0.5, '#B45309');
      hubGrad.addColorStop(1, '#451A03');
      ctx.fillStyle = hubGrad;
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = Math.max(1, s * 0.03);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.21, 0, TAU);
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }
  }

  private drawDiagonalNeonFloorSpill(
    ctx: CanvasRenderingContext2D,
    walls: readonly OctagonWall[],
    vp: ArenaViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    const { centerX, centerY, scale: s } = vp;
    const pulse = reducedMotion ? 1 : 0.92 + Math.sin(time * 5) * 0.08;

    ctx.save();
    this.traceOctagonPath(ctx, vp);
    ctx.clip();

    for (const wall of walls) {
      if (!wall.isDiagonal || !wall.accentColor) continue;
      const mx = centerX + (wall.ax + wall.bx) * 0.5 * s;
      const my = centerY + (wall.ay + wall.by) * 0.5 * s;
      const spillR = s * 2.4;

      const spill = ctx.createRadialGradient(mx, my, s * 0.1, mx, my, spillR);
      spill.addColorStop(0, `${wall.accentColor}4A`);
      spill.addColorStop(0.5, `${wall.accentColor}1C`);
      spill.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.globalAlpha = pulse;
      ctx.fillStyle = spill;
      ctx.beginPath();
      ctx.arc(mx, my, spillR, 0, TAU);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawWallSpikes(
    ctx: CanvasRenderingContext2D,
    walls: readonly OctagonWall[],
    vp: ArenaViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    const { centerX, centerY, scale: s } = vp;

    for (const wall of walls) {
      if (wall.spikeExtension <= 0.01 && wall.spikeState === 'IDLE') continue;

      const ax = centerX + wall.ax * s;
      const ay = centerY + wall.ay * s;
      const bx = centerX + wall.bx * s;
      const by = centerY + wall.by * s;
      const tx = (bx - ax) / (wall.length * s);
      const ty = (by - ay) / (wall.length * s);

      if (wall.spikeState === 'WARNING') {
        const blink = reducedMotion ? 0.8 : 0.35 + 0.65 * Math.abs(Math.sin(time * 18));
        ctx.save();
        ctx.strokeStyle = `rgba(245, 158, 11, ${blink})`;
        ctx.shadowColor = '#EF4444';
        ctx.shadowBlur = s * 0.32;
        ctx.lineWidth = Math.max(2, s * 0.1);
        ctx.setLineDash([s * 0.2, s * 0.14]);
        ctx.beginPath();
        ctx.moveTo(ax + tx * s * 0.35, ay + ty * s * 0.35);
        ctx.lineTo(bx - tx * s * 0.35, by - ty * s * 0.35);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      if (wall.spikeExtension <= 0.01) continue;

      const reachPx = SPIKE_LENGTH * wall.spikeExtension * s;
      const halfBasePx = s * 0.19;
      const count = wall.spikeCount;

      ctx.save();
      for (let i = 0; i < count; i += 1) {
        const frac = 0.12 + (i / Math.max(1, count - 1)) * 0.76;
        const rootX = ax + (bx - ax) * frac;
        const rootY = ay + (by - ay) * frac;
        const tipX = rootX + wall.nx * reachPx;
        const tipY = rootY + wall.ny * reachPx;

        // Cast floor shadow beneath extended steel spike
        ctx.fillStyle = 'rgba(2, 6, 14, 0.55)';
        ctx.beginPath();
        ctx.moveTo(rootX - tx * halfBasePx + 2, rootY - ty * halfBasePx + 4);
        ctx.lineTo(tipX + 2, tipY + 4);
        ctx.lineTo(rootX + tx * halfBasePx + 2, rootY + ty * halfBasePx + 4);
        ctx.closePath();
        ctx.fill();

        // Sunlit Machined-Steel Facet
        const leftGrad = ctx.createLinearGradient(rootX, rootY, tipX, tipY);
        leftGrad.addColorStop(0, '#64748B');
        leftGrad.addColorStop(0.55, '#CBD5E1');
        leftGrad.addColorStop(1, '#F8FAFC');
        ctx.fillStyle = leftGrad;
        ctx.beginPath();
        ctx.moveTo(rootX - tx * halfBasePx, rootY - ty * halfBasePx);
        ctx.lineTo(tipX, tipY);
        ctx.lineTo(rootX, rootY);
        ctx.closePath();
        ctx.fill();

        // Shaded Gunmetal-Steel Facet
        const rightGrad = ctx.createLinearGradient(rootX, rootY, tipX, tipY);
        rightGrad.addColorStop(0, '#1E293B');
        rightGrad.addColorStop(0.6, '#475569');
        rightGrad.addColorStop(1, '#94A3B8');
        ctx.fillStyle = rightGrad;
        ctx.beginPath();
        ctx.moveTo(rootX, rootY);
        ctx.lineTo(tipX, tipY);
        ctx.lineTo(rootX + tx * halfBasePx, rootY + ty * halfBasePx);
        ctx.closePath();
        ctx.fill();

        // Razor-sharp center bevel ridge
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = Math.max(0.8, s * 0.022);
        ctx.beginPath();
        ctx.moveTo(rootX, rootY);
        ctx.lineTo(tipX, tipY);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawHazardStripePatch(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    scale: number,
  ): void {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    ctx.fillStyle = '#181C22';
    ctx.fillRect(x, y, w, h);

    ctx.strokeStyle = '#D99B16';
    ctx.lineWidth = Math.max(2, scale * 0.085);
    const step = scale * 0.22;
    for (let d = -h; d < w + h; d += step) {
      ctx.beginPath();
      ctx.moveTo(x + d, y + h);
      ctx.lineTo(x + d + h, y);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(15, 20, 28, 0.85)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }

  private drawIndustrialWallsAndPlasmaTubes(
    ctx: CanvasRenderingContext2D,
    walls: readonly OctagonWall[],
    vp: ArenaViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    const { centerX, centerY, scale: s } = vp;
    const thickness = s * 0.74;

    // 1. 4 Heavy Weathered Steel Cardinal Girders (Top, Bottom, Left, Right)
    for (const wall of walls) {
      if (wall.isDiagonal) continue;

      const ax = centerX + wall.ax * s;
      const ay = centerY + wall.ay * s;
      const bx = centerX + wall.bx * s;
      const by = centerY + wall.by * s;
      const ox = -wall.nx * thickness;
      const oy = -wall.ny * thickness;

      ctx.save();
      const steelGrad = ctx.createLinearGradient(ax, ay, ax + ox, ay + oy);
      steelGrad.addColorStop(0, '#303844');
      steelGrad.addColorStop(0.25, '#687385');
      steelGrad.addColorStop(0.65, '#46505E');
      steelGrad.addColorStop(1, '#1E242D');
      ctx.fillStyle = steelGrad;
      ctx.strokeStyle = '#0D1117';
      ctx.lineWidth = Math.max(1.5, s * 0.045);

      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.lineTo(bx + ox, by + oy);
      ctx.lineTo(ax + ox, ay + oy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner chamfered steel lip highlight
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.35)';
      ctx.lineWidth = Math.max(1, s * 0.03);
      ctx.beginPath();
      ctx.moveTo(ax + ox * 0.22, ay + oy * 0.22);
      ctx.lineTo(bx + ox * 0.22, by + oy * 0.22);
      ctx.stroke();

      if (wall.id === 'top' || wall.id === 'bottom') {
        const minX = Math.min(ax, bx);
        const topY = wall.id === 'top' ? ay + oy : ay;
        const wSpan = Math.abs(bx - ax);

        // Yellow-Black Caution Hazard Stripe Plaques matching Reference!
        if (wall.id === 'top') {
          this.drawHazardStripePatch(
            ctx,
            centerX - s * 0.92,
            topY + thickness * 0.28,
            s * 1.84,
            thickness * 0.28,
            s,
          );
        } else {
          this.drawHazardStripePatch(
            ctx,
            centerX - s * 1.45,
            topY + thickness * 0.34,
            s * 0.82,
            thickness * 0.26,
            s,
          );
          this.drawHazardStripePatch(
            ctx,
            centerX + s * 0.63,
            topY + thickness * 0.34,
            s * 0.82,
            thickness * 0.26,
            s,
          );
        }

        // Heavy Steel Hex Bolts
        for (let b = 0; b < 8; b += 1) {
          const rx = minX + (0.08 + (b / 7) * 0.84) * wSpan;
          const ry = topY + (wall.id === 'top' ? thickness * 0.16 : thickness * 0.82);
          ctx.fillStyle = '#94A3B8';
          ctx.strokeStyle = '#111827';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(rx, ry, Math.max(1.6, s * 0.05), 0, TAU);
          ctx.fill();
          ctx.stroke();
        }
      } else {
        // Left & Right Vertical Steel Girders: Hazard Plaques + Segmented Glowing Amber LED Strip!
        const minY = Math.min(ay, by);
        const leftX = wall.id === 'left' ? ax + ox : ax;
        const hSpan = Math.abs(by - ay);

        // Dual vertical yellow-black hazard stripe plaques
        const plaqueW = thickness * 0.26;
        const plaqueX = wall.id === 'left' ? leftX + thickness * 0.44 : leftX + thickness * 0.3;
        this.drawHazardStripePatch(ctx, plaqueX, minY + hSpan * 0.1, plaqueW, hSpan * 0.24, s);
        this.drawHazardStripePatch(ctx, plaqueX, minY + hSpan * 0.66, plaqueW, hSpan * 0.24, s);

        // Segmented Glowing Amber-Orange Industrial LED Bar along outer edge!
        const ledX = wall.id === 'left' ? leftX + thickness * 0.16 : leftX + thickness * 0.74;
        const ledW = thickness * 0.14;
        const segCount = 8;
        const segSpan = hSpan * 0.78;
        const startY = minY + hSpan * 0.11;
        const segH = segSpan / segCount;
        const pulse = reducedMotion ? 1 : 0.88 + Math.sin(time * 8) * 0.12;

        ctx.save();
        ctx.shadowColor = '#F97316';
        ctx.shadowBlur = s * 0.32 * pulse;
        for (let seg = 0; seg < segCount; seg += 1) {
          const sy = startY + seg * segH + 1.2;
          ctx.fillStyle = '#FDBA74';
          ctx.fillRect(ledX, sy, ledW, Math.max(2, segH - 2.4));
          ctx.fillStyle = '#FFFBEB';
          ctx.fillRect(ledX + ledW * 0.25, sy + 1, ledW * 0.5, Math.max(1, segH - 4.4));
        }
        ctx.restore();
      }

      ctx.restore();
    }

    // 2. 4 Diagonal Blazing Neon Plasma Tube Walls (Yellow, Blue, Green, Red)
    for (const wall of walls) {
      if (!wall.isDiagonal || !wall.accentColor || !wall.deepColor) continue;

      const ax = centerX + wall.ax * s;
      const ay = centerY + wall.ay * s;
      const bx = centerX + wall.bx * s;
      const by = centerY + wall.by * s;
      const ox = -wall.nx * thickness;
      const oy = -wall.ny * thickness;

      ctx.save();
      // Underlying dark steel channel housing behind the plasma tube
      ctx.fillStyle = '#1B222D';
      ctx.strokeStyle = '#0B0F17';
      ctx.lineWidth = Math.max(1.4, s * 0.045);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.lineTo(bx + ox, by + oy);
      ctx.lineTo(ax + ox, ay + oy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Tube centerline inset along the housing
      const tx0 = ax + ox * 0.5 + (bx - ax) * 0.06;
      const ty0 = ay + oy * 0.5 + (by - ay) * 0.06;
      const tx1 = bx + ox * 0.5 - (bx - ax) * 0.06;
      const ty1 = by + oy * 0.5 - (by - ay) * 0.06;

      ctx.lineCap = 'round';

      // Outer intense neon bloom
      ctx.save();
      ctx.shadowColor = wall.accentColor;
      ctx.shadowBlur = s * 0.72;
      ctx.strokeStyle = wall.accentColor;
      ctx.lineWidth = thickness * 0.62;
      ctx.beginPath();
      ctx.moveTo(tx0, ty0);
      ctx.lineTo(tx1, ty1);
      ctx.stroke();
      ctx.restore();

      // Saturated plasma body
      ctx.strokeStyle = wall.accentColor;
      ctx.lineWidth = thickness * 0.46;
      ctx.beginPath();
      ctx.moveTo(tx0, ty0);
      ctx.lineTo(tx1, ty1);
      ctx.stroke();

      // White-hot glowing plasma filament core!
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = thickness * 0.2;
      ctx.beginPath();
      ctx.moveTo(tx0, ty0);
      ctx.lineTo(tx1, ty1);
      ctx.stroke();

      // Cylindrical steel end-collars clamping both ends of the glass plasma tube
      const ang = Math.atan2(by - ay, bx - ax);
      for (const [cx, cy] of [
        [tx0, ty0],
        [tx1, ty1],
      ]) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(ang);
        const colGrad = ctx.createLinearGradient(0, -thickness * 0.42, 0, thickness * 0.42);
        colGrad.addColorStop(0, '#94A3B8');
        colGrad.addColorStop(0.5, '#475569');
        colGrad.addColorStop(1, '#1E293B');
        ctx.fillStyle = colGrad;
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = Math.max(1, s * 0.035);
        ctx.beginPath();
        ctx.roundRect(-s * 0.14, -thickness * 0.4, s * 0.28, thickness * 0.8, s * 0.05);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
    }

    // 3. 8 Heavy Chamfered Bolted Corner Joint Brackets
    for (const v of OCTAGON_VERTICES) {
      const vx = centerX + v.x * s;
      const vy = centerY + v.y * s;
      const dist = Math.hypot(v.x, v.y) || 1;
      const ux = v.x / dist;
      const uy = v.y / dist;

      ctx.save();
      ctx.translate(vx + ux * thickness * 0.48, vy + uy * thickness * 0.48);
      ctx.rotate(Math.atan2(uy, ux));

      const bw = thickness * 1.06;
      const bh = s * 0.56;
      const jGrad = ctx.createLinearGradient(-bw * 0.5, -bh * 0.5, bw * 0.5, bh * 0.5);
      jGrad.addColorStop(0, '#7A8699');
      jGrad.addColorStop(0.5, '#485261');
      jGrad.addColorStop(1, '#222832');
      ctx.fillStyle = jGrad;
      ctx.strokeStyle = '#0B0F17';
      ctx.lineWidth = Math.max(1.3, s * 0.04);
      ctx.beginPath();
      ctx.roundRect(-bw * 0.5, -bh * 0.5, bw, bh, s * 0.09);
      ctx.fill();
      ctx.stroke();

      // 4 Corner hex bolts on each joint plate
      ctx.fillStyle = '#A3B1C6';
      for (const bxOff of [-bw * 0.32, bw * 0.32]) {
        for (const byOff of [-bh * 0.28, bh * 0.28]) {
          ctx.beginPath();
          ctx.arc(bxOff, byOff, Math.max(1.3, s * 0.042), 0, TAU);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  /**
   * Maintains a smooth 18-point position history per alive Gangsing and draws
   * glowing curved plasma/ember energy ribbons sweeping across the brushed steel floor!
   */
  private updateAndDrawRibbonTrails(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    vp: ArenaViewport,
    reducedMotion: boolean,
  ): void {
    const { centerX, centerY, scale: s } = vp;

    if (state.phase === 'COUNTDOWN' && state.elapsed === 0) {
      this.trailHistory.clear();
    }

    for (const top of state.players) {
      if (!top.alive) {
        this.trailHistory.delete(top.id);
        continue;
      }

      let hist = this.trailHistory.get(top.id);
      if (!hist) {
        hist = [];
        this.trailHistory.set(top.id, hist);
      }

      if (state.phase === 'PLAYING' && !reducedMotion) {
        const last = hist[hist.length - 1];
        if (!last || Math.hypot(top.x - last.x, top.y - last.y) > 0.07) {
          hist.push({ x: top.x, y: top.y });
          if (hist.length > 18) hist.shift();
        } else if (hist.length > 1 && Math.hypot(top.vx, top.vy) < 0.35) {
          hist.shift();
        }
      }

      if (hist.length < 3) continue;

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      for (let i = 1; i < hist.length; i += 1) {
        const p0 = hist[i - 1];
        const p1 = hist[i];
        const frac = i / hist.length;

        const x0 = centerX + p0.x * s;
        const y0 = centerY + p0.y * s;
        const x1 = centerX + p1.x * s;
        const y1 = centerY + p1.y * s;

        // Wide colored plasma/ember glow ribbon
        ctx.globalAlpha = frac * 0.34;
        ctx.strokeStyle = top.color;
        ctx.lineWidth = top.radius * s * 0.95 * frac;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();

        // Sharp hot core filament
        ctx.globalAlpha = frac * 0.62;
        ctx.strokeStyle = top.lightColor;
        ctx.lineWidth = Math.max(1.2, top.radius * s * 0.26 * frac);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /**
   * Renders an ultra-detailed 3D Sculpted Metallic Beyblade GANGSING:
   * - 6 Razor-beveled Titanium Saw-Blades with dark mechanical vents
   * - 6-Fin Anodized Colored Metal Armor Ring with silver hex bolts
   * - Recessed Gunmetal Core Collar + Glowing Crystal Orb Lens
   * - High-RPM metallic sheen arcs + Low-HP precession wobble
   */
  private drawRealisticMetallicGangsing(
    ctx: CanvasRenderingContext2D,
    top: GangsingTop,
    vp: ArenaViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    const { centerX, centerY, scale: s } = vp;
    const r = top.radius * s * 1.08;

    const lowHp = top.hp <= 2;
    const wobbleAmp = !lowHp || reducedMotion ? 0 : (top.hp === 1 ? 0.11 : 0.055) * r;
    const wx = Math.cos(top.wobblePhase) * wobbleAmp;
    const wy = Math.sin(top.wobblePhase) * wobbleAmp;

    const px = centerX + top.x * s + wx;
    const py = centerY + top.y * s + wy;

    ctx.save();
    ctx.translate(px, py);

    if (top.invulnTimer > 0 && !reducedMotion) {
      ctx.globalAlpha = Math.floor(time * 20) % 2 === 0 ? 0.55 : 1;
    }

    // 1. Realistic Floor Contact Shadow & Colored Neon Rim Reflection
    ctx.fillStyle = 'rgba(2, 6, 14, 0.72)';
    ctx.beginPath();
    ctx.ellipse(r * 0.1 - wx * 0.4, r * 0.18 - wy * 0.4, r * 1.04, r * 0.96, 0, 0, TAU);
    ctx.fill();

    const aura = ctx.createRadialGradient(0, 0, r * 0.35, 0, 0, r * 1.35);
    aura.addColorStop(0, `${top.color}66`);
    aura.addColorStop(0.65, `${top.glowColor}24`);
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.35, 0, TAU);
    ctx.fill();

    ctx.save();
    if (lowHp && !reducedMotion) {
      const tiltScale = top.hp === 1 ? 0.91 : 0.95;
      ctx.rotate(top.wobblePhase * 0.5);
      ctx.scale(1, tiltScale);
      ctx.rotate(-top.wobblePhase * 0.5);
    }

    const flashWhite = top.hitFlash > 0.18;

    // --- ROTATING METALLIC BEYBLADE ASSEMBLY ---
    ctx.save();
    ctx.rotate(reducedMotion ? top.slotIndex * 0.7 : top.spinAngle);

    // 2. Outer 6-Wing Titanium Saw-Blade Attack Ring
    const blades = 6;
    for (let i = 0; i < blades; i += 1) {
      ctx.save();
      ctx.rotate((i / blades) * TAU);

      // Brushed dark-titanium blade base
      const bladeGrad = ctx.createLinearGradient(r * 0.4, -r * 0.4, r * 1.12, r * 0.35);
      if (flashWhite) {
        bladeGrad.addColorStop(0, '#FFFFFF');
        bladeGrad.addColorStop(1, '#CBD5E1');
      } else {
        bladeGrad.addColorStop(0, '#F1F5F9');
        bladeGrad.addColorStop(0.38, '#94A3B8');
        bladeGrad.addColorStop(0.75, '#334155');
        bladeGrad.addColorStop(1, '#0F172A');
      }

      ctx.fillStyle = bladeGrad;
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = Math.max(1, r * 0.055);
      ctx.beginPath();
      ctx.moveTo(r * 0.5, -r * 0.22);
      ctx.quadraticCurveTo(r * 0.98, -r * 0.36, r * 1.12, r * 0.08);
      ctx.lineTo(r * 0.96, r * 0.24);
      ctx.quadraticCurveTo(r * 0.78, r * 0.38, r * 0.48, r * 0.26);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Bright chrome razor bevel highlight along leading edge
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(1, r * 0.045);
      ctx.beginPath();
      ctx.moveTo(r * 0.58, -r * 0.21);
      ctx.quadraticCurveTo(r * 0.95, -r * 0.3, r * 1.08, r * 0.06);
      ctx.stroke();

      // Dark mechanical exhaust cutout vent inside blade
      ctx.fillStyle = '#0B111E';
      ctx.beginPath();
      ctx.ellipse(r * 0.78, -r * 0.02, r * 0.14, r * 0.05, 0.22, 0, TAU);
      ctx.fill();

      ctx.restore();
    }

    // 3. Sculpted Anodized Colored Metal Armor Ring (with 6 mechanical armor plates)
    const armorGrad = ctx.createRadialGradient(-r * 0.24, -r * 0.24, r * 0.06, 0, 0, r * 0.84);
    if (flashWhite) {
      armorGrad.addColorStop(0, '#FFFFFF');
      armorGrad.addColorStop(1, top.lightColor);
    } else {
      armorGrad.addColorStop(0, top.lightColor);
      armorGrad.addColorStop(0.42, top.color);
      armorGrad.addColorStop(0.82, top.deepColor);
      armorGrad.addColorStop(1, '#0F172A');
    }
    ctx.fillStyle = armorGrad;
    ctx.strokeStyle = '#0B101B';
    ctx.lineWidth = Math.max(1.4, r * 0.075);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.78, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // 6 Engraved Mechanical Panel Seams & Silver Hex Bolts on Armor Ring
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * TAU + 0.26;
      ctx.strokeStyle = 'rgba(9, 14, 24, 0.7)';
      ctx.lineWidth = Math.max(1, r * 0.045);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4);
      ctx.lineTo(Math.cos(a + 0.24) * r * 0.76, Math.sin(a + 0.24) * r * 0.76);
      ctx.stroke();

      const bx = Math.cos(a + 0.52) * r * 0.58;
      const by = Math.sin(a + 0.52) * r * 0.58;
      ctx.fillStyle = '#E2E8F0';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = Math.max(0.8, r * 0.035);
      ctx.beginPath();
      ctx.arc(bx, by, r * 0.085, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }

    // 4. Recessed Dark Gunmetal Core Collar
    ctx.fillStyle = '#111827';
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = Math.max(1, r * 0.045);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.4, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // 5. Glowing Central Energy Crystal Core
    const coreGrad = ctx.createRadialGradient(-r * 0.08, -r * 0.08, r * 0.02, 0, 0, r * 0.3);
    coreGrad.addColorStop(0, '#FFFFFF');
    coreGrad.addColorStop(0.38, top.lightColor);
    coreGrad.addColorStop(0.8, top.color);
    coreGrad.addColorStop(1, top.deepColor);
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.29, 0, TAU);
    ctx.fill();

    ctx.restore(); // end rotating Beyblade assembly

    // 6. High-RPM Circular Spin-Blur Rim Streaks (matches glowing spin ring in Reference!)
    if (!reducedMotion) {
      ctx.save();
      ctx.rotate(-time * 10);
      ctx.lineCap = 'round';

      ctx.strokeStyle = `${top.lightColor}AA`;
      ctx.lineWidth = Math.max(1.3, r * 0.065);
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.05, 0.15, 1.45);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = Math.max(1, r * 0.045);
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.02, Math.PI + 0.25, Math.PI + 1.35);
      ctx.stroke();
      ctx.restore();
    }

    // Crisp static lens specular reflection on center crystal
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.09, -r * 0.1, r * 0.095, r * 0.055, -0.6, 0, TAU);
    ctx.fill();

    if (top.invulnTimer > 0) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = Math.max(1.5, r * 0.075);
      ctx.setLineDash([r * 0.24, r * 0.16]);
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.22, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore(); // end low-HP wobble tilt
    ctx.restore();
  }

  private drawParticlesLayer(
    ctx: CanvasRenderingContext2D,
    particles: readonly Particle[],
    vp: ArenaViewport,
    trailsOnly: boolean,
  ): void {
    if (particles.length === 0) return;
    const { centerX, centerY, scale: s } = vp;

    ctx.save();
    for (const p of particles) {
      const isTrail = p.kind === 'trail';
      if (isTrail !== trailsOnly) continue;

      const px = centerX + p.x * s;
      const py = centerY + p.y * s;
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      const size = Math.max(1.2, p.size * s);

      if (p.kind === 'trail') {
        ctx.globalAlpha = alpha * 0.85;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(px, py, size * alpha, 0, TAU);
        ctx.fill();
        continue;
      }

      if (p.kind === 'ring') {
        ctx.globalAlpha = alpha * 0.9;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.6, s * 0.065 * alpha);
        ctx.beginPath();
        ctx.arc(px, py, size + (1 - alpha) * s * 0.95, 0, TAU);
        ctx.stroke();
        continue;
      }

      if (p.kind === 'explosion') {
        ctx.globalAlpha = alpha * 0.88;
        const expGrad = ctx.createRadialGradient(px, py, 0, px, py, size);
        expGrad.addColorStop(0, '#FFFFFF');
        expGrad.addColorStop(0.45, p.color);
        expGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = expGrad;
        ctx.beginPath();
        ctx.arc(px, py, size, 0, TAU);
        ctx.fill();
        continue;
      }

      if (p.kind === 'spark') {
        // Hot incandescent metal spark streak!
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.4, size * 0.5);
        ctx.lineCap = 'round';
        const tailX = px - p.vx * s * 0.048;
        const tailY = py - p.vy * s * 0.048;
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(px, py);
        ctx.stroke();
        continue;
      }

      if (p.kind === 'shard') {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(p.rotation);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-size, -size * 0.45);
        ctx.lineTo(size, 0);
        ctx.lineTo(-size * 0.35, size * 0.65);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        continue;
      }

      // Confetti
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(p.rotation);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(-size * 0.75, -size * 0.42, size * 1.5, size * 0.84);
      ctx.restore();
    }
    ctx.restore();
  }
}


