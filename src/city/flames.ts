import { hash, noise } from '../core/rng'
import { H, TOP, W, at } from '../wonders/land'
import { canvas, css, pic, type Pic } from '../view/art'
import { BLACK, flames } from './blaze'
import type { Hand } from './brigade'
import { DAY, type Valley } from './sim'
import { cover } from './winter'
import type { View } from './view'

const PW = W * 16
const PH = H * 16
interface Speck { x: number; y: number; vx: number; vy: number; t: number; last: number; z: number; kind: 'ember' | 'smoke' | 'steam' | 'drop' | 'sand' }

/** Everything about a fire that can be seen. Which tiles burn, and who, is decided in `blaze.ts`. */
export class Flames {
  /** How high each tile's flames are, from 0 to 1. They grow and die down smoothly. */
  private high = new Map<number, number>()
  private specks: Speck[] = []
  private marks: Pic[][] = []
  private glow: Pic | null = null
  private haze = 0
  private wind = 1
  private n = 0
  constructor(private view: View) {}

  /** Can this tile be seen burning? */
  shows(i: number) { return (this.high.get(i) ?? 0) > 0.25 }
  /** A thread of smoke from something small. */
  wisp(x: number, y: number) { this.add({ x, y, vx: this.wind * 5, vy: -15, last: 3, z: 4, kind: 'smoke' }) }
  begin(v: Valley) {
    this.high.clear()
    for (const i of flames(v)) this.high.set(i, 1)
    this.specks = []
    this.haze = this.high.size ? 1 : 0
    // Who has just gone over to throwing water, and who has just been put out.
    const crew = this.view.hands(v)
    crew.brigade.onThrow = (x, y, tx, ty, sand) => this.splash(x, y, tx, ty, sand)
    crew.brigade.onSteam = (x, y) => { for (let k = 0; k < 9; k++) this.add({ x: x * 16 + 8 + (noise('st', this.n, k) - 0.5) * 12, y: y * 16 + 6, vx: (noise('sv', this.n, k) - 0.5) * 12, vy: -14 - noise('su', this.n, k) * 14, last: 1.6, z: 5, kind: 'steam' }) }
  }
  private add(s: Omit<Speck, 't'>) { this.n++; if (this.specks.length < (s.kind === 'smoke' ? 170 : 300)) this.specks.push({ ...s, t: 0 }) }
  /** A bucketful, and the steam where it lands. */
  private splash(x: number, y: number, tx: number, ty: number, sand: boolean) {
    const [x0, y0, x1, y1] = [x * 16 + 8, y * 16 + 2, tx * 16 + 8, ty * 16 + 10]
    for (let k = 0; k < 13; k++) { const q = 0.42 + noise('dr', this.n, k) * 0.14; this.add({ x: x0, y: y0, vx: (x1 - x0 + (noise('dx', this.n, k) - 0.5) * 16) / q, vy: (y1 - y0) / q - 90 * q, last: q, z: 2 + (k % 2), kind: sand ? 'sand' : 'drop' }) }
    for (let k = 0; k < 6; k++) this.add({ x: x1 + (noise('ex', this.n, k) - 0.5) * 14, y: y1 - 2, vx: this.wind * 5, vy: -18 - noise('ey', this.n, k) * 14, last: 1.5, z: 6, kind: 'steam' })
  }

