import { hash, noise } from '../core/rng'
import { H, SIZE, TOP, W, at, ring, type Cell } from '../wonders/land'
import { ART, Standing } from '../wonders/view'
import { canvas, pic, type Pic } from '../view/art'
import { clearKey, fieldKey, graveKey, houseKey, roadKey } from './crew'
import { DAY, crop, living, type Valley } from './sim'
import { joined, trailKey } from './trails'
import type { View } from './view'
import type { Walker, Walkers } from './walkers'

export const PW = W * 16
export const PH = H * 16
/** The ground is painted in blocks of two pixels. */
export const GW = PW / 2
export const GH = PH / 2
export const N = W * H
export type RGB = number[]
export const mix = (a: RGB, b: RGB, t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
export const pack = (c: RGB, m = 1) => (255 << 24) | (Math.min(255, Math.round(c[2] * m)) << 16) | (Math.min(255, Math.round(c[1] * m)) << 8) | Math.min(255, Math.round(c[0] * m))
export const smooth = (k: string, x: number, y: number, z: number) => {
  const [a, b] = [Math.floor(x / z), Math.floor(y / z)]
  let [u, v] = [x / z - a, y / z - b]
  u = u * u * (3 - 2 * u)
  v = v * v * (3 - 2 * v)
  return (noise(k, a, b) * (1 - u) + noise(k, a + 1, b) * u) * (1 - v) + (noise(k, a, b + 1) * (1 - u) + noise(k, a + 1, b + 1) * u) * v
}
export const seg = (x: number, y: number, ax: number, ay: number, bx: number, by: number) => { const [u, v] = [bx - ax, by - ay]; const t = Math.max(0, Math.min(1, ((x - ax) * u + (y - ay) * v) / (u * u + v * v || 1))); return Math.hypot(x - ax - u * t, y - ay - v * t) }
/** The mountains along the top, as they are when nothing has happened to them. The big one is a mountain of fire, asleep. */
export function mountains(kind: 'bare' | 'white' | 'dry' = 'bare'): Pic {
  const [p, m] = canvas(PW, TOP * 16)
  const [far, near] = { bare: [[7, 26], [7, 20]], white: [[5, 24], [5, 18]], dry: [[7, 24], [7, 18]] }[kind]
  for (let y = 0; y < 2; y++) for (let x = 0; x < W; x++) { m.fillStyle = 'rgb(20,18,26)'; m.fillRect(x * 16, y * 16, 16, 16); m.drawImage(pic(`T${far[0] + (x % 2)},${far[1] + (y % 2)}`), x * 16, y * 16) }
  m.fillStyle = 'rgb(58,60,70)'
  m.fillRect(0, 32, PW, 32)
  for (let x = 0; x < W; x += 2) { if ([8, 18, 24, 26, 28].includes(x)) continue; for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) m.drawImage(pic(`T${near[0] + a},${near[1] + b}`), (x + a) * 16, 32 + b * 16) }
  for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) m.drawImage(pic(`T${near[0] + a},${near[1] + b}`), 25 * 16 + a * 32, b * 32 + 2, 32, 32)
  return p
}
/** A puff of smoke or cloud, lit from above, in four colors from light to dark. */
export function cloud(cols: RGB[], r: number): Pic {
  const [p, g] = canvas(r * 2 + 4, r * 2 + 4)
  for (let y = -r; y < r; y += 2) for (let x = -r; x < r; x += 2) {
    const e = Math.hypot((x + 1) / r, (y + 1) / (y < 0 ? r * 0.9 : r * 0.66)) + (noise('pf', r, x + 40, y + 40) - 0.5) * 0.1
    if (e > 1) continue
    const c = y > r * 0.42 ? cols[3] : y > r * 0.2 ? cols[2] : y < -r * 0.1 && e > 0.72 ? cols[0] : cols[1]
    g.fillStyle = `rgb(${c.map(Math.round).join()})`
    g.fillRect(x + r + 2, y + r + 2, 2, 2)
  }
  return p
}
export type Queue = { y: number; draw: () => void }[]

/** What people hold up while they carry it, and what they bring along to each kind of work. */
const LOADS: Record<string, string> = { pail: '=pail', stone: 'T0,30@BgbhIW', sand: '=sack@NSnN', glass: 'T0,30@BIbB' }
const BRING: Record<string, string> = { brick: 'T0,30', kiln: 'T0,30', raft: 'T8,28', pane: 'T0,30@BIbB', mend: 'T0,30@BIbB', lantern: '=sack', dike: 'T0,30', fill: 'T0,30', bridge: 'T8,28', stake: 'T8,28', house: 'T8,28', raise: 'T8,28', patch: 'T8,28', field: '=sack', scrub: '=pail', plant: '=sack' }

