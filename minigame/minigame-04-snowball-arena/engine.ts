import { defaultSeats, seatFor, type Seat } from '../../src/utils/playerSetup'

export const W = 1800, H = 1200, STEP = 1 / 60, MAX_HP = 5, MATCH_SECONDS = 150
/** Gugur dalam selang ini dianggap bersamaan (rematch). */
const TIE_WINDOW = 0.15, END_DELAY = 1.6
const SPEED = 240, BALL_SPEED = 660, BALL_LIFE = 0.8, RELOAD = 0.9, PR = 20, BR = 10

export const ISLAND = { x: 900, y: 600, r: 350 }
/** Jarak minimum antar tepi batu, dan antara batu dengan tepi pulau (diameter karakter = 40). */
export const ROCK_GAP = 64
/** Jarak pusat kapal ke pusat pulau. */
const SHIP_DIST = 495

export interface Rock { x: number; y: number; r: number }

/**
 * Kapal menyamping: lambung sejajar pantai. Koordinat lokal u = sepanjang kapal, v = ke arah pulau.
 * Urutan slot: P1 barat, P2 timur, P3 selatan, P4 utara.
 */
export const SHIPS = [-Math.PI / 2, Math.PI / 2, Math.PI, 0].map((angle) => ({
  angle,
  x: ISLAND.x + Math.round(Math.sin(angle)) * SHIP_DIST,
  y: ISLAND.y - Math.round(Math.cos(angle)) * SHIP_DIST,
}))
/** Area yang bisa diinjak dalam koordinat lokal kapal: [u, v, lebar, tinggi]. */
export const DECK = [-85, -62, 210, 124] as const
export const PLANK = [-30, 55, 60, 115] as const

const inRect = (u: number, v: number, [x, y, w, h]: readonly [number, number, number, number]) =>
  u >= x && u <= x + w && v >= y && v <= y + h

export const walkable = (x: number, y: number) =>
  Math.hypot(x - ISLAND.x, y - ISLAND.y) <= ISLAND.r ||
  SHIPS.some((s) => {
    const cos = Math.cos(s.angle), sin = Math.sin(s.angle)
    const u = (x - s.x) * cos + (y - s.y) * sin
    const v = -(x - s.x) * sin + (y - s.y) * cos
    return inRect(u, v, DECK) || inRect(u, v, PLANK)
  })

/** Batu acak. Karena semua celah >= ROCK_GAP, karakter selalu bisa lewat di antara batu. */
export function makeRocks(rand: () => number = Math.random): Rock[] {
  const rocks: Rock[] = []
  const count = 6 + Math.floor(rand() * 2)
  for (let tries = 0; rocks.length < count && tries < 2000; tries++) {
    const r = 34 + rand() * 30
    const d = Math.sqrt(rand()) * (ISLAND.r - ROCK_GAP - r)
    const a = rand() * Math.PI * 2
    const x = ISLAND.x + Math.cos(a) * d, y = ISLAND.y + Math.sin(a) * d
    if (rocks.every((k) => Math.hypot(k.x - x, k.y - y) >= k.r + r + ROCK_GAP)) rocks.push({ x, y, r })
  }
  return rocks.length < 6 ? makeRocks(rand) : rocks
}
const hitsRock = (rocks: Rock[], x: number, y: number, r: number) =>
  rocks.some((k) => Math.hypot(x - k.x, y - k.y) < k.r + r)

export interface Fighter {
  x: number; y: number; dx: number; dy: number; kx: number; ky: number
  hp: number; reload: number; safe: number; flash: number; pushing: boolean; walk: number
  /** Waktu pertandingan saat gugur; null selama masih hidup. */
  outAt: number | null
}
export interface Ball { x: number; y: number; vx: number; vy: number; life: number; owner: number }
export interface State {
  fighters: Fighter[]; balls: Ball[]; time: number; countdown: number; elapsed: number; ending: number
  winners: number[] | null; rematch: number[] | null; hits: number; rocks: Rock[]
  /** Indeks kapal (0..3 di SHIPS) tempat masing-masing pemain berlabuh. */
  shipOrder: number[]
}

const CORNER_COORD: Record<Seat, { x: number; y: number }> = {
  'top-left': { x: 0, y: 0 },
  'top-right': { x: W, y: 0 },
  'bottom-left': { x: 0, y: H },
  'bottom-right': { x: W, y: H },
}

/** Memasangkan tiap pemain ke kapal terdekat dengan sudut analog pilihannya (tanpa tabrakan slot). */
const assignShipsToSeats = (n: number): number[] => {
  const defaults = defaultSeats(n)
  const seats = Array.from({ length: n }, (_, i) => seatFor(`player-${i + 1}`, n) ?? defaults[i])
  const used = [false, false, false, false]
  const current = new Array<number>(n).fill(0)
  let bestOrder = Array.from({ length: n }, (_, i) => i)
  let bestCost = Number.POSITIVE_INFINITY

  const search = (idx: number, cost: number) => {
    if (cost >= bestCost) return
    if (idx === n) {
      bestCost = cost
      bestOrder = [...current]
      return
    }
    const corner = CORNER_COORD[seats[idx]]
    for (let s = 0; s < SHIPS.length; s++) {
      if (used[s]) continue
      used[s] = true
      current[idx] = s
      search(idx + 1, cost + Math.hypot(SHIPS[s].x - corner.x, SHIPS[s].y - corner.y))
      used[s] = false
    }
  }
  search(0, 0)
  return bestOrder
}

