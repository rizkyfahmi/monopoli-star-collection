import arenaUrl from './assets/arena.webp'
import rock1 from './assets/rock1.webp'
import rock2 from './assets/rock2.webp'
import rock3 from './assets/rock3.webp'
import rock4 from './assets/rock4.webp'
import rock5 from './assets/rock5.webp'
import type { PlayerColorInfo } from '../../src/utils/playerColors'
import { drawStickman } from '../minigame-03-petak-retak/drawStickman'
import { H, SHIPS, W, type State } from './engine'

const load = (src: string) => Object.assign(new Image(), { src })
const arenaImg = load(arenaUrl), rockImgs = [rock1, rock2, rock3, rock4, rock5].map(load)
const ready = (img: HTMLImageElement) => img.complete && img.naturalWidth > 0

type Ctx = CanvasRenderingContext2D
const INK = '#3b1d12'
const circle = (c: Ctx, x: number, y: number, r: number, fill: string | CanvasGradient) => {
  c.fillStyle = fill; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill()
}
/** Bola besi: hitam mengilap. */
function ironBall(c: Ctx, x: number, y: number, r: number) {
  const g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r)
  g.addColorStop(0, '#b9c2d0'); g.addColorStop(0.3, '#4a515e'); g.addColorStop(1, '#14161c')
  circle(c, x, y, r, g)
}
/** Bendera warna pemain di puncak tiang buritan (tinggi tiang sudah diproyeksikan seperti pada gambar). */
function flag(c: Ctx, x: number, y: number, color: string) {
  const path = new Path2D()
  path.moveTo(x, y); path.bezierCurveTo(x + 22, y - 12, x + 36, y + 10, x + 62, y - 2)
  path.lineTo(x + 48, y + 16); path.lineTo(x + 62, y + 34)
  path.bezierCurveTo(x + 36, y + 46, x + 22, y + 22, x, y + 32); path.closePath()
  c.fillStyle = color; c.fill(path)
  const shade = c.createLinearGradient(x, y, x + 62, y)
  shade.addColorStop(0, 'rgba(0,0,0,.3)'); shade.addColorStop(0.35, 'rgba(255,255,255,.3)')
  shade.addColorStop(0.7, 'rgba(0,0,0,.25)'); shade.addColorStop(1, 'rgba(255,255,255,.15)')
  c.fillStyle = shade; c.fill(path)
  c.strokeStyle = INK; c.lineWidth = 2; c.stroke(path)
}

/** Gambar arena lebih lebar dari dunia permainan. Di layar yang lebih lebar/tinggi lagi, lautnya dicerminkan. */
function drawSea(c: Ctx, viewW: number, viewH: number) {
  const BW = 3200, BH = 1800
  const nx = Math.max(0, Math.ceil((viewW - BW) / 2 / BW)), ny = Math.max(0, Math.ceil((viewH - BH) / 2 / BH))
  for (let i = -nx; i <= nx; i++) for (let j = -ny; j <= ny; j++) {
    c.save()
    c.translate(W / 2 + i * BW, H / 2 + j * BH)
    c.scale(i % 2 ? -1 : 1, j % 2 ? -1 : 1)
    c.drawImage(arenaImg, -BW / 2, -BH / 2, BW, BH)
    c.restore()
  }
}

export function draw(c: Ctx, s: State, colors: PlayerColorInfo[]) {
  const { width, height } = c.canvas
  // Sisakan sedikit ruang atas-bawah agar layar kapal tidak mepet tepi.
  const k = Math.min(width / W, height / (H + 40))
  c.setTransform(1, 0, 0, 1, 0, 0)
  c.fillStyle = '#17537f'; c.fillRect(0, 0, width, height)
  c.setTransform(k, 0, 0, k, (width - W * k) / 2, (height - H * k) / 2)
  if (ready(arenaImg)) drawSea(c, width / k, height / k)
  SHIPS.forEach((ship, i) => {
    // Tiang bendera berada 172 satuan ke arah buritan.
    const x = ship.x + Math.cos(ship.angle) * 172, y = ship.y + Math.sin(ship.angle) * 172
    flag(c, x, y - 71, colors[i]?.color ?? '#f5efe3')
  })
  for (const { x, y, r } of s.rocks) {
    const img = rockImgs[Math.floor(r * 7) % rockImgs.length]
    if (ready(img)) c.drawImage(img, x - r * 1.5, y - r * 1.5, r * 3, r * 3)
  }
  s.fighters.forEach((f, i) => {
    const p = colors[i]
    if (f.hp <= 0) {
      // Animasi gugur seperti minigame lain: terpelanting, berputar, lalu menghilang.
      const t = (s.elapsed - (f.outAt ?? -100)) / 0.9
      if (t >= 1) return
      const size = 1 - t * t
      c.save(); c.globalAlpha = size; c.translate(f.x, f.y)
      c.rotate(Math.atan2(f.dy, f.dx) + t * 4.2); c.scale(size, size)
      drawStickman(c, p as unknown as Parameters<typeof drawStickman>[1], 25, Math.sin(t * 26) * 0.6, 0.95, 1)
      c.restore()
      return
    }
    c.globalAlpha = f.safe > 0 && Math.floor(f.safe * 10) % 2 ? 0.4 : 1
    circle(c, f.x, f.y + 8, 22, 'rgba(0,0,0,.25)')
    // Cincin terang agar pemain (terutama hijau) tetap jelas di atas rumput.
    c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 3; c.beginPath(); c.arc(f.x, f.y, 30, 0, Math.PI * 2); c.stroke()
    c.save(); c.translate(f.x, f.y); c.rotate(Math.atan2(f.dy, f.dx))
    const look = f.flash > 0 ? { ...p, color: '#ffffff', deepColor: '#dbeafe' } : p
    drawStickman(c, look as unknown as Parameters<typeof drawStickman>[1], 25, Math.sin(f.walk), 0, f.pushing ? 1 : 0)
    if (f.reload === 0) ironBall(c, 14, 25, 8)
    c.restore()
    if (f.flash > 0) { c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.arc(f.x, f.y, 44 - f.flash * 80, 0, 7); c.stroke() }
    c.globalAlpha = 1
  })
  for (const b of s.balls) ironBall(c, b.x, b.y, 10)
}
