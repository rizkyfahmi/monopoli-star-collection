import { themeByChosenColor } from '../../src/utils/playerSetup';
import { LayerCache } from '../layerCache';
import { FINISH_LINE_X, isOnIce, MAX_SPEED, RESPAWN_DURATION } from './engine';
import type {
  CurbQuad,
  GameState,
  IceFloe,
  Particle,
  Player,
  PlayerId,
  SeaCreature,
  SectorLine,
  TrackArrow,
  Vec2,
  WorldViewport,
} from './types';

export interface IceDriftRenderOptions {
  width: number;
  height: number;
  dt: number;
  time: number;
  topInset: number;
  bottomInset: number;
  leftInset: number;
  rightInset: number;
  reducedMotion: boolean;
}

interface CliffQuad {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  nx: number;
  ny: number;
  sortY: number;
}

interface EdgeCrack {
  x: number;
  y: number;
  nx: number;
  ny: number;
  tx: number;
  ty: number;
  length: number;
  width: number;
}

const TAU = Math.PI * 2;
const JETSKI_SPRITE_W = 380;
const JETSKI_SPRITE_H = 240;

interface JetSkiTheme {
  paintHighlight: string;
  paintBright: string;
  paintMid: string;
  paintDeep: string;
  paintDark: string;
  headlightGlow: string;
  headlightCore: string;
  intakeGlow: string | null;
  intakeCore: string | null;
  gripColor: string;
  gripAccent: string;
  wakeTint: string;
}

/**
 * High-contrast metallic watercraft liveries modeled directly after the 4 Sport Jet Skis:
 * - P1 Red (with glowing cyan LED headlights + warm fiery-amber lower intake vents)
 * - P2 Blue (electric cobalt/cyan metallic + cyan LED headlights)
 * - P3 Yellow (solar racing gold + cyan LED headlights)
 * - P4 Green (vivid neon Kawasaki lime + cyan LED headlights)
 */
const JETSKI_THEMES: Record<PlayerId, JetSkiTheme> = {
  'player-1': {
    paintHighlight: '#FF9EA8',
    paintBright: '#FF2438',
    paintMid: '#D91024',
    paintDeep: '#880716',
    paintDark: '#3B0209',
    headlightGlow: '#38BDF8',
    headlightCore: '#ECFEFF',
    intakeGlow: '#FB8500',
    intakeCore: '#FFE169',
    gripColor: '#FF2A3C',
    gripAccent: '#2563EB',
    wakeTint: 'rgba(255, 42, 68, 0.72)',
  },
  'player-2': {
    paintHighlight: '#BAE6FD',
    paintBright: '#1DA1FF',
    paintMid: '#0A66E8',
    paintDeep: '#07358A',
    paintDark: '#031742',
    headlightGlow: '#38BDF8',
    headlightCore: '#ECFEFF',
    intakeGlow: null,
    intakeCore: null,
    gripColor: '#1DA1FF',
    gripAccent: '#E2E8F0',
    wakeTint: 'rgba(29, 161, 255, 0.72)',
  },
  'player-3': {
    paintHighlight: '#FEF9C3',
    paintBright: '#FFD61A',
    paintMid: '#EAA008',
    paintDeep: '#9A5804',
    paintDark: '#422202',
    headlightGlow: '#38BDF8',
    headlightCore: '#ECFEFF',
    intakeGlow: null,
    intakeCore: null,
    gripColor: '#FFD61A',
    gripAccent: '#E2E8F0',
    wakeTint: 'rgba(255, 208, 26, 0.72)',
  },
  'player-4': {
    paintHighlight: '#D9F99D',
    paintBright: '#4EF626',
    paintMid: '#1FB82E',
    paintDeep: '#116B20',
    paintDark: '#062E0E',
    headlightGlow: '#38BDF8',
    headlightCore: '#ECFEFF',
    intakeGlow: null,
    intakeCore: null,
    gripColor: '#4EF626',
    gripAccent: '#E2E8F0',
    wakeTint: 'rgba(78, 246, 38, 0.72)',
  },
};
// Livery mengikuti warna pilihan pemain.
themeByChosenColor(JETSKI_THEMES, ['player-1', 'player-2', 'player-3', 'player-4'], ['red', 'blue', 'yellow', 'green']);

/**
 * Pre-renders a high-definition top-down Sport Jet Ski (380x240) with chiseled gunmetal
 * bow bumper, layered V-chevron hood cowling, glowing LED predator headlights, white-chrome
 * boomerang side wings, ribbed EVA traction footwells, two-tone ergonomic step-up saddle,
 * digital cockpit LCD gauge, and stern jet-pump thrust nozzle.
 */
