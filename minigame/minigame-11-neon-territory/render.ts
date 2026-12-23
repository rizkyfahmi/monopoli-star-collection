import { themeByChosenColor } from '../../src/utils/playerSetup';
import { LayerCache } from '../layerCache';
import type {
  ArenaViewport,
  GameState,
  Particle,
  Player,
  PowerUpItem,
} from './types';

export interface NeonTerritoryRenderOptions {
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

const TAU = Math.PI * 2;
const CAR_SPRITE_W = 320;
const CAR_SPRITE_H = 200;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

interface TerritorySurfaceTheme {
  fillBright: string;
  fillMid: string;
  fillShade: string;
  gridColor: string;
}

const TERRITORY_SURFACE_THEMES: Record<number, TerritorySurfaceTheme> = {
  // P1 — Vibrant Neon Crimson (borderless) + Luminous Coral Grid
  1: {
    fillBright: '#F2293A',
    fillMid: '#DC1E30',
    fillShade: '#AD1628',
    gridColor: '#FF7082',
  },
  // P2 — Electric Neon Azure (borderless) + Luminous Sky-Cyan Grid
  2: {
    fillBright: '#1BA6FF',
    fillMid: '#1187E0',
    fillShade: '#0C65B5',
    gridColor: '#6EE2FF',
  },
  // P3 — Solar Neon Gold (borderless) + Luminous Lemon-Gold Grid
  3: {
    fillBright: '#FFCF26',
    fillMid: '#E5AF19',
    fillShade: '#B58514',
    gridColor: '#FFEE82',
  },
  // P4 — Vivid Neon Emerald-Lime (borderless) + Luminous Lime Grid
  4: {
    fillBright: '#36E338',
    fillMid: '#2AC82E',
    fillShade: '#219E2A',
    gridColor: '#6FFF6B',
  },
};
themeByChosenColor(TERRITORY_SURFACE_THEMES, [1, 2, 3, 4], ['red', 'blue', 'yellow', 'green']);

interface ContourVertex {
  x: number;
  y: number;
  ox: number;
  oy: number;
  pinned: boolean;
}

interface HypercarTheme {
  paintHighlight: string;
  paintBright: string;
  paintMid: string;
  paintDeep: string;
  paintDark: string;
  neonGlow: string;
  neonCore: string;
  gemColor: string;
  hornTip: string;
}

/**
 * Realistic metallic paint + contrasting secondary neon LED packages
 * modeled after the 4 cyber-hypercars (Red/Amber, Blue/Crimson, Yellow/Cyan, Green/Violet).
 */
const HYPERCAR_THEMES: Record<number, HypercarTheme> = {
  // P1 — Candy Crimson Metallic + Fiery Amber-Orange Neon Fangs
  1: {
    paintHighlight: '#FF9AA2',
    paintBright: '#FF2E3B',
    paintMid: '#D90E1E',
    paintDeep: '#7A0612',
    paintDark: '#300207',
    neonGlow: '#FF8800',
    neonCore: '#FFE29A',
    gemColor: '#FF2A55',
    hornTip: '#FFD5DF',
  },
  // P2 — Cobalt Electric Blue Metallic + Crimson-Red Neon Fangs & Horn Tips
  2: {
    paintHighlight: '#93D5FF',
    paintBright: '#2484FF',
    paintMid: '#0D56D9',
    paintDeep: '#072878',
    paintDark: '#030F36',
    neonGlow: '#FF2A4B',
    neonCore: '#FF9EAB',
    gemColor: '#FF2A6D',
    hornTip: '#FF3355',
  },
  // P3 — Solar Gold Metallic + Electric Cyan Neon Fangs
  3: {
    paintHighlight: '#FFF8B8',
    paintBright: '#FFD000',
    paintMid: '#E09F00',
    paintDeep: '#7D4E00',
    paintDark: '#331D00',
    neonGlow: '#00E5FF',
    neonCore: '#CFFAFE',
    gemColor: '#FF9900',
    hornTip: '#FFE875',
  },
  // P4 — Venom Emerald Metallic + Ultraviolet Purple Neon Fangs
  4: {
    paintHighlight: '#C4FF8C',
    paintBright: '#3CE61E',
    paintMid: '#18A811',
    paintDeep: '#095208',
    paintDark: '#032103',
    neonGlow: '#C026D3',
    neonCore: '#F5D0FE',
    gemColor: '#D946EF',
    hornTip: '#A855F7',
  },
};
themeByChosenColor(HYPERCAR_THEMES, [1, 2, 3, 4], ['red', 'blue', 'yellow', 'green']);

interface SidelinePropCar {
  side: 'left' | 'right';
  yRatio: number;
  xOffset: number;
  angle: number;
  themeId: number;
  flagColor: string;
}

const SIDELINE_CARS: readonly SidelinePropCar[] = [
  { side: 'left', yRatio: 0.16, xOffset: 0.56, angle: -0.32, themeId: 2, flagColor: '#38BDF8' },
  { side: 'left', yRatio: 0.43, xOffset: 0.36, angle: 0.68, themeId: 1, flagColor: '#FF4D6D' },
  { side: 'left', yRatio: 0.64, xOffset: 0.44, angle: 2.35, themeId: 4, flagColor: '#4ADE80' },
  { side: 'left', yRatio: 0.85, xOffset: 0.56, angle: -2.55, themeId: 3, flagColor: '#FACC15' },
  { side: 'right', yRatio: 0.15, xOffset: 0.58, angle: -2.42, themeId: 4, flagColor: '#4ADE80' },
  { side: 'right', yRatio: 0.34, xOffset: 0.46, angle: 0.08, themeId: 2, flagColor: '#38BDF8' },
  { side: 'right', yRatio: 0.74, xOffset: 0.42, angle: 0.68, themeId: 3, flagColor: '#FACC15' },
  { side: 'right', yRatio: 0.89, xOffset: 0.62, angle: -0.95, themeId: 1, flagColor: '#FF4D6D' },
];

/**
 * Renders a high-definition top-down futuristic metallic Cyber-Hypercar sprite (+X = front).
 * Cached once per player color so 50+ automotive shading layers render at 60 FPS with zero cost.
 */
const buildHypercarSprite = (theme: HypercarTheme): HTMLCanvasElement => {
  const canvas = document.createElement('canvas');
  canvas.width = CAR_SPRITE_W;
  canvas.height = CAR_SPRITE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.translate(CAR_SPRITE_W * 0.5, CAR_SPRITE_H * 0.5);

  // 1. Soft ground ambient-occlusion contact shadow
  const aoGrad = ctx.createRadialGradient(0, 0, 18, 0, 0, 134);
  aoGrad.addColorStop(0, 'rgba(0, 0, 0, 0.68)');
  aoGrad.addColorStop(0.7, 'rgba(0, 0, 0, 0.32)');
  aoGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = aoGrad;
  ctx.beginPath();
  ctx.ellipse(-2, 3, 134, 72, 0, 0, TAU);
  ctx.fill();

  // 2. Forged Carbon-Fiber Undertray, Sharp V-Splitter, Side Skirts & Rear Venturi Diffuser
  const carbonGrad = ctx.createLinearGradient(-126, -64, 132, 64);
  carbonGrad.addColorStop(0, '#0B0F17');
  carbonGrad.addColorStop(0.5, '#1E2533');
  carbonGrad.addColorStop(1, '#10141D');

  ctx.fillStyle = carbonGrad;
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(132, 0); // Razor central splitter tip
  ctx.lineTo(116, -34);
  ctx.lineTo(106, -56); // Front aero canard flick
  ctx.lineTo(82, -62);
  ctx.lineTo(38, -60);
  ctx.lineTo(-10, -57); // Mid-ship carbon side-skirt waist
  ctx.lineTo(-42, -64); // Side-skirt shark fin before rear wheel
  ctx.lineTo(-92, -63);
  ctx.lineTo(-118, -53);
  ctx.lineTo(-125, -36); // Rear Venturi diffuser corner
  ctx.lineTo(-121, 0);
  ctx.lineTo(-125, 36);
  ctx.lineTo(-118, 53);
  ctx.lineTo(-92, 63);
  ctx.lineTo(-42, 64);
  ctx.lineTo(-10, 57);
  ctx.lineTo(38, 60);
  ctx.lineTo(82, 62);
  ctx.lineTo(106, 56);
  ctx.lineTo(116, 34);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Rear diffuser aerodynamic strakes & twin titanium exhaust pipes
  ctx.fillStyle = '#070A10';
  for (const sy of [-28, -15, 15, 28]) {
    ctx.fillRect(-126, sy - 2.2, 16, 4.4);
  }
  for (const ey of [-14, 14]) {
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(-125, ey - 5.5, 12, 11, 3);
    ctx.fill();
    ctx.stroke();
  }

  // 3. Low-profile performance tires & colored alloy rim lips peeking at the wheel arches
  const wheelCoords: ReadonlyArray<readonly [number, number, number, number]> = [
    [66, -55, 36, 11],
    [66, 55, 36, 11],
    [-68, -57, 40, 12],
    [-68, 57, 40, 12],
  ];
  for (const [wx, wy, wl, ww] of wheelCoords) {
    const sign = wy < 0 ? -1 : 1;
    ctx.fillStyle = '#090C12';
    ctx.beginPath();
    ctx.roundRect(wx - wl * 0.5, wy - ww * 0.5, wl, ww, 4);
    ctx.fill();

    // Colored anodized alloy rim edge gleam
    ctx.strokeStyle = theme.paintBright;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(wx - wl * 0.34, wy + sign * (ww * 0.36));
    ctx.lineTo(wx + wl * 0.34, wy + sign * (ww * 0.36));
    ctx.stroke();
  }

  // 4. Sculpted Coke-Bottle Metallic Hypercar Body Shell
  const bodyGrad = ctx.createLinearGradient(-40, -62, 35, 62);
  bodyGrad.addColorStop(0, theme.paintMid);
  bodyGrad.addColorStop(0.22, theme.paintHighlight);
  bodyGrad.addColorStop(0.46, theme.paintBright);
  bodyGrad.addColorStop(0.75, theme.paintMid);
  bodyGrad.addColorStop(1, theme.paintDeep);

  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = theme.paintDark;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(123, 0); // Sculpted nose cone
  ctx.bezierCurveTo(118, -22, 108, -45, 92, -55); // Front bumper & fender flare
  ctx.bezierCurveTo(72, -61, 46, -58, 26, -51); // Front wheel arch crown
  ctx.bezierCurveTo(6, -45, -14, -44, -32, -52); // Pinched coke-bottle door waist
  ctx.bezierCurveTo(-50, -61, -78, -62, -98, -55); // Wide muscular rear haunch
  ctx.lineTo(-114, -45); // Rear tail corner
  ctx.quadraticCurveTo(-118, 0, -114, 45);
  ctx.bezierCurveTo(-78, 62, -50, 61, -32, 52);
  ctx.bezierCurveTo(-14, 44, 6, 45, 26, 51);
  ctx.bezierCurveTo(46, 58, 72, 61, 92, 55);
  ctx.bezierCurveTo(108, 45, 118, 22, 123, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 5. Metallic Fender Crown Specular Highlights (3D automotive studio clearcoat sheen)
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(1, side);

    // Front fender liquid-metal reflection ridge
    const fSheen = ctx.createLinearGradient(30, -54, 102, -32);
    fSheen.addColorStop(0, 'rgba(255, 255, 255, 0)');
    fSheen.addColorStop(0.45, 'rgba(255, 255, 255, 0.52)');
    fSheen.addColorStop(1, 'rgba(255, 255, 255, 0.05)');
    ctx.fillStyle = fSheen;
    ctx.beginPath();
    ctx.moveTo(104, -34);
    ctx.quadraticCurveTo(68, -55, 26, -46);
    ctx.quadraticCurveTo(66, -46, 98, -26);
    ctx.closePath();
    ctx.fill();

    // Muscular rear haunch clearcoat highlight
    const rSheen = ctx.createLinearGradient(-102, -52, -28, -42);
    rSheen.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
    rSheen.addColorStop(0.5, 'rgba(255, 255, 255, 0.46)');
    rSheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = rSheen;
    ctx.beginPath();
    ctx.moveTo(-28, -45);
    ctx.quadraticCurveTo(-66, -58, -104, -46);
    ctx.quadraticCurveTo(-68, -48, -34, -37);
    ctx.closePath();
    ctx.fill();

    // Deep sculpted Mid-Engine Side Air Intake Scoop + Glowing Neon Side Blade
    ctx.fillStyle = '#090D16';
    ctx.beginPath();
    ctx.moveTo(6, -44);
    ctx.lineTo(-34, -53);
    ctx.lineTo(-46, -44);
    ctx.lineTo(-14, -37);
    ctx.closePath();
    ctx.fill();

    // Glowing secondary-neon side-skirt light blade (signature cyber-hypercar detail!)
    ctx.save();
    ctx.shadowColor = theme.neonGlow;
    ctx.shadowBlur = 10;
    ctx.strokeStyle = theme.neonGlow;
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(24, -52);
    ctx.lineTo(-28, -56);
    ctx.stroke();

    ctx.strokeStyle = theme.neonCore;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  // 6. Aggressive V-Sculpted Carbon-Fiber Hood, Extractor Vents & Colored Center Spear
  const hoodGrad = ctx.createLinearGradient(32, 0, 120, 0);
  hoodGrad.addColorStop(0, '#1C2331');
  hoodGrad.addColorStop(0.6, '#0F141E');
  hoodGrad.addColorStop(1, '#090C12');
  ctx.fillStyle = hoodGrad;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(120, 0);
  ctx.lineTo(90, -25);
  ctx.lineTo(42, -33);
  ctx.lineTo(42, 33);
  ctx.lineTo(90, 25);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Sunken dark twin hood aero vents
  ctx.fillStyle = '#05070B';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(92, side * 10);
    ctx.lineTo(62, side * 22);
    ctx.lineTo(54, side * 14);
    ctx.lineTo(80, side * 6);
    ctx.closePath();
    ctx.fill();
  }

  // Central painted spearhead spine down the middle of the carbon hood
  const spearGrad = ctx.createLinearGradient(44, 0, 114, 0);
  spearGrad.addColorStop(0, theme.paintMid);
  spearGrad.addColorStop(0.6, theme.paintBright);
  spearGrad.addColorStop(1, theme.paintHighlight);
  ctx.fillStyle = spearGrad;
  ctx.beginPath();
  ctx.moveTo(113, 0);
  ctx.lineTo(74, -8);
  ctx.lineTo(44, -4);
  ctx.lineTo(44, 4);
  ctx.lineTo(74, 8);
  ctx.closePath();
  ctx.fill();

  // Glowing Diamond Core Nose Jewel (signature emblem on front bumper!)
  ctx.save();
  ctx.shadowColor = theme.gemColor;
  ctx.shadowBlur = 9;
  ctx.fillStyle = theme.gemColor;
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(125, 0);
  ctx.lineTo(118, -5);
  ctx.lineTo(111, 0);
  ctx.lineTo(118, 5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // 7. Predatory Angular LED Headlamps & Glowing Triple-Fang Neon DRL Strips
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(1, side);

    // Dark headlamp housing
    ctx.fillStyle = '#060911';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(112, -16);
    ctx.lineTo(96, -46);
    ctx.lineTo(78, -42);
    ctx.lineTo(96, -15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Triple jewel LED projector bulbs inside housing
    ctx.fillStyle = '#FFFFFF';
    for (let b = 0; b < 3; b += 1) {
      const t = b / 2;
      const bx = 104 - t * 14;
      const by = -21 - t * 18;
      ctx.beginPath();
      ctx.arc(bx, by, 2.4, 0, TAU);
      ctx.fill();
    }

    // Glowing contrasting Neon Fang DRL bars sweeping across front fascia
    ctx.shadowColor = theme.neonGlow;
    ctx.shadowBlur = 11;
    ctx.strokeStyle = theme.neonGlow;
    ctx.lineCap = 'round';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(116, -12);
    ctx.quadraticCurveTo(104, -30, 88, -47);
    ctx.stroke();

    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(112, -18);
    ctx.quadraticCurveTo(101, -34, 92, -49);
    ctx.stroke();

    ctx.strokeStyle = theme.neonCore;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(116, -12);
    ctx.quadraticCurveTo(104, -30, 88, -47);
    ctx.stroke();

    ctx.restore();
  }

  // 8. Smoked Wraparound Teardrop Glass Canopy & Carbon Mid-Engine Spine Louvers
  ctx.fillStyle = '#070A12';
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(52, 0); // Windshield front apex
  ctx.bezierCurveTo(48, -24, 30, -37, 4, -36); // Wraparound windshield & side windows
  ctx.bezierCurveTo(-28, -35, -62, -25, -96, -15); // Tapered engine bay spine
  ctx.lineTo(-96, 15);
  ctx.bezierCurveTo(-62, 25, -28, 35, 4, 36);
  ctx.bezierCurveTo(30, 37, 48, 24, 52, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Curved smoked windshield glass with realistic horizon reflection
  const glassGrad = ctx.createLinearGradient(50, -28, -8, 24);
  glassGrad.addColorStop(0, '#1F2D4A');
  glassGrad.addColorStop(0.28, '#3B5278');
  glassGrad.addColorStop(0.52, '#0B101D');
  glassGrad.addColorStop(1, '#060911');
  ctx.fillStyle = glassGrad;
  ctx.beginPath();
  ctx.moveTo(47, 0);
  ctx.bezierCurveTo(44, -20, 28, -32, 8, -31);
  ctx.quadraticCurveTo(16, 0, 8, 31);
  ctx.bezierCurveTo(28, 32, 44, 20, 47, 0);
  ctx.closePath();
  ctx.fill();

  // Crisp curved windshield specular highlight band
  ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
  ctx.beginPath();
  ctx.moveTo(43, -4);
  ctx.quadraticCurveTo(34, -21, 16, -26);
  ctx.lineTo(12, -21);
  ctx.quadraticCurveTo(29, -15, 37, 0);
  ctx.closePath();
  ctx.fill();

  // Metallic painted roof panel + carbon central roof channel
  const roofGrad = ctx.createLinearGradient(-34, -22, 12, 22);
  roofGrad.addColorStop(0, theme.paintBright);
  roofGrad.addColorStop(0.5, theme.paintHighlight);
  roofGrad.addColorStop(1, theme.paintMid);
  ctx.fillStyle = roofGrad;
  ctx.beginPath();
  ctx.moveTo(10, -23);
  ctx.lineTo(-34, -19);
  ctx.lineTo(-34, 19);
  ctx.lineTo(10, 23);
  ctx.quadraticCurveTo(16, 0, 10, -23);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#111722';
  ctx.beginPath();
  ctx.roundRect(-36, -7, 46, 14, 4);
  ctx.fill();

  // Mid-engine slatted carbon louvers (-38 .. -92)
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2.4;
  for (const lx of [-46, -58, -70, -82]) {
    ctx.beginPath();
    ctx.moveTo(lx, -14);
    ctx.lineTo(lx - 6, 0);
    ctx.lineTo(lx, 14);
    ctx.stroke();
  }

  // 9. Aerodynamic Wing Mirrors on Carbon Stalks
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(1, side);

    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(26, -34);
    ctx.lineTo(20, -61);
    ctx.stroke();

    ctx.fillStyle = theme.paintBright;
    ctx.strokeStyle = theme.paintDark;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(28, -58);
    ctx.lineTo(14, -67);
    ctx.lineTo(11, -59);
    ctx.lineTo(22, -54);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Tiny mirror LED repeater
    ctx.fillStyle = theme.neonCore;
    ctx.fillRect(16, -64, 7, 1.8);

    ctx.restore();
  }

  // 10. Signature Twin Swept-Back Dorsal Shark Horns / Roof Winglets
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(1, side);

    const hornGrad = ctx.createLinearGradient(-16, -22, -84, -32);
    hornGrad.addColorStop(0, theme.paintMid);
    hornGrad.addColorStop(0.55, theme.paintBright);
    hornGrad.addColorStop(1, theme.hornTip);

    ctx.fillStyle = hornGrad;
    ctx.strokeStyle = '#090D16';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-12, -21);
    ctx.lineTo(-84, -34);
    ctx.lineTo(-68, -21);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  // 11. Full-Width Glowing LED Taillight Blade & Carbon-Fiber Swan-Neck GT Rear Wing
  ctx.save();
  ctx.shadowColor = '#FF1E4D';
  ctx.shadowBlur = 10;
  ctx.strokeStyle = '#FF2A55';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-114, -41);
  ctx.quadraticCurveTo(-119, 0, -114, 41);
  ctx.stroke();
  ctx.strokeStyle = '#FFD1DC';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();