/** What the ages on foot have in common to draw: ground made of blocks, whatever flows over it, the old wonder coming down, and the people. */
export abstract class LandView<C extends Walkers = Walkers> {
  abstract crew: C
  /** The ground, in blocks, and which of them are lava just now: how deep in it each block is, or 9 for none. */
  protected low: Pic
  protected g2: CanvasRenderingContext2D
  protected image: ImageData
  protected paint32: Uint32Array
  protected deep = new Float32Array(GW * GH).fill(9)
  /** Which way the lava runs in each block. */
  protected run = new Int8Array(GW * GH * 2)
  protected plates: Float32Array | null = null
  protected warm: number[] = []
  protected looked = -9
  protected flowed = -9
  /** Pebbles, crops and rubble, on their own layer. */
  protected bits: Pic
  protected bg: CanvasRenderingContext2D
  protected ringed: Standing | null = null
  protected ruin: { key: string; pic: Pic } | null = null
  protected down = 0
  protected fall = -1
  protected landing: { i: number; t: number; hid: boolean }[] | null = null
  protected cover = new Set<number>()
  settled = false
  protected shake = -1
  /** What the years have done to the colors of the old wonder. */
  protected abstract soil(g: CanvasRenderingContext2D, w: number, h: number): void
  constructor(protected view: View) {
    [this.low, this.g2] = canvas(GW, GH);
    [this.bits, this.bg] = canvas(PW, PH)
    this.image = this.g2.createImageData(GW, GH)
    this.paint32 = new Uint32Array(this.image.data.buffer)
  }
  /** Where the fire is, or null if it can't burn now. */
  protected abstract fire(v: Valley): Cell | null

  /** A new valley. */
  protected clear(v: Valley) {
    this.warm = []
    this.deep.fill(9)
    this.looked = this.flowed = -9
    this.bg.clearRect(0, 0, PW, PH)
    this.ringed = v.fell === null ? new Standing(v.old!) : null
    this.ruin = null
    this.down = v.fallen
    this.fall = -1
    this.landing = null
    this.settled = v.fell !== null
    this.cover = new Set(this.settled ? v.rubble.map((c) => at(...c)) : [])
    this.shake = -1
    this.fieldAt.clear()
    v.farms.forEach((f, n) => f.cells.forEach((c, k) => this.fieldAt.set(at(...c), [n, k])))
    this.view.ruined = v.old!.kind
  }
  /** People whose bodies, dust and work show up on the map. */
  protected watch(crew: C) {
    crew.dark = this.view.dark
    crew.onLoss = (w) => this.view.losses.push({ x: w.x * 16, y: w.y * 16 - 3, t: 0, look: `C5,${w.look}`, big: 1, how: 'dies' })
    crew.onDig = (x, y) => this.view.billows.push({ x: x * 16 + 8, y: y * 16 + 13, t: 1, n: hash('dig', x, y) % 2 })
  }
  /** Is it on the screen yet? Null if it's something only one age has. */
  protected seen(v: Valley, what: string, n: string | undefined): boolean | null {
    const { crew } = this
    if (what === 'house') { const h = v.houses.find((o) => o.plot === Number(n)); return !!h && crew.house(houseKey(h.plot, h.since)) >= 0 }
    if (what === 'field') return crew.has(fieldKey(Number(n), 0))
    if (what === 'joined') return v.houses.slice(0, 4).every((h) => joined(v, h.plot, (key) => crew.has(key)))
    if (what === 'quarry') return crew.workers.some((w) => (w.job?.what === 'cut' && w.working) || w.load === 'stone')
    if (what === 'store') return crew.stock === 0
    if (what === 'picked') return crew.picked.size > 3
    if (what === 'berries') return crew.regrown || !crew.picked.size
    if (what === 'dying' || what === 'green') return v.farms.some((f) => f.cells.some((_, k) => { const c = crop(v, f, k); return what === 'dying' ? c === 'dead' : typeof c === 'number' && c > 0.1 }))
    if (what === 'alight') return crew.brigade.caught
    if (what === 'shelter') return crew.workers.some((w) => !w.hidden)
    if (what === 'rubble') return this.settled
    if (what === 'clear') return v.rubble.some((c) => crew.has(clearKey(at(...c))))
    if (what === 'leave') return crew.leaving
    return null
  }

