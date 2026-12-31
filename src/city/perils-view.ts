import { hash, noise } from './rng'
import { unknown } from './seen'
import { H, TOP, W, at } from './land'
import { canvas, css, pic, type Pic } from './art'
import { front, mist, spoutAt, stain } from './perils'
import { stranded, type Boat, type Sailor } from './sailors'
import { bared } from './sea'
import type { SeaView } from './sea-view'
import { type Valley } from './sim'
import type { View } from './view'

const PW = W * 16
const PH = H * 16
/** Something torn loose. First it goes round and up in the wind, then it falls, and floats away. */
interface Bit { look: string; z: number; x: number; y: number; t: number; seed: number; how: 'up' | 'fall' | 'float'; from?: [number, number]; to?: [number, number]; high?: number }
interface Ring { x: number; y: number; t: number; big: number }

/** What the fog, the red tide, the waterspout and the great wave look like. What they do is decided in `perils.ts`. */
export class Spectacle {
  private bits: Bit[] = []
  private rings: Ring[] = []
  private banks: Pic[] = []
  private thick = 0
  private gloom = 0
  private n = 0
  /** Dead fish on the water, counted as they're drawn. */
  private bellies = 0
  private red = 0
  private bare = 0
  constructor(private view: View, private sea: SeaView) {}

  begin() { this.bits = []; this.rings = []; this.thick = this.gloom = 0 }
  ready(v: Valley, what: string): boolean {
    const { crew } = this.sea
    if (what === 'fogged') return this.thick > 0.3
    if (what === 'lost') return crew.adrift
    if (what === 'found') return !!v.sea!.fog && v.sea!.fog.lost.filter((o) => o.back).every((o) => { const w = crew.workers.find((q) => q.who === o.id); return !w || (!w.lost && !w.boat && !w.swims) })
    if (what === 'strayed') return crew.strayed
    if (what === 'beacon') return crew.beacons.some((_, k) => crew.has(`f${v.sea!.fog?.from}:${k}`))
    if (what === 'red') return this.red > 25
    if (what === 'belly') return this.bellies > 6
    if (what === 'spout') { const c = spoutAt(v, crew.soft); return !!c && c[0] > 0 && c[0] < W }
    if (what === 'ripped') return this.bits.some((b) => b.look === 'plank')
    if (what === 'drawn') return this.bare > 12
    if (what === 'crest') { const f = front(v, crew.soft); return f !== null && f > 0 && f < W }
    if (what === 'swept') return !v.sea!.wave || crew.swept >= v.sea!.wave.swept.length
    return unknown(what)
  }
  /** Where the waterspout is on the screen. */
  private foot(v: Valley): [number, number] | null { const c = spoutAt(v, this.sea.crew.soft); return c && [c[0] * 16, c[1] * 16 + 6] }

  // ---- Under everything -----------------------------------------------------
  /** On the water, or on the bare sea bed. */
  under(v: Valley, t: number) {
    const g = this.view.g
    const { crew } = this.sea
    const s = v.sea!
    if (s.tide) {
      this.bellies = this.red = 0
      const late = Math.min(1, (v.hour - s.tide.from - 18) / 30) * (v.hour > s.tide.to ? Math.max(0, 1 - (v.hour - s.tide.to) / 40) : 1)
      for (let i = TOP * W; i < W * H; i++) {
        const deep = stain(v, i)
        if (deep > 0.4) this.red++
        if (crew.foot[i] || deep < 0.5 || noise(s.tide.from, 'belly', i) > 0.26 * late) continue
        const n = hash('belly', i)
        const [X, Y] = [(i % W) * 16 + 2 + (n % 9), Math.floor(i / W) * 16 + 4 + ((n >>> 5) % 8) + Math.round(Math.sin(t * 0.9 + n))]
        deadFish(g, X, Y, n % 2 ? 1 : -1, n % 3 ? 1 : 1.5)
        this.bellies++
      }
    }
    if (s.wave) {
      this.bare = 0
      const f = front(v, crew.soft)
      const beds = new Set(v.farms.flatMap((o) => (o.opened === null ? [] : o.cells.map((c) => at(...c)))))
      for (let i = TOP * W; i < W * H; i++) {
        if (!bared(v, i)) continue
        this.bare++
        if (crew.planks.has(i) || beds.has(i) || crew.gleaned.has(i) || !stranded(s.wave.from, i) || (f !== null && Math.abs((i % W) - f) < 1)) continue
        const n = hash('flop', i)
        // They flop about, now and then.
        const flop = Math.max(0, Math.sin(t * 5 + n)) * (Math.sin(t * 0.7 + n) > 0.2 ? 5 : 0)
        deadFish(g, (i % W) * 16 + 3 + (n % 6), Math.floor(i / W) * 16 + 7 - Math.round(flop), Math.sin(t * 2.5 + n) > 0 ? 1 : -1, 1, n % 3 === 0 ? 'O' : 'B')
      }
    }
  }

