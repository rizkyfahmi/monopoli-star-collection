import { LayerCache } from './layerCache';

/**
 * Lapisan "sinematik" bersama: vinyet halus, cahaya lembut dari atas, dan butiran film tipis.
 * Semuanya dibuat SEKALI ke bitmap lalu disalin satu kali per frame, sehingga biayanya kecil.
 * Hanya dipanggil saat kualitas render penuh (perangkat kuat); perangkat lemah melewatinya.
 */
const layer = new LayerCache();
let grainTile: HTMLCanvasElement | null = null;

const buildGrain = (): HTMLCanvasElement | null => {
  if (typeof document === 'undefined') return null;
  if (grainTile) return grainTile;
  const size = 128;
  const tile = document.createElement('canvas');
  tile.width = size;
  tile.height = size;
  const g = tile.getContext('2d');
  if (!g) return null;
  const image = g.createImageData(size, size);
  // Derau deterministik (tanpa Math.random) agar tampilan konsisten antar sesi.
  let seed = 1337;
  for (let i = 0; i < image.data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const v = (seed >>> 24) & 255;
    image.data[i] = v;
    image.data[i + 1] = v;
    image.data[i + 2] = v;
    image.data[i + 3] = 11;
  }
  g.putImageData(image, 0, 0);
  grainTile = tile;
  return tile;
};

const paint = (g: CanvasRenderingContext2D, width: number, height: number): void => {
  const vignette = g.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.42, width / 2, height / 2, Math.hypot(width, height) * 0.58);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.34)');
  g.fillStyle = vignette;
  g.fillRect(0, 0, width, height);

  const light = g.createLinearGradient(0, 0, 0, height * 0.55);
  light.addColorStop(0, 'rgba(255,248,230,0.07)');
  light.addColorStop(1, 'rgba(255,248,230,0)');
  g.fillStyle = light;
  g.fillRect(0, 0, width, height * 0.55);

  const grain = buildGrain();
  if (grain) {
    const pattern = g.createPattern(grain, 'repeat');
    if (pattern) {
      g.fillStyle = pattern;
      g.fillRect(0, 0, width, height);
    }
  }
};

/** Gambar lapisan sinematik di atas seluruh canvas. Aman dipanggil setelah renderer.draw. */
export function drawCinematic(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (width <= 0 || height <= 0) return;
  ctx.save();
  ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  layer.draw(ctx, width, height, 'cinematic', (g) => paint(g, width, height));
  ctx.restore();
}