  // ---- The ground -----------------------------------------------------------
  /** Plates of crust drifting along on the lava. They move a block at a time, four times a second at most. */
  protected flow(now: number) {
    if (!this.warm.length || now - this.flowed < 260) return
    this.flowed = now
    this.plates ??= Float32Array.from({ length: 128 * 128 }, (_, k) => {
      const [x, y] = [(k & 127) / 8, (k >> 7) / 8]
      const wrap = (id: string, z: number, s: number) => { const n = 16 / z; const [a, b] = [x / z, y / z]; const [i, j] = [Math.floor(a), Math.floor(b)]; let [u, w] = [a - i, b - j]; u = u * u * (3 - 2 * u); w = w * w * (3 - 2 * w); const f = (p: number, q: number) => noise(id, p % n, q % n); return ((f(i, j) * (1 - u) + f(i + 1, j) * u) * (1 - w) + (f(i, j + 1) * (1 - u) + f(i + 1, j + 1) * u) * w) * s }
      return wrap('plate', 1, 0.65) + wrap('pl2', 0.5, 0.35)
    })
    const t = Math.floor(now / 1100)
    let [x0, y0, x1, y1] = [GW, GH, 0, 0]
    for (const k of this.warm) {
      const l = this.deep[k]
      const [a, b] = [k % GW, (k / GW) | 0]
      const n = this.plates[((b - ((this.run[k * 2 + 1] * t) >> 1)) & 127) * 128 + ((a - ((this.run[k * 2] * t) >> 1)) & 127)]
      const c = this.molten(k)
      this.paint32[k] = l > -0.13 ? c[0] : n > 0.61 ? c[1] : n > 0.53 ? c[2] : l < -0.26 && n < 0.4 ? c[3] : c[4]
      if (a < x0) x0 = a
      if (a > x1) x1 = a
      if (b < y0) y0 = b
      if (b > y1) y1 = b
    }
    this.g2.putImageData(this.image, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1)
  }

  /**
   * Every bit of path and road there is, as lines from tile to tile: both ends,
   * how wide it is, and which tile it's on. Feet wear a path wider over the days.
   */
  protected trod(v: Valley, say: (x: number, y: number, r: number, word: string) => void): number[][] {
    const { crew } = this
    const out: number[][] = []
    const line = (cells: Cell[], key: (k: number) => string, id: string, age: number) => cells.forEach(([x, y], k) => {
      if (!crew.has(key(k))) return
      const j = k + 1 < cells.length && crew.has(key(k + 1)) ? k + 1 : k
      out.push([x + 0.5, y + 0.5, cells[j][0] + 0.5, cells[j][1] + 0.5, 0.2 + age * 0.035, at(x, y)])
      say(x, y, 1, `t${id}.${k}${j > k}${age}`)
    })
    for (const o of v.trails ?? []) line(o.cells, (k) => trailKey(o.to, k), o.to, Math.min(4, Math.floor((v.hour - o.since) / DAY)))
    v.roads.forEach((r, n) => line(r, (k) => roadKey(n, k), `r${n}`, 3))
    return out
  }
  /** Bright rim, and four shades of crust, for the block at this place. */
  protected abstract molten(k: number): readonly number[]
  protected fieldAt = new Map<number, [number, number]>()

  // ---- What stands on it ----------------------------------------------------
  /** Woodpiles and barrels beside the houses, as they turn up. */
  protected yards(v: Valley, put: (name: string, x: number, y: number, z?: number) => void) {
    const { crew } = this
    for (const h of v.houses) if (!crew.stripped(h.plot)) v.plots[h.plot].yard.forEach((o, k) => { if (v.hour - h.since > (k + 1) * 14 && crew.house(houseKey(h.plot, h.since)) === 1 && this.deep[(o.y * 8 + 4) * GW + o.x * 8 + 4] === 9 && !this.cover.has(at(o.x, o.y)) && !crew.pool[at(o.x, o.y)]) put(o.what, o.x * 16, o.y * 16) })
  }
  /** Pale stone, since the ground is dark in both of these ages. */
  protected graves(v: Valley, put: (name: string, x: number, y: number, z?: number) => void) {
    v.yard.forEach((dug, n) => { if (this.crew.has(graveKey(n)) && !this.crew.pool[at(...v.graves[n])]) { const [x, y] = v.graves[n]; const days = (v.hour - dug) / DAY; put(`${days < 9 ? 'T3,2' : days < 20 ? 'T4,2' : noise('stone', n) < 0.6 ? 'T3,3' : 'T4,3'}@bBBI`, x * 16 + (hash('gx', n) % 5) - 2, y * 16 - 2) } })
  }
  /** The fire they share, or in hard times the empty pot. */
  protected hearth(v: Valley, put: (name: string, x: number, y: number, z?: number) => void, frame: number, starving: number) {
    const spot = this.fire(v)
    if (!spot || (v.wild ? v.phase === 'flood' || v.wild.dry > 0 : v.phase !== 'grow' && v.phase !== 'build') || !living(v).length || this.cover.has(at(...spot))) return
    const [x, y] = spot
    if (starving > 0.6) { put('T4,28@BgbakabarrRr', x * 16 - 4, y * 16 - 10, 24); return }
    put(`A${frame},19`, x * 16, y * 16)
    this.view.lamp(x * 16 + 8, y * 16 + 6, 62, 1)
  }