  // ---- In line with everything else -------------------------------------------
  /** Fires at the edge of the planks, for whoever is out there. */
  beacons(v: Valley, queue: { y: number; draw: () => void }[], frame: number) {
    const { crew } = this.sea
    const f = v.sea!.fog
    if (!f) return
    crew.beacons.forEach(([x, y], k) => {
      if (!crew.has(`f${f.from}:${k}`) || !crew.planks.has(at(x, y)) || v.hour > f.to + 8) return
      this.view.lamp(x * 16 + 8, y * 16 + 4, 90, 1)
      queue.push({ y: y * 16 + 14, draw: () => { this.view.g.drawImage(pic(`A${(frame + k) % 2},19`), x * 16 - 2, y * 16 - 6, 20, 20) } })
    })
  }
  /** How far off the ground someone is who has been picked up or thrown, in pixels. */
  aloft(w: Sailor): number {
    if (w.whirled !== undefined) return 10 + Math.min(1, w.whirled / 3) * 58 + Math.sin(w.whirled * 2) * 5
    if (w.tossed) { const q = Math.min(1, w.tossed.t); return w.tossed.high * 16 * (w.tossed.high > 2 ? 1 - q * q + Math.sin(q * Math.PI) * 0.4 : Math.sin(q * Math.PI)) }
    return 0
  }
  boatAloft(b: Boat): number { if (!b.thrown || !b.to) return 0; const d = Math.hypot(b.to[0] - b.x, b.to[1] - b.y); return Math.sin(Math.min(1, d / 4) * Math.PI) * 26 }

  // ---- Things that come loose ---------------------------------------------------
  private add(b: Omit<Bit, 't' | 'seed'>) { this.n++; if (this.bits.length < 90) this.bits.push({ ...b, t: 0, seed: hash('bit', this.n) % 997 }) }
  tear(v: Valley, x: number, y: number) {
    const c = this.foot(v)
    for (let k = 0; k < 2; k++) {
      if (c && k === 0) this.add({ look: 'plank', z: 14, x: x * 16 + 8, y: y * 16 + 8, how: 'up' })
      else this.add({ look: 'plank', z: 14, x: x * 16 + 4 + k * 8, y: y * 16 + 4 + k * 7, how: 'float' })
    }
    this.rings.push({ x: x * 16 + 8, y: y * 16 + 10, t: 0, big: 12 })
    if (c && noise('crate', this.n) < 0.3) this.add({ look: noise('which', this.n) < 0.5 ? '=crate' : '=sack', z: 12, x: x * 16, y: y * 16, how: 'up' })
  }
  /** A whole house goes up, and comes down in pieces. */
  blown(x: number, y: number, look: string) {
    this.add({ look, z: 32, x: x + 16, y: y + 16, how: 'up' })
    for (let k = 0; k < 7; k++) this.add({ look: k % 3 ? 'plank' : 'T8,28', z: 13, x: x + 4 + k * 4, y: y + 10 + (k % 3) * 8, how: 'up' })
  }

  // ---- Over everything ------------------------------------------------------------
  over(v: Valley, t: number, dt: number) {
    const s = v.sea!
    if (s.wave) this.wave(v, t)
    this.loose(v, t, dt)
    if (s.spout) this.spout(v, t)
    const dark = s.spout ? 0.22 : s.wave && v.hour > s.wave.hit - 5 ? 0.16 : 0
    this.gloom += (dark - this.gloom) * Math.min(1, dt * 0.5)
    if (this.gloom > 0.01) { const g = this.view.g; g.fillStyle = `rgba(20,24,56,${this.gloom})`; g.fillRect(0, 0, PW, PH) }
    this.fog(v, t, dt)
  }

