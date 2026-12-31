import { hash, noise } from './rng'
import { H, SIZE, TOP, W, at } from './land'
import { canvas, pic, type Pic } from './art'
import { fenceKey, palmKey, houseKey, digKey } from './keys'
import { PH, PW, mix, pack, type Queue, type RGB } from './land-view'
import { COLS, ROWS, windOf, type Sand } from './sand'
import { wet, type Valley } from './sim'
import type { View } from './view'
import { cover } from './winter'

/** From the lit side of a pile to its shadow. */
const GRAINS: RGB[] = [[240, 208, 140], [229, 190, 120], [218, 176, 106], [202, 158, 92], [178, 134, 80], [146, 106, 68]]
const SNOW: RGB = [238, 241, 252]
/** Pixels a pile rises for every grain. */
const RISE = 0.42
/** Rows of tiles on the land, each painted on its own strip, with room above for what stands up out of it. */
const STRIPS = H - TOP
const OVER = 24
const TALL = 16 + OVER
const N = COLS * ROWS
/** More than this in a canal, and nothing runs past it. */
const SHUT = 6

/** Grains on their way from a shovel to wherever they land. */
interface Fly { x: number; y: number; tx: number; ty: number; t: number; tone: number }

/** The sand of the first age, drawn a grain at a time. Where it lies is decided in `sand.ts`, and it stays on the ground until somebody has really dug it away. */
export class SandView {
  /** How many grains are seen on each block, and how many there will be. */
  private readonly shown = new Int16Array(N)
  private readonly goal = new Int16Array(N)
  /** Blocks where that isn't the same yet, in no order. */
  private moving: number[] = []
  /** Tiles waiting for somebody with a shovel. */
  private held = new Set<number>()
  private readonly low: [Pic, CanvasRenderingContext2D] = canvas(PW, STRIPS * TALL)
  private readonly high: [Pic, CanvasRenderingContext2D] = canvas(PW, STRIPS * TALL)
  private readonly image = this.low[1].createImageData(PW, TALL)
  private readonly crest = this.low[1].createImageData(PW, TALL)
  private readonly paint = new Uint32Array(this.image.data.buffer)
  private readonly peaks = new Uint32Array(this.crest.data.buffer)
  private speck: Uint8Array | null = null
  private dirty = new Set<number>()
  private stands = new Uint8Array(STRIPS)
  private rounds = -1
  private since = 0
  private pace = 0.5
  private painted = 0
  private white = 0
  private hidden = ''
  private readonly mask = new Uint8Array(W * H)
  private readonly deep = new Float32Array(W * H)
  private fly: Fly[] = []
  constructor(private view: View) {}

  begin(v: Valley) {
    this.shown.fill(0)
    this.rounds = -1
    this.fly = []
    this.moving = []
    this.held.clear()
    this.hidden = ''
    for (let r = 0; r < STRIPS; r++) this.dirty.add(r)
    this.speck ??= Uint8Array.from({ length: PW * STRIPS * 16 }, (_, k) => Math.floor(noise('speck', k) * 256))
    if (!v.sand) return
    for (let i = 0; i < N; i++) this.shown[i] = v.sand.h[i]
    this.rounds = v.sand.rounds
    this.measure()
  }
  /** How deep it's seen to lie on a tile. */
  depth(i: number) { return this.deep[i] }
  /** Where a canal is seen to be full of it. */
  shut(v: Valley, n: number) { const k = v.sand ? v.canals[n].findIndex((c, k) => k < v.dug[n] && this.deep[at(...c)] > SHUT) : -1; return k < 0 ? 999 : k }
  /** Is anything still waiting to be dug out here? */
  waits(i: number) { return this.held.has(i) }

  private measure() {
    this.deep.fill(0)
    for (let b = 0, k = 0; b < ROWS; b++) { const row = ((b >> 3) + TOP) * W; for (let a = 0; a < COLS; a++, k++) if (this.shown[k]) this.deep[row + (a >> 3)] += this.shown[k] / 64 }
  }