  // ---- The ground -----------------------------------------------------------
  /** Burnt patches: four shapes, each in four stages from fresh to nearly grown over. */
  private scorched(): Pic[][] {
    return [0, 1, 2, 3].map((age) => Array.from({ length: 4 }, (_, k) => {
      const [p, g] = canvas(24, 24)
      for (let y = 0; y < 24; y += 2) for (let x = 0; x < 24; x += 2) {
        const d = Math.max(Math.abs(x - 11), Math.abs(y - 11)) / 11
        const n = noise('char', k, x >> 2, y >> 2) * 0.6 + noise('fine', k, x, y) * 0.4
        if (d > 0.62 + n * 0.42 || noise('grown', k, x >> 2, y >> 2) * 0.75 + noise('tuft', k, x, y) * 0.25 < 0.12 + age * 0.17) continue
        g.fillStyle = n < 0.2 ? 'rgb(52,42,44)' : n < 0.3 ? 'rgb(84,74,76)' : n > 0.93 ? 'rgb(104,96,100)' : 'rgb(20,15,18)'
        g.globalAlpha = age < 2 ? 0.94 : 0.8
        g.fillRect(x, y, 2, 2)
      }
      g.globalAlpha = 1
      // The first shoots come up through it.
      if (age === 3) g.drawImage(pic('=seedling'), 4, 4)
      return p
    }))
  }
  ground(v: Valley, dt: number) {
    const { g } = this.view
    // Nothing burns on water. What was burning when its planks gave way goes out with a hiss.
    const real = (i: number) => !v.sea || this.view.sea.crew.bears(v, i)
    const hot = new Set(flames(v).filter(real))
    if (v.sea) for (const [i, was] of this.high) if (!real(i)) {
      this.high.delete(i)
      if (was > 0.2) for (let k = 0; k < 4; k++) this.add({ x: (i % W) * 16 + 3 + k * 3, y: Math.floor(i / W) * 16 + 8, vx: (noise('hiss', i, k) - 0.5) * 10, vy: -12 - noise('up', i, k) * 12, last: 1.6, z: 5, kind: 'steam' })
    }
    for (const i of hot) if (!this.high.has(i)) this.high.set(i, 0)
    for (const [i, was] of this.high) {
      const now = was + ((hot.has(i) ? 1 : -0.1) - was) * Math.min(1, dt * (hot.has(i) ? 0.9 : 0.7))
      if (now < 0.01 && !hot.has(i)) this.high.delete(i); else this.high.set(i, now)
    }
    if (!v.scorch?.length && !this.high.size && !v.shells?.length) return
    if (!this.marks.length) this.marks = this.scorched()
    // Snow has covered whatever burnt before it fell.
    const since = cover(v) > 0.45 ? (v.winter?.from ?? v.hour) : -1
    const planks = v.sea ? this.view.sea.crew.planks : null
    const laid = v.sea ? new Map(v.sea.planks) : null
    const mark = (i: number, days: number) => {
      const age = Math.min(3, Math.floor((days / BLACK) * 4))
      // On the water only planks and gardens can be black, and new planks are clean.
      if (planks && !planks.has(i) && !v.farms.some((f) => f.cells.some((c) => at(...c) === i))) return
      // Its ragged edge runs on to the next tile, but never over water.
      const [x, y] = [i % W, Math.floor(i / W)]
      const edge = (a: number, b: number) => (!v.sea || (x + a >= 0 && x + a < W && y + b < H && this.view.sea.crew.bears(v, at(x + a, y + b))) ? 4 : 0)
      const [l, r, u, d] = [edge(-1, 0), edge(1, 0), edge(0, -1), edge(0, 1)]
      g.drawImage(this.marks[age][hash('mark', i) % 4], 4 - l, 4 - u, 16 + l + r, 16 + u + d, x * 16 - l, y * 16 - u, 16 + l + r, 16 + u + d)
      // It glows for the first hours.
      if (days < 0.8) for (let k = 0; k < 4; k++) { const s = hash('coal', i, k); g.fillStyle = `rgba(${k % 2 ? '226,110,40' : '176,52,36'},${(0.8 - days) * (0.8 + 0.2 * Math.sin(this.view.last / 700 + s))})`; g.fillRect((i % W) * 16 + (s % 7) * 2, Math.floor(i / W) * 16 + ((s >>> 4) % 7) * 2, 2, 2) }
    }
    for (const [i, hour] of v.scorch ?? []) if (hour >= since && (!laid || (laid.get(i) ?? -1) < hour)) mark(i, (v.hour - hour) / DAY)
    for (const [i, h] of this.high) if (h > 0.3) mark(i, 0.05)
  }