/** `only` diisi saat rematch: hanya pemain yang seri yang ikut lagi. */
export const createState = (n: number, only: number[] | null = null): State => {
  const shipOrder = assignShipsToSeats(n)
  return {
    fighters: Array.from({ length: n }, (_, i) => {
      const { x, y } = SHIPS[shipOrder[i]]
      const playing = !only || only.includes(i)
      return { x, y, dx: Math.sign(ISLAND.x - x), dy: Math.sign(ISLAND.y - y), kx: 0, ky: 0, walk: 0,
        hp: playing ? MAX_HP : 0, outAt: playing ? null : -100, reload: 0, safe: 2, flash: 0, pushing: false }
    }),
    balls: [], rocks: makeRocks(), time: MATCH_SECONDS, countdown: 3, elapsed: 0, ending: 0,
    winners: null, rematch: only, hits: 0, shipOrder,
  }
}

/** Menentukan pemenang setelah ronde selesai; bila seri, langsung mulai rematch. */
function finish(s: State) {
  const all = s.fighters.map((f, i) => ({ f, i }))
  let best = all.filter((p) => p.f.hp > 0)
  if (best.length > 1) { // waktu habis: HP terbanyak menang
    const top = Math.max(...best.map((p) => p.f.hp))
    best = best.filter((p) => p.f.hp === top)
  } else if (best.length === 0) {
    const last = Math.max(...all.map((p) => p.f.outAt ?? 0))
    best = all.filter((p) => (p.f.outAt ?? 0) >= last - TIE_WINDOW)
  }
  if (best.length > 1) Object.assign(s, createState(s.fighters.length, best.map((p) => p.i)))
  else s.winners = [best[0].i]
}

function move(rocks: Rock[], f: Fighter, mx: number, my: number) {
  const ok = (x: number, y: number) => walkable(x, y) && !hitsRock(rocks, x, y, PR)
  if (ok(f.x + mx, f.y + my)) { f.x += mx; f.y += my }
  else if (ok(f.x + mx, f.y)) f.x += mx
  else if (ok(f.x, f.y + my)) f.y += my
}

/** Satu langkah tetap. Lempar = lepaskan analog. */
export function update(s: State, inputs: { x: number; y: number }[]) {
  if (s.winners) return
  if (s.countdown > 0) { s.countdown -= STEP; return }
  s.elapsed += STEP
  s.time = Math.max(0, s.time - STEP)
  const over = s.fighters.filter((f) => f.hp > 0).length <= 1 || s.time === 0
  if (over) {
    s.ending += STEP
    if (s.ending > TIE_WINDOW) s.balls = []
    if (s.ending >= END_DELAY) { finish(s); return }
    if (s.time === 0) return
  }
  s.fighters.forEach((f, i) => {
    if (f.hp <= 0) return
    f.reload = Math.max(0, f.reload - STEP)
    f.safe = Math.max(0, f.safe - STEP)
    f.flash = Math.max(0, f.flash - STEP)
    const v = inputs[i]
    const len = Math.hypot(v.x, v.y)
    if (len > 0.25) {
      f.dx = v.x / len; f.dy = v.y / len; f.pushing = true
      const sp = SPEED * Math.min(1, len) * STEP
      move(s.rocks, f, f.dx * sp, f.dy * sp)
      f.walk += sp / 16
    } else if (f.pushing) {
      f.pushing = false
      if (f.reload === 0) {
        f.reload = RELOAD; f.safe = 0 // menyerang mengakhiri kebal
        s.balls.push({ x: f.x, y: f.y, vx: f.dx * BALL_SPEED, vy: f.dy * BALL_SPEED, life: BALL_LIFE, owner: i })
      }
    }
    move(s.rocks, f, f.kx * STEP, f.ky * STEP)
    f.kx *= 0.85; f.ky *= 0.85
  })
  s.balls = s.balls.filter((b) => {
    b.x += b.vx * STEP; b.y += b.vy * STEP; b.life -= STEP
    if (b.life <= 0 || hitsRock(s.rocks, b.x, b.y, BR)) return false
    const f = s.fighters.find((t, j) => j !== b.owner && t.hp > 0 && t.safe === 0 && Math.hypot(t.x - b.x, t.y - b.y) < PR + BR)
    if (!f) return true
    f.hp -= 1; f.flash = 0.25; f.kx = b.vx * 0.6; f.ky = b.vy * 0.6; s.hits += 1
    if (f.hp === 0) f.outAt = s.elapsed
    return false
  })
}
