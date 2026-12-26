import { hash, noise } from '../core/rng'
import { H, SIZE, TOP, W, at, ring, type Cell } from '../wonders/land'
import { ART, Standing, building } from '../wonders/view'
import { COLOR, DRAWN, canvas, css, pic, type Pic } from '../view/art'
import { clearKey, fieldKey, graveKey, houseKey, pathKey, roadKey } from './crew'
import { Diggers, bridgeKey, digKey, dikeKey, fillKey, raiseKey, sweepKey, type Digger } from './diggers'
import { ashen, ashy, capAt, dusted, planOf } from './magma'
import { MOUTH, type Cap, type MagmaPlan } from './magma-plan'
import { laySea } from './sea-plan'
import { DAY, crop, hunger, living, progress, snow, type House, type Valley } from './sim'
import type { View } from './view'

const PW = W * 16
const PH = H * 16
/** The ground is painted in blocks of two pixels. */
const GW = PW / 2
const GH = PH / 2
const N = W * H
type RGB = number[]
const mix = (a: RGB, b: RGB, t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const pack = (c: RGB, m = 1) => (255 << 24) | (Math.min(255, Math.round(c[2] * m)) << 16) | (Math.min(255, Math.round(c[1] * m)) << 8) | Math.min(255, Math.round(c[0] * m))
const smooth = (k: string, x: number, y: number, z: number) => {
  const [a, b] = [Math.floor(x / z), Math.floor(y / z)]
  let [u, v] = [x / z - a, y / z - b]
  u = u * u * (3 - 2 * u)
  v = v * v * (3 - 2 * v)
  return (noise(k, a, b) * (1 - u) + noise(k, a + 1, b) * u) * (1 - v) + (noise(k, a, b + 1) * (1 - u) + noise(k, a + 1, b + 1) * u) * v
}
const seg = (x: number, y: number, ax: number, ay: number, bx: number, by: number) => { const [u, v] = [bx - ax, by - ay]; const t = Math.max(0, Math.min(1, ((x - ax) * u + (y - ay) * v) / (u * u + v * v || 1))); return Math.hypot(x - ax - u * t, y - ay - v * t) }

// The springs' blue-green, and the mushrooms' purples, from pale to deep.
Object.assign(COLOR, { q: [122, 208, 196], Q: [58, 128, 138], 5: [34, 78, 92], 1: [238, 226, 252], 2: [196, 170, 236], 3: [146, 114, 202], 4: [96, 72, 150], 6: [60, 46, 100] })
Object.assign(DRAWN, {
  glowcap: '................ .....QQQQQQ..... ...QQqqqqqqQQ... ..QqqWqqqqqqqQ.. .QqqqqqqqWWqqqQ. .QqWqqqqqWWqqqQ. .QQqqqqWqqqqqQQ. .5QQQQQQQQQQQQ5. ..55555WI555555. ......IWWi...... ......IWWi...... ......IWWi...... ......IWWi...... .....IIWWii..... ................ ................',
  caps: '................ ................ ................ ................ ................ .......QQQ...... ......QqWqQ..... .....QqqqqqQ.... .....55WI555.... ..QQQ..WI....... .QqWqQ.WI.QQQ... .55W55.WI.QqqQ.. ...I...WI.5W55.. ...I...WI..I.... ................ ................',
  lantern: '................ ................ .....RRRRRR..... ....ROOOOOOR.... ...ROOSSSSOOR... ...ROSSSSSSOR... ...ROSSSSSSOR... ...ROSSWWSSOR... ...ROSSWWSSOR... ....ROSWWSOR.... ....ROSSSSOR.... .....RRRRRR..... ......r..r...... .......SO....... ................ ................',
})
const CAPS = ['@W1q2Q354', '@W2q3Q456', '@W1q1Q253']
const GRAY = '@WgqgQh5aIgih'
const TINT = ['', '@RbObSBWI', '@RQOQSqWW', '@RzOGSZWW', '@RBOBSIWW']
const HALO = ['255,176,80', '130,140,235', '90,210,200', '170,215,90', '220,226,255']
/** The houses of the golden city, pale, with blue and blue-green roofs. */
const HOMES = ['T5,4@YWOBRbrb', 'T5,5@YWOBRbrb', 'T5,4@YWOBRQr5', 'T5,5@YWOBRQr5']
/** And those of the village before it. */
const HUTS = ['T1,2', 'T1,3', 'T1,2', 'T2,3']
const ROOFS = ['@OIRBrb', '@OQRBrb', '@OWRBrb', '@O2RBrb']
const HILL = '@RhraOg'
/** Where fire shows through the furnace, in its own pixels: eyes, mouth and door. */
const HOLES = [[18, 4, 30, 9], [17, 13, 31, 19], [20, 22, 28, 32]]
const ROCK = [[24, 24, 33], [38, 37, 49]]
const BED = [[56, 54, 66], [78, 74, 80]]
const SLAB = [[32, 30, 40], [46, 43, 55]]
const SOIL = [[62, 60, 74], [74, 71, 84]]
const MOSS = [[50, 42, 82], [76, 62, 118]]
const ASH = [[92, 90, 100], [124, 120, 132]]
const SNOW = [[196, 203, 230], [214, 219, 240]]
const HOUSE: Cell[] = [[0, 0], [1, 0], [0, 1], [1, 1]]

interface Lantern { x: number; y: number; t: number; tint: number; n: number; z: number }
type Queue = { y: number; draw: () => void }[]

/** Draws the age of magma: rock and lava, the village, the furnace, and the golden city with its canals and mushrooms. */
export class MagmaView {
  crew = new Diggers()
  private plan!: MagmaPlan
  /** The ground, in blocks, and which of them are lava just now: how deep in it each block is, or 9 for none. */
  private low: Pic
  private g2: CanvasRenderingContext2D
  private image: ImageData
  private paint32: Uint32Array
  private deep = new Float32Array(GW * GH).fill(9)
  /** Which way the lava runs in each block. */
  private run = new Int8Array(GW * GH * 2)
  private plates: Float32Array | null = null
  private keys: string[] = []
  private warm: number[] = []
  private hill = ''
  private hills: Pic
  private hg: CanvasRenderingContext2D
  /** Pebbles, crops and rubble, on their own layer. */
  private bits: Pic
  private bg: CanvasRenderingContext2D
  private marks: string[] = []
  private looked = -9
  private flowed = -9
  /** For every block near a canal: how far from its bank, which canal, which of its tiles, and how far along. */
  private bank = new Map<number, [number, number, number, number, number, number][]>()
  private husk: { x: number; y: number; rx: number; ry: number; tree: Cell[] }[] = []
  private ringed: Standing | null = null
  private ruin: { key: string; pic: Pic } | null = null
  private furnace!: Standing
  private fires: Pic | null = null
  private down = 0
  private fall = -1
  private landing: { i: number; t: number; hid: boolean }[] | null = null
  private cover = new Set<number>()
  settled = false
  private lit = 0
  private smoke = 0
  private gloom = 0
  private dust = 0
  private burst = new Map<number, number>()
  private lanterns: Lantern[] = []
  private halos = new Map<string, Pic>()
  private spots: { c: Cap; k: number; show: boolean }[] = []
  private grown: number[] = []
  /** Seconds since each burning stone came down. */
  private fell = new Map<number, number>()
  private shake = -1
  private cracked = -1
  constructor(private view: View) {
    [this.low, this.g2] = canvas(GW, GH);
    [this.hills, this.hg] = canvas(PW, TOP * 16);
    [this.bits, this.bg] = canvas(PW, PH)
    this.image = this.g2.createImageData(GW, GH)
    this.paint32 = new Uint32Array(this.image.data.buffer)
  }

  begin(v: Valley) {
    this.plan = planOf(v)
    this.keys = []
    this.marks = []
    this.warm = []
    this.hill = ''
    this.deep.fill(9)
    this.looked = this.flowed = -9
    this.bg.clearRect(0, 0, PW, PH)
    this.ringed = v.fell === null ? new Standing(v.old!) : null
    this.ruin = null
    this.furnace = new Standing(v.site)
    this.fires = null
    this.down = v.fallen
    this.fall = -1
    this.landing = null
    this.settled = v.fell !== null
    this.cover = new Set(this.settled ? v.rubble.map((c) => at(...c)) : [])
    this.lit = v.phase === 'grow' || v.phase === 'build' ? 0 : 1
    this.smoke = this.lit
    this.gloom = v.magma!.gloom
    this.dust = ashen(v)
    this.burst.clear()
    v.magma!.open.forEach((o, k) => { if (o !== null) this.burst.set(k, 99) })
    this.fell.clear()
    v.magma!.rocks?.lands.forEach((o) => { if (v.hour > o.hour) this.fell.set(o.hour, 99) })
    this.lanterns = []
    this.cracked = v.magma!.crack?.hour ?? -1
    this.shake = -1
    const b = v.magma!.before
    this.husk = []
    if (b && v.hour - v.founded! < 26 * DAY && v.phase === 'grow') this.husk = laySea(v.seed, b).isles.map((o) => ({ x: o.x, y: o.y, rx: o.rx, ry: o.ry, tree: [[o.x - o.rx * 0.5, o.y + 0.3], [o.x + o.rx * 0.5, o.y + 0.35]] as Cell[] }))
    this.banks()
    this.spots = [...this.plan.caps.map((c, k) => ({ c, k, show: false })), ...this.plan.shows.map((c, k) => ({ c, k: k + 1000, show: true }))]
    this.view.ruined = 'ring'
    this.crew = new Diggers()
    this.crew.dark = this.view.dark
    this.crew.onLoss = (w) => this.view.losses.push({ x: w.x * 16, y: w.y * 16 - 3, t: 0, look: `C5,${w.look}`, big: 1, how: 'dies' })
    this.crew.onDig = (x, y) => this.view.billows.push({ x: x * 16 + 8, y: y * 16 + 13, t: 1, n: hash('dig', x, y) % 2 })
    this.crew.onLantern = (x, y, tint) => { if (this.lanterns.length < 34) this.lanterns.push({ x: x * 16 + 8, y: y * 16 - 4, t: 0, tint, n: this.crew.released, z: 11 + (this.crew.released % 3) * 2 }) }
    this.crew.catchUp(v)
  }

  /** Is it on the screen yet? */
  ready(v: Valley, waits: string): boolean {
    const [what, n] = waits.split(':')
    const { crew, plan } = this
    const m = v.magma!
    const burst = [...m.flows].reverse().find((f) => f.kind === 'burst')
    if (what === 'house') { const h = v.houses.find((o) => o.plot === Number(n)); return !!h && crew.house(houseKey(h.plot, h.since)) >= 0 }
    if (what === 'field') return crew.has(fieldKey(Number(n), 0))
    if (what === 'path') return crew.has(pathKey(Number(n), 0))
    if (what === 'quarry') return crew.workers.some((w) => (w.job?.what === 'cut' && w.working) || w.load === 'stone')
    if (what === 'store') return crew.stock === 0
    if (what === 'picked') return crew.picked.size > 3
    if (what === 'berries') return crew.regrown || !crew.picked.size
    if (what === 'dying' || what === 'green') return v.farms.some((f) => f.cells.some((_, k) => { const c = crop(v, f, k); return what === 'dying' ? c === 'dead' : typeof c === 'number' && c > 0.1 }))
    if (what === 'alight') return crew.brigade.caught
    if (what === 'shelter') return crew.workers.some((w) => !w.hidden)
    if (what === 'lava') return this.warm.length > 0
    if (what === 'river' || what === 'burst') { const f = what === 'burst' ? burst : [...m.flows].reverse().find((o) => o.kind === 'river'); return !!f && crew.soft > f.from + f.pace * 0.6 }
    if (what === 'taken') return !!burst && crew.soft > burst.from + (burst.cells.length - 4) * burst.pace
    if (what === 'dike') return !!burst?.dikes?.some((i) => crew.has(dikeKey(burst.from, i)))
    if (what === 'ash') return this.dust > 0.06
    if (what === 'sweep') return dusted(v) < 0.9 && (!m.ash || Array.from({ length: N }, (_, i) => i).some((i) => crew.has(sweepKey(m.ash!.from, i))))
    if (what === 'rock') return this.fell.size > 0
    if (what === 'spring') return (this.burst.get(Number(n)) ?? -1) > 0.3
    if (what === 'rubble') return this.settled
    if (what === 'clear') return v.rubble.some((c) => crew.has(clearKey(at(...c))))
    if (what === 'still') return !this.warm.length || crew.full.some(Boolean)
    if (what === 'dug') return crew.has(digKey(Number(n), 0))
    if (what === 'filled') return crew.full[Number(n)] > 0.5
    if (what === 'homes') return plan.homes.filter((_, k) => crew.has(raiseKey(k))).length >= Math.min(Number(n), plan.homes.length)
    if (what === 'lanterns') return this.lanterns.length > 2
    if (what === 'shows') return this.spots.filter((s) => s.show && this.grown[s.k] > 0.5).length > 12
    if (what === 'leave') return crew.left
    return true
  }

  // ---- The ground -----------------------------------------------------------
  private banks() {
    this.bank.clear()
    this.plan.ducts.forEach((d, n) => {
      const tiles = new Set(d.cells.flatMap(([x, y]) => [-1, 0, 1].flatMap((a) => [-1, 0, 1].filter((b) => x + a >= 0 && x + a < W && y + b >= TOP && y + b < H).map((b) => at(x + a, y + b)))))
      for (const i of tiles) for (let b = 0; b < 8; b++) for (let a = 0; a < 8; a++) {
        const [px, py] = [(i % W) * 8 + a, Math.floor(i / W) * 8 + b]
        const [x, y] = [(px + 0.5) / 8, (py + 0.5) / 8]
        let best = 9
        let k = 0
        let along = 0
        let [dx, dy] = [0, 0]
        for (let s = 0; s < d.line.length - 1; s++) {
          const [[p, q], [u, w]] = [d.line[s], d.line[s + 1]]
          if (Math.min(p, u) > x + 1.2 || Math.max(p, u) < x - 1.2 || Math.min(q, w) > y + 1.2 || Math.max(q, w) < y - 1.2) continue
          const f = seg(x, y, p, q, u, w)
          if (f < best) { best = f; along = s / (d.line.length - 1); [dx, dy] = [u - p, w - q] }
        }
        if (best > d.half + 0.36) continue
        d.along.forEach((o, j) => { if (Math.abs(o - along) < Math.abs(d.along[k] - along)) k = j })
        const long = Math.hypot(dx, dy) || 1
        const key = py * GW + px
        const list = this.bank.get(key) ?? []
        list.push([best - d.half, n, k, along, Math.round((dx / long) * 2), Math.round((dy / long) * 2)])
        this.bank.set(key, list)
      }
    })
  }
  /** Everything that decides how the ground looks is put into a word for each tile. Only tiles whose word has changed are painted again. */
  private ground(v: Valley, now: number) {
    if (now - this.looked < 220) return
    this.looked = now
    const { crew, plan } = this
    const m = v.magma!
    const hour = crew.soft
    const days = (v.hour - v.founded!) / DAY
    const word: string[] = new Array(N).fill('')
    const flows = new Map<number, [number, number, number, number, number][]>()
    const say = (x: number, y: number, r: number, s: string) => { for (let b = Math.max(TOP, y - r); b <= Math.min(H - 1, y + r); b++) for (let a = Math.max(0, x - r); a <= Math.min(W - 1, x + r); a++) word[at(a, b)] += s }
    // Lava: a line through the middle of every tile it has reached, and part of the way into the next.
    m.flows.forEach((f, n) => f.cells.forEach((i, k) => {
      const came = f.from + k * f.pace
      if (hour < came - f.pace || (f.stop !== null && came > f.stop + 4)) return
      const cold = f.stop === null ? Infinity : Math.max(came, f.stop) + 6 + k * f.pace * 0.6
      const [x, y] = [(i % W) + 0.5, Math.floor(i / W) + 0.5]
      const [px, py] = k ? [(f.cells[k - 1] % W) + 0.5, Math.floor(f.cells[k - 1] / W) + 0.5] : [MOUTH[0], MOUTH[1] - 1]
      const q = Math.round(Math.max(0, Math.min(1, (hour - came + f.pace) / f.pace)) * 5) / 5
      if (!q) return
      const old = hour > cold ? Math.min(9, Math.floor((hour - cold) / DAY) + 1) : 0
      if (old >= 9) return
      const s: [number, number, number, number, number] = [px, py, px + (x - px) * q, py + (y - py) * q, old]
      const [cx, cy] = [i % W, Math.floor(i / W)]
      for (let b = Math.max(TOP, cy - 2); b <= Math.min(H - 1, cy + 2); b++) for (let a = Math.max(0, cx - 2); a <= Math.min(W - 1, cx + 2); a++) { const j = at(a, b); const list = flows.get(j); if (list) list.push(s); else flows.set(j, [s]); word[j] += `L${n}.${k}.${q}.${old}` }
    }))
    // Canals, tile by tile as they're dug, and filling up.
    const gray = v.phase === 'flood' ? m.gloom : v.phase === 'after' ? 1 : 0
    const dark = Math.round(Math.max(0, (gray - 0.35) / 0.55) * 24) / 24
    if (v.phase !== 'grow' && v.phase !== 'build') plan.ducts.forEach((d, n) => d.cells.forEach(([x, y], k) => { if (crew.has(digKey(n, k))) say(x, y, 1, `D${n}.${k}.${crew.full[n] ? Math.max(0, Math.min(8, Math.ceil((crew.full[n] - d.along[k]) * d.cells.length) + 3)) : 0}.${dark}`) }))
    // Trodden ground, soil and moss.
    const built = v.houses.filter((h) => crew.house(houseKey(h.plot, h.since)) >= 0 && !crew.stripped(h.plot))
    const soil: [number, number, number, number][] = []
    for (const h of built) { const p = v.plots[h.plot]; soil.push([p.x + 1, p.y + 1.4, 2.1, 1.35]); say(p.x, p.y, 3, `h${h.plot}`) }
    plan.homes.forEach(([x, y], k) => { if (crew.house(raiseKey(k)) >= 0) { soil.push([x + 1, y + 1.4, 2, 1.25]); say(Math.floor(x), Math.floor(y), 3, `g${k}`) } })
    const steps: [number, number, number, number][] = []
    const trail = (cells: Cell[], key: (k: number) => string, id: string) => cells.forEach(([x, y], k) => { if (!crew.has(key(k))) return; const j = k + 1 < cells.length && crew.has(key(k + 1)) ? k + 1 : k; steps.push([x + 0.5, y + 0.5, cells[j][0] + 0.5, cells[j][1] + 0.5]); say(x, y, 1, `t${id}.${k}${j > k}`) })
    for (const h of built) trail(v.paths[h.plot], (k) => pathKey(h.plot, k), String(h.plot))
    v.roads.forEach((r, n) => trail(r, (k) => roadKey(n, k), `r${n}`))
    const moss: [number, number, number, number][] = []
    plan.springs.forEach(([x, y], k) => {
      const o = m.open[k]
      if (o === null || (this.burst.get(k) ?? -1) < 0) return
      const wide = Math.min(1, 0.35 + Math.floor((v.hour - Math.max(o, v.founded!)) / DAY) / 26)
      moss.push([x + 1.5, y + 1.1, 1.6 + 1.6 * wide, 1.1 + 1.15 * wide])
      say(x + 1, y + 1, 4, `m${k}${wide.toFixed(2)}`)
    })
    for (const s of this.spots) { const q = this.grown[s.k]; if (q > 0.3) { const z = Math.round(q * 4) / 4; const [x, y] = [Math.floor(s.c.x), Math.floor(s.c.y)]; moss.push([s.c.x, s.c.y - 0.1, (s.c.size / 21) * z, (s.c.size / 33) * z]); say(x, y, 1, `c${s.k}.${z}`) } }
    const level = dusted(v)
    const cold = snow(v)
    const bed = Math.max(0.18, days < 6 ? 1.1 - days * 0.08 : 0.62 - (days - 6) * 0.0075)
    const crack: [number, number, number, number][] = []
    if (m.crack) {
      const open = m.crack.cells.filter((i) => !crew.has(fillKey(m.crack!.hour, i)))
      const left = new Set(open)
      m.crack.cells.forEach((i, k, all) => { const j = k + 1 < all.length && left.has(all[k + 1]) ? all[k + 1] : i; if (left.has(i)) crack.push([(i % W) + 0.5, Math.floor(i / W) + 0.5, (j % W) + 0.5, Math.floor(j / W) + 0.5]) })
      for (const i of open) say(i % W, Math.floor(i / W), 1, `k${i}`)
    }
    const drift = v.phase === 'flood' || v.phase === 'after' ? Math.round(gray * 12) / 12 : 0
    let any = false
    const husks = this.husk.length ? Math.floor(days * 2) / 2 : 99
    for (let i = TOP * W; i < N; i++) {
      const [x, y] = [i % W, Math.floor(i / W)]
      const sea = smooth('bed', x, y, 5) * 0.75 + noise('bd', x, y) * 0.25 < bed
      const ash = (level > 0 && ashy(v, i, level) && !(m.ash && crew.has(sweepKey(m.ash.from, i)))) || (drift > 0 && ashy(v, i, drift * 1.15))
      const white = cold > 0.05 && noise('flake', i) * 0.45 + noise('fall', x >> 2, y >> 1) * 0.55 < cold * 1.2
      const [gritty, frost] = [Math.round(Math.max(m.ash && crew.has(sweepKey(m.ash.from, i)) ? level * 0.12 : level, drift) * 12) / 12, Math.round(cold * 12) / 12]
      const key = `${sea ? 's' : 'r'}${gritty || ''}w${frost || ''}|${word[i]}${this.husk.length && husks < 26 ? `u${husks}` : ''}`
      if (key !== this.keys[i]) { this.keys[i] = key; any = true; this.tile(x, y, sea, gritty, frost, flows.get(i) ?? [], soil, steps, moss, crack, husks, dark) }
      this.mark(v, i, ash, white)
    }
    if (any) { this.warm = []; for (let k = 0; k < GW * GH; k++) if (this.deep[k] < 0) this.warm.push(k); this.flowed = -9; this.g2.putImageData(this.image, 0, 0) }
  }
  private tile(tx: number, ty: number, sea: boolean, gritty: number, frost: number, flows: [number, number, number, number, number][], soil: number[][], steps: [number, number, number, number][], moss: number[][], crack: [number, number, number, number][], husks: number, dark: number) {
    const close = (r: number[], far: number) => Math.abs(r[0] - tx - 0.5) < r[2] + far && Math.abs(r[1] - ty - 0.5) < r[3] + far
    const beside = (s: number[]) => Math.min(s[0], s[2]) < tx + 1.6 && Math.max(s[0], s[2]) > tx - 0.6 && Math.min(s[1], s[3]) < ty + 1.6 && Math.max(s[1], s[3]) > ty - 0.6
    const [mySoil, myMoss, mySteps, myCrack] = [soil.filter((r) => close(r, 0.7)), moss.filter((r) => close(r, 0.7)), steps.filter(beside), crack.filter(beside)]
    const dead = husks < 26 ? this.husk.filter((o) => Math.abs(o.x - tx - 0.5) < o.rx + 0.6 && Math.abs(o.y - ty - 0.5) < o.ry + 0.6) : []
    const tone = Math.round((smooth('rock', tx, ty, 4) * 0.7 + noise('rk', tx, ty) * 0.3) * 4) / 4
    const { crew } = this
    for (let b = ty * 8; b < ty * 8 + 8; b++) for (let a = tx * 8; a < tx * 8 + 8; a++) {
      const k = b * GW + a
      const [x, y] = [(a + 0.5) / 8, (b + 0.5) / 8]
      let c = mix((sea ? BED : ROCK)[0], (sea ? BED : ROCK)[1], tone)
      for (const o of dead) { const e = ((x - o.x) / o.rx) ** 2 + ((y - o.y) / o.ry) ** 2; if (e < 1 && noise('husk', a >> 1, b >> 1) * 0.7 + (1 - e) * 0.3 > husks / 26) c = mix([84, 80, 66], [98, 92, 72], noise('hk', a, b)) }
      let l = 9
      let run: [number, number] = [0, 0]
      if (flows.length) {
        const wob = (smooth('wob', x, y, 1.3) - 0.5) * 0.8 + (noise('ed', a >> 1, b >> 1) - 0.5) * 0.12
        let slab = 9
        for (const s of flows) { const d = seg(x, y, s[0], s[1], s[2], s[3]) - 0.6 + wob; if (s[4]) { if (d < 0 && s[4] < slab) slab = s[4] } else if (d < l) { l = d; run = [Math.sign(Math.round(s[2] - s[0])) * 2, Math.sign(Math.round(s[3] - s[1])) * 2] } }
        // Gone cold, it's a dark slab that wears down over the days.
        if (slab < 9 && noise('worn', a >> 1, b >> 1) > (slab - 4) / 5) c = mix(slab === 1 ? [58, 34, 38] : SLAB[0], SLAB[1], smooth('slab', x, y, 0.9) > 0.5 ? 1 : 0)
      }
      for (const [cx, cy, rx, ry] of mySoil) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + (noise('so', a >> 1, b >> 1) - 0.5) * 0.35 < 1 && l > 0.45) c = mix(SOIL[0], SOIL[1], tone)
      for (const [cx, cy, rx, ry] of myMoss) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + (noise('mo', a >> 1, b >> 1) - 0.5) * 0.5 < 1 && l > 0.42) { c = mix(MOSS[0], MOSS[1], noise('mg', a >> 1, b >> 1) * 0.6 + tone * 0.4); if (dark) c = mix(c, [66, 64, 76], dark) }
      for (const s of mySteps) if (seg(x, y, ...s) < 0.27 + noise('tr', a >> 1, b >> 1) * 0.12 && l > 0.3) c = [98, 92, 106]
      // Ash and snow lie in drifts with ragged edges.
      if (gritty) { const q = gritty * 1.12 - smooth('ashes', x, y, 1.7) * 0.66 - noise('ash', a >> 1, b >> 1) * 0.34; if (q > 0) c = mix(c, mix(ASH[0], ASH[1], tone), q > 0.12 ? 0.86 : 0.6) }
      if (frost && frost * 1.15 > smooth('fall', x, y, 2.2) * 0.62 + noise('flake', a >> 1, b >> 1) * 0.38) c = mix(c, mix(SNOW[0], SNOW[1], tone), 0.94)
      const s = hash('sp', a, b) % 40
      if (s < 3) c = mix(c, [255, 235, 225], 0.07); else if (s < 6) c = mix(c, [0, 0, 0], 0.2)
      for (const q of myCrack) { const d = seg(x, y, ...q) + (noise('jag', a >> 1, b >> 1) - 0.5) * 0.3; if (d < 0.15) c = [10, 7, 12]; else if (d < 0.27 && c[0] > 12) c = [74, 66, 82] }
      if (l < 0.34 && l >= 0) c = l < 0.1 ? [122, 44, 32] : [74, 38, 36]
      const near = this.bank.get(k)
      if (near) for (const [d, n, j, along, dx, dy] of near) {
        if (!crew.has(digKey(n, j)) || l < 0) continue
        if (d >= 0) { if (l > 0.2) c = d > 0.27 ? [40, 28, 34] : Math.floor((a + b) / 4) % 4 === 0 ? [84, 70, 86] : [124, 108, 128]; continue }
        // An empty bed, until the lava gets here. In the end it goes dark from the far end inward.
        const full = crew.full[n] >= 1 || along < crew.full[n]
        const order = 1 - (n / 7 + along * 0.14) * 0.9 - 0.05 + (noise('skin', a >> 1, b >> 1) - 0.5) * 0.12
        if (!full) { c = d > -0.1 ? [34, 26, 34] : [24, 19, 26]; l = 8; continue }
        if (dark >= 1 || dark > order) { c = smooth('skin', x, y, 0.6) > 0.55 ? [58, 38, 42] : [40, 30, 36]; l = 8; continue }
        l = d
        run = [dx, dy]
      }
      this.deep[k] = l < 0 ? l : 9
      this.run[k * 2] = run[0]
      this.run[k * 2 + 1] = run[1]
      this.paint32[k] = pack(c)
    }
  }
  /** Plates of crust drifting along on the lava. They move a block at a time, four times a second at most. */
  private flow(now: number) {
    if (!this.warm.length || now - this.flowed < 260) return
    this.flowed = now
    this.plates ??= Float32Array.from({ length: 128 * 128 }, (_, k) => {
      const [x, y] = [(k & 127) / 8, (k >> 7) / 8]
      const wrap = (id: string, z: number, s: number) => { const n = 16 / z; const [a, b] = [x / z, y / z]; const [i, j] = [Math.floor(a), Math.floor(b)]; let [u, w] = [a - i, b - j]; u = u * u * (3 - 2 * u); w = w * w * (3 - 2 * w); const f = (p: number, q: number) => noise(id, p % n, q % n); return ((f(i, j) * (1 - u) + f(i + 1, j) * u) * (1 - w) + (f(i, j + 1) * (1 - u) + f(i + 1, j + 1) * u) * w) * s }
      return wrap('plate', 1, 0.65) + wrap('pl2', 0.5, 0.35)
    })
    const t = Math.floor(now / 1100)
    const RIM = pack([250, 196, 92])
    const [P1, P2, P3, P4] = [pack([150, 48, 28]), pack([206, 78, 30]), pack([250, 178, 72]), pack([234, 116, 42])]
    let [x0, y0, x1, y1] = [GW, GH, 0, 0]
    for (const k of this.warm) {
      const l = this.deep[k]
      const [a, b] = [k % GW, (k / GW) | 0]
      const n = this.plates[((b - ((this.run[k * 2 + 1] * t) >> 1)) & 127) * 128 + ((a - ((this.run[k * 2] * t) >> 1)) & 127)]
      this.paint32[k] = l > -0.13 ? RIM : n > 0.61 ? P1 : n > 0.53 ? P2 : l < -0.26 && n < 0.4 ? P3 : P4
      if (a < x0) x0 = a
      if (a > x1) x1 = a
      if (b < y0) y0 = b
      if (b > y1) y1 = b
    }
    this.g2.putImageData(this.image, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1)
  }

  /** Pebbles, fields and rubble. */
  private mark(v: Valley, i: number, ash: boolean, white: boolean) {
    const { crew } = this
    const [x, y] = [i % W, Math.floor(i / W)]
    let key = ''
    const own = this.fieldAt.get(i)
    if (this.cover.has(i) && !crew.has(clearKey(i))) key = 'rubble'
    else if (own && crew.has(fieldKey(...own))) {
      const c = crop(v, v.farms[own[0]], own[1])
      const look = c === 'dead' ? 'A0,2@OrYnRr' : c === 'weeds' ? 'A0,1@Gn' : typeof c === 'number' ? (c < 0.07 ? '' : c < 0.35 ? '=seedling@GO' : c < 0.85 ? 'A0,1@GO' : 'A0,2@GOYS') : ''
      key = `f${white ? 'T8,29@kiri' : `T8,29@rh ${v.phase === 'flood' && v.magma!.gloom > 0.5 ? 'A0,1@GhYg' : look}`}`
    } else if (!/[LDhgtkc]/.test(this.keys[i].split('|')[1]) && !this.bare.has(i)) { const n = noise('mk', x, y); key = n < 0.1 ? 'pT8,29@rh' : n < 0.2 ? 'pT5,30@rh' : n < 0.24 ? 'pT7,30@Bhba' : ''; if (key) key += ash || white ? '-' : '' }
    if (key === (this.marks[i] ?? '')) return
    this.marks[i] = key
    const g = this.bg
    const [X, Y] = [x * 16, y * 16]
    g.clearRect(X, Y, 16, 16)
    if (key === 'rubble') this.view.wreck(g, i, X, Y)
    else if (key[0] === 'f') { g.fillStyle = white ? 'rgb(196,203,230)' : ash ? 'rgb(92,88,96)' : 'rgb(50,42,52)'; g.fillRect(X, Y, 16, 16); for (const p of key.slice(1).split(' ')) if (p) g.drawImage(pic(p), X, Y) }
    else if (key) { g.globalAlpha = key.endsWith('-') ? 0.3 : 0.8; g.drawImage(pic(key.slice(1).replace('-', '')), X, Y); g.globalAlpha = 1 }
  }
  private fieldAt = new Map<number, [number, number]>()
  private bare = new Set<number>()

  private range(v: Valley) {
    const white = snow(v) > 0.45
    const hot = v.magma!.flows.some((f) => f.kind !== 'burst' && f.stop === null)
    const key = `${white}${hot}`
    if (key === this.hill) return
    this.hill = key
    const g = this.hg
    const look = white ? '' : HILL
    for (let y = 0; y < 2; y++) for (let x = 0; x < W; x++) { g.fillStyle = 'rgb(12,11,18)'; g.fillRect(x * 16, y * 16, 16, 16); g.drawImage(pic(`T${5 + (x % 2)},${(white ? 24 : 22) + (y % 2)}${look}`), x * 16, y * 16) }
    g.fillStyle = 'rgb(20,19,28)'
    g.fillRect(0, 32, PW, 32)
    for (let x = 0; x < W; x += 2) { if ([8, 18, 26, 28].includes(x)) continue; for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) g.drawImage(pic(white ? `T${5 + a},${18 + b}` : `T${7 + a},${22 + b}${look}`), (x + a) * 16, 32 + b * 16) }
    for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) g.drawImage(pic(hot ? `A${a},${7 + b}` : `T${7 + a},${22 + b}${look}`), 26 * 16 + a * 32, b * 32 + 2, 32, 32)
  }

  // ---- One frame -------------------------------------------------------------
  draw(v: Valley, now: number, dt: number, haste: number, slow: number) {
    const { view, crew, plan } = this
    const g = view.g
    crew.haste = haste
    crew.slow = slow
    crew.dark = view.dark
    crew.aloft = this.lanterns.length
    if (v.empty !== null) for (const h of v.houses) if (h.worn) view.ruins.set(h.plot, h.worn)
    if (!this.fieldAt.size || this.sown !== v) { this.sown = v; this.fieldAt.clear(); v.farms.forEach((f, n) => f.cells.forEach((c, k) => this.fieldAt.set(at(...c), [n, k]))); this.bare = new Set([...plan.springs.flatMap(([x, y]) => Array.from({ length: 6 }, (_, k) => at(x + (k % 3), y + Math.floor(k / 3)))), at(...plan.pot), ...HOUSE.map(([a, b]) => at(plan.store.x + a, plan.store.y + b)), ...v.graves.map((c) => at(...c))]) }
    const t = now / 1000
    crew.update(v, dt)
    this.sprout(v)
    this.ground(v, now)
    this.flow(now)
    this.range(v)
    this.ease(v, dt)
    // The ground shakes when it splits, and when the ring comes down. Only a pixel, and only for a moment.
    const jolt = this.shake >= 0 && this.shake < 2.6 ? Math.round(Math.sin(this.shake * 26) * (1 - this.shake / 2.6) * 1.6) : 0
    g.save()
    if (jolt) g.translate(jolt, 0)
    g.imageSmoothingEnabled = false
    g.drawImage(this.low, 0, 0, PW, PH)
    g.drawImage(this.bits, 0, 0)
    g.drawImage(this.hills, 0, 0)
    this.pools(v, t, dt)
    view.flames.ground(v, dt)
    const frame = Math.floor(now / 260) % 2
    const starving = hunger(v)
    const queue: Queue = []
    const put = (name: string, x: number, y: number, z = 16) => queue.push({ y: y + z - 1, draw: () => g.drawImage(pic(name), Math.round(x), Math.round(y), z, z) })
    this.bridges(v, g)
    this.crumble(v, queue, now, dt)
    this.wonder(v, queue, frame, t)
    this.dead(v, queue)
    for (const h of v.houses) if (!crew.stripped(h.plot)) { view.house(v, h, queue, frame, t, starving); this.roofed(v, h, queue, t) }
    this.homes(v, queue)
    view.flames.feed(v, queue, t)
    for (const h of v.houses) if (!crew.stripped(h.plot)) v.plots[h.plot].yard.forEach((o, k) => { if (v.hour - h.since > (k + 1) * 14 && crew.house(houseKey(h.plot, h.since)) === 1 && this.deep[(o.y * 8 + 4) * GW + o.x * 8 + 4] === 9 && !this.cover.has(at(o.x, o.y))) put(o.what, o.x * 16, o.y * 16) })
    this.hearth(v, put, frame, starving)
    view.larder(v, queue)
    v.yard.forEach((dug, n) => { if (crew.has(graveKey(n))) { const [x, y] = v.graves[n]; const days = (v.hour - dug) / DAY; put(days < 9 ? 'T3,2' : days < 20 ? 'T4,2' : noise('stone', n) < 0.6 ? 'T3,3' : 'T4,3', x * 16 + (hash('gx', n) % 5) - 2, y * 16 - 2) } })
    for (const f of v.magma!.flows) for (const i of f.dikes ?? []) if (crew.has(dikeKey(f.from, i))) { const [x, y] = [(i % W) * 16, Math.floor(i / W) * 16]; queue.push({ y: y + 13, draw: () => { g.fillStyle = 'rgba(6,3,6,.4)'; g.fillRect(x + 1, y + 12, 15, 4); g.drawImage(pic('T0,30@BgbhIW'), x, y) } }) }
    this.mushrooms(queue, g)
    this.stones(v, queue, t, dt)
    crew.workers.forEach((w, n) => this.person(v, w, n, queue, frame, t))
    for (const q of queue.sort((a, b) => a.y - b.y)) q.draw()
    view.lost(v, dt, t)
    view.dusting(dt)
    view.rubble(v, dt)
    this.sparks(t)
    view.flames.air(v, t, dt)
    view.murder(v, t, dt, starving)
    view.sickness(v, now)
    this.steam(v, t)
    this.fumes(v, t)
    this.arcs(v, t)
    this.fallout(v, t)
    view.snowfall(v, t)
    g.restore()
    this.lights(v)
    view.nightfall(v, now)
    this.glows(v)
    this.festival(dt, t)
  }
  private sown: Valley | null = null

  /** Whatever changes by degrees, eased so that nothing snaps. */
  private ease(v: Valley, dt: number) {
    const m = v.magma!
    const golden = v.phase !== 'grow' && v.phase !== 'build'
    const to = (a: number, b: number, s: number) => a + Math.max(-dt * s, Math.min(dt * s, b - a))
    this.lit = to(this.lit, !golden ? 0 : v.phase === 'gold' ? 1 : v.phase === 'flood' ? 1 - m.gloom * 0.5 : Math.max(0, 0.5 - (v.hour - v.since) / DAY), 0.2)
    this.smoke = to(this.smoke, !golden ? 0 : v.phase === 'gold' ? 0.4 : v.phase === 'flood' ? 0.6 + m.gloom : Math.max(0.1, 1 - (v.hour - v.since) / DAY / 2), 0.1)
    this.gloom = to(this.gloom, golden ? m.gloom : 0, 0.1)
    this.dust = to(this.dust, ashen(v), 0.2)
    if (m.crack && m.crack.hour !== this.cracked) { this.cracked = m.crack.hour; if (v.hour - m.crack.hour < 5) this.shake = 0 }
    if (this.shake >= 0) this.shake = this.shake > 4 ? -1 : this.shake + dt
    m.open.forEach((o, k) => { if (o !== null) this.burst.set(k, (this.burst.get(k) ?? -0.01) + dt) })
  }

  /** The hot springs, the only water there is. A new one throws itself into the air first. */
  private pools(v: Valley, t: number, dt: number) {
    const g = this.view.g
    void dt
    this.basin ??= this.bath()
    this.plan.springs.forEach(([x, y], k) => {
      const age = this.burst.get(k)
      if (age === undefined || age < 0) return
      const q = Math.min(1, age / 5)
      const [w, h] = [Math.round(this.basin!.width * (0.3 + 0.7 * q)), Math.round(this.basin!.height * (0.3 + 0.7 * q))]
      g.drawImage(this.basin!, Math.round(x * 16 + 24 - w / 2), Math.round(y * 16 + 17 - h / 2), w, h)
      // Slow rings on the water.
      for (let n = 0; n < 2; n++) { const r = (t * 0.25 + n / 2 + k * 0.3) % 1; g.fillStyle = `rgba(150,206,214,${0.5 * (1 - r)})`; const [a, b] = [Math.round((x * 16 + 24 + (n ? -7 : 8) - 2 - r * 8) / 2) * 2, y * 16 + 14 + n * 6]; g.fillRect(a, b, 4 + Math.round(r * 8) * 2, 1) }
    })
    void v
  }
  private basin: Pic | null = null
  private bath(): Pic {
    const [p, g] = canvas(52, 38)
    for (let b = -18; b < 20; b += 2) for (let a = -26; a < 26; a += 2) { const e = (a / 22) ** 2 + (b / 15) ** 2 + (noise('spr', a + 50, b + 50) - 0.5) * 0.14; if (e < 1.28) { g.fillStyle = e > 1 ? 'rgb(124,116,130)' : e > 0.78 ? 'rgb(58,104,128)' : 'rgb(74,136,152)'; g.fillRect(a + 26, b + 18, 2, 2) } }
    return p
  }
  private steam(v: Valley, t: number) {
    const g = this.view.g
    this.plan.springs.forEach(([x, y], k) => {
      const age = this.burst.get(k)
      if (age === undefined || age < 0) return
      for (let n = 0; n < 9; n++) { const q = (t * 0.13 + n / 9 + noise('st', k, n) * 0.08) % 1; const z = 4 + Math.round(q * 5) * 2; g.fillStyle = `rgba(214,218,232,${0.36 * (1 - q) * Math.min(1, q * 5)})`; g.fillRect(Math.round((x * 16 + 24 + (noise('sx', k, n) - 0.5) * 26 + q * 12 - z / 2) / 2) * 2, Math.round((y * 16 + 12 - q * 32) / 2) * 2, z, Math.round(z * 0.7)) }
      // A column of hot water, for as long as it lasts.
      if (age > 9) return
      const high = Math.min(1, age / 0.8) * Math.min(1, (9 - age) / 3)
      for (let n = 0; n < 70; n++) { const q = (t * 0.9 + noise('gy', n)) % 1; const a = (noise('ga', n) - 0.5) * 2; const [px, py] = [x * 16 + 24 + a * (3 + q * 22), y * 16 + 14 - high * 92 * (q * 1.9 - q * q * 1.9) * (0.7 + noise('gh', n) * 0.6)]; g.fillStyle = n % 3 ? 'rgba(214,232,240,.85)' : 'rgba(122,190,204,.85)'; const z = 2 + (n % 3) * 2; g.fillRect(Math.round(px / 2) * 2, Math.round(py / 2) * 2, z, z) }
    })
    void v
  }

  // ---- The old ring ------------------------------------------------------------
  private crumble(v: Valley, queue: Queue, now: number, dt: number) {
    if (this.settled) return
    const { view } = this
    const old = v.old!
    const [w, h] = SIZE[old.kind]
    if (v.fell !== null && this.fall < 0) { this.fall = 0; this.shake = 0 }
    const from = this.down
    this.down += Math.min(v.fallen - this.down, dt * (v.fell !== null ? 0.24 : 0.02))
    const lost = this.ringed!.update(1, this.down, 0)
    const z = ART.ring.scale * 2
    const [X, Y] = [old.x * 16, old.y * 16]
    for (const o of lost.slice(0, 40)) view.falling.push({ kind: 'ring', s: o, x: X + o.x * z, y: Y + o.y * z, vx: (noise(o.x, o.y, now) - 0.5) * 46 + (v.fell !== null ? v.way * (14 + noise(o.x, now) * 50) : 0), vy: -12 - noise(o.y, now) * 26, floor: Y + h * 16 - 4 + noise(now, o.x) * 10 })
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
    // Gray with soot. Drawn from a copy, made again only when a piece has gone.
    const key = `${Math.floor(this.down * 400)}`
    if (this.ruin?.key !== key) {
      const [p, g] = this.ruin ? [this.ruin.pic, this.ruin.pic.getContext('2d')!] : canvas(w * 16, h * 16)
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.globalCompositeOperation = 'source-over'
      g.clearRect(0, 0, p.width, p.height)
      g.translate(-X, -Y)
      this.ringed!.draw(g)
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.globalCompositeOperation = 'source-atop'
      g.fillStyle = 'rgba(54,52,72,.5)'
      g.fillRect(0, 0, p.width, p.height)
      this.ruin = { key, pic: p }
    }
    const p = this.ruin.pic
    queue.push({ y: Y + h * 16 - 10, draw: () => view.g.drawImage(p, X, Y) })
  }

  // ---- The furnace -----------------------------------------------------------------
  private flare(): Pic {
    const { art } = building('furnace')
    const d = art.getContext('2d')!.getImageData(0, 0, 48, 32).data
    const [p, g] = canvas(144, 96)
    HOLES.forEach(([x0, y0, x1, y1], n) => { const cs = n === 1 ? [[250, 180, 72], [234, 112, 40]] : [[255, 232, 140], [250, 180, 72], [234, 112, 40]]; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const k = (y * 48 + x) * 4; if (d[k + 3] === 0 || Math.max(d[k], d[k + 1], d[k + 2]) < 12) { g.fillStyle = `rgb(${cs[Math.min(cs.length - 1, Math.floor(((y - y0) / (y1 - y0)) * cs.length))].join()})`; g.fillRect(x * 3, y * 3, 3, 3) } } })
    return p
  }
  private wonder(v: Valley, queue: Queue, frame: number, t: number) {
    const built = progress(v)
    if (!built) return
    const g = this.view.g
    const [X, Y] = [v.site.x * 16, v.site.y * 16]
    this.furnace.update(built, 0, 0)
    queue.push({ y: Y + 94, draw: () => {
      g.fillStyle = 'rgba(6,3,6,.5)'
      g.fillRect(X + 6, Y + 88, 132, 8)
      this.furnace.draw(g)
      if (this.lit > 0.01) { this.fires ??= this.flare(); g.globalAlpha = Math.min(1, this.lit * (0.93 + 0.07 * Math.sin(t * 0.8))); g.drawImage(this.fires, X, Y); g.globalAlpha = 1 }
      this.view.site(v, this.furnace, built, frame)
    } })
  }
  private fumes(v: Valley, t: number) {
    const g = this.view.g
    if (this.smoke > 0.02) {
      const [x, y] = [v.site.x * 16 + 72, v.site.y * 16 + 2]
      const many = Math.round(26 * this.smoke + 8)
      for (let k = 0; k < many; k++) { const q = (t * 0.045 + noise('fq', k)) % 1; const z = Math.round((6 + q * 22 * (0.5 + this.smoke * 0.6)) / 2) * 2; const lean = 70 + noise('fl', k) * 60; g.fillStyle = `rgba(${q < 0.4 ? '104,98,112' : '88,84,100'},${0.55 * Math.min(1, this.smoke + 0.2) * (1 - q) * Math.min(1, q * 8)})`; g.fillRect(Math.round((x + lean * q * q + (noise('fx', k) - 0.5) * (18 + q * 40) - z / 2) / 2) * 2, Math.round((y - q * 110 - z / 2) / 2) * 2, z, Math.round(z * 0.8)) }
    }
    // The mountain smokes for as long as lava comes out of it.
    const awake = v.magma!.flows.some((f) => f.kind !== 'burst' && f.stop === null)
    this.plume += ((awake ? 1 : 0.15) - this.plume) * 0.01
    for (let k = 0; k < 18; k++) { const q = (t * 0.05 + k / 18) % 1; const z = 5 + Math.round(q * 9) * 2; g.fillStyle = `rgba(72,66,80,${0.6 * this.plume * (1 - q) * Math.min(1, q * 6)})`; g.fillRect(Math.round((28 * 16 - q * 70 + (noise('px', k) - 0.5) * 20 * (0.4 + q) - z / 2) / 2) * 2, Math.round((10 - q * 12) / 2) * 2, z, Math.round(z * 0.7)) }
  }
  private plume = 1

  // ---- Houses, bridges and mushrooms ---------------------------------------------------
  look(v: Valley, plot: number): string { const id = hash(v.seed, 'hut', plot); return HUTS[plot ? id % 4 : 0] + ROOFS[(id >>> 4) % 4] }
  /** Lava has reached it, as far as anyone can see. */
  charred(v: Valley, h: House): boolean { const f = v.magma!.flows.find((o) => o.plot === h.plot && (o.stop === null || v.hour - o.stop < 40)); return !!f && this.crew.soft > f.from + (f.cells.length - 3) * f.pace }
  private roofed(v: Valley, h: House, queue: Queue, t: number) {
    const g = this.view.g
    const p = v.plots[h.plot]
    const [x, y] = [p.x * 16, p.y * 16]
    if (this.crew.house(houseKey(h.plot, h.since)) < 1) return
    const f = h.burning === undefined ? null : v.magma!.flows.find((o) => o.plot === h.plot && this.crew.soft > o.from + (o.cells.length - 4) * o.pace)
    if (f) {
      this.view.lamp(x + 16, y + 14, 80, 1)
      for (const [a, b, z, k] of [[-4, -14, 22, 18], [12, -18, 24, 18], [3, -22, 22, 20], [-5, 8, 18, 18], [18, 7, 18, 18]]) queue.push({ y: y + 32.5, draw: () => { const tall = z * (0.86 + 0.14 * Math.sin(t * 1.7 + a)); g.drawImage(pic(`A${Math.floor(t * 3.2 + a / 5 + 9) % 2},${k}`), x + a, Math.round(y + b + z - tall), z, Math.round(tall)) } })
    }
    const ash = Math.max(dusted(v), this.gloom * 0.9)
    if (ash > 0.15 && snow(v) < 0.3) queue.push({ y: y + 31.6, draw: () => { g.fillStyle = `rgba(150,146,158,${Math.min(0.8, ash)})`; for (let k = 0; k < 13; k++) g.fillRect(x + 3 + k * 2, y + 5 + Math.floor(noise('ra', h.plot, k) * 4) * 2 - (k > 3 && k < 10 ? 4 : 0), 2, 2 + (k % 2)) } })
  }
  private homes(v: Valley, queue: Queue) {
    const { view, crew } = this
    const g = view.g
    const white = snow(v) > 0.35
    this.plan.homes.forEach(([a, b], k) => {
      const up = crew.house(raiseKey(k))
      if (up < 0) return
      const [x, y] = [Math.round(a * 16), Math.round(b * 16) - 2]
      const lit = up === 1 && view.dark > 0.2 && living(v).length > k * 2 && view.lit(hash('home', k) % 997)
      if (lit) view.lamp(x + 16, y + 26, 34, 0.8)
      queue.push({ y: y + 31, draw: () => {
        g.fillStyle = 'rgba(4,3,3,.3)'
        g.fillRect(x + 2, y + 28, 30, 5)
        g.drawImage(pic(up < 0.5 ? 'T6,28' : up < 1 ? 'T2,2@OIRBrb' : HOMES[(k >> 1) % 4] + (white ? 'bWQW' : '')), x, y, 32, 32)
        if (lit) { g.fillStyle = css('O'); g.fillRect(x + 10, y + 20, 11, 8); g.fillStyle = css('S'); g.fillRect(x + 12, y + 22, 7, 6) }
      } })
    })
  }
  private bridges(v: Valley, g: CanvasRenderingContext2D) {
    if (v.phase === 'grow' || v.phase === 'build') return
    this.plan.bridges.forEach((b, n) => {
      if (!this.crew.has(bridgeKey(n, 0))) return
      const [x, y] = this.plan.ducts[b.canal].cells[b.cells[0]]
      const [cx, cy] = [x * 16 + 8, y * 16 + 10]
      for (let k = -14; k <= 14; k += 2) {
        const up = Math.round((1 - (k / 14) ** 2) * 2) * 2
        g.fillStyle = (k + 14) % 8 < 2 ? 'rgb(74,62,78)' : 'rgb(138,122,140)'
        if (b.flat) { g.fillRect(cx + k, cy - 6 - up, 2, 12); g.fillStyle = 'rgb(178,164,180)'; g.fillRect(cx + k, cy - 7 - up, 2, 1); g.fillStyle = 'rgb(50,38,46)'; g.fillRect(cx + k, cy + 6 - up, 2, 2) }
        else { g.fillRect(cx - 7, cy + k - up, 14, 2); g.fillStyle = 'rgb(178,164,180)'; g.fillRect(cx - 8, cy + k - up, 1, 2); g.fillRect(cx + 7, cy + k - up, 1, 2) }
      }
    })
  }
  /** Which mushrooms are up, and how big. They come up in a moment and grow for days. */
  private sprout(v: Valley) {
    const { crew, plan } = this
    const taken = (c: Cap) => {
      const i = at(Math.floor(c.x), Math.min(H - 1, Math.floor(c.y - 0.05)))
      if (!crew.foot[i] || this.cover.has(i) || crew.hot[i]) return true
      const own = this.fieldAt.get(i)
      const k = i % W
      const y = Math.floor(i / W)
      return (!!own && v.farms[own[0]].opened !== null) || (k === plan.pot[0] && y === plan.pot[1]) || (k >= plan.store.x && k < plan.store.x + 2 && y >= plan.store.y && y < plan.store.y + 3) || v.graves.slice(0, v.yard.length).some((o) => at(...o) === i)
    }
    for (const s of this.spots) {
      const want = (!s.show && crew.picked.has(s.k)) || taken(s.c) ? 0 : capAt(v, s.c.by, s.c.turn, s.k)
      const was = this.grown[s.k] ?? want
      this.grown[s.k] = was + Math.max(-0.03, Math.min(0.02, want - was))
    }
  }
  private mushrooms(queue: Queue, g: CanvasRenderingContext2D) {
    for (const { c, k } of this.spots) {
      const q = this.grown[k]
      if (q < 0.06) continue
      const z = Math.max(4, Math.round(c.size * q))
      const gray = noise('gray', k) * 0.8 + 0.1 < this.gloom
      const [x, y] = [Math.round(c.x * 16 - z / 2), Math.round(c.y * 16 - z * 0.88)]
      queue.push({ y: c.y * 16 - 1, draw: () => g.drawImage(pic((c.big && z >= 18 ? '=glowcap' : '=caps') + (gray ? GRAY : CAPS[c.tint])), x, y, z, z) })
    }
  }
  /** What's left of the floating gardens, for the first weeks. */
  private dead(v: Valley, queue: Queue) {
    const days = (v.hour - v.founded!) / DAY
    if (!this.husk.length || days > 20) return
    const g = this.view.g
    this.husk.forEach((o, n) => o.tree.forEach(([x, y], k) => {
      const q = Math.min(1, (20 - days) / 4 - noise('stump', n, k))
      if (q <= 0.05 || this.crew.hot[at(Math.max(0, Math.min(W - 1, Math.floor(x))), Math.max(TOP, Math.min(H - 1, Math.floor(y))))]) return
      queue.push({ y: y * 16, draw: () => { g.globalAlpha = q; g.drawImage(pic('T1,20@OhRhra'), Math.round(x * 16) - 8, Math.round(y * 16) - 16); g.globalAlpha = 1 } })
    }))
  }

  /** The fire they share, or in hard times the empty pot. */
  private hearth(v: Valley, put: (name: string, x: number, y: number, z?: number) => void, frame: number, starving: number) {
    const [x, y] = this.plan.pot
    if ((v.phase !== 'grow' && v.phase !== 'build') || !living(v).length || this.cover.has(at(x, y)) || ashen(v) > 0.7) return
    if (starving > 0.6) { put('T4,28@BgbakabarrRr', x * 16 - 4, y * 16 - 10, 24); return }
    put(`A${frame},19`, x * 16, y * 16)
    this.view.lamp(x * 16 + 8, y * 16 + 6, 62, 1)
  }

  private person(v: Valley, w: Digger, n: number, queue: Queue, frame: number, t: number) {
    if (w.hidden) return
    const g = this.view.g
    const beat = (frame + n) % 2
    const walking = w.path.length > 0
    const what = w.job?.what
    const pose = w.down ? 5 : w.ablaze !== undefined ? 3 + (Math.floor(t * 6.6 + n) % 2) : w.working && w.bucket ? 3 : w.working && !walking && what !== 'queue' && what !== 'stroll' && what !== 'lantern' ? 3 + (w.job?.key || what === 'cut' ? beat : 0) : walking ? 1 + beat : 1
    const [x, y] = [w.x * 16, w.y * 16 - 3]
    queue.push({ y: y + 16, draw: () => {
      g.drawImage(pic(`C${pose},${w.look}${w.ill ? '@SZWZBZOZYZRzrzbzkz' : ''}`), Math.round(x), Math.round(y))
      const bring = walking && !w.working ? (what === 'dike' || what === 'fill' || what === 'bridge' ? 'T0,30' : what === 'house' || what === 'raise' || what === 'patch' ? 'T8,28' : what === 'field' ? '=sack' : '') : ''
      if (bring || w.load === 'stone') g.drawImage(pic(bring || 'T0,30@BgbhIW'), Math.round(x) + 3, Math.round(y) - 7, 10, 10)
      if (w.load === 'in' || w.load === 'home') for (let k = 0; k < (w.sacks ?? 1); k++) g.drawImage(pic(w.load === 'in' ? '=crate' : '=sack'), Math.round(x) + 2 + [0, -4, 4][k], Math.round(y) - 9, 12, 12)
      if (w.going) g.drawImage(pic('=sack'), Math.round(x) + 4, Math.round(y) - 8, 11, 11)
      if (w.load === 'lantern') g.drawImage(pic(`=lantern${TINT[w.tint ?? 0]}`), Math.round(x) + 2, Math.round(y) - 10, 12, 12)
    } })
    if (w.load === 'lantern') this.held.push([x + 8, y - 4, w.tint ?? 0])
    this.view.flames.person(w, x, y, queue, t)
    if (w.ill) queue.push({ y: 990, draw: () => { for (let k = 0; k < 4; k++) { const q = (t * 0.45 + k / 4 + n * 0.21) % 1; g.fillStyle = `rgb(${200 - q * 60},${240 - q * 70},100)`; g.fillRect(Math.round(x + 8 + Math.sin(q * 7 + k) * 5), Math.round(y + 4 - q * 24), k % 2 ? 2 : 3, k % 2 ? 2 : 3) } } })
    void v
  }
  private held: [number, number, number][] = []

  // ---- What the mountain throws ----------------------------------------------------------
  private rock(o: { i: number; plot?: number }): [number, number] { return [(o.i % W) * 16 + (o.plot === undefined ? 8 : 16), Math.floor(o.i / W) * 16 + (o.plot === undefined ? 10 : 12)] }
  /** Stones that have come down lie where they fell, and go cold. */
  private stones(v: Valley, queue: Queue, t: number, dt: number) {
    const r = v.magma!.rocks
    const g = this.view.g
    if (!r) { this.fell.clear(); return }
    for (const o of r.lands) {
      if (v.hour < o.hour) continue
      if (!this.fell.has(o.hour)) { this.fell.set(o.hour, 0); const [x, y] = this.rock(o); for (let k = 0; k < 9; k++) this.view.billows.push({ x: x + (noise('ix', k, o.i) - 0.5) * 22, y: y + (noise('iy', k, o.i) - 0.5) * 10, t: 0, n: k }) }
      const age = this.fell.get(o.hour)! + dt
      this.fell.set(o.hour, age)
      if (o.plot !== undefined) continue
      const [x, y] = this.rock(o)
      const days = (v.hour - r.from) / DAY
      const heat = Math.max(0, 1 - (v.hour - o.hour) / 30)
      const show = Math.min(1, (6 - days) / 1.5)
      if (heat > 0.05) this.view.lamp(x, y, 34 * heat + 10, heat)
      queue.push({ y: y + 6, draw: () => {
        g.globalAlpha = Math.max(0, show)
        g.fillStyle = 'rgba(8,6,10,.6)'
        g.fillRect(x - 12, y - 1, 24, 9)
        g.fillRect(x - 8, y - 4, 16, 14)
        g.drawImage(pic('T0,30@BabkIhWh'), x - 8, y - 9)
        if (heat > 0.02) { g.globalAlpha = Math.max(0, show) * heat * (0.85 + 0.15 * Math.sin(t * 1.3)); g.drawImage(pic('T0,30@BRbrIOWS'), x - 8, y - 9) }
        g.globalAlpha = 1
      } })
    }
  }
  private arcs(v: Valley, t: number) {
    const r = v.magma!.rocks
    if (!r) return
    const g = this.view.g
    const { per, exact } = this.crew
    const hour = exact ?? this.crew.soft + 1
    for (const o of r.lands) {
      const q = 1 - ((o.hour - hour) * per) / 2.2
      if (q <= 0 || v.hour >= o.hour) continue
      const [x1, y1] = this.rock(o)
      const spot = (p: number): [number, number] => [448 + (x1 - 448) * p, 12 + (y1 - 12) * p - Math.sin(p * Math.PI) * 60]
      for (let k = 9; k >= 0; k--) { const p = Math.max(0, q - k * 0.022); const [x, y] = spot(p); const z = k ? 9 - k * 0.7 : 10; g.fillStyle = k ? `rgba(${k < 3 ? '250,178,72' : k < 6 ? '206,78,30' : '92,80,96'},${0.75 - k * 0.06})` : 'rgb(255,226,140)'; g.fillRect(Math.round((x - z / 2) / 2) * 2, Math.round((y - z / 2) / 2) * 2, Math.round(z / 2) * 2, Math.round(z / 2) * 2) }
      const [x, y] = spot(q)
      this.view.lamp(x, y, 40, 0.9)
    }
    void t
  }
  /** A few sparks drift up out of the lava, and nowhere else. */
  private sparks(t: number) {
    if (!this.warm.length) return
    const g = this.view.g
    const many = Math.min(26, 4 + this.warm.length / 90)
    for (let k = 0; k < many; k++) {
      const life = t * 0.35 + noise('ks', k)
      const q = life % 1
      const i = this.warm[Math.floor(noise('ka', k, Math.floor(life)) * this.warm.length)]
      if (this.deep[i] > -0.2) continue
      g.fillStyle = `rgba(${k % 2 ? '250,214,120' : '230,130,56'},${1 - q})`
      g.fillRect((i % GW) * 2 + Math.round(Math.sin(q * 5 + k) * 2) * 2, Math.floor(i / GW) * 2 - Math.round(q * 13) * 2, 2, 2)
    }
  }
  /** Ash in the air, falling slowly, and the gray light that comes with it. */
  private fallout(v: Valley, t: number) {
    const g = this.view.g
    const much = Math.max(this.dust, this.gloom * (v.phase === 'after' ? 0.35 : 0.8))
    if (this.gloom > 0.01) { g.fillStyle = `rgba(24,24,44,${0.42 * this.gloom})`; g.fillRect(0, 0, PW, PH) }
    if (much < 0.02) return
    g.fillStyle = `rgba(58,56,70,${0.34 * this.dust})`
    if (this.dust > 0.01) g.fillRect(0, 0, PW, PH)
    const flakes = Math.round(40 + much * 330)
    for (let n = 0; n < flakes; n++) {
      const u = noise('flakes', n)
      const y = (t * (9 + u * 13) + n * 61) % PH
      const x = (n * 97 - t * (3 + 9 * u) + Math.sin(t * 0.6 + n) * 7 + PW * 40) % PW
      g.fillStyle = n % 3 ? 'rgba(150,146,158,.85)' : 'rgba(104,100,114,.85)'
      g.fillRect(Math.round(x), Math.round(y), n % 4 ? 1 : 2, n % 4 ? 1 : 2)
    }
  }

  // ---- Light --------------------------------------------------------------------------------
  /** Lava lights up everything around it. */
  private lights(v: Valley) {
    if (this.view.dark < 0.02) return
    for (let y = TOP; y < H; y++) for (let x = 0; x < W; x++) { let n = 0; for (const [a, b] of [[2, 2], [5, 5], [2, 5], [5, 2], [4, 4]]) if (this.deep[(y * 8 + b) * GW + x * 8 + a] < 0) n++; if (n > 0) this.view.lamps.push([x * 16 + 8, y * 16 + 8, n > 2 ? 48 : 38, 1]) }
    if (this.lit > 0.05) this.view.lamps.push([v.site.x * 16 + 72, v.site.y * 16 + 60, 118, 0.78 * this.lit])
    if (this.hill.includes('true') && v.magma!.flows.some((f) => f.kind !== 'burst' && f.stop === null)) this.view.lamps.push([28 * 16, 34, 64, 0.9])
  }
  private halo(c: string, r: number): Pic {
    const key = `${c}|${r}`
    let p = this.halos.get(key)
    if (p) return p
    let g: CanvasRenderingContext2D;
    [p, g] = canvas(r * 2, r * 2)
    for (let k = 4; k > 0; k--) { const R = Math.round((r * k) / 8) * 2; const s = Math.round(R * 0.3) * 2; g.fillStyle = `rgba(${c},.08)`; g.fillRect(r - R, r - s, R * 2, s * 2); g.fillRect(r - s, r - R, s * 2, R * 2) }
    this.halos.set(key, p)
    return p
  }
  /** Mushrooms shine by themselves in the dark. */
  private glows(v: Valley) {
    const g = this.view.g
    const dark = this.view.dark * (1 - this.gloom)
    if (dark < 0.05) { this.held.length = 0; return }
    g.globalAlpha = Math.min(1, dark)
    for (const { c, k } of this.spots) {
      const q = this.grown[k]
      if (q < 0.3) continue
      const r = Math.round((c.size * q * 0.85) / 4) * 4
      const p = this.halo('186,150,245', r)
      g.drawImage(p, Math.round(c.x * 16) - r, Math.round(c.y * 16 - c.size * q * 0.6) - r)
    }
    for (const [x, y, tint] of this.held) g.drawImage(this.halo(HALO[tint], 16), Math.round(x) - 16, Math.round(y) - 16)
    g.globalAlpha = 1
    this.held.length = 0
    void v
  }
  /** Lanterns ride up on the furnace's heat, over the mountains and away. */
  private festival(dt: number, t: number) {
    const g = this.view.g
    this.lanterns = this.lanterns.filter((o) => {
      o.t += dt
      const up = Math.min(1, o.t / 5)
      o.y -= dt * up * (5 + (o.n % 4))
      o.x += dt * (Math.sin(t * 0.35 + o.n * 1.7) * 3.2 + 1.2 + ((o.n % 7) - 3) * 0.5)
      return o.y > -20
    })
    const dark = this.view.dark
    for (const o of this.lanterns) {
      const [x, y] = [Math.round(o.x), Math.round(o.y)]
      if (dark > 0.05) { const r = Math.round(((o.z * 0.5 + 5) * 1.7) / 4) * 4; g.globalAlpha = Math.min(1, dark); g.drawImage(this.halo(HALO[o.tint], r), x - r, y - r); g.globalAlpha = 1 }
      g.drawImage(pic(`=lantern${TINT[o.tint]}`), x - (o.z >> 1), y - (o.z >> 1), o.z, o.z)
    }
  }
}