  // Rear wing drop shadow on tail deck
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.beginPath();
  ctx.roundRect(-118, -56, 20, 112, 4);
  ctx.fill();

  // Twin swan-neck wing pylons
  ctx.fillStyle = '#0B0F17';
  for (const py of [-22, 22]) {
    ctx.fillRect(-112, py - 2.5, 22, 5);
  }

  // Main Carbon-Fiber GT Rear Wing Airfoil
  const wingGrad = ctx.createLinearGradient(-96, 0, -120, 0);
  wingGrad.addColorStop(0, '#334155');
  wingGrad.addColorStop(0.35, '#1E293B');
  wingGrad.addColorStop(1, '#090D16');
  ctx.fillStyle = wingGrad;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-98, -57);
  ctx.quadraticCurveTo(-103, 0, -98, 57);
  ctx.lineTo(-119, 53);
  ctx.quadraticCurveTo(-124, 0, -119, -53);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Sculpted Colored Wingtip Endplates
  for (const side of [-1, 1]) {
    ctx.fillStyle = theme.paintBright;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-93, side * 56);
    ctx.lineTo(-123, side * 52);
    ctx.lineTo(-120, side * 61);
    ctx.lineTo(-96, side * 62);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  return canvas;
};

export class NeonTerritoryRenderer {
  private readonly backgroundLayer = new LayerCache();
  private readonly frameLayer = new LayerCache();
  private territoryCanvas: HTMLCanvasElement | null = null;
  private edgeMaskBuffer: Uint8Array | null = null;
  private cachedGridVersion = -1;
  private cachedPixelW = 0;
  private cachedPixelH = 0;
  private carSprites: Map<number, HTMLCanvasElement> | null = null;