  /** Brings what's seen closer to what is, no faster than the wind blows. */
  private follow(s: Sand, now: number, dt: number) {
    const crew = this.view.crew.now
    const held = new Set(s.dug.flatMap((o) => o.cells.map((c) => at(...c)).filter((i) => !crew.has(digKey(i, o.hour)))))
    // Whatever nobody got to is left to the wind.
    const free = [...this.held].filter((i) => !held.has(i) && s.dug.some((o) => crew.has(digKey(i, o.hour))))
    this.held = held
    if (s.rounds !== this.rounds || free.length) {
      if (s.rounds !== this.rounds) {
        this.pace = Math.max(0.15, Math.min(1500, (now - this.since) / 1000))
        this.since = now
        this.rounds = s.rounds
      }
      this.moving = []
      // In an order of its own each time, so that it never comes in rows.
      for (let k = 0, i = hash('order', s.rounds) % N; k < N; k++, i = (i + 15013) % N) {
        const tile = ((Math.floor(i / COLS) >> 3) + TOP) * W + ((i % COLS) >> 3)
        this.goal[i] = held.has(tile) ? this.shown[i] : s.h[i]
        if (this.goal[i] !== this.shown[i]) this.moving.push(i)
      }
      for (const i of free) this.shovel(i)
      this.measure()
    }
    for (let n = Math.ceil((this.moving.length * dt) / this.pace) + 1; n > 0 && this.moving.length; n--) this.move(this.moving.pop()!)
  }
  private move(i: number) {
    this.shown[i] = this.goal[i]
    const r = Math.floor(i / COLS) >> 3
    this.dirty.add(r)
    if (r && (Math.floor(i / COLS) & 7) === 0) this.dirty.add(r - 1)
  }
  /** Somebody has cleared this tile: what was on it flies off to the side. */
  private shovel(i: number) {
    const [x, y] = [i % W, Math.floor(i / W)]
    const many = Math.min(50, 12 + this.deep[i] * 5)
    for (let n = 0; n < many && this.fly.length < 400; n++) {
      const [u, w] = [noise('fx', i, n, this.rounds), noise('fy', i, n, this.rounds)]
      this.fly.push({ x: x * 16 + u * 16, y: y * 16 + 4 + w * 10, tx: x * 16 + 8 + (u - 0.5) * 34, ty: y * 16 + (n % 3 ? 20 + w * 9 : -2 - w * 8), t: -noise('ft', i, n) * 0.6, tone: n % 3 })
    }
    for (let b = 0; b < 8; b++) for (let a = 0; a < 8; a++) this.move(((y - TOP) * 8 + b) * COLS + x * 8 + a)
  }

  /** One strip of the land, from the back to the front, so that what's near hides what's behind it. */
  private strip(v: Valley, r: number) {
    const { shown, mask, paint, peaks } = this
    const wind = windOf(v)
    paint.fill(0)
    peaks.fill(0)
    let tall = 0
    const on = (a: number, b: number) => (a < 0 || a >= COLS || b < 0 || b >= ROWS || mask[((b >> 3) + TOP) * W + (a >> 3)] ? 0 : shown[b * COLS + a])
    const soft = (a: number, b: number) => (on(a, b) * 2 + on(a, b - 1) + on(a, b + 1)) / 4
    // Heights at every pixel, smooth between one block and the next.
    const high = (x: number, y: number) => {
      const [p, q] = [(x - 0.5) / 2, (y - 0.5) / 2]
      const [a, b] = [Math.floor(p), Math.floor(q)]
      const [u, w] = [p - a, q - b]
      return (on(a, b) * (1 - u) + on(a + 1, b) * u) * (1 - w) + (on(a, b + 1) * (1 - u) + on(a + 1, b + 1) * u) * w
    }
    const tones = GRAINS.map((c) => pack(mix(c, SNOW, Math.min(0.85, this.white))))
    for (let b = 0; b < 8; b++) for (let a = 0; a < COLS; a++) {
      const row = r * 8 + b
      // Most of the ground has nothing on it.
      if (!on(a, row) && !on(a - 1, row) && !on(a + 1, row) && !on(a, row - 1) && !on(a, row + 1)) continue
      const steep = ((soft(a + 2, row) - soft(a - 2, row)) * wind) / 8 - (on(a, row - 1) - on(a, row + 1)) * 0.03
      for (let e = 0; e < 2; e++) for (let c = 0; c < 2; c++) {
        const [x, y] = [a * 2 + c, row * 2 + e]
        const q = this.speck![y * PW + x] / 255
        const own = high(x + 0.5, y + 0.5)
        // Thin sand is a grain here and a grain there.
        if (own < 0.25 + q * 1.5) continue
        const lift = Math.min(OVER, Math.round(own * RISE))
        const tone = Math.max(0, Math.min(5, Math.round(2.6 - steep * 3.4 - Math.min(0.7, own * 0.03) + (q - 0.5) * 1.3)))
        const fall = Math.max(0, lift - Math.round(high(x + 0.5, y + 1.5) * RISE))
        for (let l = 0; l <= fall; l++) {
          const k = (b * 2 + e + OVER - lift + l) * PW + x
          if (k >= paint.length) break
          paint[k] = tones[l ? 3 + ((x + l) & 1) : tone]
          if (lift > 2) { peaks[k] = paint[k]; tall = 1 }
        }
      }
    }
    this.stands[r] = tall
    this.low[1].putImageData(this.image, 0, r * TALL)
    this.high[1].putImageData(this.crest, 0, r * TALL)
  }