  private loose(v: Valley, t: number, dt: number) {
    const g = this.view.g
    const c = this.foot(v)
    this.rings = this.rings.filter((r) => {
      r.t += dt
      const q = r.t / 1.1
      if (q >= 1) return false
      g.fillStyle = `rgba(249,245,239,${0.8 * (1 - q)})`
      const R = r.big * (0.4 + q)
      for (let k = 0; k < 10; k++) { const a = (k / 10) * 6.28; g.fillRect(Math.round(r.x + Math.cos(a) * R), Math.round(r.y + Math.sin(a) * R * 0.5), 3, 2) }
      return true
    })
    this.bits = this.bits.filter((b) => {
      b.t += dt
      let [x, y, high, fade] = [b.x, b.y, 0, 1]
      let turn = 0
      if (b.how === 'up') {
        const life = 3 + (b.seed % 40) / 10
        if (c) {
          // Round and round, and higher and wider all the time.
          const q = Math.min(1, b.t / life)
          const a = b.t * (4.4 - q * 1.4) + b.seed
          const r = 12 + q * (24 + (b.seed % 30))
          const near = Math.min(1, b.t / 0.7)
          high = q * (90 + (b.seed % 90))
          x = b.x + (c[0] + Math.cos(a) * r - b.x) * near
          y = b.y + (c[1] + Math.sin(a) * r * 0.35 - b.y) * near
        }
        turn = b.t * 5
        if (b.t > life || !c) { const n = noise('land', b.seed) * 6.28; b.how = 'fall'; b.t = 0; b.high = high; b.from = [x, y]; b.to = [x + Math.cos(n) * (50 + (b.seed % 50)), Math.max(84, Math.min(PH - 6, y + Math.sin(n) * 46))] }
      } else if (b.how === 'fall') {
        const q = Math.min(1, b.t / 1.3)
        x = b.from![0] + (b.to![0] - b.from![0]) * q
        y = b.from![1] + (b.to![1] - b.from![1]) * q
        high = b.high! * (1 - q * q)
        turn = b.t * 6
        if (q === 1) {
          const wet = !this.sea.crew.foot[at(Math.max(0, Math.min(W - 1, Math.floor(x / 16))), Math.max(TOP, Math.min(H - 1, Math.floor(y / 16))))]
          this.rings.push({ x, y, t: 0, big: b.z })
          if (!wet || b.z > 20) { if (b.z > 20) for (let k = 0; k < 4; k++) this.add({ look: 'plank', z: 14, x: x - 14 + k * 9, y: y + (k % 2) * 8, how: 'float' }); return false }
          b.how = 'float'; b.t = 0; [b.x, b.y] = [x, y]
        }
      } else {
        const long = 11 * (this.sea.crew.slow > 1 ? 6 : 1)
        const q = b.t / long
        if (q >= 1) return false
        const way = v.sea!.wave?.way ?? 0.3
        x = b.x + way * 34 * Math.sqrt(q) + noise('dx', b.seed) * 14 * q
        y = b.y + (noise('dy', b.seed) - 0.5) * 40 * q + Math.sin(t * 1.5 + b.seed) * 1.6
        turn = noise('dr', b.seed) * 3 + q
        fade = Math.min(1, (1 - q) * 3)
      }
      g.save()
      g.globalAlpha = fade
      if (high > 3) { g.fillStyle = 'rgba(8,12,40,.3)'; g.fillRect(Math.round(x - b.z / 3), Math.round(y), Math.round(b.z / 1.5), 3) }
      g.translate(Math.round(x), Math.round(y - high))
      // Turned in steps, as the rest of the art is.
      g.rotate(Math.round(turn / 0.39) * 0.39)
      if (b.look === 'plank') { g.fillStyle = 'rgb(156,100,60)'; g.fillRect(-7, -3, 14, 3); g.fillStyle = 'rgb(84,46,46)'; g.fillRect(-7, 0, 14, 2) }
      else g.drawImage(pic(b.look), -b.z / 2, -b.z / 2, b.z, b.z)
      g.restore()
      return true
    })
  }