  // ---- The old ring ------------------------------------------------------------
  protected crumble(v: Valley, queue: Queue, now: number, dt: number) {
    if (this.settled) return
    const { view } = this
    const old = v.old!
    const [w, h] = SIZE[old.kind]
    if (v.fell !== null && this.fall < 0) { this.fall = 0; this.shake = 0 }
    const from = this.down
    this.down += Math.min(v.fallen - this.down, dt * (v.fell !== null ? 0.24 : 0.02))
    const lost = this.ringed!.update(1, this.down, 0)
    const z = ART[old.kind].scale * 2
    const [X, Y] = [old.x * 16, old.y * 16]
    for (const o of lost.slice(0, 40)) view.falling.push({ kind: old.kind, s: o, x: X + o.x * z, y: Y + o.y * z, vx: (noise(o.x, o.y, now) - 0.5) * 46 + (v.fell !== null ? v.way * (14 + noise(o.x, now) * 50) : 0), vy: -12 - noise(o.y, now) * 26, floor: Y + h * 16 - 4 + noise(now, o.x) * 10 })
    if (v.fell !== null) {
      this.fall += dt
      for (let n = 0; n < Math.min(5, dt * 70 + noise('puffs', now)); n++) view.billows.push({ x: (old.x + noise('bx', n, now) * w + v.way * noise('bw', n, now) * 3) * 16, y: (old.y + h - noise('by', n, now) * h * 0.8) * 16, t: 0, n })
      this.landing ??= v.rubble.map(([x, y]) => ({ i: at(x, y), t: 0.45 + ring(old, x, y) * 0.26 + noise('lands', x, y) * 0.6, hid: false }))
      this.landing = this.landing.filter((o) => {
        o.t -= dt
        const [x, y] = [(o.i % W) * 16 + 8, Math.floor(o.i / W) * 16 + 8]
        if (!o.hid && o.t < 0.4) { o.hid = true; for (let n = 0; n < 3; n++) view.billows.push({ x: x + (noise('ox', o.i, n) - 0.5) * 14, y: y + 3 + (noise('oy', o.i, n) - 0.5) * 12, t: 0, n: hash('tone', o.i, n) % 12, thick: true }) }
        if (o.t > 0) return true
        this.cover.add(o.i)
        this.looked = -9
        return false
      })
      if (this.down > 0.985 && !this.landing.length) { this.settled = true; this.ringed = null; this.cover = new Set(v.rubble.map((c) => at(...c))); return }
    } else if (this.down > from + 1e-5 && noise('bit', now) < 0.25) view.billows.push({ x: (old.x + noise('bx', now) * w) * 16, y: (old.y + h - 0.6) * 16, t: 0, n: 1 })
    // Drawn from a copy, made again only when a piece has gone.
    const key = `${Math.floor(this.down * 400)}`
    if (this.ruin?.key !== key) {
      const [p, g] = this.ruin ? [this.ruin.pic, this.ruin.pic.getContext('2d')!] : canvas(w * 16, h * 16)
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.globalCompositeOperation = 'source-over'
      g.clearRect(0, 0, p.width, p.height)
      g.translate(-X, -Y)
      this.ringed!.draw(g)
      g.setTransform(1, 0, 0, 1, 0, 0)
      this.soil(g, p.width, p.height)
      this.ruin = { key, pic: p }
    }
    const p = this.ruin.pic
    queue.push({ y: Y + h * 16 - 10, draw: () => view.g.drawImage(p, X, Y) })
  }