const buildJetSkiSprite = (theme: JetSkiTheme): HTMLCanvasElement => {
  const canvas = document.createElement('canvas');
  canvas.width = JETSKI_SPRITE_W;
  canvas.height = JETSKI_SPRITE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.translate(JETSKI_SPRITE_W * 0.5, JETSKI_SPRITE_H * 0.5);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // 1. Stern Jet-Pump Venturi Thrust Nozzle & Steering Deflector (-170 .. -142)
  const nozzleGrad = ctx.createLinearGradient(-170, -18, -142, 18);
  nozzleGrad.addColorStop(0, '#64748B');
  nozzleGrad.addColorStop(0.5, '#334155');
  nozzleGrad.addColorStop(1, '#0F172A');
  ctx.fillStyle = nozzleGrad;
  ctx.strokeStyle = '#070B12';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-144, -21);
  ctx.lineTo(-167, -15);
  ctx.lineTo(-167, 15);
  ctx.lineTo(-144, 21);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner jet bore + metallic rim
  ctx.fillStyle = '#05080F';
  ctx.fillRect(-168, -10, 8, 20);
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-156, -15);
  ctx.lineTo(-156, 15);
  ctx.stroke();

  // 2. Outer Faceted Gunmetal Rub-Rail Bumper & Hull Perimeter (-154 .. +172, y: -82 .. +82)
  const traceOuterHull = (): void => {
    ctx.beginPath();
    ctx.moveTo(172, 0);
    ctx.lineTo(164, -22);
    ctx.lineTo(142, -44);
    ctx.lineTo(96, -68);
    ctx.lineTo(30, -81);
    ctx.lineTo(-82, -82);
    ctx.lineTo(-142, -70);
    ctx.lineTo(-154, -48);
    ctx.lineTo(-154, 48);
    ctx.lineTo(-142, 70);
    ctx.lineTo(-82, 82);
    ctx.lineTo(30, 81);
    ctx.lineTo(96, 68);
    ctx.lineTo(142, 44);
    ctx.lineTo(164, 22);
    ctx.closePath();
  };

  const bumperGrad = ctx.createLinearGradient(0, -84, 0, 84);
  bumperGrad.addColorStop(0, '#3E4C63');
  bumperGrad.addColorStop(0.28, '#1E2634');
  bumperGrad.addColorStop(0.72, '#151B26');
  bumperGrad.addColorStop(1, '#090D14');
  traceOuterHull();
  ctx.fillStyle = bumperGrad;
  ctx.fill();
  ctx.strokeStyle = '#05080E';
  ctx.lineWidth = 3.6;
  ctx.stroke();

  // Faceted front bow bumper bevel plates & seam cuts (signature segmented PWC nose bumper)
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#090D14';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(171, 0);
  ctx.lineTo(163, -21);
  ctx.lineTo(149, -17);
  ctx.lineTo(155, 0);
  ctx.lineTo(149, 17);
  ctx.lineTo(163, 21);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Crisp metallic bevel highlight along front bumper & side rub-rails
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(138, -41);
  ctx.lineTo(161, -20);
  ctx.lineTo(169, 0);
  ctx.lineTo(161, 20);
  ctx.lineTo(138, 41);
  ctx.stroke();

  // 3. Lower Colored Sponson Hull Chines & Side Air-Step Channels (symmetric port/starboard)
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(1, side);

    const chineGrad = ctx.createLinearGradient(-136, -78, 92, -56);
    chineGrad.addColorStop(0, theme.paintDeep);
    chineGrad.addColorStop(0.45, theme.paintBright);
    chineGrad.addColorStop(0.8, theme.paintHighlight);
    chineGrad.addColorStop(1, theme.paintMid);

    ctx.fillStyle = chineGrad;
    ctx.strokeStyle = '#080C14';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(132, -38);
    ctx.lineTo(90, -61);
    ctx.lineTo(26, -74);
    ctx.lineTo(-84, -75);
    ctx.lineTo(-136, -63);
    ctx.lineTo(-132, -51);
    ctx.lineTo(-22, -59);
    ctx.lineTo(78, -48);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Recessed dark hydrodynamic side slash groove along lower hull
    ctx.fillStyle = '#0B101A';
    ctx.beginPath();
    ctx.moveTo(16, -72);
    ctx.lineTo(-86, -72);
    ctx.lineTo(-98, -65);
    ctx.lineTo(4, -65);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  // 4. Inner Mechanical Deck Tub & Ribbed Non-Slip EVA Footwells (-146 .. +148)
  ctx.fillStyle = '#111722';
  ctx.strokeStyle = '#070A10';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(152, 0);
  ctx.lineTo(132, -34);
  ctx.lineTo(84, -55);
  ctx.lineTo(18, -63);
  ctx.lineTo(-124, -60);
  ctx.lineTo(-145, -42);
  ctx.lineTo(-145, 42);
  ctx.lineTo(-124, 60);
  ctx.lineTo(18, 63);
  ctx.lineTo(84, 55);
  ctx.lineTo(132, 34);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Port & Starboard Ribbed Footwell Traction Mats + Colored Rear Quarter Spoilers
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(1, side);

    // Footwell mat pad (-132 .. +14, y: -32 .. -55)
    ctx.fillStyle = '#1C2534';
    ctx.strokeStyle = theme.paintMid;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(14, -34);
    ctx.lineTo(6, -54);
    ctx.lineTo(-124, -53);
    ctx.lineTo(-135, -36);
    ctx.lineTo(-120, -31);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Crisp anti-slip traction ribs inside footwells
    ctx.strokeStyle = '#0B0F17';
    ctx.lineWidth = 2.2;
    for (let rx = -118; rx <= -6; rx += 16) {
      ctx.beginPath();
      ctx.moveTo(rx, -35);
      ctx.lineTo(rx - 5, -50);
      ctx.stroke();
    }

    // Rear colored tail quarter-fender & aero fin (-142 .. -54, y: -44 .. -64)
    const tailGrad = ctx.createLinearGradient(-140, -64, -56, -44);
    tailGrad.addColorStop(0, theme.paintMid);
    tailGrad.addColorStop(0.55, theme.paintBright);
    tailGrad.addColorStop(1, theme.paintHighlight);
    ctx.fillStyle = tailGrad;
    ctx.strokeStyle = '#070B12';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(-50, -48);
    ctx.lineTo(-68, -63);
    ctx.lineTo(-132, -60);
    ctx.lineTo(-143, -45);
    ctx.lineTo(-116, -42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Black gill vent slot on rear quarter-fender
    ctx.fillStyle = '#090D16';
    ctx.beginPath();
    ctx.moveTo(-82, -57);
    ctx.lineTo(-118, -55);
    ctx.lineTo(-112, -49);
    ctx.lineTo(-76, -51);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  // 5. Signature White & Chrome Boomerang Side Fairings (-42 .. +92, y: ±34 .. ±72)
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(1, side);

    const wingGrad = ctx.createLinearGradient(88, -42, -38, -68);
    wingGrad.addColorStop(0, '#FFFFFF');
    wingGrad.addColorStop(0.55, '#F1F5F9');
    wingGrad.addColorStop(1, '#94A3B8');

    ctx.fillStyle = wingGrad;
    ctx.strokeStyle = '#070B12';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(92, -38);
    ctx.lineTo(54, -63);
    ctx.lineTo(4, -72);
    ctx.lineTo(-22, -55);
    ctx.lineTo(-44, -60);
    ctx.lineTo(-14, -39);
    ctx.lineTo(36, -44);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Sharp black shark-barb graphic cutout inside the white boomerang fairing
    ctx.fillStyle = '#0D131F';
    ctx.beginPath();
    ctx.moveTo(34, -54);
    ctx.lineTo(2, -63);
    ctx.lineTo(-10, -51);
    ctx.lineTo(6, -53);
    ctx.lineTo(2, -46);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  // 6. Front Sculpted Multi-Chevron Cowling, Lower Intakes & Predator LED Headlights (+10 .. +152)
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(1, side);

    // Outer colored bow fang panel (+62 .. +148)
    const fangGrad = ctx.createLinearGradient(148, -10, 62, -52);
    fangGrad.addColorStop(0, theme.paintHighlight);
    fangGrad.addColorStop(0.45, theme.paintBright);
    fangGrad.addColorStop(1, theme.paintDeep);

    ctx.fillStyle = fangGrad;
    ctx.strokeStyle = '#070B12';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(150, -4);
    ctx.lineTo(130, -32);
    ctx.lineTo(84, -53);
    ctx.lineTo(58, -44);
    ctx.lineTo(96, -24);
    ctx.lineTo(132, -4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Lower front intake vent / glowing amber accent on Red P1 (or dark carbon + bright trim)
    if (theme.intakeGlow && theme.intakeCore) {
      ctx.save();
      ctx.shadowColor = theme.intakeGlow;
      ctx.shadowBlur = 10;
      ctx.fillStyle = theme.intakeGlow;
      ctx.beginPath();
      ctx.moveTo(128, -22);
      ctx.lineTo(94, -41);
      ctx.lineTo(82, -35);
      ctx.lineTo(116, -17);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = theme.intakeCore;
      ctx.beginPath();
      ctx.moveTo(123, -22);
      ctx.lineTo(95, -37);
      ctx.lineTo(88, -34);
      ctx.lineTo(116, -19);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else {
      ctx.fillStyle = '#090D16';
      ctx.strokeStyle = theme.paintHighlight;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(126, -22);
      ctx.lineTo(94, -40);
      ctx.lineTo(83, -34);
      ctx.lineTo(115, -17);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Recessed Predator LED Headlight Assembly (+52 .. +108, y: -14 .. -40)
    ctx.fillStyle = '#060910';
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(108, -14);
    ctx.lineTo(76, -39);
    ctx.lineTo(50, -32);
    ctx.lineTo(74, -11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing Ice-Cyan LED Projector Blades
    ctx.save();
    ctx.shadowColor = theme.headlightGlow;
    ctx.shadowBlur = 13;
    ctx.fillStyle = theme.headlightGlow;
    ctx.beginPath();
    ctx.moveTo(103, -16);
    ctx.lineTo(75, -36);
    ctx.lineTo(56, -30);
    ctx.lineTo(77, -13);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = theme.headlightCore;
    ctx.beginPath();
    ctx.moveTo(100, -17);
    ctx.lineTo(76, -34);
    ctx.lineTo(63, -29);
    ctx.lineTo(80, -15);
    ctx.closePath();
    ctx.fill();

    // Crisp upper DRL LED brow line
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(98, -16);
    ctx.lineTo(75, -33);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  // 7. Stacked Double-V Colored Upper Hood Crest (+14 .. +140)
  // Forward V-Shield Plate (+54 .. +140)
  const frontVGrad = ctx.createLinearGradient(140, -30, 54, 30);
  frontVGrad.addColorStop(0, theme.paintHighlight);
  frontVGrad.addColorStop(0.38, theme.paintBright);
  frontVGrad.addColorStop(0.75, theme.paintMid);
  frontVGrad.addColorStop(1, theme.paintDeep);

  ctx.fillStyle = frontVGrad;
  ctx.strokeStyle = '#070B12';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(142, 0);
  ctx.lineTo(86, -30);
  ctx.lineTo(60, -24);
  ctx.lineTo(96, 0);
  ctx.lineTo(60, 24);
  ctx.lineTo(86, 30);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Dark V-intake channel separating forward & upper V-hood plates
  ctx.fillStyle = '#080C14';
  ctx.beginPath();
  ctx.moveTo(104, 0);
  ctx.lineTo(58, -26);
  ctx.lineTo(44, -22);
  ctx.lineTo(78, 0);
  ctx.lineTo(44, 22);
  ctx.lineTo(58, 26);
  ctx.closePath();
  ctx.fill();

  // Main Upper V-Hood Crown (+14 .. +94)
  const upperHoodGrad = ctx.createLinearGradient(50, -34, 50, 34);
  upperHoodGrad.addColorStop(0, theme.paintHighlight);
  upperHoodGrad.addColorStop(0.45, theme.paintBright);
  upperHoodGrad.addColorStop(0.55, theme.paintMid);
  upperHoodGrad.addColorStop(1, theme.paintDeep);

  ctx.fillStyle = upperHoodGrad;
  ctx.strokeStyle = '#070B12';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(94, 0);
  ctx.lineTo(42, -33);
  ctx.lineTo(14, -23);
  ctx.lineTo(34, 0);
  ctx.lineTo(14, 23);
  ctx.lineTo(42, 33);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Central aerodynamic hood spine ridge + specular edge highlights
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(138, 0);
  ctx.lineTo(104, 0);
  ctx.moveTo(91, 0);
  ctx.lineTo(36, 0);
  ctx.moveTo(88, -3);
  ctx.lineTo(42, -30);
  ctx.stroke();

  // 8. Digital Cockpit Console Binnacle & Steering Column Shroud (+2 .. +44, y: -22 .. +22)
  const consoleGrad = ctx.createLinearGradient(44, -20, 4, 20);
  consoleGrad.addColorStop(0, '#273244');
  consoleGrad.addColorStop(0.5, '#151C28');
  consoleGrad.addColorStop(1, '#090D14');
  ctx.fillStyle = consoleGrad;
  ctx.strokeStyle = '#05080E';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(44, 0);
  ctx.lineTo(30, -21);
  ctx.lineTo(4, -18);
  ctx.lineTo(4, 18);
  ctx.lineTo(30, 21);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Illuminated LCD Digital Dash Gauge Cluster (+20 .. +34, y: -11 .. +11)
  ctx.fillStyle = '#082F49';
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(21, -10, 12, 20, 3);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#7DD3FC';
  ctx.fillRect(24, -7, 3, 14);
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(29, -5, 2, 10);

  // 9. Ergonomic Two-Tone Step-Up Racing Saddle (-128 .. +12, y: -32 .. +32)
  // White/Silver sub-seat side accent flash under rear seat (signature detail from reference!)
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#F1F5F9';
    ctx.strokeStyle = '#070B12';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-58, side * 26);
    ctx.lineTo(-104, side * 25);
    ctx.lineTo(-96, side * 33);
    ctx.lineTo(-64, side * 33);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Outer sculpted charcoal bolster base (-124 .. +12)
  const bolsterGrad = ctx.createLinearGradient(0, -30, 0, 30);
  bolsterGrad.addColorStop(0, '#334155');
  bolsterGrad.addColorStop(0.35, '#1E2736');
  bolsterGrad.addColorStop(1, '#0D121B');
  ctx.fillStyle = bolsterGrad;
  ctx.strokeStyle = '#05080E';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(12, -15);
  ctx.quadraticCurveTo(-18, -22, -46, -29);
  ctx.lineTo(-106, -28);
  ctx.quadraticCurveTo(-124, -24, -125, 0);
  ctx.quadraticCurveTo(-124, 24, -106, 28);
  ctx.lineTo(-46, 29);
  ctx.quadraticCurveTo(-18, 22, 12, 15);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Rider front colored seat cushion (-60 .. +10, y: -21 .. +21)
  const seatGrad = ctx.createLinearGradient(-25, -22, -25, 22);
  seatGrad.addColorStop(0, theme.paintHighlight);
  seatGrad.addColorStop(0.32, theme.paintBright);
  seatGrad.addColorStop(0.8, theme.paintMid);
  seatGrad.addColorStop(1, theme.paintDeep);

  ctx.fillStyle = seatGrad;
  ctx.strokeStyle = '#090D16';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(9, -11);
  ctx.quadraticCurveTo(-22, -17, -54, -22);
  ctx.quadraticCurveTo(-64, 0, -54, 22);
  ctx.quadraticCurveTo(-22, 17, 9, 11);
  ctx.quadraticCurveTo(14, 0, 9, -11);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Subtle rider cushion stitch seam & top sheen
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(4, -5);
  ctx.quadraticCurveTo(-24, -10, -48, -13);
  ctx.stroke();

  // Raised step-up charcoal lumbar support pad (-80 .. -50)
  ctx.fillStyle = '#141B26';
  ctx.strokeStyle = '#06090F';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-50, -23);
  ctx.lineTo(-78, -24);
  ctx.quadraticCurveTo(-68, 0, -78, 24);
  ctx.lineTo(-50, 23);
  ctx.quadraticCurveTo(-60, 0, -50, -23);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Colored rear passenger pillion wrap / tail cowl (-120 .. -72)
  ctx.fillStyle = seatGrad;
  ctx.strokeStyle = '#090D16';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-74, -23);
  ctx.lineTo(-106, -23);
  ctx.quadraticCurveTo(-120, -18, -120, 0);
  ctx.quadraticCurveTo(-120, 18, -106, 23);
  ctx.lineTo(-74, 23);
  ctx.lineTo(-82, 14);
  ctx.quadraticCurveTo(-104, 13, -106, 0);
  ctx.quadraticCurveTo(-104, -13, -82, -14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Rear passenger grab strap & stern LED brake light bar (-136 .. -125)
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-131, -18);
  ctx.quadraticCurveTo(-138, 0, -131, 18);
  ctx.stroke();

  ctx.strokeStyle = '#FF2A55';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-144, -16);
  ctx.lineTo(-144, 16);
  ctx.stroke();

  return canvas;
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const hash = (seed: number): number => {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

interface TrackBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

const wx = (vp: WorldViewport, x: number): number => vp.offsetX + x * vp.scaleX;
const wy = (vp: WorldViewport, y: number): number => vp.offsetY + y * vp.scaleY;
const wAngle = (vp: WorldViewport, angle: number): number =>
  Math.atan2(Math.sin(angle) * vp.scaleY, Math.cos(angle) * vp.scaleX);

const tracePolygon = (
  ctx: CanvasRenderingContext2D,
  poly: readonly Vec2[],
  vp: WorldViewport,
  offsetX = 0,
  offsetY = 0,
): void => {
  if (poly.length === 0) return;
  for (let i = 0; i < poly.length; i += 1) {
    const px = wx(vp, poly[i].x) + offsetX;
    const py = wy(vp, poly[i].y) + offsetY;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
};

const traceIceSurfacePath = (
  ctx: CanvasRenderingContext2D,
  state: GameState,
  vp: WorldViewport,
  offsetX = 0,
  offsetY = 0,
): void => {
  ctx.beginPath();
  tracePolygon(ctx, state.outerPoly, vp, offsetX, offsetY);
  tracePolygon(ctx, state.innerPoly, vp, offsetX, offsetY);
};

/** Ice-buoy pennant markers floating in the lagoon pockets next to the hairpins. */
const FLAG_BUOYS: ReadonlyArray<{ x: number; y: number; color: string }> = [
  { x: 9.05, y: 2.32, color: '#EF4444' },
  { x: 10.95, y: 6.32, color: '#3B82F6' },
  { x: 5.05, y: 6.18, color: '#FACC15' },
  { x: 4.95, y: 2.88, color: '#22C55E' },
];

export class IceDriftRenderer {
  private cliffQuads: CliffQuad[] | null = null;
  private readonly circuitLayer = new LayerCache();
  private edgeCracks: EdgeCrack[] | null = null;
  private trackBounds: TrackBounds | null = null;
  private jetSkiSprites: Map<PlayerId, HTMLCanvasElement> | null = null;

  draw(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    options: IceDriftRenderOptions,
  ): void {
    const { width, height, time, reducedMotion } = options;
    if (width <= 0 || height <= 0) return;

    this.ensureJetSkiSprites();
    this.ensureStaticGeometry(state);
    const vp = this.computeViewport(state, options);

    this.drawOceanBackground(ctx, width, height, time, reducedMotion);
    this.drawSeaCreatures(ctx, state.creatures, vp, time, reducedMotion);
    this.drawFloatingFloes(ctx, state.floes, vp, time, reducedMotion);
    this.drawFlagBuoys(ctx, vp, time, reducedMotion);
    // Sirkuit es (tebing, permukaan, rambu, garis) tidak berubah selama balapan: satu lapisan cache.
    // Hanya bekas ban (skid) yang bergerak, digambar langsung dan dipotong ke permukaan es.
    const circuitKey = `${Object.values(vp).join(',')}|${this.cliffQuads?.length ?? 0}|${state.curbs.length}`;
    const circuitOk = this.circuitLayer.draw(ctx, options.width, options.height, circuitKey, (g) =>
      this.drawIcebergCircuit(g, state, vp, 0, true, false),
    );
    if (circuitOk) {
      if (state.skids.length > 0) {
        ctx.save();
        traceIceSurfacePath(ctx, state, vp);
        ctx.clip('evenodd');
        this.drawSkidTrails(ctx, state, vp);
        ctx.restore();
      }
    } else {
      this.drawIcebergCircuit(ctx, state, vp, time, reducedMotion);
    }
    this.drawRacers(ctx, state, vp, time, reducedMotion);
    this.drawParticles(ctx, state.particles, vp);
    this.drawOceanVignette(ctx, width, height);
  }

  private ensureJetSkiSprites(): void {
    if (this.jetSkiSprites || typeof document === 'undefined') return;
    const map = new Map<PlayerId, HTMLCanvasElement>();
    (Object.keys(JETSKI_THEMES) as PlayerId[]).forEach((id) => {
      map.set(id, buildJetSkiSprite(JETSKI_THEMES[id]));
    });
    this.jetSkiSprites = map;
  }

  private computeViewport(
    state: GameState,
    options: IceDriftRenderOptions,
  ): WorldViewport {
    const bounds = this.trackBounds ?? {
      minX: 1.24,
      maxX: state.worldWidth - 0.9,
      minY: 0.76,
      maxY: state.worldHeight - 0.44,
    };
    const trackW = Math.max(1, bounds.maxX - bounds.minX);
    const trackH = Math.max(1, bounds.maxY - bounds.minY);
    const availW = Math.max(80, options.width - options.leftInset - options.rightInset);
    const availH = Math.max(80, options.height - options.topInset - options.bottomInset);

    const rawScaleX = availW / trackW;
    const rawScaleY = availH / trackH;
    const ratio = rawScaleX / Math.max(1e-4, rawScaleY);
    const minRatio = 0.86;
    const maxRatio = 1.32;

    let scaleX = rawScaleX;
    let scaleY = rawScaleY;
    if (ratio > maxRatio) {
      scaleY = rawScaleY;
      scaleX = scaleY * maxRatio;
    } else if (ratio < minRatio) {
      scaleX = rawScaleX;
      scaleY = scaleX / minRatio;
    }

    const scale = Math.sqrt(scaleX * scaleY);
    const renderedW = trackW * scaleX;
    const renderedH = trackH * scaleY;
    const offsetX =
      options.leftInset + (availW - renderedW) * 0.5 - bounds.minX * scaleX;
    const offsetY =
      options.topInset + (availH - renderedH) * 0.5 - bounds.minY * scaleY;

    return {
      offsetX,
      offsetY,
      scaleX,
      scaleY,
      scale,
      width: options.width,
      height: options.height,
    };
  }

  private ensureStaticGeometry(state: GameState): void {
    if (this.cliffQuads && this.edgeCracks && this.trackBounds) return;

    const quads: CliffQuad[] = [];
    const cracks: EdgeCrack[] = [];

    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const pt of state.outerPoly) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
    this.trackBounds = {
      minX: minX - 0.04,
      maxX: maxX + 0.04,
      minY: minY - 0.04,
      maxY: maxY + 0.38,
    };

    const collectFromPoly = (poly: readonly Vec2[], seedBase: number): void => {
      for (let i = 0; i < poly.length; i += 1) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy);
        if (len < 1e-4) continue;

        const tx = dx / len;
        const ty = dy / len;
        // Pick the perpendicular normal pointing OUT into the water.
        let nx = -ty;
        let ny = tx;
        const midX = (a.x + b.x) * 0.5;
        const midY = (a.y + b.y) * 0.5;
        if (isOnIce(midX + nx * 0.08, midY + ny * 0.08)) {
          nx = -nx;
          ny = -ny;
        }

        quads.push({
          ax: a.x,
          ay: a.y,
          bx: b.x,
          by: b.y,
          nx,
          ny,
          sortY: Math.min(a.y, b.y) * 0.35 + (a.y + b.y) * 0.325,
        });

        // Periodic chiseled ice fracture notches along the ribbon edges.
        if (i % 10 === 3) {
          const seed = seedBase + i * 13;
          cracks.push({
            x: midX,
            y: midY,
            nx: -nx,
            ny: -ny,
            tx,
            ty,
            length: 0.12 + hash(seed + 2) * 0.11,
            width: 0.036 + hash(seed + 4) * 0.028,
          });
        }
      }
    };

    collectFromPoly(state.outerPoly, 10);
    collectFromPoly(state.innerPoly, 500);

    // Painter's order: draw northernmost walls first so closer southern walls overlap cleanly.
    quads.sort((p, q) => p.sortY - q.sortY);
    this.cliffQuads = quads;
    this.edgeCracks = cracks;
  }

  private drawOceanBackground(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    time: number,
    reducedMotion: boolean,
  ): void {
    const ocean = ctx.createRadialGradient(
      width * 0.5,
      height * 0.48,
      Math.min(width, height) * 0.08,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.78,
    );
    ocean.addColorStop(0, '#1488FF');
    ocean.addColorStop(0.52, '#0560EA');
    ocean.addColorStop(1, '#0238A8');
    ctx.fillStyle = ocean;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.11)';
    ctx.lineWidth = Math.max(1.5, Math.min(width, height) * 0.004);
    ctx.lineCap = 'round';
    const rows = 7;
    const phase = reducedMotion ? 0 : time * 0.9;
    for (let r = 0; r < rows; r += 1) {
      const baseY = ((r + 0.5) / rows) * height;
      ctx.beginPath();
      for (let x = -20; x <= width + 20; x += 36) {
        const wave =
          Math.sin(x * 0.014 + phase + r * 1.3) * 7 +
          Math.cos(x * 0.007 - phase * 0.7 + r) * 4;
        if (x <= -20) ctx.moveTo(x, baseY + wave);
        else ctx.lineTo(x, baseY + wave);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawSeaCreatures(
    ctx: CanvasRenderingContext2D,
    creatures: readonly SeaCreature[],
    vp: WorldViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    for (const c of creatures) {
      const px = wx(vp, c.x);
      const py = wy(vp, c.y);
      const len = vp.scale * 1.4 * c.scale;
      const sway = reducedMotion ? 0 : Math.sin(time * 3.1 + c.phase) * 0.22;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(wAngle(vp, c.angle));
      ctx.fillStyle = 'rgba(2, 22, 68, 0.34)';

      ctx.beginPath();
      ctx.moveTo(len * 0.58, 0);
      ctx.quadraticCurveTo(len * 0.22, -len * 0.22, -len * 0.22, -len * 0.1);
      ctx.lineTo(-len * 0.56, -len * (0.24 + sway * 0.4));
      ctx.lineTo(-len * 0.44, sway * len * 0.16);
      ctx.lineTo(-len * 0.56, len * (0.24 - sway * 0.4));
      ctx.lineTo(-len * 0.22, len * 0.1);
      ctx.quadraticCurveTo(len * 0.22, len * 0.22, len * 0.58, 0);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(len * 0.12, -len * 0.14);
      ctx.lineTo(-len * 0.08, -len * 0.42);
      ctx.lineTo(-len * 0.14, -len * 0.12);
      ctx.moveTo(len * 0.12, len * 0.14);
      ctx.lineTo(-len * 0.08, len * 0.42);
      ctx.lineTo(-len * 0.14, len * 0.12);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }
  }

  private drawFloatingFloes(
    ctx: CanvasRenderingContext2D,
    floes: readonly IceFloe[],
    vp: WorldViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    const depth = vp.scale * 0.1;
    for (const floe of floes) {
      const bob = reducedMotion ? 0 : Math.sin(time * 1.7 + floe.bobPhase) * vp.scale * 0.032;
      const cx = wx(vp, floe.x);
      const cy = wy(vp, floe.y) + bob;
      const radius = floe.scale * vp.scale;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(floe.rotation);

      ctx.fillStyle = 'rgba(3, 42, 122, 0.42)';
      ctx.beginPath();
      floe.points.forEach((pt, idx) => {
        const vx = pt.x * radius;
        const vy = pt.y * radius + depth;
        if (idx === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      });
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(103, 214, 255, 0.52)';
      ctx.strokeStyle = 'rgba(186, 238, 255, 0.62)';
      ctx.lineWidth = Math.max(1, vp.scale * 0.022);
      ctx.beginPath();
      floe.points.forEach((pt, idx) => {
        const vx = pt.x * radius;
        const vy = pt.y * radius;
        if (idx === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      });
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }
  }

  private drawFlagBuoys(
    ctx: CanvasRenderingContext2D,
    vp: WorldViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    const poleH = vp.scale * 0.44;
    const flagW = vp.scale * 0.3;
    const flagH = vp.scale * 0.19;

    for (let i = 0; i < FLAG_BUOYS.length; i += 1) {
      const buoy = FLAG_BUOYS[i];
      const bob = reducedMotion ? 0 : Math.sin(time * 2.1 + i * 1.4) * vp.scale * 0.03;
      const px = wx(vp, buoy.x);
      const py = wy(vp, buoy.y) + bob;
      const flutter = reducedMotion ? 0 : Math.sin(time * 5.2 + i * 1.5) * vp.scale * 0.04;

      ctx.save();
      // Small floating mini ice raft under buoy
      ctx.fillStyle = 'rgba(3, 42, 122, 0.4)';
      ctx.beginPath();
      ctx.ellipse(px, py + vp.scale * 0.06, vp.scale * 0.24, vp.scale * 0.13, 0, 0, TAU);
      ctx.fill();

      ctx.fillStyle = '#BAE6FD';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(1, vp.scale * 0.025);
      ctx.beginPath();
      ctx.ellipse(px, py, vp.scale * 0.22, vp.scale * 0.12, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();

      // Pole
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = Math.max(1.4, vp.scale * 0.038);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px, py - poleH);
      ctx.stroke();

      // Fluttering pennant flag
      ctx.fillStyle = buoy.color;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(1, vp.scale * 0.022);
      ctx.beginPath();
      ctx.moveTo(px, py - poleH);
      ctx.quadraticCurveTo(
        px + flagW * 0.55,
        py - poleH + flagH * 0.3 + flutter,
        px + flagW,
        py - poleH + flagH * 0.5 - flutter * 0.6,
      );
      ctx.lineTo(px, py - poleH + flagH);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }
  }

  private drawIcebergCircuit(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    vp: WorldViewport,
    time: number,
    reducedMotion: boolean,
    withSkids = true,
  ): void {
    // Proportional cliff depth so water channels between narrow hairpin switchbacks stay crisp & visible.
    const cliffDepth = vp.scaleY * 0.34;
    const shelfDepth = vp.scaleY * 0.52;

    // 1. Deep submerged shelf & drop shadow beneath the ice ribbon.
    ctx.save();
    traceIceSurfacePath(ctx, state, vp, vp.scaleX * 0.04, shelfDepth);
    ctx.fillStyle = 'rgba(2, 26, 84, 0.46)';
    ctx.fill('evenodd');

    traceIceSurfacePath(ctx, state, vp, 0, cliffDepth * 1.15);
    ctx.fillStyle = 'rgba(14, 116, 194, 0.52)';
    ctx.fill('evenodd');
    ctx.restore();

    // 2. Animated water foam rim along the cliff waterline.
    const foamPulse = reducedMotion ? 0.28 : 0.23 + Math.sin(time * 2.6) * 0.07;
    ctx.save();
    traceIceSurfacePath(ctx, state, vp, 0, cliffDepth);
    ctx.strokeStyle = `rgba(186, 238, 255, ${foamPulse})`;
    ctx.lineWidth = Math.max(1.8, vp.scale * 0.1);
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();

    // 3. 3D Extruded Vertical Ice Cliff Walls (sorted back-to-front).
    if (this.cliffQuads) {
      ctx.save();
      ctx.lineJoin = 'round';
      for (const q of this.cliffQuads) {
        const ax = wx(vp, q.ax);
        const ay = wy(vp, q.ay);
        const bx = wx(vp, q.bx);
        const by = wy(vp, q.by);

        const light = clamp(q.nx * -0.52 + q.ny * 0.35, -1, 1);
        const topColor =
          light > 0.25 ? '#38BDF8' : light > -0.15 ? '#0EA5E9' : '#0284C7';
        const bottomColor =
          light > 0.25 ? '#0369A1' : light > -0.15 ? '#075985' : '#082F49';

        const topY = Math.min(ay, by);
        const botY = Math.max(ay, by) + cliffDepth;
        const wallGrad = ctx.createLinearGradient(0, topY, 0, botY);
        wallGrad.addColorStop(0, topColor);
        wallGrad.addColorStop(1, bottomColor);

        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.lineTo(bx, by + cliffDepth);
        ctx.lineTo(ax, ay + cliffDepth);
        ctx.closePath();
        ctx.fillStyle = wallGrad;
        ctx.fill();
      }
      ctx.restore();
    }

    // 4. Top Playable Ice Surface (evenodd polygon of the Grand Prix ribbon).
    const iceLeft = wx(vp, 1.2);
    const iceTop = wy(vp, 0.8);
    const iceRight = wx(vp, 16.7);
    const iceBottom = wy(vp, 10.1);
    const surfaceGrad = ctx.createLinearGradient(iceLeft, iceTop, iceRight, iceBottom);
    surfaceGrad.addColorStop(0, '#FFFFFF');
    surfaceGrad.addColorStop(0.45, '#EFF8FF');
    surfaceGrad.addColorStop(0.82, '#D8F0FF');
    surfaceGrad.addColorStop(1, '#C3E6FD');

    ctx.save();
    traceIceSurfacePath(ctx, state, vp);
    ctx.fillStyle = surfaceGrad;
    ctx.fill('evenodd');

    // Clip surface details strictly inside the ice road ribbon!
    ctx.clip('evenodd');

    this.drawGlacialSurfaceSheen(ctx, iceLeft, iceTop, iceRight - iceLeft, iceBottom - iceTop);
    this.drawRacingCurbs(ctx, state.curbs, vp);
    this.drawCenterLaneDashes(ctx, state.centerline, vp);
    this.drawTrackArrows(ctx, state.arrows, vp);
    this.drawSectorAndFinishLines(ctx, state.sectorLines, vp);
    this.drawStartingBoxes(ctx, state, vp);
    if (withSkids) this.drawSkidTrails(ctx, state, vp);
    this.drawChiseledEdgeCracks(ctx, vp);

    ctx.restore();

    // 5. Crisp snow-white bevel rim around both edges of the ice road.
    ctx.save();
    traceIceSurfacePath(ctx, state, vp);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.lineWidth = Math.max(1.4, vp.scale * 0.045);
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  private drawGlacialSurfaceSheen(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
  ): void {
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
    const bands = [0.18, 0.48, 0.78];
    for (const ratio of bands) {
      const bx = x + w * ratio;
      ctx.beginPath();
      ctx.moveTo(bx, y);
      ctx.lineTo(bx + w * 0.075, y);
      ctx.lineTo(bx - w * 0.13, y + h);
      ctx.lineTo(bx - w * 0.205, y + h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  /** Frosted red-and-white striped racing kerbs along hairpin apexes, matching the Grand Prix reference layout. */
  private drawRacingCurbs(
    ctx: CanvasRenderingContext2D,
    curbs: readonly CurbQuad[],
    vp: WorldViewport,
  ): void {
    if (curbs.length === 0) return;
    ctx.save();
    for (const q of curbs) {
      ctx.beginPath();
      ctx.moveTo(wx(vp, q.ax), wy(vp, q.ay));
      ctx.lineTo(wx(vp, q.bx), wy(vp, q.by));
      ctx.lineTo(wx(vp, q.cx), wy(vp, q.cy));
      ctx.lineTo(wx(vp, q.dx), wy(vp, q.dy));
      ctx.closePath();
      ctx.fillStyle = q.isAccent
        ? 'rgba(239, 68, 68, 0.82)'
        : 'rgba(255, 255, 255, 0.94)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(14, 116, 178, 0.28)';
      ctx.lineWidth = Math.max(0.7, vp.scale * 0.015);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Dashed icy centerline down the middle of the circuit ribbon. */
  private drawCenterLaneDashes(
    ctx: CanvasRenderingContext2D,
    centerline: readonly Vec2[],
    vp: WorldViewport,
  ): void {
    if (centerline.length === 0) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(30, 88, 152, 0.3)';
    ctx.lineWidth = Math.max(1.3, vp.scale * 0.048);
    ctx.lineCap = 'round';
    ctx.setLineDash([vp.scale * 0.28, vp.scale * 0.24]);
    ctx.beginPath();
    for (let i = 0; i < centerline.length; i += 1) {
      const px = wx(vp, centerline[i].x);
      const py = wy(vp, centerline[i].y);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  private drawTrackArrows(
    ctx: CanvasRenderingContext2D,
    arrows: readonly TrackArrow[],
    vp: WorldViewport,
  ): void {
    ctx.save();
    ctx.fillStyle = 'rgba(24, 68, 122, 0.36)';
    for (const arrow of arrows) {
      const px = wx(vp, arrow.x);
      const py = wy(vp, arrow.y);
      const size = vp.scale * 0.25;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(wAngle(vp, arrow.angle));
      ctx.beginPath();
      ctx.moveTo(size * 0.85, 0);
      ctx.lineTo(size * 0.05, -size * 0.62);
      ctx.lineTo(size * 0.05, -size * 0.26);
      ctx.lineTo(-size * 0.78, -size * 0.26);
      ctx.lineTo(-size * 0.78, size * 0.26);
      ctx.lineTo(size * 0.05, size * 0.26);
      ctx.lineTo(size * 0.05, size * 0.62);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawSectorAndFinishLines(
    ctx: CanvasRenderingContext2D,
    lines: readonly SectorLine[],
    vp: WorldViewport,
  ): void {
    for (const line of lines) {
      const ax = wx(vp, line.ax);
      const ay = wy(vp, line.ay);
      const bx = wx(vp, line.bx);
      const by = wy(vp, line.by);

      if (!line.isFinish) {
        ctx.save();
        ctx.strokeStyle = 'rgba(42, 92, 144, 0.32)';
        ctx.lineWidth = Math.max(1.6, vp.scale * 0.08);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      const dx = bx - ax;
      const dy = by - ay;
      const length = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);
      const cell = Math.max(3.5, vp.scale * 0.155);
      const rows = Math.max(4, Math.ceil(length / cell));

      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(angle);

      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.fillRect(-vp.scale * 0.03, -cell * 1.6, rows * cell + vp.scale * 0.06, cell * 3.2);

      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < 3; c += 1) {
          const isDark = (r + c) % 2 === 0;
          ctx.fillStyle = isDark ? 'rgba(15, 32, 62, 0.88)' : 'rgba(255, 255, 255, 0.96)';
          ctx.fillRect(r * cell, (c - 1.5) * cell, cell + 0.4, cell + 0.4);
        }
      }
      ctx.restore();
    }
  }

  private drawStartingBoxes(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    vp: WorldViewport,
  ): void {
    const finishLine = state.sectorLines[0];
    const midY = finishLine ? (finishLine.ay + finishLine.by) * 0.5 : 9.36;
    const laneOffset = 0.28;
    const slots: ReadonlyArray<readonly [number, number]> = [
      [FINISH_LINE_X - 0.72, midY - laneOffset],
      [FINISH_LINE_X - 0.72, midY + laneOffset],
      [FINISH_LINE_X - 1.78, midY - laneOffset],
      [FINISH_LINE_X - 1.78, midY + laneOffset],
    ];
    const boxW = vp.scaleX * 0.68;
    const boxH = vp.scaleY * 0.42;

    ctx.save();
    ctx.strokeStyle = 'rgba(24, 68, 122, 0.3)';
    ctx.lineWidth = Math.max(1.1, vp.scale * 0.03);
    for (const [sx, sy] of slots) {
      const px = wx(vp, sx);
      const py = wy(vp, sy);
      ctx.beginPath();
      ctx.moveTo(px - boxW * 0.18, py - boxH * 0.5);
      ctx.lineTo(px + boxW * 0.5, py - boxH * 0.5);
      ctx.lineTo(px + boxW * 0.5, py + boxH * 0.5);
      ctx.lineTo(px - boxW * 0.18, py + boxH * 0.5);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawSkidTrails(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    vp: WorldViewport,
  ): void {
    if (state.skids.length === 0) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.1, vp.scale * 0.046);
    ctx.strokeStyle = '#2B86C8';
    // Bekas ban dikelompokkan per tingkat transparansi: satu stroke per kelompok, bukan satu per segmen.
    const LEVELS = 8;
    const buckets: number[][] = Array.from({ length: LEVELS }, () => []);
    for (let i = 0; i < state.skids.length; i += 1) {
      const skid = state.skids[i];
      const level = Math.min(LEVELS - 1, Math.floor(clamp(skid.life / skid.maxLife, 0, 1) * LEVELS));
      buckets[level].push(i);
    }
    for (let level = 0; level < LEVELS; level += 1) {
      const list = buckets[level];
      if (list.length === 0) continue;
      ctx.globalAlpha = ((level + 0.5) / LEVELS) * 0.36;
      ctx.beginPath();
      for (const index of list) {
        const skid = state.skids[index];
        ctx.moveTo(wx(vp, skid.x1), wy(vp, skid.y1));
        ctx.lineTo(wx(vp, skid.x2), wy(vp, skid.y2));
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawChiseledEdgeCracks(
    ctx: CanvasRenderingContext2D,
    vp: WorldViewport,
  ): void {
    if (!this.edgeCracks) return;
    ctx.save();
    ctx.fillStyle = 'rgba(14, 108, 168, 0.5)';
    for (const crack of this.edgeCracks) {
      const bx1 = wx(vp, crack.x - crack.tx * crack.width);
      const by1 = wy(vp, crack.y - crack.ty * crack.width);
      const bx2 = wx(vp, crack.x + crack.tx * crack.width);
      const by2 = wy(vp, crack.y + crack.ty * crack.width);
      const tipX = wx(vp, crack.x + crack.nx * crack.length);
      const tipY = wy(vp, crack.y + crack.ny * crack.length);

      ctx.beginPath();
      ctx.moveTo(bx1, by1);
      ctx.lineTo(tipX, tipY);
      ctx.lineTo(bx2, by2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private drawRacers(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    vp: WorldViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    const sorted = [...state.players].sort((a, b) => {
      const aSinking = a.respawnTimer > 0 ? 0 : 1;
      const bSinking = b.respawnTimer > 0 ? 0 : 1;
      if (aSinking !== bSinking) return aSinking - bSinking;
      return a.y - b.y;
    });

    for (const player of sorted) {
      if (player.respawnTimer > 0) {
        this.drawRespawningRacer(ctx, player, vp, time);
      } else {
        this.drawActiveRacer(ctx, player, vp, time, reducedMotion);
      }
    }
  }

  private drawRespawningRacer(
    ctx: CanvasRenderingContext2D,
    player: Player,
    vp: WorldViewport,
    time: number,
  ): void {
    const elapsedPenalty = RESPAWN_DURATION - player.respawnTimer;
    const progress = clamp(elapsedPenalty / RESPAWN_DURATION, 0, 1);

    if (progress < 0.68 && player.splashPos) {
      const t = progress / 0.68;
      const sx = wx(vp, player.splashPos.x);
      const sy = wy(vp, player.splashPos.y);
      const r = player.radius * vp.scale;
      const facingAngle = wAngle(vp, player.facing);

      ctx.save();
      ctx.translate(sx, sy);

      ctx.strokeStyle = `rgba(224, 242, 254, ${(1 - t) * 0.85})`;
      ctx.lineWidth = Math.max(1.5, vp.scale * 0.048 * (1 - t * 0.5));
      ctx.beginPath();
      ctx.arc(0, 0, r * (0.7 + t * 1.9), 0, TAU);
      ctx.stroke();

      const scale = Math.max(0.15, 1 - t * 0.82);
      ctx.globalAlpha = 1 - t * 0.75;
      ctx.rotate(facingAngle + t * 3.8);
      ctx.scale(scale, scale);
      this.drawJetSkiCraft(ctx, player, r, Math.sin(time * 16) * 0.28, 0, time, true);
      ctx.restore();
      return;
    }

    const t = (progress - 0.68) / 0.32;
    const rx = wx(vp, player.respawnPos.x);
    const ry = wy(vp, player.respawnPos.y);
    const r = player.radius * vp.scale;
    const dropOffset = (1 - t) * vp.scale * 0.7;
    const respawnAngle = wAngle(vp, player.respawnFacing);

    ctx.save();
    ctx.strokeStyle = player.color;
    ctx.globalAlpha = 0.5 + t * 0.4;
    ctx.lineWidth = Math.max(1.4, vp.scale * 0.04);
    ctx.beginPath();
    ctx.arc(rx, ry, r * (1.75 - t * 0.45), 0, TAU);
    ctx.stroke();

    ctx.save();
    ctx.translate(rx, ry + r * 0.16);
    ctx.rotate(respawnAngle);
    ctx.fillStyle = 'rgba(12, 46, 92, 0.26)';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * (1.1 + t * 0.9), r * (0.55 + t * 0.45), 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.translate(rx, ry - dropOffset);
    ctx.rotate(respawnAngle);
    const popScale = 0.78 + t * 0.22;
    ctx.scale(popScale, popScale);
    this.drawJetSkiCraft(ctx, player, r, 0, 0, time, true);
    ctx.restore();
  }

  private drawActiveRacer(
    ctx: CanvasRenderingContext2D,
    player: Player,
    vp: WorldViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    const px = wx(vp, player.x);
    const py = wy(vp, player.y);
    const r = player.radius * vp.scale;
    const facingAngle = wAngle(vp, player.facing);
    const speed = Math.hypot(player.vx, player.vy);
    const speedRatio = clamp(speed / MAX_SPEED, 0, 1);

    ctx.save();

    if (player.lapFlash > 0) {
      const pulse = 1 - player.lapFlash / 0.9;
      ctx.save();
      ctx.strokeStyle = player.color;
      ctx.globalAlpha = clamp(player.lapFlash, 0, 1) * 0.85;
      ctx.lineWidth = Math.max(2, vp.scale * 0.068);
      ctx.beginPath();
      ctx.arc(px, py, r * (1.5 + pulse * 1.25), 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    // Oriented hull drop shadow over the glacial surface
    ctx.save();
    ctx.translate(px + r * 0.08, py + r * 0.26);
    ctx.rotate(facingAngle);
    ctx.fillStyle = 'rgba(9, 36, 78, 0.3)';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 2.02, r * 1.06, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    if (player.invulnTimer > 0 && !reducedMotion) {
      if (Math.floor(time * 16) % 2 === 0) {
        ctx.globalAlpha = 0.68;
      }
    }

    ctx.translate(px, py);
    ctx.rotate(facingAngle);

    // Subtle hull roll compression when banking hard into hairpin turns
    const leanScaleY = 1 - Math.abs(player.lean) * 0.1;
    ctx.scale(1, leanScaleY);

    const steerAngle = clamp(-player.lean * 0.65, -0.32, 0.32);
    this.drawJetSkiCraft(
      ctx,
      player,
      r,
      steerAngle,
      speedRatio,
      time,
      reducedMotion,
    );

    ctx.restore();
  }

  /**
   * Renders the full Sport Jet Ski character:
   * 1. Dynamic frosted water-jet rooster-tail thrust plume & drift sponson spray,
   * 2. Pre-rendered 380x240 ultra-detailed metallic Sport Jet Ski hull sprite,
   * 3. Live pivoting alloy handlebars with colored rubber grips & silver throttle levers.
   */
  private drawJetSkiCraft(
    ctx: CanvasRenderingContext2D,
    player: Player,
    r: number,
    steerAngle: number,
    speedRatio: number,
    time: number,
    reducedMotion: boolean,
  ): void {
    const theme = JETSKI_THEMES[player.id] ?? JETSKI_THEMES['player-1'];
    const sprite = this.jetSkiSprites?.get(player.id);

    // Generous scale (length ~4.25r = 1.02 world units) so every fine detail is crisp & clear
    const spriteLen = r * 4.25;
    const spriteWid = spriteLen * (JETSKI_SPRITE_H / JETSKI_SPRITE_W);

    // 1. Live Frosted Jet-Pump Rooster-Tail Wake & Colored Spray Streak
    if (speedRatio > 0.08) {
      const flutter = reducedMotion ? 1 : 0.86 + Math.sin(time * 26 + player.skatePhase) * 0.14;
      const plumeLen = spriteLen * (0.28 + speedRatio * 0.56) * flutter;
      const plumeHalfW = spriteWid * (0.11 + speedRatio * 0.13 + player.driftIntensity * 0.08);
      const sternX = -spriteLen * 0.43;
      const jetSway = steerAngle * plumeLen * 0.38;

      ctx.save();
      // Player-colored translucent wake core (mirrors the colored water wakes in the reference!)
      const colorGrad = ctx.createLinearGradient(sternX, 0, sternX - plumeLen, jetSway);
      colorGrad.addColorStop(0, theme.wakeTint);
      colorGrad.addColorStop(0.6, theme.wakeTint);
      colorGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = colorGrad;
      ctx.beginPath();
      ctx.moveTo(sternX, -spriteWid * 0.055);
      ctx.quadraticCurveTo(
        sternX - plumeLen * 0.52,
        -plumeHalfW + jetSway * 0.45,
        sternX - plumeLen,
        jetSway,
      );
      ctx.quadraticCurveTo(
        sternX - plumeLen * 0.52,
        plumeHalfW + jetSway * 0.45,
        sternX,
        spriteWid * 0.055,
      );
      ctx.closePath();
      ctx.fill();

      // Frothy snow-white outer rooster-tail spray V-ribbons
      const foamGrad = ctx.createLinearGradient(sternX, 0, sternX - plumeLen * 0.92, jetSway);
      foamGrad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
      foamGrad.addColorStop(0.55, 'rgba(224, 242, 254, 0.72)');
      foamGrad.addColorStop(1, 'rgba(224, 242, 254, 0)');
      ctx.strokeStyle = foamGrad;
      ctx.lineWidth = Math.max(1.3, r * 0.14);
      ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(sternX, side * spriteWid * 0.04);
        ctx.quadraticCurveTo(
          sternX - plumeLen * 0.48,
          side * plumeHalfW * 1.05 + jetSway * 0.4,
          sternX - plumeLen * 0.88,
          side * plumeHalfW * 0.78 + jetSway * 0.85,
        );
        ctx.stroke();
      }

      // Side sponson chine frost spray when carving / drifting
      if (player.driftIntensity > 0.22) {
        ctx.globalAlpha = clamp(player.driftIntensity, 0, 1) * 0.75;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = Math.max(1.1, r * 0.1);
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(spriteLen * 0.06, side * spriteWid * 0.34);
          ctx.quadraticCurveTo(
            -spriteLen * 0.16,
            side * spriteWid * (0.46 + player.driftIntensity * 0.12),
            -spriteLen * 0.38,
            side * spriteWid * (0.52 + player.driftIntensity * 0.16),
          );
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // 2. High-DPI Pre-Rendered Sport Jet Ski Hull Sprite
    if (sprite) {
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(
        sprite,
        -spriteLen * 0.5,
        -spriteWid * 0.5,
        spriteLen,
        spriteWid,
      );
      ctx.restore();
    }

    // 3. Live Pivoting Steering Handlebars, Colored Rubber Grips & Throttle Levers
    const stemX = spriteLen * (18 / JETSKI_SPRITE_W);
    const barScale = spriteLen / JETSKI_SPRITE_W;

    ctx.save();
    ctx.translate(stemX, 0);
    ctx.rotate(steerAngle);
    ctx.scale(barScale, barScale);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Handlebar drop shadow onto console/seat
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(-12, -52);
    ctx.lineTo(2, -16);
    ctx.lineTo(2, 16);
    ctx.lineTo(-12, 52);
    ctx.stroke();

    // Silver brake / throttle finger levers ahead of both grips
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2.4;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(-1, side * 31);
      ctx.lineTo(-9, side * 49);
      ctx.stroke();
    }

    // Swept-back matte-black forged alloy handlebar tube
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(-13, -53);
    ctx.lineTo(3, -15);
    ctx.lineTo(3, 15);
    ctx.lineTo(-13, 53);
    ctx.stroke();

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-12, -51);
    ctx.lineTo(3, -15);
    ctx.lineTo(3, 15);
    ctx.lineTo(-12, 51);
    ctx.stroke();

    // Colored outer rubber handgrips + anodized inner collars & bar-end caps
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(1, side);

      // Inner metallic collar accent
      ctx.strokeStyle = theme.gripAccent;
      ctx.lineWidth = 8.4;
      ctx.beginPath();
      ctx.moveTo(-4, -31);
      ctx.lineTo(-6, -36);
      ctx.stroke();

      // Bright player-colored ergonomic rubber grip
      ctx.strokeStyle = '#05080E';
      ctx.lineWidth = 10.6;
      ctx.beginPath();
      ctx.moveTo(-6, -36);
      ctx.lineTo(-13, -53);
      ctx.stroke();

      ctx.strokeStyle = theme.gripColor;
      ctx.lineWidth = 7.2;
      ctx.beginPath();
      ctx.moveTo(-6, -36);
      ctx.lineTo(-13, -53);
      ctx.stroke();

      // Black bar-end cap
      ctx.fillStyle = '#090D14';
      ctx.beginPath();
      ctx.arc(-13.8, -54.8, 3.8, 0, TAU);
      ctx.fill();

      ctx.restore();
    }

    // Central forged handlebar clamp pad & chrome bolts
    ctx.fillStyle = '#111827';
    ctx.strokeStyle = '#05080E';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-5, -14, 12, 28, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#94A3B8';
    ctx.beginPath();
    ctx.arc(1, -8, 1.8, 0, TAU);
    ctx.arc(1, 8, 1.8, 0, TAU);
    ctx.fill();

    ctx.restore();
  }

  private drawParticles(
    ctx: CanvasRenderingContext2D,
    particles: readonly Particle[],
    vp: WorldViewport,
  ): void {
    if (particles.length === 0) return;
    ctx.save();
    for (const p of particles) {
      const px = wx(vp, p.x);
      const py = wy(vp, p.y);
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      const progress = 1 - alpha;
      const size = Math.max(1.1, p.size * vp.scale);

      if (p.kind === 'ring') {
        ctx.globalAlpha = alpha * 0.85;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.4, vp.scale * 0.048 * alpha);
        ctx.beginPath();
        ctx.arc(px, py, size + progress * vp.scale * 0.8, 0, TAU);
        ctx.stroke();
        continue;
      }

      if (p.kind === 'confetti') {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(p.rotation);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.fillRect(-size * 0.75, -size * 0.42, size * 1.5, size * 0.84);
        ctx.restore();
        continue;
      }

      if (p.kind === 'spark') {
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.1, size * 0.55);
        ctx.lineCap = 'round';
        const sx = p.vx * vp.scaleX;
        const sy = p.vy * vp.scaleY;
        const mag = Math.hypot(sx, sy) || 1;
        const tail = size * 2.4;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px - (sx / mag) * tail, py - (sy / mag) * tail);
        ctx.stroke();
        continue;
      }

      ctx.globalAlpha = alpha * (p.kind === 'snow' ? 0.82 : 0.92);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(px, py, size * (1 - progress * 0.35), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawOceanVignette(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
  ): void {
    const vignette = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.34,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.76,
    );
    vignette.addColorStop(0, 'rgba(2, 18, 56, 0)');
    vignette.addColorStop(1, 'rgba(1, 14, 46, 0.38)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);
  }
}