  /** A turning column of water from the sea up to the clouds. */
  private spout(v: Valley, t: number) {
    const c = this.foot(v)
    if (!c) return
    const g = this.view.g
    const [cx, cy] = c
    const s = v.sea!.spout!
    // It comes down out of the cloud at first, and draws back up into it at the end.
    const grown = Math.min(1, (this.sea.crew.soft - s.from) / 2.5, Math.max(0, (s.to - this.sea.crew.soft) / 2.5))
    const tall = cy + 10
    const lean = (q: number) => Math.sin(t * 0.8 + q * 3.2) * 10 * q + Math.sin(t * 0.33) * 22 * q * q + s.way * 26 * q * q
    const wide = (q: number) => 10 + 7 * (1 - q) ** 6 + q * 12 + q ** 3 * 46
    // The sea is whipped white all round its foot.
    for (let k = 0; k < 46; k++) {
      const a = k * 0.55 + t * (2.6 - (k % 3) * 0.5)
      const r = 11 + (k % 5) * 6 + Math.sin(t * 2 + k) * 2
      const [x, y] = [cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.45]
      g.fillStyle = k % 3 ? 'rgba(249,245,239,.85)' : 'rgba(138,143,196,.85)'
      g.fillRect(Math.round(x / 2) * 2, Math.round(y / 2) * 2, 6 - (k % 3), 2)
    }
    for (let y = 0; y < tall; y += 4) {
      const q = 1 - y / tall
      if (1 - q > grown + 0.02 && grown < 1) continue
      const w = wide(q)
      const x = cx + lean(q)
      const L = Math.round((x - w) / 2) * 2
      const Q = Math.round(w) * 2
      g.fillStyle = `rgba(70,86,142,${0.86 - q * 0.14})`
      g.fillRect(L, y, Q, 4)
      g.fillStyle = 'rgba(36,46,96,.6)'
      g.fillRect(L + Math.round(Q * 0.72), y, Math.round(Q * 0.28), 4)
      // Bands of light water wind round it and climb.
      for (let k = 0; k < 3; k++) {
        const a = t * 5.2 + (tall - y) * 0.055 + (k * 6.28) / 3
        if (Math.sin(a) < -0.1) continue
        const b = x + Math.cos(a) * w * 0.86
        g.fillStyle = k ? 'rgba(138,143,196,.9)' : 'rgba(249,245,239,.92)'
        const n = Math.max(2, Math.round(w * 0.32 * Math.sin(a) + 2))
        g.fillRect(Math.round((b - n / 2) / 2) * 2, y, n, 4)
      }
      if (hash('edge', y, Math.floor(t * 7)) % 3 === 0) { g.fillStyle = 'rgba(220,226,248,.7)'; g.fillRect(hash('side', y) % 2 ? L - 4 : L + Q, y, 4, 2) }
    }
    // The cloud it hangs from.
    const [tx, ty] = [cx + lean(1), 0]
    for (let k = 0; k < 30; k++) {
      const a = noise('ca', k) * 6.28 + t * 0.5
      const r = 20 + noise('cr', k) * 84
      const z = 22 + (hash('cz', k) % 4) * 8
      g.fillStyle = ['rgba(44,50,92,.8)', 'rgba(62,70,118,.75)', 'rgba(92,102,152,.6)'][k % 3]
      g.fillRect(Math.round((tx + Math.cos(a) * r - z / 2) / 4) * 4, Math.round((ty + 4 + Math.sin(a) * r * 0.16) / 4) * 4 - 6, z, z >> 1)
    }
    // Drops flung out of it, all the way up, and thickest at the foot.
    for (let k = 0; k < 170; k++) {
      const life = t * (0.75 + noise('dl', k) * 0.5) + noise('dp', k)
      const q = life % 1
      const n = Math.floor(life)
      const a = noise('da', k, n) * 6.28
      const up = k < 130 ? 0 : noise('dh', k, n) * 0.55
      if (up > grown) continue
      const far = 12 + (k < 130 ? 50 : 74) * (0.4 + noise('df', k, n))
      const jump = k < 130 ? (30 + noise('dj', k, n) * 58) * 4 * q * (1 - q) : -q * q * 50
      const x = cx + lean(up) + Math.cos(a + q * 0.9) * ((k < 130 ? 12 : wide(up)) + far * q)
      const y = cy + 4 - up * tall + Math.sin(a + q * 0.9) * (4 + far * q * 0.42) - jump
      const z = k % 7 === 0 ? 5 : k % 2 ? 3 : 2
      g.fillStyle = k % 3 === 0 ? `rgba(138,143,196,${0.95 - q * 0.6})` : `rgba(249,245,239,${0.95 - q * 0.6})`
      g.fillRect(Math.round(x), Math.round(y), z, z)
    }
    // Fish go up with the water, and rain down again.
    for (let k = 0; k < 9; k++) {
      const life = t * 0.24 + k / 9
      const q = life % 1
      const n = Math.floor(life)
      const out = noise('fo', k, n)
      const a = life * 26 + k * 2
      const h = q < 0.6 ? (q / 0.6) * (60 + out * 120) : (60 + out * 120) * (1 - ((q - 0.6) / 0.4) ** 2)
      const r = q < 0.6 ? 10 + q * 30 : 28 + ((q - 0.6) / 0.4) * (40 + out * 50)
      const b = q < 0.6 ? a : (n + 0.6) * 26 + k * 2 + (q - 0.6) * 2
      if (h / tall > grown) continue
      deadFish(g, cx + lean(Math.min(1, h / tall)) + Math.cos(b) * r, cy + Math.sin(b) * r * 0.4 - h, Math.cos(b) > 0 ? 1 : -1, 1.4, k % 3 ? 'B' : 'O')
    }
    // Streaks of wind and rain, going round.
    g.fillStyle = 'rgba(200,208,240,.4)'
    for (let k = 0; k < 44; k++) { const a = k * 0.7 + t * (1.5 + (k % 4) * 0.2); const r = 54 + (k % 9) * 13; const [x, y] = [cx + Math.cos(a) * r, cy - 14 - (k % 7) * 16 + Math.sin(a) * r * 0.36]; if (y > 30) g.fillRect(Math.round(x), Math.round(y), 10 - (k % 4) * 2, 1) }
  }