  /** One stroke. It comes up quickly and dies away over a second or two, and never flickers. */
  protected bolt(i: number, id: number, age: number, t: number, tint: RGB) {
    const g = this.view.g
    const [tx, ty] = [(i % W) + 0.5, Math.floor(i / W) + 0.8]
    const a = Math.min(1, age / 0.25) * Math.max(0, 1 - (age - 0.4) / 1.6)
    if (a > 0) {
      const c = mix(tint, [255, 255, 255], 0.35).map(Math.round).join()
      for (let k = 5; k > 0; k--) { g.fillStyle = `rgba(${c},${0.07 * a})`; for (let y = -k * 13; y < k * 13; y += 4) { const h = Math.round((Math.sqrt(1 - ((y + 2) / (k * 13)) ** 2) * k * 18) / 4) * 4; g.fillRect(Math.round(tx * 16) - h, Math.round(ty * 16) + y, h * 2, 4) } }
      let [x, y] = [tx + (noise('bx', id) - 0.5) * 5, 2.4]
      const steps = 8
      for (let k = 0; k < steps; k++) {
        const q = (k + 1) / steps
        const [u, w] = [x + (tx - x) * (1 / (steps - k)) + (k < steps - 1 ? (noise('bj', id, k) - 0.5) * 2.4 : 0), 2.4 + (ty - 2.4) * q]
        const n = Math.ceil(Math.hypot(u - x, w - y) * 8)
        for (const [z, col] of [[6, `rgba(255,255,255,${0.3 * a})`], [2, `rgba(255,252,240,${a})`]] as const) { g.fillStyle = col; for (let m = 0; m <= n; m++) g.fillRect(Math.round((x + ((u - x) * m) / n) * 8) * 2 - z / 2, Math.round((y + ((w - y) * m) / n) * 8) * 2, z, 2) }
        x = u
        y = w
      }
      this.view.lamp(tx * 16, ty * 16, 90 * a, a)
    }
    g.globalAlpha = Math.max(0, Math.min(1, age * 2, (5 - age) / 1.5))
    g.drawImage(pic(`A${Math.floor(t * 3) % 2},18`), Math.round(tx * 16) - 8, Math.round(ty * 16) - 16)
    g.globalAlpha = 1
  }

  /** The person alone, at this place on the picture. */
  protected figure(name: string, _w: Walker, x: number, y: number) { this.view.g.drawImage(pic(name), x, y) }
  /** Anything only this age's people carry. */
  protected carries(_w: Walker, _x: number, _y: number) {}
  protected person(_v: Valley, w: Walker, n: number, queue: Queue, frame: number, t: number) {
    if (w.hidden) return
    const g = this.view.g
    const beat = (frame + n) % 2
    const walking = w.path.length > 0
    const what = w.job?.what
    const pose = w.down ? 5 : w.ablaze !== undefined ? 3 + (Math.floor(t * 6.6 + n) % 2) : w.working && w.bucket ? 3 : w.working && !walking && what !== 'queue' && what !== 'stroll' && what !== 'lantern' ? 3 + (w.job?.key || what === 'cut' ? beat : 0) : walking ? 1 + beat : 1
    const [x, y] = [w.x * 16, w.y * 16 - 3]
    queue.push({ y: y + 16, draw: () => {
      this.figure(`C${pose},${w.look}${w.ill ? '@SZWZBZOZYZRzrzbzkz' : ''}`, w, Math.round(x), Math.round(y))
      const bring = w.load && LOADS[w.load] ? LOADS[w.load] : walking && !w.working && what && w.load !== what && !this.crew.woodfolk.empty(w) ? BRING[what] : ''
      if (bring) g.drawImage(pic(bring), Math.round(x) + 3, Math.round(y) - 7, 10, 10)
      if (w.load === 'in' || w.load === 'home') for (let k = 0; k < (w.sacks ?? 1); k++) g.drawImage(pic(w.load === 'in' ? '=crate' : '=sack'), Math.round(x) + 2 + [0, -4, 4][k], Math.round(y) - 9, 12, 12)
      if (w.going) g.drawImage(pic('=sack'), Math.round(x) + 4, Math.round(y) - 8, 11, 11)
      this.carries(w, x, y)
    } })
    this.view.flames.person(w, x, y, queue, t)
    this.view.snows.person(w, x, y, queue, t)
    this.view.woods.person(_v, w, x, y, queue, t)
    if (w.ill) queue.push({ y: 990, draw: () => { for (let k = 0; k < 4; k++) { const q = (t * 0.45 + k / 4 + n * 0.21) % 1; g.fillStyle = `rgb(${200 - q * 60},${240 - q * 70},100)`; g.fillRect(Math.round(x + 8 + Math.sin(q * 7 + k) * 5), Math.round(y + 4 - q * 24), k % 2 ? 2 : 3, k % 2 ? 2 : 3) } } })
  }
}