  /** What lies flat, under everything that stands on the ground. */
  ground(v: Valley, now: number, dt: number, slow: number) {
    const s = v.sand
    if (!s) return
    this.follow(s, now, dt)
    const crew = this.view.crew.now
    const white = Math.round(Math.min(1, cover(v) * 1.1) * 8) / 8
    const hidden = v.phase === 'gold' || v.phase === 'flood' || v.phase === 'after' || v.high ? `${v.hour}:${Math.floor(now / 700)}` : ''
    if (white !== this.white || hidden !== this.hidden) {
      if (white !== this.white) for (let r = 0; r < STRIPS; r++) this.dirty.add(r)
      this.white = white
      this.hidden = hidden
      // Nothing is left of it in the moat and the pools, or under water.
      for (let i = TOP * W; i < W * H; i++) { const m = hidden && (crew.pond(i) || wet(v, i)) ? 1 : 0; if (m !== this.mask[i]) { this.mask[i] = m; this.dirty.add(Math.floor(i / W) - TOP) } }
    }
    // A slow tablet paints one strip at a time.
    const first = this.dirty.size === STRIPS
    if (first || now - this.painted > (slow > 1 ? 160 : 0)) {
      this.painted = now
      let left = first ? STRIPS : slow > 1 ? 1 : 4
      for (const r of this.dirty) { if (!left--) break; this.dirty.delete(r); this.strip(v, r); this.dirtyDepth = true }
    }
    if (this.dirtyDepth && now - this.measured > 500) { this.dirtyDepth = false; this.measured = now; this.measure() }
    for (let r = 0; r < STRIPS; r++) this.lay(this.low[0], r)
  }
  private dirtyDepth = false
  private measured = 0
  private lay(from: Pic, r: number) { this.view.g.drawImage(from, 0, r * TALL, PW, TALL, 0, (r + TOP) * 16 - OVER, PW, TALL) }
  /** Plants stick out until it's higher than they are. */
  plants(tall: Map<number, string>) {
    for (const [i, art] of tall) {
      const lift = Math.round(this.deep[i] * RISE * 1.4)
      if (this.deep[i] > 0.2 && lift < 13 && !this.mask[i]) this.view.g.drawImage(pic(art), 0, 0, 16, 16 - lift, (i % W) * 16, Math.floor(i / W) * 16, 16, 16 - lift)
    }
  }