  /** A wall of water, from the mountains down to the edge of the map. */
  private wave(v: Valley, t: number) {
    const f = front(v, this.sea.crew.soft)
    if (f === null) return
    const g = this.view.g
    const { way } = v.sea!.wave!
    const X = f * 16
    const put = (a: number, wide: number, y: number, h: number, c: string) => { const x = way > 0 ? X - a - wide : X + a; g.fillStyle = c; g.fillRect(Math.round(x / 2) * 2, y, Math.round(wide / 2) * 2, h) }
    for (let y = 60; y < PH; y += 8) {
      const k = y >> 3
      const bend = Math.sin(y * 0.021 + 1) * 15 + Math.sin(y * 0.05 + t * 0.7) * 5 + noise('jag', k) * 7
      const curl = 12 + Math.sin(t * 1.7 + k * 0.6) * 3
      // The shadow that runs ahead of it, the crest, and the long back.
      put(bend - 28, 28, y, 8, 'rgba(8,12,40,.34)')
      put(bend, curl, y, 8, css('W'))
      put(bend + curl, 10, y, 8, 'rgb(138,143,196)')
      put(bend + curl + 10, 16, y, 8, 'rgb(84,108,176)')
      put(bend + curl + 26, 24, y, 8, 'rgb(52,72,142)')
      put(bend + curl + 50, 40, y, 8, 'rgba(38,58,122,.86)')
      for (let n = 0; n < 5; n++) put(bend + curl + 90 + n * 30, 30, y, 8, `rgba(38,58,122,${0.7 - n * 0.14})`)
      // Water runs up the face, and foam lies on the back.
      for (let n = 0; n < 3; n++) { const q = (t * 0.9 + noise('up', k, n)) % 1; put(bend + curl + 26 - q * 26, 5, y + (n * 3) % 8, 2, `rgba(249,245,239,${0.35 + q * 0.6})`) }
      for (let n = 0; n < 5; n++) { const a = 44 + noise('back', k, n) * 170; put(bend + a + Math.sin(t + k + n) * 5, 10 + (hash('bw', k, n) % 12), y + (n * 5) % 8, 2, `rgba(249,245,239,${0.85 - a / 290})`) }
    }
    for (let k = 0; k < 190; k++) {
      const life = t * (0.8 + noise('sl', k) * 0.5) + noise('sp', k)
      const q = life % 1
      const n = Math.floor(life)
      const y0 = 66 + noise('sy', k, n) * (PH - 70)
      const bend = Math.sin(y0 * 0.021 + 1) * 15
      const x = X - way * (bend - q * (14 + noise('sv', k, n) * 34))
      const y = y0 - (22 + noise('su', k, n) * 40) * 4 * q * (1 - q)
      const z = k % 6 === 0 ? 5 : k % 2 ? 3 : 2
      g.fillStyle = k % 4 === 0 ? 'rgba(138,143,196,.9)' : 'rgba(249,245,239,.92)'
      g.fillRect(Math.round(x), Math.round(y), z, z)
    }
  }