  draw(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    options: NeonTerritoryRenderOptions,
  ): void {
    const { width, height, time, reducedMotion } = options;
    if (width <= 0 || height <= 0) return;

    this.ensureCarSprites();
    const vp = this.computeViewport(state, options);

    // Latar + lantai + garis grid sepenuhnya statis: digambar sekali ke lapisan cache.
    const bgKey = `${vp.arenaX.toFixed(1)},${vp.arenaY.toFixed(1)},${vp.arenaW.toFixed(1)},${vp.arenaH.toFixed(1)},${vp.cellSize.toFixed(2)},${state.gridCols},${state.gridRows}`;
    const bgOk = this.backgroundLayer.draw(ctx, width, height, bgKey, (g) => {
      this.drawOuterSurroundStatic(g, width, height, vp);
      this.drawArenaFloor(g, state, vp);
    });
    if (!bgOk) {
      this.drawOuterSurroundStatic(ctx, width, height, vp);
      this.drawArenaFloor(ctx, state, vp);
    }
    this.drawSidelineProps(ctx, width, height, vp, time, reducedMotion);
    this.drawCachedTerritories(ctx, state, vp);
    this.drawReactiveGridGlow(ctx, state, vp);
    this.drawHomePads(ctx, state.players, vp, time, reducedMotion);
    this.drawTrails(ctx, state, vp, time, reducedMotion);
    this.drawPowerUps(ctx, state.powerUps, vp, time, reducedMotion);
    this.drawCars(ctx, state.players, vp, time, reducedMotion);
    this.drawParticles(ctx, state.particles, vp);
    // Bingkai stadium (rel neon, gantry, lampu, spotlight) juga statis: lapisan transparan di atas mobil.
    const frameOk = this.frameLayer.draw(ctx, width, height, bgKey, (g) => this.drawStadiumFrame(g, vp, time, true));
    if (!frameOk) this.drawStadiumFrame(ctx, vp, time, reducedMotion);
  }

  private ensureCarSprites(): void {
    if (this.carSprites || typeof document === 'undefined') return;
    const map = new Map<number, HTMLCanvasElement>();
    for (const [idStr, theme] of Object.entries(HYPERCAR_THEMES)) {
      map.set(Number(idStr), buildHypercarSprite(theme));
    }
    this.carSprites = map;
  }

  private computeViewport(
    state: GameState,
    options: NeonTerritoryRenderOptions,
  ): ArenaViewport {
    const availW = Math.max(120, options.width - options.leftInset - options.rightInset);
    const availH = Math.max(100, options.height - options.topInset - options.bottomInset);
    const framePadX = Math.min(availW, availH) * 0.035;
    const framePadY = Math.min(availW, availH) * 0.015;
    const innerW = Math.max(80, availW - framePadX * 2);
    const innerH = Math.max(80, availH - framePadY * 2);

    const cellSize = Math.min(innerW / state.gridCols, innerH / state.gridRows);
    const arenaW = state.gridCols * cellSize;
    const arenaH = state.gridRows * cellSize;
    const arenaX = options.leftInset + (availW - arenaW) * 0.5;
    const arenaY = options.topInset + (availH - arenaH) * 0.5;

    return { arenaX, arenaY, arenaW, arenaH, cellSize };
  }

  /** Latar paddock statis (lantai, bayangan neon, cahaya). Dicache lewat LayerCache, tidak digambar ulang tiap frame. */
  private drawOuterSurroundStatic(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    vp: ArenaViewport,
  ): void {
    // Rich indigo-violet stadium paddock floor
    const bg = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.18,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.82,
    );
    bg.addColorStop(0, '#281B78');
    bg.addColorStop(0.58, '#1E125E');
    bg.addColorStop(1, '#140B42');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    const leftSpace = vp.arenaX;
    const rightSpace = width - (vp.arenaX + vp.arenaW);

    // Organic dark midnight floor mats meandering across the left & right paddock sidelines
    ctx.save();
    ctx.fillStyle = 'rgba(13, 7, 40, 0.58)';
    if (leftSpace > 24) {
      ctx.beginPath();
      ctx.moveTo(leftSpace * 0.12, height * 0.22);
      ctx.bezierCurveTo(leftSpace * 0.72, height * 0.14, leftSpace * 0.88, height * 0.42, leftSpace * 0.62, height * 0.56);
      ctx.bezierCurveTo(leftSpace * 0.92, height * 0.74, leftSpace * 0.68, height * 0.95, leftSpace * 0.22, height * 0.9);
      ctx.bezierCurveTo(leftSpace * 0.02, height * 0.68, leftSpace * 0.28, height * 0.46, leftSpace * 0.12, height * 0.22);
      ctx.closePath();
      ctx.fill();
    }
    if (rightSpace > 24) {
      const rx = vp.arenaX + vp.arenaW;
      ctx.beginPath();
      ctx.moveTo(rx + rightSpace * 0.28, height * 0.12);
      ctx.bezierCurveTo(rx + rightSpace * 0.88, height * 0.16, rx + rightSpace * 0.74, height * 0.48, rx + rightSpace * 0.92, height * 0.66);
      ctx.bezierCurveTo(rx + rightSpace * 0.96, height * 0.88, rx + rightSpace * 0.42, height * 0.94, rx + rightSpace * 0.22, height * 0.76);
      ctx.bezierCurveTo(rx + rightSpace * 0.08, height * 0.52, rx + rightSpace * 0.14, height * 0.28, rx + rightSpace * 0.28, height * 0.12);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Soft colored ambient light pools on the paddock floor (emerald on lower-left, cyan on mid-right)
    if (leftSpace > 30) {
      const lx = leftSpace * 0.56;
      const ly = height * 0.63;
      const lr = Math.min(leftSpace * 0.65, height * 0.22);
      const lPool = ctx.createRadialGradient(lx, ly, 2, lx, ly, lr);
      lPool.addColorStop(0, 'rgba(52, 211, 153, 0.24)');
      lPool.addColorStop(1, 'rgba(52, 211, 153, 0)');
      ctx.fillStyle = lPool;
      ctx.beginPath();
      ctx.arc(lx, ly, lr, 0, TAU);
      ctx.fill();
    }
    if (rightSpace > 30) {
      const rx = vp.arenaX + vp.arenaW + rightSpace * 0.44;
      const ry = height * 0.34;
      const rr = Math.min(rightSpace * 0.68, height * 0.24);
      const rPool = ctx.createRadialGradient(rx, ry, 2, rx, ry, rr);
      rPool.addColorStop(0, 'rgba(56, 189, 248, 0.26)');
      rPool.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = rPool;
      ctx.beginPath();
      ctx.arc(rx, ry, rr, 0, TAU);
      ctx.fill();
    }

    // Far-left and far-right dark stadium wall trim strips
    const trimW = Math.max(6, width * 0.012);
    ctx.fillStyle = 'rgba(7, 4, 24, 0.55)';
    ctx.fillRect(0, 0, trimW, height);
    ctx.fillRect(width - trimW, 0, trimW, height);

    // Outer pink-magenta neon spill behind the stadium rails
    ctx.save();
    const glowPad = vp.cellSize * 2.8;
    ctx.shadowColor = 'rgba(255, 22, 118, 0.62)';
    ctx.shadowBlur = vp.cellSize * 3.8;
    ctx.fillStyle = 'rgba(255, 22, 118, 0.14)';
    ctx.beginPath();
    ctx.roundRect(
      vp.arenaX - glowPad * 0.4,
      vp.arenaY - glowPad * 0.4,
      vp.arenaW + glowPad * 0.8,
      vp.arenaH + glowPad * 0.8,
      vp.cellSize * 3.0,
    );
    ctx.fill();
    ctx.restore();

  }