  /** What stands up: dunes, fences, and whatever they've left behind. */
  feed(v: Valley, queue: Queue) {
    const s = v.sand
    if (!s) return
    const g = this.view.g
    const crew = this.view.crew.now
    for (let r = 0; r < STRIPS; r++) if (this.stands[r]) queue.push({ y: (r + TOP) * 16 + 2, draw: () => this.lay(this.high[0], r) })
    s.fences.forEach((f, n) => {
      f.cells.forEach(([x, y], k) => { if (crew.has(fenceKey(n, k)) && !crew.golden(at(x, y))) queue.push({ y: y * 16 + 15, draw: () => this.reeds(x * 16 + 6, y * 16) }) })
      f.palms.forEach(([x, y], k) => { if (crew.has(palmKey(n, k)) && !crew.golden(at(x, y))) queue.push({ y: y * 16 + 15, draw: () => g.drawImage(pic('T0,18'), x * 16, y * 16 - 1) }) })
    })
    for (const o of s.relics) if (o.state === 'found' && !crew.golden(o.i)) { const [x, y] = [(o.i % W) * 16, Math.floor(o.i / W) * 16]; queue.push({ y: y + 13, draw: () => g.drawImage(pic(noise(v.seed, 'relic', o.i) < 0.5 ? 'T6,5' : 'T6,1'), 0, 0, 16, 13, x, y + 2, 16, 13) }) }
    for (const o of s.lost) {
      const p = v.plots[o.plot]
      if (crew.golden(at(p.x, p.y + 1)) || v.houses.some((h) => h.plot === o.plot && crew.house(houseKey(h.plot, h.since)) >= 0)) continue
      queue.push({ y: p.y * 16 + 31, draw: () => g.drawImage(pic(o.plot % 2 ? 'T7,2' : 'T6,2'), p.x * 16, p.y * 16, 32, 32) })
    }
    if (crew.trapped !== null) {
      // One arm, waving.
      const [x, y] = [(crew.trapped % W) * 16 + 7, Math.floor(crew.trapped / W) * 16 - 4]
      const lean = Math.floor(this.view.last / 500) % 2
      queue.push({ y: y + 24, draw: () => { g.fillStyle = 'rgb(44,34,66)'; g.fillRect(x - 1, y + 2, 5, 9); g.fillRect(x - 2 + lean, y - 3, 6, 6); g.fillStyle = 'rgb(206,66,66)'; g.fillRect(x, y + 3, 3, 8); g.fillStyle = 'rgb(244,208,150)'; g.fillRect(x - 1 + lean, y - 2, 4, 4) } })
    }
  }
  /** Reeds woven between posts, seen from the end. */
  private reeds(x: number, y: number) {
    const g = this.view.g
    const put = (c: string, a: number, b: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(x + a, y + b, w, h) }
    for (let b = -10; b < 16; b += 2) { put((b >> 1) % 2 ? 'rgb(204,150,82)' : 'rgb(170,116,66)', 0, b, 4, 2); put('rgb(96,58,44)', 4, b, 1, 2) }
    put('rgb(112,68,46)', -1, -13, 5, 5)
    put('rgb(150,96,60)', -1, -14, 5, 2)
  }

  /** The way up the unfinished pyramid: a bank of sand that turns back and forth across its face. This is where it's `up` pixels off the ground. */
  climb(v: Valley, up: number): [number, number] {
    const [w, h] = SIZE[v.site.kind]
    const [left, base] = [v.site.x * 16, (v.site.y + h) * 16 - 2]
    // Each leg goes from one edge to the other, and there's less room the higher it gets.
    for (let leg = 0, y = 0; ; leg++) {
      const edge = (q: number) => 10 + q * 0.5
      const across = Math.max(14, w * 16 - edge(y) - edge(y + 20))
      const gain = across * SLOPE
      if (up <= gain || leg > 20) {
        const go = Math.min(1, up / gain)
        const x = left + edge(y) + across * go
        return [leg % 2 ? 2 * left + w * 16 - x : x, base - y - up]
      }
      up -= gain
      y += gain
    }
  }
  private bank: { key: string; pic: Pic } | null = null
  /** As much of it as has been carried there. Painted again only when there's more or less of it. */
  ramp(v: Valley, rise: number) {
    if (rise < 5) return
    const key = `${v.seed}:${v.site.x},${v.site.y}:${Math.round(rise)}`
    if (this.bank?.key !== key) {
      const [pic, g] = canvas(PW, PH)
      let last = -1
      for (let up = 0; up <= rise; up += SLOPE) {
        const [x, y] = this.climb(v, up).map(Math.round) as [number, number]
        if (last === x) continue
        last = x
        const q = noise('ramp', x, y)
        for (let b = 0; b < 9; b++) {
          const c = b < 1 ? GRAINS[0] : b < 4 ? GRAINS[q + b * 0.2 < 0.5 ? 1 : 2] : b < 8 - q * 3 ? GRAINS[noise('rb', x, b) < 0.5 ? 3 : 4] : GRAINS[5]
          g.fillStyle = `rgb(${c.join()})`
          g.fillRect(x, y - 3 + b, 1, 1)
        }
      }
      this.bank = { key, pic }
    }
    this.view.g.drawImage(this.bank.pic, 0, 0)
  }

  /** What's flying off the shovels. */
  air(dt: number) {
    const g = this.view.g
    this.fly = this.fly.filter((f) => {
      f.t += dt * 1.7
      if (f.t < 0) return true
      if (f.t >= 1) return false
      g.fillStyle = `rgb(${GRAINS[f.tone].join()})`
      g.fillRect(Math.round(f.x + (f.tx - f.x) * f.t), Math.round(f.y + (f.ty - f.y) * f.t - Math.sin(f.t * Math.PI) * 13), 1, 1)
      return true
    })
  }
}
/** Pixels up for each one across. */
export const SLOPE = 0.42