  /** Banks of fog, drifting over one another. Fires and lanterns show through. */
  private fog(v: Valley, t: number, dt: number) {
    const f = v.sea!.fog
    this.thick += ((f ? mist(v, this.sea.crew.soft) : 0) - this.thick) * Math.min(1, dt * 1.2)
    if (this.thick < 0.01) return
    const g = this.view.g
    if (!this.banks.length) this.banks = bank()
    g.fillStyle = `rgba(176,186,212,${0.26 * this.thick})`
    g.fillRect(0, 0, PW, PH)
    for (let k = 0; k < 17; k++) {
      const p = this.banks[k % 3]
      const speed = 5 + (hash('fv', k) % 6)
      const x = ((noise('fx', k) * (PW + 300) + t * speed) % (PW + 300)) - 300
      const y = 34 + noise('fy', k) * (PH - 70) + Math.sin(t * 0.13 + k) * 7
      // They come in one after another.
      g.globalAlpha = Math.max(0, Math.min(1, this.thick * 2 - noise('fw', k))) * 0.62
      g.drawImage(p, Math.round(x / 2) * 2, Math.round(y / 2) * 2)
    }
    g.globalAlpha = 1
    const { crew } = this.sea
    const glow = (x: number, y: number, r: number, a: number) => { for (let k = 4; k > 0; k--) { g.fillStyle = `rgba(255,190,96,${a * 0.17})`; const R = Math.round((r * k) / 4 / 2) * 2; g.fillRect(x - R, y - Math.round(R * 0.5), R * 2, R); g.fillRect(x - Math.round(R * 0.6), y - Math.round(R * 0.85), Math.round(R * 1.2), Math.round(R * 1.7)) } }
    const frame = Math.floor(t * 3.6) % 2
    crew.beacons.forEach(([x, y], k) => { if (f && crew.has(`f${f.from}:${k}`) && crew.planks.has(at(x, y))) { glow(x * 16 + 8, y * 16 + 4, 38 + Math.sin(t * 1.6 + k) * 3, this.thick); g.drawImage(pic(`A${(frame + k) % 2},19`), x * 16 - 2, y * 16 - 6, 20, 20) } })
    for (const w of crew.workers) if (w.boat && (w.lost || w.going)) { const [x, y] = [Math.round(w.x * 16) + 15, Math.round(w.y * 16) + 6]; glow(x, y, 20 + Math.sin(t * 1.3 + w.who) * 2, this.thick); g.fillStyle = css('S'); g.fillRect(x - 1, y - 2, 3, 4) }
  }
}

function deadFish(g: CanvasRenderingContext2D, x: number, y: number, way: number, size: number, back = 'i') {
  const z = (n: number) => Math.max(1, Math.round(n * size))
  x = Math.round(x)
  y = Math.round(y)
  g.fillStyle = css(back)
  g.fillRect(x - z(3), y, z(7), z(2))
  g.fillRect(x - z(2), y - z(1), z(5), z(1))
  g.fillStyle = css('W')
  g.fillRect(x - z(2), y - z(1), z(4), z(2))
  g.fillStyle = css(back)
  g.fillRect(way > 0 ? x - z(5) : x + z(4), y - z(1), z(2), z(3))
  g.fillStyle = css('k')
  g.fillRect(way > 0 ? x + z(2) : x - z(2), y - 1, 1, 1)
}
/** Long low clouds in blocks of four pixels, thin at the edges. */
function bank(): Pic[] {
  return [0, 1, 2].map((n) => {
    const [w, h] = [300, 92]
    const [p, g] = canvas(w, h)
    for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) {
      const u = (s: number) => { const [a, b] = [x / s, y / (s * 0.5)]; const [i, j] = [Math.floor(a), Math.floor(b)]; const [e, f] = [a - i, b - j]; const q = (c: number, d: number) => noise('bank', n, s, i + c, j + d); return (q(0, 0) * (1 - e) + q(1, 0) * e) * (1 - f) + (q(0, 1) * (1 - e) + q(1, 1) * e) * f }
      const edge = 1 - ((x - w / 2) / (w / 2)) ** 2 - ((y - h / 2) / (h / 2)) ** 2
      const a = Math.min(1, edge * 1.5) * (0.45 + u(56) * 0.5 + u(18) * 0.35) - 0.18
      if (a <= 0.05) continue
      g.fillStyle = `rgba(214,220,238,${Math.round(Math.min(0.9, a) * 6) / 6})`
      g.fillRect(x, y, 4, 4)
    }
    return p
  })
}