  /** Mobil dekoratif di paddock: satu-satunya bagian latar yang berdenyut, jadi digambar langsung. */
  private drawSidelineProps(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    vp: ArenaViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    const leftSpace = vp.arenaX;
    const rightSpace = width - (vp.arenaX + vp.arenaW);

    // Decorative parked prop cars with glowing rear pennant antennas in the outer paddock
    const propLen = vp.cellSize * 6.0;
    const propWid = propLen * (CAR_SPRITE_H / CAR_SPRITE_W);

    if (leftSpace > propLen * 0.9 || rightSpace > propLen * 0.9) {
      ctx.save();
      for (let i = 0; i < SIDELINE_CARS.length; i += 1) {
        const prop = SIDELINE_CARS[i];
        const space = prop.side === 'left' ? leftSpace : rightSpace;
        if (space < propLen * 0.9) continue;
        const sprite = this.carSprites?.get(prop.themeId);
        if (!sprite) continue;

        const px =
          prop.side === 'left'
            ? leftSpace * (1 - prop.xOffset)
            : vp.arenaX + vp.arenaW + rightSpace * prop.xOffset;
        const py = height * prop.yRatio;
        const pulse = reducedMotion ? 0.52 : 0.46 + Math.sin(time * 2.2 + i) * 0.08;
        const sway = reducedMotion ? 0 : Math.sin(time * 2.8 + i * 1.7) * propWid * 0.08;

        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(prop.angle);

        ctx.globalAlpha = pulse;
        ctx.drawImage(sprite, -propLen * 0.5, -propWid * 0.5, propLen, propWid);

        // Glowing mini whip-antenna & neon pennant flag behind each paddock vehicle
        ctx.globalAlpha = pulse + 0.22;
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = Math.max(1, vp.cellSize * 0.11);
        ctx.beginPath();
        ctx.moveTo(-propLen * 0.38, 0);
        ctx.quadraticCurveTo(-propLen * 0.58, sway * 0.5, -propLen * 0.74, sway);
        ctx.stroke();

        ctx.shadowColor = prop.flagColor;
        ctx.shadowBlur = vp.cellSize * 0.8;
        ctx.fillStyle = prop.flagColor;
        ctx.beginPath();
        ctx.moveTo(-propLen * 0.74, sway);
        ctx.lineTo(-propLen * 0.92, sway - propWid * 0.14);
        ctx.lineTo(-propLen * 0.66, sway - propWid * 0.18);
        ctx.closePath();
        ctx.fill();

        ctx.restore();
      }
      ctx.restore();
    }
  }

  private drawArenaFloor(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    vp: ArenaViewport,
  ): void {
    const radius = vp.cellSize * 3.0;
    const floorGrad = ctx.createRadialGradient(
      vp.arenaX + vp.arenaW * 0.5,
      vp.arenaY + vp.arenaH * 0.5,
      vp.cellSize * 6,
      vp.arenaX + vp.arenaW * 0.5,
      vp.arenaY + vp.arenaH * 0.5,
      Math.max(vp.arenaW, vp.arenaH) * 0.68,
    );
    floorGrad.addColorStop(0, '#131036');
    floorGrad.addColorStop(0.7, '#16113D');
    floorGrad.addColorStop(1, '#23134B');

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(vp.arenaX, vp.arenaY, vp.arenaW, vp.arenaH, radius);
    ctx.fillStyle = floorGrad;
    ctx.fill();
    ctx.clip();

    // Hot-pink inward neon wall bleed around all 4 inner edges
    const bleed = vp.cellSize * 6.2;

    const topBleed = ctx.createLinearGradient(0, vp.arenaY, 0, vp.arenaY + bleed);
    topBleed.addColorStop(0, 'rgba(255, 18, 110, 0.38)');
    topBleed.addColorStop(1, 'rgba(255, 18, 110, 0)');
    ctx.fillStyle = topBleed;
    ctx.fillRect(vp.arenaX, vp.arenaY, vp.arenaW, bleed);

    const botBleed = ctx.createLinearGradient(0, vp.arenaY + vp.arenaH, 0, vp.arenaY + vp.arenaH - bleed);
    botBleed.addColorStop(0, 'rgba(255, 18, 110, 0.38)');
    botBleed.addColorStop(1, 'rgba(255, 18, 110, 0)');
    ctx.fillStyle = botBleed;
    ctx.fillRect(vp.arenaX, vp.arenaY + vp.arenaH - bleed, vp.arenaW, bleed);

    const leftBleed = ctx.createLinearGradient(vp.arenaX, 0, vp.arenaX + bleed, 0);
    leftBleed.addColorStop(0, 'rgba(255, 18, 110, 0.32)');
    leftBleed.addColorStop(1, 'rgba(255, 18, 110, 0)');
    ctx.fillStyle = leftBleed;
    ctx.fillRect(vp.arenaX, vp.arenaY, bleed, vp.arenaH);

    const rightBleed = ctx.createLinearGradient(vp.arenaX + vp.arenaW, 0, vp.arenaX + vp.arenaW - bleed, 0);
    rightBleed.addColorStop(0, 'rgba(255, 18, 110, 0.32)');
    rightBleed.addColorStop(1, 'rgba(255, 18, 110, 0)');
    ctx.fillStyle = rightBleed;
    ctx.fillRect(vp.arenaX + vp.arenaW - bleed, vp.arenaY, bleed, vp.arenaH);

    ctx.restore();

    this.drawArenaGridLines(ctx, state, vp, 0.42);
  }