  // ---- The flames -----------------------------------------------------------
  /** Flames stand in line with everything else, so people can be in front of them or behind. */
  feed(v: Valley, queue: { y: number; draw: () => void }[], t: number) {
    const { view } = this
    const g = view.g
    for (const s of v.shells ?? []) {
      const p = v.plots[s.plot]
      if (v.sea && !view.sea.crew.planks.has(at(p.x, p.y + 1))) continue
      const [x, y] = [p.x * 16, p.y * 16]
      queue.push({ y: y + 30, draw: () => { g.drawImage(pic(s.plot % 2 ? 'T7,2@kr' : 'T6,2'), x, y - 2, 32, 32); g.drawImage(pic('T0,3@OnRk'), x + 8, y + 16, 16, 16) } })
    }
    if (!this.high.size) return
    const homes = new Map<number, number>()
    for (const h of v.houses) if (h.burning !== undefined) { const p = v.plots[h.plot]; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) homes.set(at(p.x + a, p.y + b), h.plot) }
    const done = new Set<number>()
    for (const [i, high] of this.high) {
      if (high < 0.05) continue
      const [x, y] = [(i % W) * 16, Math.floor(i / W) * 16]
      const plot = homes.get(i)
      if (plot !== undefined) {
        if (done.has(plot)) continue
        done.add(plot)
        this.house(v.plots[plot].x * 16, v.plots[plot].y * 16, plot, high, queue, t)
        continue
      }
      view.lamp(x + 8, y + 8, 46, 0.9 * high)
      queue.push({ y: y + 14, draw: () => {
        for (let k = 0; k < 3; k++) {
          const s = hash('flame', i, k)
          // Each flame leans and stretches at a pace of its own.
          const beat = Math.floor(t * 3.4 + (s % 17) / 5) % 2
          const tall = high * (0.75 + 0.25 * Math.sin(t * 1.9 + s)) * (13 + (s % 9))
          const z = 11 + (s % 6)
          g.drawImage(pic(`A${beat},${k === 1 ? 20 : 18}`), Math.round(v.sea ? x + ((s >>> 3) % (17 - z)) : x - 3 + ((s >>> 3) % 9)), Math.round(y + 15 - tall - (k === 0 ? 5 : 0)), z, Math.round(tall))
        }
      } })
    }
  }
  /** A burning house: fire out of the roof, the door and both sides. */
  private house(x: number, y: number, plot: number, high: number, queue: { y: number; draw: () => void }[], t: number) {
    const g = this.view.g
    for (const [a, b, z, k, back] of [[-6, -20, 24, 18, 1], [12, -24, 28, 18, 1], [2, -30, 26, 20, 1], [-8, 6, 20, 18, 0], [20, 4, 21, 18, 0], [6, 12, 20, 18, 0]]) {
      queue.push({ y: y + (back ? 32 : 33), draw: () => {
        const s = hash('roof', plot, a)
        const tall = z * high * (0.88 + 0.16 * Math.sin(t * 1.7 + s))
        g.drawImage(pic(`A${Math.floor(t * 3.2 + (s % 13) / 4) % 2},${k}`), x + (this.view.valley?.sea ? Math.max(0, Math.min(32 - z, a)) : a), Math.round(y + b + z - tall), z, Math.round(tall))
      } })
    }
  }
  /** Someone whose clothes are on fire, or who carries a bucket. */
  person(w: Hand, x: number, y: number, queue: { y: number; draw: () => void }[], t: number) {
    const g = this.view.g
    if (w.ablaze !== undefined) {
      this.view.lamp(x + 8, y + 8, 40, 1)
      queue.push({ y: y + 15.6, draw: () => {
        const beat = Math.floor(t * 4.5 + w.who) % 2
        if (w.down) { g.drawImage(pic(`A${beat},18`), Math.round(x) + 1, Math.round(y) + 3, 13, 11); return }
        g.drawImage(pic(`A${beat},18`), Math.round(x) - 1, Math.round(y) - 4, 17, 17)
        g.drawImage(pic(`A${1 - beat},20`), Math.round(x) + 2, Math.round(y) - 11, 12, 14)
      } })
      if (noise('trail', this.n, Math.floor(t * 12)) < 0.5) this.add({ x: x + 8, y: y + 2, vx: this.wind * 5, vy: -18, last: 1.6, z: 4, kind: 'smoke' })
      if (noise('spit', this.n, Math.floor(t * 12)) < 0.5) this.add({ x: x + 8, y: y + 4, vx: (noise('sp', this.n) - 0.5) * 30, vy: -26, last: 1, z: 2, kind: 'ember' })
    } else if (w.bucket) queue.push({ y: y + 15.6, draw: () => {
      const [a, b] = w.working && w.bucket!.doing === 'throw' ? [11, 2] : [10, 7]
      g.fillStyle = css('n')
      g.fillRect(Math.round(x) + a, Math.round(y) + b, 6, 5)
      g.fillStyle = css(!w.bucket!.full ? 'r' : w.bucket!.sand ? 'S' : 'B')
      g.fillRect(Math.round(x) + a + 1, Math.round(y) + b, 4, 2)
    } })
  }

  // ---- What rises from it ----------------------------------------------------
  air(v: Valley, t: number, dt: number) {
    const g = this.view.g
    const big = this.high.size
    if (v.blaze) this.wind = noise(v.blaze.from, 'wind') < 0.5 ? 1 : -1
    // By daylight the ground around it is lit up as well. It breathes slowly, and never flickers.
    if (big) {
      this.glow ??= this.light()
      let n = 0
      for (const [i, high] of this.high) {
        if (hash('lit', i) % 3 || n++ > 16) continue
        g.globalAlpha = 0.5 * high * (0.92 + 0.08 * Math.sin(t * 1.1 + i))
        g.drawImage(this.glow, (i % W) * 16 + 8 - 56, Math.floor(i / W) * 16 + 8 - 48)
      }
      g.globalAlpha = 1
    }
    for (const [i, high] of this.high) {
      const [x, y] = [(i % W) * 16 + 8, Math.floor(i / W) * 16 + 4]
      const chance = dt * high
      if (noise('sm', this.n, i, Math.floor(t * 20)) < chance * 1.9) this.add({ x: x + (noise('a', this.n) - 0.5) * 14, y: y - 8, vx: this.wind * (7 + noise('b', this.n) * 11), vy: -17 - noise('c', this.n) * 13, last: 3.6 + noise('d', this.n) * 2.6, z: 5 + noise('e', this.n) * 5, kind: 'smoke' })
      if (noise('em', this.n, i, Math.floor(t * 20)) < chance * 2.6) this.add({ x: x + (noise('f', this.n) - 0.5) * 16, y, vx: this.wind * (6 + noise('h', this.n) * 24), vy: -24 - noise('k', this.n) * 34, last: 1.4 + noise('l', this.n) * 1.8, z: noise('m', this.n) < 0.3 ? 3 : 2, kind: 'ember' })
    }
    this.specks = this.specks.filter((s) => {
      s.t += dt
      if (s.t >= s.last) return false
      const q = s.t / s.last
      if (s.kind === 'drop' || s.kind === 'sand') s.vy += 180 * dt
      s.x += (s.vx + (s.kind === 'ember' ? Math.sin(s.t * 5 + s.z + s.vx) * 14 : 0)) * dt
      s.y += s.vy * dt
      const z = s.kind === 'smoke' ? s.z + q * 13 : s.kind === 'steam' ? s.z + q * 6 : s.z
      g.fillStyle = s.kind === 'smoke' ? `rgba(${q < 0.35 ? '58,50,54' : '92,86,92'},${0.62 * (1 - q) * Math.min(1, s.t * 4)})`
        : s.kind === 'steam' ? `rgba(226,228,240,${0.7 * (1 - q)})` : s.kind === 'drop' ? css('B') : s.kind === 'sand' ? 'rgb(222,184,128)' : `rgba(${q < 0.4 ? '250,222,120' : q < 0.75 ? '236,136,48' : '182,58,38'},${1 - q * q})`
      g.fillRect(Math.round((s.x - z / 2) / 2) * 2, Math.round((s.y - z / 2) / 2) * 2, Math.round(z), Math.round(z))
      return true
    })
    // Smoke over the whole valley, when a lot of it burns.
    this.haze += (Math.min(1, big / 26) - this.haze) * Math.min(1, dt * 0.35)
    if (this.haze > 0.02) { g.fillStyle = `rgba(74,40,26,${0.2 * this.haze})`; g.fillRect(0, TOP * 16, PW, PH - TOP * 16) }
  }
  private light(): Pic {
    const [p, g] = canvas(112, 96)
    for (let y = 0; y < 96; y += 8) for (let x = 0; x < 112; x += 8) { const d = Math.hypot((x - 52) / 56, (y - 44) / 48); if (d < 1) { g.fillStyle = `rgba(255,140,40,${Math.round((1 - d) * 5) / 5 * 0.42})`; g.fillRect(x, y, 8, 8) } }
    return p
  }
}
