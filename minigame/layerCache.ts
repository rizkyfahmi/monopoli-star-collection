/**
 * Cache lapisan canvas: menggambar elemen yang mahal tetapi (hampir) statis SEKALI ke canvas
 * luar-layar, lalu disalin dengan satu drawImage per frame.
 *
 * Contoh yang cocok: latar gradien layar penuh, vinyet, cahaya sekitar. Gradien radial layar
 * penuh yang digambar ulang 60x per detik adalah penyebab utama game patah-patah di HP lemah;
 * dengan cache, biayanya tinggal satu salinan bitmap.
 *
 * Animasi lambat (denyut cahaya) dibuat dari globalAlpha lapisan yang sama, bukan dengan
 * menggambar ulang gradiennya.
 */
export class LayerCache {
  private canvas: HTMLCanvasElement | null = null;
  private key = '';

  /**
   * Gambar lapisan ke `ctx` (koordinat CSS 0..width x 0..height, ctx sudah ber-skala dpr).
   * `paint` hanya dipanggil bila `key` atau ukuran/dpr berubah. `key` harus memuat semua yang
   * memengaruhi isi lapisan selain ukuran (mis. posisi papan).
   * Mengembalikan false bila canvas luar-layar tidak tersedia (mis. SSR) - panggil pemanggil boleh
   * menggambar langsung sebagai cadangan.
   */
  draw(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    key: string,
    paint: (g: CanvasRenderingContext2D) => void,
    alpha = 1,
    composite: GlobalCompositeOperation = 'source-over',
  ): boolean {
    if (typeof document === 'undefined' || width <= 0 || height <= 0) return false;
    const dpr = ctx.getTransform().a || 1;
    const pw = Math.max(1, Math.round(width * dpr));
    const ph = Math.max(1, Math.round(height * dpr));
    const fullKey = `${pw}x${ph}|${key}`;
    if (!this.canvas || this.key !== fullKey) {
      const canvas = this.canvas ?? document.createElement('canvas');
      if (canvas.width !== pw) canvas.width = pw;
      if (canvas.height !== ph) canvas.height = ph;
      const g = canvas.getContext('2d');
      if (!g) return false;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, pw, ph);
      g.setTransform(pw / width, 0, 0, ph / height, 0, 0);
      paint(g);
      this.canvas = canvas;
      this.key = fullKey;
    }
    if (alpha <= 0) return true;
    const prevAlpha = ctx.globalAlpha;
    const prevComposite = ctx.globalCompositeOperation;
    ctx.globalAlpha = prevAlpha * alpha;
    if (composite !== 'source-over') ctx.globalCompositeOperation = composite;
    ctx.drawImage(this.canvas, 0, 0, width, height);
    ctx.globalAlpha = prevAlpha;
    ctx.globalCompositeOperation = prevComposite;
    return true;
  }

  private regionCanvas: HTMLCanvasElement | null = null;
  private regionKey = '';

  /**
   * Seperti draw(), tetapi hanya untuk persegi (x, y, w, h) dalam koordinat ctx SAAT INI (boleh sudah
   * di-translate/scale). Cocok untuk lapisan yang tidak menutupi seluruh layar, mis. permukaan kolam:
   * bitmap-nya kecil sehingga biaya salin per frame juga kecil.
   */
  drawRegion(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    key: string,
    paint: (g: CanvasRenderingContext2D) => void,
    alpha = 1,
  ): boolean {
    if (typeof document === 'undefined' || w <= 0 || h <= 0) return false;
    const scale = ctx.getTransform().a || 1;
    const pw = Math.max(1, Math.round(w * scale));
    const ph = Math.max(1, Math.round(h * scale));
    const fullKey = `${pw}x${ph}|${key}`;
    if (!this.regionCanvas || this.regionKey !== fullKey) {
      const canvas = this.regionCanvas ?? document.createElement('canvas');
      if (canvas.width !== pw) canvas.width = pw;
      if (canvas.height !== ph) canvas.height = ph;
      const g = canvas.getContext('2d');
      if (!g) return false;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, pw, ph);
      g.setTransform(pw / w, 0, 0, ph / h, 0, 0);
      g.translate(-x, -y);
      paint(g);
      this.regionCanvas = canvas;
      this.regionKey = fullKey;
    }
    const prevAlpha = ctx.globalAlpha;
    ctx.globalAlpha = prevAlpha * alpha;
    ctx.drawImage(this.regionCanvas, x, y, w, h);
    ctx.globalAlpha = prevAlpha;
    return true;
  }
}