  private drawArenaGridLines(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    vp: ArenaViewport,
    alpha: number,
  ): void {
    const step = 5;
    const radius = vp.cellSize * 3.0;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(vp.arenaX, vp.arenaY, vp.arenaW, vp.arenaH, radius);
    ctx.clip();

    // Dual-tone neon grid: hot-pink near the stadium rails, electric indigo-violet in the center
    const gridGrad = ctx.createRadialGradient(
      vp.arenaX + vp.arenaW * 0.5,
      vp.arenaY + vp.arenaH * 0.5,
      vp.cellSize * 6,
      vp.arenaX + vp.arenaW * 0.5,
      vp.arenaY + vp.arenaH * 0.5,
      Math.max(vp.arenaW, vp.arenaH) * 0.62,
    );
    gridGrad.addColorStop(0, `rgba(110, 96, 246, ${alpha})`);
    gridGrad.addColorStop(0.68, `rgba(168, 85, 247, ${alpha})`);
    gridGrad.addColorStop(1, `rgba(244, 63, 142, ${Math.min(1, alpha * 1.35)})`);

    ctx.strokeStyle = gridGrad;
    ctx.lineWidth = Math.max(1.05, vp.cellSize * 0.11);
    ctx.beginPath();

    for (let c = step; c < state.gridCols; c += step) {
      const x = vp.arenaX + c * vp.cellSize;
      ctx.moveTo(x, vp.arenaY);
      ctx.lineTo(x, vp.arenaY + vp.arenaH);
    }
    for (let r = step; r < state.gridRows; r += step) {
      const y = vp.arenaY + r * vp.cellSize;
      ctx.moveTo(vp.arenaX, y);
      ctx.lineTo(vp.arenaX + vp.arenaW, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Illuminates the nearby floor grid lines directly underneath each active car
   * in that player's bright neon color, creating reactive LED crosshair tiles.
   */
  private drawReactiveGridGlow(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    vp: ArenaViewport,
  ): void {
    const step = 5;
    const radius = vp.cellSize * 3.0;
    const glowCells = 9.5;
    const glowPx = glowCells * vp.cellSize;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(vp.arenaX, vp.arenaY, vp.arenaW, vp.arenaH, radius);
    ctx.clip();

    ctx.lineWidth = Math.max(1.5, vp.cellSize * 0.18);

    for (const player of state.players) {
      if (player.eliminated || player.respawnTimer > 0) continue;

      const cx = vp.arenaX + player.x * vp.cellSize;
      const cy = vp.arenaY + player.y * vp.cellSize;

      const minC = Math.max(step, Math.floor((player.x - glowCells) / step) * step);
      const maxC = Math.min(state.gridCols - step, Math.ceil((player.x + glowCells) / step) * step);
      const minR = Math.max(step, Math.floor((player.y - glowCells) / step) * step);
      const maxR = Math.min(state.gridRows - step, Math.ceil((player.y + glowCells) / step) * step);

      const grad = ctx.createRadialGradient(cx, cy, vp.cellSize * 0.4, cx, cy, glowPx);
      grad.addColorStop(0, '#FFFFFF');
      grad.addColorStop(0.32, player.outline);
      grad.addColorStop(0.68, `${player.glowColor}88`);
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

      ctx.strokeStyle = grad;
      ctx.beginPath();
      for (let c = minC; c <= maxC; c += step) {
        const x = vp.arenaX + c * vp.cellSize;
        ctx.moveTo(x, Math.max(vp.arenaY, cy - glowPx));
        ctx.lineTo(x, Math.min(vp.arenaY + vp.arenaH, cy + glowPx));
      }
      for (let r = minR; r <= maxR; r += step) {
        const y = vp.arenaY + r * vp.cellSize;
        ctx.moveTo(Math.max(vp.arenaX, cx - glowPx), y);
        ctx.lineTo(Math.min(vp.arenaX + vp.arenaW, cx + glowPx), y);
      }
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawCachedTerritories(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    vp: ArenaViewport,
  ): void {
    const transform = ctx.getTransform();
    const dpr = clamp(Math.hypot(transform.a, transform.b) || 1, 1, 2);
    const pixelW = Math.max(1, Math.round(vp.arenaW * dpr));
    const pixelH = Math.max(1, Math.round(vp.arenaH * dpr));

    if (
      !this.territoryCanvas ||
      this.territoryCanvas.width !== pixelW ||
      this.territoryCanvas.height !== pixelH
    ) {
      this.territoryCanvas = document.createElement('canvas');
      this.territoryCanvas.width = pixelW;
      this.territoryCanvas.height = pixelH;
      this.cachedGridVersion = -1;
    }

    if (
      this.cachedGridVersion !== state.gridVersion ||
      this.cachedPixelW !== pixelW ||
      this.cachedPixelH !== pixelH
    ) {
      this.rebuildTerritoryCanvas(state, vp, pixelW, pixelH);
      this.cachedGridVersion = state.gridVersion;
      this.cachedPixelW = pixelW;
      this.cachedPixelH = pixelH;
    }

    const radius = vp.cellSize * 3.0;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(vp.arenaX, vp.arenaY, vp.arenaW, vp.arenaH, radius);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      this.territoryCanvas,
      vp.arenaX,
      vp.arenaY,
      vp.arenaW,
      vp.arenaH,
    );
    ctx.restore();
  }

  /**
   * Renders smooth, borderless vector territory shapes at full Retina resolution
   * with clipped player-tinted neon grid lines inside each territory.
   */
  private rebuildTerritoryCanvas(
    state: GameState,
    vp: ArenaViewport,
    pixelW: number,
    pixelH: number,
  ): void {
    if (!this.territoryCanvas || vp.arenaW <= 0 || vp.arenaH <= 0) return;
    const offCtx = this.territoryCanvas.getContext('2d');
    if (!offCtx) return;

    offCtx.setTransform(1, 0, 0, 1, 0, 0);
    offCtx.clearRect(0, 0, pixelW, pixelH);

    const sx = pixelW / vp.arenaW;
    const sy = pixelH / vp.arenaH;
    offCtx.setTransform(sx, 0, 0, sy, 0, 0);

    // Prebuild major grid Path2D in arena-local coordinates so each territory clips it cleanly
    const step = 5;
    const gridPath = new Path2D();
    for (let c = step; c < state.gridCols; c += step) {
      const x = c * vp.cellSize;
      gridPath.moveTo(x, 0);
      gridPath.lineTo(x, vp.arenaH);
    }
    for (let r = step; r < state.gridRows; r += step) {
      const y = r * vp.cellSize;
      gridPath.moveTo(0, y);
      gridPath.lineTo(vp.arenaW, y);
    }

    const seamWidth = 0.75 / Math.max(1, sx);

    for (const player of state.players) {
      if (player.eliminated || player.ownedCells <= 0) continue;
      const theme = TERRITORY_SURFACE_THEMES[player.numId];
      if (!theme) continue;

      const loops = this.extractSmoothedTerritoryLoops(state, player.numId);
      if (loops.length === 0) continue;

      const territoryPath = this.buildSmoothTerritoryPath(loops, vp.cellSize);

      const surfGrad = offCtx.createRadialGradient(
        vp.arenaW * 0.5,
        vp.arenaH * 0.5,
        vp.cellSize * 5,
        vp.arenaW * 0.5,
        vp.arenaH * 0.5,
        Math.max(vp.arenaW, vp.arenaH) * 0.68,
      );
      surfGrad.addColorStop(0, theme.fillBright);
      surfGrad.addColorStop(0.62, theme.fillMid);
      surfGrad.addColorStop(1, theme.fillShade);

      // Borderless solid/lit neon fill (with sub-pixel identical-color seam seal for shared borders)
      offCtx.save();
      offCtx.fillStyle = surfGrad;
      offCtx.fill(territoryPath, 'evenodd');
      offCtx.strokeStyle = surfGrad;
      offCtx.lineWidth = seamWidth;
      offCtx.lineJoin = 'round';
      offCtx.stroke(territoryPath);

      // Clip to territory interior and paint bright player-colored neon grid lines
      offCtx.clip(territoryPath, 'evenodd');

      offCtx.strokeStyle = theme.gridColor;
      offCtx.globalAlpha = 0.24;
      offCtx.lineWidth = Math.max(2.4, vp.cellSize * 0.28);
      offCtx.stroke(gridPath);

      offCtx.globalAlpha = 0.78;
      offCtx.lineWidth = Math.max(1.05, vp.cellSize * 0.115);
      offCtx.stroke(gridPath);

      offCtx.restore();
    }
  }

  private extractSmoothedTerritoryLoops(
    state: GameState,
    owner: number,
  ): ContourVertex[][] {
    const { ownerGrid, gridCols: W, gridRows: H } = state;
    const stride = W + 1;
    const maskLen = stride * (H + 1);

    if (!this.edgeMaskBuffer || this.edgeMaskBuffer.length !== maskLen) {
      this.edgeMaskBuffer = new Uint8Array(maskLen);
    } else {
      this.edgeMaskBuffer.fill(0);
    }
    const masks = this.edgeMaskBuffer;

    let hasAny = false;
    for (let r = 0; r < H; r += 1) {
      const rowOff = r * W;
      for (let c = 0; c < W; c += 1) {
        if (ownerGrid[rowOff + c] !== owner) continue;
        hasAny = true;
        if (r === 0 || ownerGrid[(r - 1) * W + c] !== owner) {
          masks[r * stride + c] |= 1;
        }
        if (c + 1 === W || ownerGrid[rowOff + c + 1] !== owner) {
          masks[r * stride + (c + 1)] |= 2;
        }
        if (r + 1 === H || ownerGrid[(r + 1) * W + c] !== owner) {
          masks[(r + 1) * stride + (c + 1)] |= 4;
        }
        if (c === 0 || ownerGrid[rowOff + c - 1] !== owner) {
          masks[(r + 1) * stride + c] |= 8;
        }
      }
    }

    if (!hasAny) return [];

    const ownerAt = (c: number, r: number): number => {
      if (c < 0 || c >= W || r < 0 || r >= H) return 255;
      return ownerGrid[r * W + c];
    };

    const isJunction = (vx: number, vy: number): boolean => {
      const a = ownerAt(vx - 1, vy - 1);
      const b = ownerAt(vx, vy - 1);
      const c = ownerAt(vx - 1, vy);
      const d = ownerAt(vx, vy);
      if (a === d && b === c && a !== b) return true;
      let distinct = 1;
      if (b !== a) distinct += 1;
      if (c !== a && c !== b) distinct += 1;
      if (d !== a && d !== b && d !== c) distinct += 1;
      return distinct >= 3;
    };

    const dx = [1, 0, -1, 0];
    const dy = [0, 1, 0, -1];
    const loops: ContourVertex[][] = [];

    for (let vy = 0; vy <= H; vy += 1) {
      for (let vx = 0; vx <= W; vx += 1) {
        const startIdx = vy * stride + vx;
        while (masks[startIdx] !== 0) {
          let dir = 0;
          while ((masks[startIdx] & (1 << dir)) === 0) dir += 1;

          const rawLoop: ContourVertex[] = [];
          let cx = vx;
          let cy = vy;
          let cdir = dir;

          while (true) {
            masks[cy * stride + cx] &= ~(1 << cdir);
            rawLoop.push({
              x: cx,
              y: cy,
              ox: cx,
              oy: cy,
              pinned: isJunction(cx, cy),
            });

            cx += dx[cdir];
            cy += dy[cdir];
            if (cx === vx && cy === vy) break;

            const m = masks[cy * stride + cx];
            const rightDir = (cdir + 1) & 3;
            const leftDir = (cdir + 3) & 3;
            if (m & (1 << rightDir)) {
              cdir = rightDir;
            } else if (m & (1 << cdir)) {
              // keep straight
            } else if (m & (1 << leftDir)) {
              cdir = leftDir;
            } else {
              break;
            }
          }

          if (rawLoop.length >= 3) {
            loops.push(this.smoothAndSimplifyLoop(rawLoop, W, H));
          }
        }
      }
    }

    return loops;
  }

  /**
   * Non-shrinking symmetric Taubin filter + perpendicular-deviation simplification.
   * Eliminates 1x1 grid stair-steps on all diagonal angles while keeping shared
   * player-to-player boundaries bit-for-bit identical and watertight.
   */
  private smoothAndSimplifyLoop(
    pts: ContourVertex[],
    W: number,
    H: number,
  ): ContourVertex[] {
    let cur = pts;

    const applyTaubinStep = (weight: number): void => {
      const n = cur.length;
      const next = new Array<ContourVertex>(n);
      for (let i = 0; i < n; i += 1) {
        const p = cur[i];
        if (p.pinned) {
          next[i] = { ...p };
          continue;
        }
        const prev = cur[(i - 1 + n) % n];
        const succ = cur[(i + 1) % n];
        let nx = p.x + weight * (0.5 * (prev.x + succ.x) - p.x);
        let ny = p.y + weight * (0.5 * (prev.y + succ.y) - p.y);

        if (p.ox === 0 && prev.ox === 0 && succ.ox === 0) nx = 0;
        if (p.ox === W && prev.ox === W && succ.ox === W) nx = W;
        if (p.oy === 0 && prev.oy === 0 && succ.oy === 0) ny = 0;
        if (p.oy === H && prev.oy === H && succ.oy === H) ny = H;

        next[i] = {
          x: clamp(nx, 0, W),
          y: clamp(ny, 0, H),
          ox: p.ox,
          oy: p.oy,
          pinned: false,
        };
      }
      cur = next;
    };

    if (cur.length <= 6) {
      for (let it = 0; it < 2; it += 1) {
        applyTaubinStep(0.28);
        applyTaubinStep(-0.29);
      }
      return cur;
    }

    for (let it = 0; it < 5; it += 1) {
      applyTaubinStep(0.5);
      applyTaubinStep(-0.512);
    }

    const deviationMetric = (
      a: ContourVertex,
      b: ContourVertex,
      c: ContourVertex,
    ): number => {
      const ux = b.x - a.x;
      const uy = b.y - a.y;
      const vx = c.x - b.x;
      const vy = c.y - b.y;
      const lenU = Math.hypot(ux, uy);
      const lenV = Math.hypot(vx, vy);
      if (lenU < 1e-6 || lenV < 1e-6) return 0;

      const cosTurn = (ux * vx + uy * vy) / (lenU * lenV);
      if (cosTurn < 0.15) return Number.POSITIVE_INFINITY;

      const cx = c.x - a.x;
      const cy = c.y - a.y;
      const chord = Math.hypot(cx, cy);
      if (chord < 1e-6) return 0;
      return Math.abs(ux * cy - uy * cx) / chord;
    };

    const maxDev = 0.56;
    const stride = W + 1;

    while (cur.length > 4) {
      let bestIdx = -1;
      let bestDev = maxDev;
      let bestKey = Number.POSITIVE_INFINITY;
      const n = cur.length;

      for (let i = 0; i < n; i += 1) {
        const p = cur[i];
        if (p.pinned) continue;
        const dev = deviationMetric(
          cur[(i - 1 + n) % n],
          p,
          cur[(i + 1) % n],
        );
        const key = p.oy * stride + p.ox;
        if (
          dev < bestDev - 1e-9 ||
          (Math.abs(dev - bestDev) <= 1e-9 && dev < maxDev && key < bestKey)
        ) {
          bestDev = dev;
          bestIdx = i;
          bestKey = key;
        }
      }

      if (bestIdx === -1) break;
      cur.splice(bestIdx, 1);
    }

    return cur;
  }

  private buildSmoothTerritoryPath(
    loops: readonly ContourVertex[][],
    cellSize: number,
  ): Path2D {
    const path = new Path2D();
    const maxFillet = cellSize * 0.52;

    for (const loop of loops) {
      const n = loop.length;
      if (n < 3) continue;

      let started = false;
      for (let i = 0; i < n; i += 1) {
        const prev = loop[(i - 1 + n) % n];
        const curr = loop[i];
        const next = loop[(i + 1) % n];

        const cx = curr.x * cellSize;
        const cy = curr.y * cellSize;

        if (curr.pinned) {
          if (!started) {
            path.moveTo(cx, cy);
            started = true;
          } else {
            path.lineTo(cx, cy);
          }
          continue;
        }

        const inDx = cx - prev.x * cellSize;
        const inDy = cy - prev.y * cellSize;
        const outDx = next.x * cellSize - cx;
        const outDy = next.y * cellSize - cy;
        const lenIn = Math.hypot(inDx, inDy);
        const lenOut = Math.hypot(outDx, outDy);

        if (lenIn < 1e-4 || lenOut < 1e-4) {
          if (!started) {
            path.moveTo(cx, cy);
            started = true;
          } else {
            path.lineTo(cx, cy);
          }
          continue;
        }

        const d = Math.min(maxFillet, lenIn * 0.34, lenOut * 0.34);
        const ex1 = cx - (inDx / lenIn) * d;
        const ey1 = cy - (inDy / lenIn) * d;
        const ex2 = cx + (outDx / lenOut) * d;
        const ey2 = cy + (outDy / lenOut) * d;

        if (!started) {
          path.moveTo(ex1, ey1);
          started = true;
        } else {
          path.lineTo(ex1, ey1);
        }
        path.quadraticCurveTo(cx, cy, ex2, ey2);
      }

      path.closePath();
    }

    return path;
  }

  private drawHomePads(
    ctx: CanvasRenderingContext2D,
    players: readonly Player[],
    vp: ArenaViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    for (const player of players) {
      if (player.eliminated || player.respawnTimer <= 0) continue;

      const hx = vp.arenaX + player.homeX * vp.cellSize;
      const hy = vp.arenaY + player.homeY * vp.cellSize;
      const r = vp.cellSize * 3.4;
      const pulse = reducedMotion ? 0.55 : 0.45 + Math.sin(time * 3.6 + player.numId) * 0.2;

      ctx.save();
      ctx.translate(hx, hy);

      ctx.strokeStyle = player.outline;
      ctx.globalAlpha = pulse;
      ctx.lineWidth = Math.max(1.2, vp.cellSize * 0.12);
      ctx.setLineDash([r * 0.45, r * 0.35]);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);

      const progress = clamp(1 - player.respawnTimer / 2.5, 0, 1);
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(2, vp.cellSize * 0.2);
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.18, -Math.PI / 2, -Math.PI / 2 + progress * TAU);
      ctx.stroke();

      ctx.restore();
    }
  }

  private drawTrails(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    vp: ArenaViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    const radius = vp.cellSize * 3.0;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(vp.arenaX, vp.arenaY, vp.arenaW, vp.arenaH, radius);
    ctx.clip();

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const player of state.players) {
      if (
        player.eliminated ||
        player.respawnTimer > 0 ||
        !player.hasTrail ||
        player.trailPoints.length === 0
      ) {
        continue;
      }

      const pts = player.trailPoints;
      const traceRibbon = (): void => {
        ctx.beginPath();
        const x0 = vp.arenaX + pts[0].x * vp.cellSize;
        const y0 = vp.arenaY + pts[0].y * vp.cellSize;
        ctx.moveTo(x0, y0);

        for (let i = 1; i < pts.length; i += 1) {
          const prev = pts[i - 1];
          const curr = pts[i];
          const mx = vp.arenaX + (prev.x + curr.x) * 0.5 * vp.cellSize;
          const my = vp.arenaY + (prev.y + curr.y) * 0.5 * vp.cellSize;
          ctx.quadraticCurveTo(
            vp.arenaX + prev.x * vp.cellSize,
            vp.arenaY + prev.y * vp.cellSize,
            mx,
            my,
          );
        }
        ctx.lineTo(
          vp.arenaX + player.x * vp.cellSize,
          vp.arenaY + player.y * vp.cellSize,
        );
      };

      const pulse = reducedMotion ? 1 : 0.88 + Math.sin(time * 7 + player.numId) * 0.12;

      traceRibbon();
      ctx.strokeStyle = player.glowColor;
      ctx.globalAlpha = 0.32 * pulse;
      ctx.lineWidth = vp.cellSize * 1.75;
      ctx.stroke();

      traceRibbon();
      ctx.strokeStyle = player.color;
      ctx.globalAlpha = 0.94;
      ctx.lineWidth = vp.cellSize * 1.02;
      ctx.stroke();

      traceRibbon();
      ctx.strokeStyle = player.outline;
      ctx.globalAlpha = 0.82;
      ctx.lineWidth = vp.cellSize * 0.72;
      ctx.setLineDash([vp.cellSize * 0.55, vp.cellSize * 0.5]);
      ctx.lineDashOffset = reducedMotion ? 0 : -time * vp.cellSize * 6;
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }

  private drawPowerUps(
    ctx: CanvasRenderingContext2D,
    powerUps: readonly PowerUpItem[],
    vp: ArenaViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    for (const item of powerUps) {
      const px = vp.arenaX + item.x * vp.cellSize;
      const py = vp.arenaY + item.y * vp.cellSize;
      const pop = clamp(item.spawnAge / 0.28, 0, 1);
      const bob = reducedMotion ? 0 : Math.sin(time * 4 + item.id) * vp.cellSize * 0.14;
      const r = vp.cellSize * 1.38 * pop;
      const isFreeze = item.kind === 'freeze';
      const primary = isFreeze ? '#38BDF8' : '#FACC15';
      const light = isFreeze ? '#E0F2FE' : '#FEF9C3';

      ctx.save();
      ctx.translate(px, py + bob);

      ctx.fillStyle = primary;
      ctx.globalAlpha = 0.24;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.45, 0, TAU);
      ctx.fill();

      ctx.save();
      if (!reducedMotion) ctx.rotate(time * (isFreeze ? -1.4 : 1.8));
      ctx.globalAlpha = 0.88;
      ctx.strokeStyle = light;
      ctx.lineWidth = Math.max(1.5, vp.cellSize * 0.14);
      ctx.setLineDash([r * 0.55, r * 0.35]);
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.08, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      ctx.globalAlpha = 0.95;
      ctx.fillStyle = isFreeze ? '#082F49' : '#422006';
      ctx.strokeStyle = primary;
      ctx.lineWidth = Math.max(1.6, vp.cellSize * 0.16);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.86, 0, TAU);
      ctx.fill();
      ctx.stroke();

      if (isFreeze) {
        this.drawSnowflakeIcon(ctx, r * 0.54, light);
      } else {
        this.drawLightningIcon(ctx, r * 0.58, light);
      }

      ctx.restore();
    }
  }

  private drawSnowflakeIcon(
    ctx: CanvasRenderingContext2D,
    size: number,
    color: string,
  ): void {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.4, size * 0.2);
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i += 1) {
      ctx.save();
      ctx.rotate((i / 6) * TAU);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(size, 0);
      ctx.moveTo(size * 0.58, 0);
      ctx.lineTo(size * 0.84, -size * 0.28);
      ctx.moveTo(size * 0.58, 0);
      ctx.lineTo(size * 0.84, size * 0.28);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawLightningIcon(
    ctx: CanvasRenderingContext2D,
    size: number,
    color: string,
  ): void {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(size * 0.18, -size * 0.98);
    ctx.lineTo(-size * 0.62, size * 0.08);
    ctx.lineTo(-size * 0.04, size * 0.08);
    ctx.lineTo(-size * 0.24, size * 0.98);
    ctx.lineTo(size * 0.64, -size * 0.12);
    ctx.lineTo(size * 0.05, -size * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawCars(
    ctx: CanvasRenderingContext2D,
    players: readonly Player[],
    vp: ArenaViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    const spriteLen = vp.cellSize * 9.0;
    const spriteWid = spriteLen * (CAR_SPRITE_H / CAR_SPRITE_W);
    const halfLen = spriteLen * 0.5;
    const halfWid = spriteWid * 0.5;

    for (const player of players) {
      if (player.eliminated || player.respawnTimer > 0) continue;

      const px = vp.arenaX + player.x * vp.cellSize;
      const py = vp.arenaY + player.y * vp.cellSize;
      const theme = HYPERCAR_THEMES[player.numId] ?? HYPERCAR_THEMES[1];
      const sprite = this.carSprites?.get(player.numId);

      ctx.save();

      // Post-respawn invulnerability: blinking alpha + holographic shield ring
      if (player.invulnTimer > 0) {
        const blinkOn = reducedMotion ? true : Math.floor(time * 12) % 2 === 0;
        ctx.save();
        ctx.strokeStyle = '#FFFFFF';
        ctx.globalAlpha = blinkOn ? 0.88 : 0.35;
        ctx.lineWidth = Math.max(1.6, vp.cellSize * 0.15);
        ctx.setLineDash([vp.cellSize * 0.38, vp.cellSize * 0.24]);
        ctx.beginPath();
        ctx.arc(px, py, halfLen * 1.08, 0, TAU);
        ctx.stroke();
        ctx.restore();

        if (!blinkOn) {
          ctx.globalAlpha = 0.45;
        }
      }

      // Neon chassis underglow (blends primary body glow + contrasting neon accent)
      const underglow = ctx.createRadialGradient(px, py, halfWid * 0.15, px, py, halfLen * 1.18);
      underglow.addColorStop(0, theme.neonGlow);
      underglow.addColorStop(0.45, player.glowColor);
      underglow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.save();
      ctx.globalAlpha *= 0.46;
      ctx.fillStyle = underglow;
      ctx.beginPath();
      ctx.arc(px, py, halfLen * 1.18, 0, TAU);
      ctx.fill();
      ctx.restore();

      ctx.translate(px, py);
      ctx.rotate(player.heading);

      // Dual forward LED projector headlight beams
      if (player.frozenTimer <= 0) {
        const beamGrad = ctx.createLinearGradient(halfLen * 0.52, 0, halfLen * 2.25, 0);
        beamGrad.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
        beamGrad.addColorStop(0.35, `${theme.neonCore}33`);
        beamGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = beamGrad;
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(halfLen * 0.56, side * halfWid * 0.28);
          ctx.lineTo(halfLen * 2.25, side * halfWid * 0.85);
          ctx.lineTo(halfLen * 2.25, side * halfWid * 0.05);
          ctx.closePath();
          ctx.fill();
        }
      }

      // Twin Nitro afterburner shock-diamond flames shooting from rear diffuser exhausts
      if (player.boostTimer > 0) {
        const flicker = reducedMotion ? 1 : 0.84 + Math.sin(time * 42) * 0.22;
        const flameLen = halfLen * 0.92 * flicker;
        for (const side of [-1, 1]) {
          const ey = side * halfWid * 0.14;
          const ex = -halfLen * 0.76;

          ctx.fillStyle = '#FF7A00';
          ctx.beginPath();
          ctx.moveTo(ex, ey - halfWid * 0.13);
          ctx.lineTo(ex - flameLen, ey);
          ctx.lineTo(ex, ey + halfWid * 0.13);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#38BDF8';
          ctx.beginPath();
          ctx.moveTo(ex, ey - halfWid * 0.08);
          ctx.lineTo(ex - flameLen * 0.72, ey);
          ctx.lineTo(ex, ey + halfWid * 0.08);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.moveTo(ex, ey - halfWid * 0.04);
          ctx.lineTo(ex - flameLen * 0.42, ey);
          ctx.lineTo(ex, ey + halfWid * 0.04);
          ctx.closePath();
          ctx.fill();
        }
      }

      // Draw pre-rendered high-definition metallic cyber-hypercar sprite
      if (sprite) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(sprite, -halfLen, -halfWid, spriteLen, spriteWid);
      }

      // Translucent Crystalline Ice Block when Frozen (❄️)
      if (player.frozenTimer > 0) {
        ctx.fillStyle = 'rgba(125, 211, 252, 0.5)';
        ctx.strokeStyle = '#E0F2FE';
        ctx.lineWidth = Math.max(1.6, vp.cellSize * 0.15);
        ctx.beginPath();
        ctx.roundRect(
          -halfLen * 0.94,
          -halfWid * 0.78,
          spriteLen * 0.94,
          spriteWid * 0.78,
          vp.cellSize * 0.35,
        );
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
        ctx.lineWidth = Math.max(1.4, vp.cellSize * 0.13);
        ctx.beginPath();
        ctx.moveTo(-halfLen * 0.65, -halfWid * 0.52);
        ctx.lineTo(-halfLen * 0.15, -halfWid * 0.52);
        ctx.moveTo(-halfLen * 0.72, -halfWid * 0.24);
        ctx.lineTo(-halfLen * 0.36, -halfWid * 0.52);
        ctx.moveTo(halfLen * 0.28, halfWid * 0.5);
        ctx.lineTo(halfLen * 0.68, halfWid * 0.18);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private drawParticles(
    ctx: CanvasRenderingContext2D,
    particles: readonly Particle[],
    vp: ArenaViewport,
  ): void {
    if (particles.length === 0) return;
    ctx.save();
    for (const p of particles) {
      const px = vp.arenaX + p.x * vp.cellSize;
      const py = vp.arenaY + p.y * vp.cellSize;
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      const progress = 1 - alpha;
      const size = Math.max(1.2, p.size * vp.cellSize);

      if (p.kind === 'ring') {
        ctx.globalAlpha = alpha * 0.85;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.6, vp.cellSize * 0.16 * alpha);
        ctx.beginPath();
        ctx.arc(px, py, size + progress * vp.cellSize * 2.6, 0, TAU);
        ctx.stroke();
        continue;
      }

      if (p.kind === 'spark') {
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.2, size * 0.5);
        ctx.lineCap = 'round';
        const mag = Math.hypot(p.vx, p.vy) || 1;
        const tail = size * 2.5;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px - (p.vx / mag) * tail, py - (p.vy / mag) * tail);
        ctx.stroke();
        continue;
      }

      if (p.kind === 'frost') {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(p.rotation);
        ctx.globalAlpha = alpha * 0.9;
        ctx.fillStyle = p.color;
        ctx.fillRect(-size * 0.6, -size * 0.6, size * 1.2, size * 1.2);
        ctx.restore();
        continue;
      }

      ctx.globalAlpha = alpha * 0.92;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(px, py, size * (1 - progress * 0.38), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawStadiumFrame(
    ctx: CanvasRenderingContext2D,
    vp: ArenaViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    const radius = vp.cellSize * 3.0;
    const railW = Math.max(4, vp.cellSize * 0.62);
    const cs = vp.cellSize;

    ctx.save();

    // 1. Top & Bottom Diagonal-Striped Hazard Casing Beams (behind the hot-pink neon rails)
    const beamH = cs * 2.2;
    const beamInsetX = cs * 2.4;
    const beamW = Math.max(20, vp.arenaW - beamInsetX * 2);
    for (const isTop of [true, false]) {
      const by = isTop ? vp.arenaY - beamH * 0.92 : vp.arenaY + vp.arenaH - beamH * 0.08;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(vp.arenaX + beamInsetX, by, beamW, beamH, cs * 0.6);
      ctx.fillStyle = '#24082E';
      ctx.fill();
      ctx.clip();

      // Diagonal crimson/magenta stadium stripes (///)
      ctx.fillStyle = 'rgba(219, 39, 119, 0.32)';
      const stripeStep = cs * 2.4;
      for (let sx = vp.arenaX; sx < vp.arenaX + vp.arenaW + beamH; sx += stripeStep) {
        ctx.beginPath();
        ctx.moveTo(sx, by);
        ctx.lineTo(sx + stripeStep * 0.48, by);
        ctx.lineTo(sx - beamH * 0.8 + stripeStep * 0.48, by + beamH);
        ctx.lineTo(sx - beamH * 0.8, by + beamH);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      ctx.strokeStyle = '#50124E';
      ctx.lineWidth = Math.max(1, cs * 0.1);
      ctx.beginPath();
      ctx.roundRect(vp.arenaX + beamInsetX, by, beamW, beamH, cs * 0.6);
      ctx.stroke();
    }

    // 2. 3D Layered Hot-Pink / Magenta Neon Bumper Cushion Rail
    ctx.strokeStyle = '#9D0942';
    ctx.lineWidth = railW * 1.75;
    ctx.beginPath();
    ctx.roundRect(vp.arenaX, vp.arenaY, vp.arenaW, vp.arenaH, radius);
    ctx.stroke();

    ctx.strokeStyle = '#FF1470';
    ctx.lineWidth = railW * 1.25;
    ctx.shadowColor = '#FF1470';
    ctx.shadowBlur = cs * 1.6;
    ctx.beginPath();
    ctx.roundRect(vp.arenaX, vp.arenaY, vp.arenaW, vp.arenaH, radius);
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#FF94BE';
    ctx.lineWidth = railW * 0.36;
    ctx.beginPath();
    ctx.roundRect(vp.arenaX, vp.arenaY, vp.arenaW, vp.arenaH, radius);
    ctx.stroke();

    // 3. Left & Right Industrial Power-Gantry Side Walls with Lamps, Wires & Breaker Switches
    const gantryW = cs * 1.65;
    const gantryTop = vp.arenaY + cs * 3.4;
    const gantryH = Math.max(20, vp.arenaH - cs * 6.8);

    for (const isLeft of [true, false]) {
      const gx = isLeft
        ? vp.arenaX - gantryW * 0.96
        : vp.arenaX + vp.arenaW - gantryW * 0.04;
      const outerDir = isLeft ? -1 : 1;
      const outerEdgeX = isLeft ? gx : gx + gantryW;
      const centerX = gx + gantryW * 0.5;

      // Drop shadow under gantry
      ctx.fillStyle = 'rgba(6, 3, 22, 0.55)';
      ctx.beginPath();
      ctx.roundRect(gx + outerDir * cs * 0.22, gantryTop + cs * 0.2, gantryW, gantryH, cs * 0.45);
      ctx.fill();

      // Copper-terracotta outer rub-rail bumper pads
      ctx.fillStyle = '#B85D3B';
      ctx.strokeStyle = '#FDBA8C';
      ctx.lineWidth = Math.max(1, cs * 0.08);
      if (isLeft) {
        ctx.beginPath();
        ctx.roundRect(gx - cs * 0.36, vp.arenaY + vp.arenaH * 0.56, cs * 0.45, vp.arenaH * 0.24, cs * 0.2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.roundRect(gx + gantryW - cs * 0.09, vp.arenaY + vp.arenaH * 0.22, cs * 0.45, vp.arenaH * 0.24, cs * 0.2);
        ctx.fill();
        ctx.stroke();
      }

      // 3D Brushed Lilac-Steel Cylindrical Gantry Beam
      const beamGrad = ctx.createLinearGradient(gx, 0, gx + gantryW, 0);
      if (isLeft) {
        beamGrad.addColorStop(0, '#3D3575');
        beamGrad.addColorStop(0.38, '#A599E8');
        beamGrad.addColorStop(0.65, '#E4DFFF');
        beamGrad.addColorStop(1, '#584D96');
      } else {
        beamGrad.addColorStop(0, '#584D96');
        beamGrad.addColorStop(0.35, '#E4DFFF');
        beamGrad.addColorStop(0.62, '#A599E8');
        beamGrad.addColorStop(1, '#3D3575');
      }
      ctx.fillStyle = beamGrad;
      ctx.strokeStyle = '#2A2356';
      ctx.lineWidth = Math.max(1.2, cs * 0.1);
      ctx.beginPath();
      ctx.roundRect(gx, gantryTop, gantryW, gantryH, cs * 0.42);
      ctx.fill();
      ctx.stroke();

      // Top & bottom bolted end-collars on gantry
      ctx.fillStyle = '#4C438A';
      for (const cy of [gantryTop + cs * 0.7, gantryTop + gantryH - cs * 1.4]) {
        ctx.fillRect(gx + cs * 0.08, cy, gantryW - cs * 0.16, cs * 0.7);
      }

      // Looping loose pink/orange power cables snaking around the middle lamps
      const midY = vp.arenaY + vp.arenaH * 0.5;
      ctx.save();
      ctx.strokeStyle = '#FF6B9D';
      ctx.lineWidth = Math.max(1.3, cs * 0.14);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(outerEdgeX, midY - cs * 5.2);
      ctx.bezierCurveTo(
        outerEdgeX + outerDir * cs * 1.35,
        midY - cs * 3.4,
        outerEdgeX + outerDir * cs * 1.25,
        midY - cs * 1.0,
        centerX,
        midY - cs * 0.4,
      );
      ctx.moveTo(centerX, midY + cs * 0.6);
      ctx.bezierCurveTo(
        outerEdgeX + outerDir * cs * 1.15,
        midY + cs * 2.2,
        outerEdgeX + outerDir * cs * 1.05,
        midY + cs * 4.5,
        outerEdgeX,
        midY + cs * 5.8,
      );
      ctx.stroke();

      ctx.strokeStyle = '#FDBA74';
      ctx.lineWidth = Math.max(1, cs * 0.09);
      ctx.beginPath();
      ctx.moveTo(outerEdgeX, midY - cs * 3.8);
      ctx.quadraticCurveTo(
        outerEdgeX + outerDir * cs * 0.85,
        midY - cs * 2.0,
        outerEdgeX,
        midY - cs * 0.5,
      );
      ctx.stroke();
      ctx.restore();

      // Twin Glowing Warm-Amber Industrial Dome Lamps
      const lampPulse = reducedMotion ? 1 : 0.9 + Math.sin(time * 3.4 + (isLeft ? 0 : 1.6)) * 0.1;
      for (const offset of [-cs * 1.6, cs * 1.6]) {
        const ly = midY + offset;

        // Warm golden halo
        const halo = ctx.createRadialGradient(centerX, ly, cs * 0.1, centerX, ly, cs * 1.9);
        halo.addColorStop(0, `rgba(253, 224, 71, ${0.55 * lampPulse})`);
        halo.addColorStop(1, 'rgba(245, 158, 11, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(centerX, ly, cs * 1.9, 0, TAU);
        ctx.fill();

        // Brass socket ring
        ctx.fillStyle = '#78350F';
        ctx.beginPath();
        ctx.arc(centerX, ly, cs * 0.68, 0, TAU);
        ctx.fill();

        // Glowing amber-yellow bulb dome
        const bulbGrad = ctx.createRadialGradient(
          centerX - cs * 0.15,
          ly - cs * 0.15,
          cs * 0.08,
          centerX,
          ly,
          cs * 0.56,
        );
        bulbGrad.addColorStop(0, '#FFFFFF');
        bulbGrad.addColorStop(0.45, '#FEF08A');
        bulbGrad.addColorStop(1, '#F59E0B');
        ctx.fillStyle = bulbGrad;
        ctx.beginPath();
        ctx.arc(centerX, ly, cs * 0.56, 0, TAU);
        ctx.fill();
      }

      // Electrical Breaker Plate & Dual Red Knife-Switch Levers (upper-left & lower-right)
      const plateY = isLeft
        ? vp.arenaY + vp.arenaH * 0.31
        : vp.arenaY + vp.arenaH * 0.69;
      const plateW = gantryW * 0.86;
      const plateH = cs * 3.6;
      const plateX = centerX - plateW * 0.5;

      ctx.fillStyle = '#E2E8F0';
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = Math.max(1, cs * 0.08);
      ctx.beginPath();
      ctx.roundRect(plateX, plateY - plateH * 0.5, plateW, plateH, cs * 0.22);
      ctx.fill();
      ctx.stroke();

      // Corner rivets on breaker plate
      ctx.fillStyle = '#475569';
      for (const ry of [-plateH * 0.36, plateH * 0.36]) {
        for (const rx of [-plateW * 0.32, plateW * 0.32]) {
          ctx.beginPath();
          ctx.arc(centerX + rx, plateY + ry, cs * 0.1, 0, TAU);
          ctx.fill();
        }
      }

      // Two angled steel knife-switch levers with bright red handles
      for (const sIdx of [-1, 1]) {
        const baseX = centerX + sIdx * plateW * 0.2;
        const baseY = plateY + cs * 0.45;
        const tipX = baseX + outerDir * cs * 0.95;
        const tipY = baseY - (isLeft ? 1 : -1) * cs * 1.55;

        // Pivot slot
        ctx.fillStyle = '#1E293B';
        ctx.beginPath();
        ctx.arc(baseX, baseY, cs * 0.18, 0, TAU);
        ctx.fill();

        // Steel lever rod
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = Math.max(1.2, cs * 0.13);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(baseX, baseY);
        ctx.lineTo(tipX, tipY);
        ctx.stroke();

        // Bright red insulated grip handle at tip
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = Math.max(2, cs * 0.24);
        ctx.beginPath();
        ctx.moveTo(baseX + (tipX - baseX) * 0.58, baseY + (tipY - baseY) * 0.58);
        ctx.lineTo(tipX, tipY);
        ctx.stroke();
      }
    }

    // 4. Four Massive 3D Tire-Shrouded Corner Spotlight Turrets with Star Reflectors
    const corners: ReadonlyArray<{
      x: number;
      y: number;
      aimAngle: number;
      capColor: string;
      lensTint: string;
    }> = [
      {
        x: vp.arenaX + cs * 0.5,
        y: vp.arenaY + cs * 0.5,
        aimAngle: Math.PI * 0.25,
        capColor: '#FACC15',
        lensTint: '#FEF08A',
      },
      {
        x: vp.arenaX + vp.arenaW - cs * 0.5,
        y: vp.arenaY + cs * 0.5,
        aimAngle: Math.PI * 0.75,
        capColor: '#22D3EE',
        lensTint: '#BAE6FD',
      },
      {
        x: vp.arenaX + cs * 0.5,
        y: vp.arenaY + vp.arenaH - cs * 0.5,
        aimAngle: -Math.PI * 0.25,
        capColor: '#EF4444',
        lensTint: '#FECDD3',
      },
      {
        x: vp.arenaX + vp.arenaW - cs * 0.5,
        y: vp.arenaY + vp.arenaH - cs * 0.5,
        aimAngle: -Math.PI * 0.75,
        capColor: '#22C55E',
        lensTint: '#BBF7D0',
      },
    ];

    const podR = cs * 3.1;
    const beamAlpha = reducedMotion ? 0.11 : 0.1 + Math.sin(time * 2.2) * 0.025;

    for (const c of corners) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.aimAngle);

      // Volumetric diagonal stadium spotlight cone into the arena corner
      const coneGrad = ctx.createLinearGradient(podR * 0.3, 0, podR * 6.2, 0);
      coneGrad.addColorStop(0, `rgba(255, 250, 225, ${beamAlpha * 1.9})`);
      coneGrad.addColorStop(0.5, `rgba(255, 240, 200, ${beamAlpha * 0.65})`);
      coneGrad.addColorStop(1, 'rgba(255, 250, 225, 0)');
      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(podR * 0.2, -podR * 0.65);
      ctx.lineTo(podR * 6.2, -podR * 2.5);
      ctx.lineTo(podR * 6.2, podR * 2.5);
      ctx.lineTo(podR * 0.2, podR * 0.65);
      ctx.closePath();
      ctx.fill();

      // Turret drop shadow
      ctx.fillStyle = 'rgba(4, 2, 18, 0.65)';
      ctx.beginPath();
      ctx.arc(cs * 0.2, cs * 0.2, podR * 1.05, 0, TAU);
      ctx.fill();

      // Glowing Colored Rear Neon Cap / Fin on the back shoulder of the turret
      ctx.save();
      ctx.shadowColor = c.capColor;
      ctx.shadowBlur = cs * 1.8;
      ctx.fillStyle = c.capColor;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(1.2, cs * 0.12);
      ctx.beginPath();
      ctx.arc(-podR * 0.26, 0, podR * 0.86, Math.PI * 0.55, -Math.PI * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Chunky 3D Treaded Rubber Bumper-Tire Housing
      const tireGrad = ctx.createLinearGradient(-podR, -podR, podR, podR);
      tireGrad.addColorStop(0, '#3B4259');
      tireGrad.addColorStop(0.45, '#1D2130');
      tireGrad.addColorStop(1, '#0D1018');
      ctx.fillStyle = tireGrad;
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = Math.max(1.4, cs * 0.14);
      ctx.beginPath();
      ctx.ellipse(-podR * 0.05, 0, podR * 0.84, podR * 1.04, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();

      // Sculpted rubber tire-tread ribs across the shroud
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = Math.max(1.2, cs * 0.16);
      for (let t = -3; t <= 3; t += 1) {
        const ty = t * podR * 0.24;
        ctx.beginPath();
        ctx.moveTo(-podR * 0.66, ty);
        ctx.quadraticCurveTo(-podR * 0.2, ty * 1.06, podR * 0.12, ty);
        ctx.stroke();
      }

      // Recessed Chrome Oval Spotlight Bezel facing inward (+X)
      const bezelGrad = ctx.createLinearGradient(0, -podR * 0.85, 0, podR * 0.85);
      bezelGrad.addColorStop(0, '#E2E8F0');
      bezelGrad.addColorStop(0.5, '#64748B');
      bezelGrad.addColorStop(1, '#1E293B');
      ctx.fillStyle = bezelGrad;
      ctx.beginPath();
      ctx.ellipse(podR * 0.28, 0, podR * 0.52, podR * 0.88, 0, 0, TAU);
      ctx.fill();

      // Dark inner reflector bowl
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.ellipse(podR * 0.32, 0, podR * 0.42, podR * 0.76, 0, 0, TAU);
      ctx.fill();

      // Glowing Lens Core
      const lensGrad = ctx.createRadialGradient(
        podR * 0.34,
        0,
        podR * 0.06,
        podR * 0.34,
        0,
        podR * 0.72,
      );
      lensGrad.addColorStop(0, '#FFFFFF');
      lensGrad.addColorStop(0.55, c.lensTint);
      lensGrad.addColorStop(1, 'rgba(148, 163, 184, 0.35)');
      ctx.fillStyle = lensGrad;
      ctx.beginPath();
      ctx.ellipse(podR * 0.34, 0, podR * 0.36, podR * 0.68, 0, 0, TAU);
      ctx.fill();

      // 5-Pointed Star Chrome Reflector Facets inside the spotlight lens (★)
      ctx.save();
      ctx.translate(podR * 0.34, 0);
      ctx.scale(0.54, 1);
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = 'rgba(71, 85, 105, 0.55)';
      ctx.lineWidth = Math.max(1, cs * 0.08);
      ctx.beginPath();
      const outerStar = podR * 0.6;
      const innerStar = podR * 0.24;
      for (let i = 0; i < 10; i += 1) {
        const rStar = i % 2 === 0 ? outerStar : innerStar;
        const aStar = (i / 10) * TAU;
        const sx = Math.cos(aStar) * rStar;
        const sy = Math.sin(aStar) * rStar;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      ctx.restore();
    }

    ctx.restore();
  }
}




