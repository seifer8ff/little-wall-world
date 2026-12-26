import { hash, noise } from '../core/rng'
import { glyph, textWidth } from '../core/font'
import { canvas, css, pic, readTile, type Pic } from '../view/art'
import { H, SIZE, TOP, W, at, inLake, ring, type Cell, type Wonder, type WonderKind } from './land'
import { Crew, canalKey, fieldKey, houseKey, laneKey, roadKey } from './crew'
import { DAY, buried, crop, hauling, stormy, progress, wet, type Age, type House, type Kind, type News, type Town } from './sim'

const PW = W * 16
const PH = H * 16
/** Where each wonder is in the tileset, and how much bigger it's drawn. */
export const ART: Record<WonderKind, { x: number; y: number; w: number; h: number; scale: number }> = {
  pyramid: { x: 2, y: 4, w: 2, h: 2, scale: 4 },
  ring: { x: 0, y: 16, w: 3, h: 2, scale: 3 },
  spires: { x: 3, y: 14, w: 3, h: 2, scale: 3 },
  furnace: { x: 3, y: 8, w: 3, h: 2, scale: 3 },
  angel: { x: 0, y: 4, w: 2, h: 2, scale: 3 },
  tree: { x: 6, y: 6, w: 3, h: 2, scale: 3 },
  // Not in the pack. It's put together below.
  bubble: { x: 0, y: 0, w: 2, h: 2, scale: 4 },
}
type RGB = [number, number, number]
const rgb = (c: RGB, m = 1) => `rgb(${c.map((v) => Math.min(255, Math.round(v * m))).join()})`

/** A dome of glass on a ring of stone, in the pack's own colors: ribs, panes, and a door. */
function dome(): string[][] {
  return Array.from({ length: 32 }, (_, y) => Array.from({ length: 32 }, (_, x) => {
    const [u, v] = [(x - 15.5) / 15.5, (26 - y) / 21]
    if (y > 25) return Math.abs(x - 15.5) > 15 - (y - 26) * 0.4 || y > 30 ? '.' : Math.abs(x - 15.5) < 2.5 ? 'r' : (x + (y > 28 ? 3 : 0)) % 6 === 0 ? 'b' : y === 26 ? 'W' : 'i'
    const far = Math.hypot(u, v)
    if (far > 1) return '.'
    const [row, turn] = [Math.asin(v) * 3.4, (u / Math.sqrt(1 - v * v || 1e-9)) * 3.2]
    const rib = Math.min(Math.abs(row - Math.round(row)) * 2, Math.abs(turn + row / 2 - Math.round(turn + row / 2)) * 2, Math.abs(turn - row / 2 - Math.round(turn - row / 2)) * 2)
    return far > 0.93 ? 'W' : rib < 0.26 ? 'i' : 'b'
  }))
}
/** A wonder as loose stones, two tileset pixels wide, so it can rise and fall piece by piece. */
interface Stone { x: number; y: number }
class Building {
  readonly art: Pic
  readonly stones: Stone[] = []
  readonly rows: number
  constructor(readonly kind: WonderKind) {
    const a = ART[kind]
    const g: string[][] = kind === 'bubble' ? dome() : Array.from({ length: a.h * 16 }, () => [])
    if (kind !== 'bubble') for (let ty = 0; ty < a.h; ty++) for (let tx = 0; tx < a.w; tx++) readTile('T', a.x + tx, a.y + ty).forEach((r, y) => g[ty * 16 + y].push(...r))
    // Clear only the black around the outside, so doorways stay dark.
    const open: Cell[] = []
    g.forEach((r, y) => r.forEach((_, x) => { if (!x || !y || x === r.length - 1 || y === g.length - 1) open.push([x, y]) }))
    while (open.length) {
      const [x, y] = open.pop()!
      if (g[y]?.[x] !== '.') continue
      g[y][x] = ''
      open.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1])
    }
    const [c, ctx] = canvas(a.w * 16, a.h * 16)
    g.forEach((r, y) => r.forEach((k, x) => { if (k) { ctx.fillStyle = css(k); ctx.fillRect(x, y, 1, 1) } }))
    this.art = c
    this.rows = a.h * 8
    // Laid from the ground up, and from both ends toward the middle.
    for (let y = this.rows - 1; y >= 0; y--) {
      const row: Stone[] = []
      for (let x = 0; x < a.w * 8; x++) if (g[y * 2][x * 2] || g[y * 2][x * 2 + 1] || g[y * 2 + 1][x * 2] || g[y * 2 + 1][x * 2 + 1]) row.push({ x, y })
      row.sort((p, q) => Math.abs(q.x + 0.5 - a.w * 4) - Math.abs(p.x + 0.5 - a.w * 4))
      this.stones.push(...row)
    }
  }
}
const buildings = new Map<WonderKind, Building>()
export const building = (k: WonderKind) => buildings.get(k) ?? buildings.set(k, new Building(k)).get(k)!

interface Falling { kind: WonderKind; s: Stone; x: number; y: number; vx: number; vy: number; floor: number }
/** One wonder on the map, redrawn only when a stone is added or lost. */
export class Standing {
  private pic: Pic
  private g: CanvasRenderingContext2D
  private key = ''
  private there = new Set<Stone>()
  readonly b: Building
  constructor(readonly w: Wonder) {
    this.b = building(w.kind)
    const [a, h] = SIZE[w.kind];
    [this.pic, this.g] = canvas(a * 16, h * 16)
  }
  /** `built` and `fallen` run from 0 to 1. Returns the stones that have just come loose. */
  update(built: number, fallen: number, aged: number): Stone[] {
    const { stones, rows } = this.b
    const n = Math.floor(stones.length * built + 1e-6)
    const key = `${n},${Math.floor(fallen * 400)},${aged}`
    if (key === this.key) return []
    const first = !this.key
    this.key = key
    const now = new Set<Stone>()
    // The top goes first, raggedly.
    for (let i = 0; i < n; i++) {
      const s = stones[i]
      const last = (s.y / rows) * 0.62 + noise('crack', this.w.kind, s.x, s.y >> 1) * 0.34 + 0.04
      if (last > fallen) now.add(s)
    }
    const lost = first ? [] : [...this.there].filter((s) => !now.has(s))
    this.there = now
    const { scale } = ART[this.w.kind]
    const z = scale * 2
    const g = this.g
    g.clearRect(0, 0, this.pic.width, this.pic.height)
    for (const s of now) g.drawImage(this.b.art, s.x * 2, s.y * 2, 2, 2, s.x * z, s.y * z, z, z)
    if (aged) {
      // Old wonders fade toward the color of the land, and gather moss.
      g.globalCompositeOperation = 'source-atop'
      g.fillStyle = `rgba(52,58,54,${0.32 + aged * 0.16})`
      g.fillRect(0, 0, this.pic.width, this.pic.height)
      for (let i = 0; i < 26 * aged; i++) g.drawImage(pic('T8,5'), Math.floor(noise('moss', i, this.w.kind) * (this.pic.width - 16)), Math.floor((1 - noise('mossy', i, this.w.kind) ** 1.6) * (this.pic.height - 16)))
      g.globalCompositeOperation = 'source-over'
    }
    return lost
  }
  draw(g: CanvasRenderingContext2D) { g.drawImage(this.pic, this.w.x * 16, this.w.y * 16) }
  /** The row now being laid, in map pixels, and how wide it is. */
  front(built: number) {
    const { stones } = this.b
    const s = stones[Math.min(stones.length - 1, Math.floor(stones.length * built))]
    const row = stones.filter((o) => o.y === s.y).map((o) => o.x)
    const z = ART[this.w.kind].scale * 2
    const x = this.w.x * 16
    return { y: this.w.y * 16 + s.y * z, left: x + Math.min(...row) * z, right: x + (Math.max(...row) + 1) * z, at: x + s.x * z, base: (this.w.y + SIZE[this.w.kind][1]) * 16 }
  }
}

interface Walker { town: number; step: number; way: 1 | -1; load: boolean; speed: number; look: number; x: number; y: number }

/** What grows in a yard once the land is dry. */
const DESERT: Record<string, string> = { 'T4,21': 'T0,18', 'T4,20': 'T6,3', 'T1,18': 'T7,3' }
/** Houses come in several shapes. Each people paints its roofs: first for pitched ones, then flat. */
const SHAPES = ['T1,2', 'T1,3', 'T1,3', 'T5,5', 'T5,4', 'T1,2', 'T2,3']
const ROOF: Record<Town['color'], [string, string]> = { R: ['', ''], b: ['@OBBb', '@RBrb'], G: ['@OG', '@RG'] }

export class View {
  readonly pic: Pic
  private g: CanvasRenderingContext2D
  private land: Pic
  private lg: CanvasRenderingContext2D
  private keys: string[] = []
  private age: Age | null = null
  private wonders: Standing[] = []
  private falling: Falling[] = []
  private splashes: { x: number; y: number; t: number }[] = []
  private walkers: Walker[] = []
  private owner: (['field' | 'road' | 'lane' | 'quarry', number, number?, number?] | undefined)[] = []
  /** Which canal runs through a tile, and how far along it. */
  private canal = new Map<number, [number, number]>()
  /** Tiles beside water, which stay green. */
  private banks: [number, number][][] = []
  private crew = new Crew()
  private last = 0
  private gold = 0
  private gloom = 0
  /** How hard the wind blows, eased so that weather never snaps on or off. */
  private wind = 0
  /** How thick the dust is over each column of the valley. */
  private haze = new Float32Array(W)
  private gale = new Float32Array(W)
  /** When the sand reaches each tile, from 0 to 1. */
  private late = new Float32Array(W * H)
  private puffs: { x: number; y: number; t: number; n: number }[] = []
  private dustcloud = dustcloud()
  constructor() {
    [this.pic, this.g] = canvas(PW, PH);
    [this.land, this.lg] = canvas(PW, PH)
  }

  private begin(a: Age) {
    this.age = a
    this.keys = []
    this.falling = []
    this.walkers = []
    this.puffs = []
    this.lateness(a)
    this.crew = new Crew()
    this.crew.onDig = (x, y) => { if (this.puffs.length < 60) this.puffs.push({ x: x * 16 + 8, y: y * 16 + 14, t: 0.4, n: Math.floor(x * 31 + y * 7 + this.last) }) }
    if (a.phase !== 'camp') this.crew.catchUp(a)
    this.wonders = [...a.standing, a.site].map((w) => new Standing(w))
    this.owner = []
    this.canal.clear()
    this.banks = []
    a.canals.forEach((c, n) => c.forEach((t, k) => { if (!this.canal.has(at(...t))) this.canal.set(at(...t), [n, k]) }))
    for (const [i, c] of this.canal) for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if ((i % W) + u >= 0 && (i % W) + u < W) (this.banks[i + u + v * W] ??= []).push(c)
    for (const [x, y] of a.lanes) this.owner[at(x, y)] = ['lane', 0]
    a.towns.forEach((t, n) => {
      t.farms.forEach((f, b) => f.cells.forEach(([x, y], k) => { this.owner[at(x, y)] = ['field', n, b, k] }))
      for (const [x, y] of t.road) this.owner[at(x, y)] = ['road', n]
      // Cut stone waits where the road begins.
      const [qx, qy] = t.road[0]
      for (const [x, y] of [[qx, qy], [qx + 1, qy], [qx - 1, qy], [qx, qy + 1], [qx, qy - 1]]) if (x >= 0 && x < W && y >= TOP && y < H && !inLake(x, y) && (!this.owner[at(x, y)] || (x === qx && y === qy)) && ![...a.standing, a.site].some((o) => ring(o, x, y) === 0)) this.owner[at(x, y)] = ['quarry', n]
    })
  }

  // ---- The land, one tile at a time -------------------------------------
  private tile(a: Age, i: number, wave: number, yards: Map<number, string>, worn: Float32Array, city: number): string {
    const x = i % W
    const y = Math.floor(i / W)
    const n = noise(a.seed, 'look', i)
    if (y < TOP) {
      // The heights turn gold as the land dries.
      const gold = this.dry(a, i)
      if (y < 2) return `sky|T${7 + (x % 2)},${(gold ? 24 : 26) + (y % 2)}`
      return `sky|T${7 + (x % 2)},${(gold ? 16 : 18) + y}`
    }
    if (inLake(x, y) || wet(a, i)) {
      const deep = inLake(x, y) || a.water - a.height[i] > 0.08
      return `${deep ? 'deep' : 'shallow'}|${n < 0.8 ? `A${(wave + x + y) % 2},4` : ''}`
    }
    const r = ring(a.site, x, y)
    const days = a.hour / DAY
    // Grass wears away only where people walk. Nothing is cleared in a square.
    const wear = worn[i] + (noise('wear', i) - 0.5) * 0.36 + (noise('patch', x >> 1, y >> 1) - 0.5) * 0.2
    const dry = this.dry(a, i)
    const ground = dry ? (wear > 0.86 ? 'earth' : wear > 0.62 ? 'packed' : wear > 0.36 ? 'dune2' : '') : wear > 0.86 ? 'sand' : wear > 0.62 ? 'dust' : wear > 0.36 ? 'worn' : ''
    const own = this.owner[i]
    const ditch = this.canal.get(i)
    // Drifts from a sandstorm lie over everything but the houses.
    if (own?.[0] !== 'quarry' && buried(a, i)) return `dune1|${n < 0.6 ? 'T2,29@kn' : n < 0.85 ? 'T2,29@kN' : 'T0,29@kn'}`
    if (ditch && this.crew.has(canalKey(...ditch))) return own?.[0] === 'road' || own?.[0] === 'lane' ? 'deep|T4,26' : `deep|${n < 0.5 ? `A${(wave + x + y) % 2},4` : ''}`
    if (own?.[0] === 'quarry') return `stone|${days > 5 && n < 0.6 ? 'T0,30' : 'T3,23'}`
    if (own?.[0] === 'road') {
      const { road } = a.towns[own[1]]
      if (this.crew.has(roadKey(own[1], road.findIndex(([u, v]) => u === x && v === y)))) return `road|${n < 0.55 ? 'T8,30' : ''}`
    }
    if (own?.[0] === 'lane' && this.crew.has(laneKey(i))) return `lane|${n < 0.2 ? 'T6,30' : ''}`
    const thing = yards.get(i)
    if (thing) return `${ground || (dry ? 'dune1' : 'g3')}|${dry ? (DESERT[thing] ?? thing) : thing}`
    if (own?.[0] === 'field') {
      const grown = crop(a, a.towns[own[1]].farms[own[2]!], own[3]!)
      if (grown !== null && this.crew.has(fieldKey(own[1], own[2]!, own[3]!))) {
        return `soil|T8,29 ${grown < 0.07 ? '' : grown < 0.35 ? '=seedling' : grown < 0.85 ? 'A0,1' : 'A0,2@OY'}`
      }
    }
    if (dry) return this.desert(a, i, ground, city)
    if (ground) return `${ground}|${ground === 'worn' && n < 0.3 ? 'A0,1' : n > 0.94 && ground !== 'sand' ? 'T1,18' : ''}`
    // Woods stand back as the city spreads, and thin out rather than stop.
    const shade = r < city + 4 + noise('edge', i) * 3 ? 'g3' : n < 0.7 ? 'g2' : 'g1'
    const thick = 0.12 + 0.34 * Math.min(1, Math.max(0, r - city) / 5)
    if (noise(a.seed, 'wood', x >> 2, y >> 1) < 0.6 && noise('tree', i) < thick * 1.5) return `${shade}|T4,${19 + (hash(i) % 3)}`
    return `${shade}|${n < 0.24 ? 'A0,1' : n < 0.3 ? 'T1,18' : ''}`
  }

  /** How far across the valley the sand has blown: 0 is the left edge, 1 is all of it. */
  private front(a: Age) { return (a.hour + 10) / (3.6 * DAY) }
  /**
   * The jungle withers from the left, the way the wind blows. Sand runs ahead in long
   * tongues, and the ground behind a wonder is sheltered, so it stays green the longest.
   */
  private dry(a: Age, i: number) { return this.late[i] < this.front(a) }
  private lateness(a: Age) {
    const smooth = (id: string, v: number) => {
      const k = Math.floor(v)
      const t = v - k
      return noise(a.seed, id, k) * (1 - t) + noise(a.seed, id, k + 1) * t
    }
    for (let i = 0; i < W * H; i++) {
      // A mountain is four tiles, and turns as one.
      const y = Math.floor(i / W)
      const x = y < TOP ? (i % W) & ~1 : i % W
      const tongue = smooth('tongue', y < TOP ? 0 : y / 2.3) * 0.7 + noise(a.seed, 'gust', x >> 2, y < TOP ? 0 : y) * 0.3
      let late = (x / W) * 0.7 + tongue * 0.22 + noise('dries', y < TOP ? x : i) * 0.05
      for (const o of a.standing) if (ring(o, x, y) > 0) for (let d = 1; d < 11; d++) if (y >= TOP && x - d >= 0 && ring(o, x - d, y) === 0) { late += 0.2 * (1 - d / 11); break }
      this.late[i] = Math.min(0.97, late)
    }
  }
  private desert(a: Age, i: number, ground: string, city: number): string {
    const x = i % W
    const y = Math.floor(i / W)
    const n = noise(a.seed, 'look', i)
    // A little green holds on beside the lake.
    const shore = Math.sqrt((x - 3) ** 2 / 9 + (y - 12) ** 2 / 3)
    const bank = this.banks[i]?.some(([c, k]) => this.crew.has(canalKey(c, k)))
    if (bank && !this.owner[i] && ground !== 'earth') return `g3|${n < 0.16 ? 'T0,18' : n < 0.62 ? 'A0,1' : n < 0.72 ? 'T1,18' : ''}`
    if (shore < 1.75 && !ground) return `g3|${n < 0.34 ? 'T0,18' : n < 0.7 ? 'A0,1' : n < 0.8 ? 'T1,18' : ''}`
    if (ground) return `${ground}|${n < 0.05 ? 'T7,3' : n > 0.8 ? 'T1,29@kn' : n > 0.5 ? 'T0,29@kn' : ''}`
    const base = `dune${1 + (Math.floor(noise('dune', Math.floor((x + y * 2) / 5), y >> 1) * 2.4) % 2)}`
    const far = ring(a.site, x, y) > city + 2
    // The pack's own dunes, waves and specks, in sand colors. Dunes gather in bands.
    const band = noise('band', Math.floor((x - y) / 3), (x + y) >> 3)
    const mark = band < 0.42 ? (n < 0.55 ? 'T2,29@kn' : n < 0.8 ? 'T2,29@kN' : 'T1,30@kn') : n < 0.4 ? 'T0,29@kn' : n < 0.5 ? 'T1,29@kN' : n < 0.62 ? 'T1,30@kn' : ''
    // Dead trees are left from the jungle. People burn them, so they go as the days pass.
    const wood = noise(a.seed, 'wood', x >> 2, y >> 1) < 0.6 && noise('tree', i) < 0.42 * Math.max(0.16, 1 - a.hour / (16 * DAY))
    if (wood && far) return `${base}|${n < 0.4 ? 'T1,20' : n < 0.75 ? 'T0,20' : 'T4,18'}`
    const plant = noise(a.seed, 'plant', i)
    return `${base}|${plant < 0.035 ? 'T6,3' : plant < 0.06 ? 'T7,3' : plant < 0.068 && far ? 'T6,5' : mark}`
  }

  private ground(a: Age, now: number) {
    const wave = Math.floor(now / 900) % 2
    const yards = new Map<number, string>()
    const worn = new Float32Array(W * H)
    const tread = (cx: number, cy: number, reach: number, strength: number) => {
      for (let y = Math.max(TOP, Math.floor(cy - reach)); y <= Math.min(H - 1, cy + reach); y++) for (let x = Math.max(0, Math.floor(cx - reach)); x <= Math.min(W - 1, cx + reach); x++) {
        const d = Math.hypot(x - cx, y - cy) / reach
        if (d < 1) worn[at(x, y)] = Math.max(worn[at(x, y)], strength * (1 - d * d * 0.8))
      }
    }
    const days = a.hour / DAY
    let city = 1
    a.towns.forEach((t, n) => {
      for (const h of t.houses) {
        if (this.crew.house(houseKey(n, h.plot, h.since)) < 0) continue
        const p = t.plots[h.plot]
        city = Math.max(city, ring(a.site, p.x, p.y))
        const lived = Math.min(1, (a.hour - h.since) / (2 * DAY))
        tread(p.x + 0.5, p.y + 1.6, 2.4, 0.4 + 0.3 * lived)
        p.yard.forEach((o, n) => { if (lived > (n + 1) / (p.yard.length + 1)) yards.set(at(o.x, o.y), o.what) })
      }
      t.road.forEach(([x, y], k) => { if (this.crew.has(roadKey(n, k))) tread(x, y, 1.7, 0.6) })
    })
    for (const [x, y] of a.lanes) if (this.crew.has(laneKey(at(x, y)))) tread(x, y, 1.5, 0.55)
    // The work itself tramples the ground beside the wonder.
    const busy = Math.max(0, Math.min(1, (days - 3.7) / 2.3))
    for (let i = TOP * W; i < W * H; i++) { const r = ring(a.site, i % W, Math.floor(i / W)); if (r <= 3) worn[i] = Math.max(worn[i], busy * [1.05, 0.92, 0.66, 0.45][r]) }
    const COLORS: Record<string, RGB> = {
      sky: [10, 9, 16], g1: [23, 37, 20], g2: [36, 58, 30], g3: [50, 78, 40], worn: [74, 84, 44], dust: [108, 92, 54], sand: [142, 106, 62], road: [112, 80, 50], lane: [122, 92, 58],
      dune1: [202, 160, 92], dune2: [193, 151, 86], packed: [172, 131, 76], earth: [150, 111, 66],
      soil: [78, 50, 35], stone: [70, 62, 84], deep: [28, 45, 100], shallow: [48, 72, 126],
    }
    for (let i = 0; i < W * H; i++) {
      const key = this.tile(a, i, wave, yards, worn, city)
      if (key === this.keys[i]) continue
      const [base, art] = key.split('|')
      const g = this.lg
      const x = (i % W) * 16
      const y = Math.floor(i / W) * 16
      {
        g.fillStyle = rgb(COLORS[base])
        g.fillRect(x, y, 16, 16)
        for (let k = 0; k < (base.startsWith('dune') ? 0 : 7); k++) {
          const h = hash('speck', i, k)
          g.fillStyle = rgb(COLORS[base], k < 4 ? 1.16 : 0.86)
          g.fillRect(x + (h % 8) * 2, y + ((h >>> 4) % 8) * 2, 2, 2)
        }
      }
      for (const p of art.split(' ')) if (p) g.drawImage(pic(p), x, y)
      // A breath of dust where green gives way to sand.
      if (base.startsWith('dune') && /^(g\d|worn)/.test(this.keys[i] ?? '') && this.puffs.length < 60) this.puffs.push({ x: x + 8, y: y + 10, t: -noise('late', i) * 0.6, n: i })
      this.keys[i] = key
    }
    // The volcano, drawn at double size.
    for (let v = 0; v < 2; v++) for (let u = 0; u < 2; u++) this.lg.drawImage(pic(`T${7 + u},${22 + v}`), 26 * 16 + u * 32, v * 32 + 8, 32, 32)
  }

  // ---- People, who are only for show -------------------------------------
  private people(a: Age, dt: number) {
    const count = (t: Town) => (a.phase === 'build' && hauling(a, t) ? Math.min(9, 1 + Math.floor(t.people / 3.6)) : a.phase === 'gold' ? 3 : 0)
    a.towns.forEach((t, n) => {
      const mine = this.walkers.filter((p) => p.town === n)
      // They set out one by one, so the line stays spread out.
      const gap = Math.max(1.6, (t.road.length * 2) / Math.max(1, count(t)))
      const newest = mine[mine.length - 1]
      if (mine.length < count(t) && (!newest || newest.way < 0 || newest.step > gap)) this.walkers.push({ town: n, step: 0, way: 1, load: a.phase === 'build', speed: 1.15 + noise('speed', this.last, n) * 0.25, look: t.look, x: 0, y: 0 })
    })
    this.walkers = this.walkers.filter((p) => {
      const t = a.towns[p.town]
      p.step += p.way * p.speed * dt
      const end = t.road.length - 1
      if (p.step >= end) { p.step = end; p.way = -1; p.load = false }
      if (p.step <= 0 && p.way < 0) {
        if (this.walkers.filter((o) => o.town === p.town).length > count(t)) return false
        p.way = 1
        p.step = 0
        p.load = hauling(a, t)
      }
      const k = Math.floor(p.step)
      const [ax, ay] = t.road[k]
      const [bx, by] = t.road[Math.min(end, k + 1)]
      const f = p.step - k
      p.x = (ax + (bx - ax) * f) * 16
      p.y = (ay + (by - ay) * f) * 16 - 3
      return !wet(a, at(Math.round(p.x / 16), Math.min(H - 1, Math.round((p.y + 3) / 16))))
    })
  }

  draw(a: Age, now: number) {
    if (a !== this.age) this.begin(a)
    const dt = Math.min(0.2, (now - this.last) / 1000)
    this.last = now
    const g = this.g
    this.crew.update(a, dt)
    this.ground(a, now)
    this.people(a, dt)
    g.drawImage(this.land, 0, 0)
    const built = progress(a)
    const frame = Math.floor(now / 260) % 2
    // Things farther up the screen are drawn first.
    const queue: { y: number; draw: () => void }[] = []
    this.wonders.forEach((s, n) => {
      const isNew = n === this.wonders.length - 1
      const lost = s.update(isNew ? built : 1, !isNew ? a.fallen : 0, isNew ? 0 : this.wonders.length - 1 - n)
      const z = ART[s.w.kind].scale * 2
      for (const o of lost.slice(0, 40)) this.falling.push({ kind: s.w.kind, s: o, x: s.w.x * 16 + o.x * z, y: s.w.y * 16 + o.y * z, vx: (noise(o.x, o.y, now) - 0.5) * 46, vy: -12 - noise(o.y, now) * 26, floor: (s.w.y + SIZE[s.w.kind][1]) * 16 - 4 + noise(now, o.x) * 10 })
      queue.push({ y: (s.w.y + SIZE[s.w.kind][1]) * 16 - 6, draw: () => { s.draw(g); if (isNew) this.site(a, s, built, frame); this.sunk(a, s.w, now) } })
    })
    for (const p of this.walkers) queue.push({ y: p.y + 14, draw: () => {
      g.drawImage(pic(`C${1 + ((frame + p.town) % 2)},${p.look}`), Math.round(p.x), Math.round(p.y))
      if (p.load) g.drawImage(pic('T0,30'), Math.round(p.x) + 3, Math.round(p.y) - 7, 10, 10)
    } })
    a.towns.forEach((t, n) => t.houses.forEach((h) => this.house(a, t, h, queue, frame, this.crew.house(houseKey(n, h.plot, h.since)))))
    this.crew.workers.forEach((p, n) => {
      if (p.hidden) return
      const step = (frame + n) % 2
      const pose = p.working ? 3 + step : p.path.length ? 1 + step : 1
      queue.push({ y: p.y * 16 + 12, draw: () => g.drawImage(pic(`C${pose},${p.look}`), Math.round(p.x * 16), Math.round(p.y * 16) - 3) })
    })
    this.scenes(a, queue, frame, now)
    for (const q of queue.sort((p, o) => p.y - o.y)) q.draw()
    this.rubble(a, dt)
    this.sky(a, now, dt)
  }

  /** A house at double size, set a little off the grid, with its own shape and roof. */
  private house(a: Age, t: Town, h: House, queue: { y: number; draw: () => void }[], frame: number, built: number) {
    if (built < 0) return
    const p = t.plots[h.plot]
    const id = at(p.x, p.y)
    const x = p.x * 16 + (hash(a.seed, 'dx', id) % 7) - 3
    const y = p.y * 16 + (hash(a.seed, 'dy', id) % 5) - 2
    const kind = SHAPES[hash(a.seed, 'shape', id) % SHAPES.length]
    // No faster than the builder works, nor than the days go by.
    const fresh = Math.min((a.hour - h.since) / DAY, built)
    const burnt = h.burning !== undefined && a.hour > h.burning - 7
    const look = burnt ? 'T6,2' : fresh < 0.4 ? 'T6,28' : fresh < 0.9 ? 'T2,2' : `${kind}${ROOF[t.color][kind.startsWith('T5') ? 1 : 0]}`
    queue.push({ y: y + 31, draw: () => {
      const g = this.g
      g.fillStyle = 'rgba(4,3,3,.28)'
      g.fillRect(x + 2, y + 28, 30, 5)
      g.drawImage(pic(look), x, y, 32, 32)
      if (h.burning !== undefined) { g.drawImage(pic(`A${frame},18`), x + 1, y - 4); g.drawImage(pic(`A${1 - frame},18`), x + 14, y + 4) }
    } })
  }

  /** Scaffolding and builders on the unfinished wonder. */
  private site(a: Age, s: Standing, built: number, frame: number) {
    if (built <= 0 || built >= 1) return
    const g = this.g
    const f = s.front(built)
    for (const x of [f.left - 15, f.right - 1]) for (let y = f.y - 6; y < f.base - 6; y += 16) g.drawImage(pic('T6,28'), x, y)
    for (let x = f.left - 4; x < f.right - 8; x += 16) g.drawImage(pic('T7,28'), x, f.y - 13)
    if (a.phase !== 'build') return
    a.towns.forEach((t, n) => {
      if (!hauling(a, t)) return
      const x = f.left + (f.right - f.left - 16) * (0.15 + 0.35 * n)
      g.drawImage(pic(`C${(frame + n) % 2 ? 3 : 4},${t.look}`), Math.round(x), f.y - 15)
    })
  }

  /** Water rising up the walls. */
  private sunk(a: Age, w: Wonder, now: number) {
    if (!a.water) return
    const [cols, rows] = SIZE[w.kind]
    const own = a.height[at(Math.min(W - 1, w.x + (cols >> 1)), Math.min(H - 1, w.y + rows - 1))]
    const deep = Math.max(0, Math.min(1, (a.water - own * 0.9) / 0.22)) * (w === a.site ? 0.42 : 0.55)
    const n = Math.round(rows * deep * 4) * 4
    if (!n) return
    const g = this.g
    const y = (w.y + rows) * 16 - n
    g.fillStyle = 'rgba(28,45,100,.93)'
    g.fillRect(w.x * 16, y, cols * 16, n)
    for (let x = 0; x < cols; x++) for (let b = y; b < (w.y + rows) * 16 - 8; b += 16) g.drawImage(pic(`A${(Math.floor(now / 900) + x) % 2},4`), 0, 0, 16, Math.min(16, (w.y + rows) * 16 - b), (w.x + x) * 16, b, 16, Math.min(16, (w.y + rows) * 16 - b))
  }

  private scenes(a: Age, queue: { y: number; draw: () => void }[], frame: number, now: number) {
    const g = this.g
    const put = (name: string, x: number, y: number) => queue.push({ y: y + 15, draw: () => g.drawImage(pic(name), Math.round(x), Math.round(y)) })
    const [w, h] = SIZE[a.site.kind]
    const [left, top] = [a.site.x * 16, a.site.y * 16]
    const looks = a.towns.map((t) => t.look)
    const beside = (n: number): Cell => {
      // Places around the yard, clockwise from the front.
      const list = Array.from({ length: W * H }, (_, i) => i).filter((i) => i >= TOP * W && ring(a.site, i % W, Math.floor(i / W)) === 1 && !inLake(i % W, Math.floor(i / W)) && !a.standing.some((o) => ring(o, i % W, Math.floor(i / W)) === 0))
      const i = list[(n * 7) % Math.max(1, list.length)] ?? 0
      return [(i % W) * 16, Math.floor(i / W) * 16]
    }
    if (a.phase === 'camp' || a.phase === 'settle') {
      for (let n = 0; n < 3; n++) { const [x, y] = beside(n); put('T2,2', x, y) }
      put(`A${frame},19`, ...beside(3))
      if (a.phase === 'camp') for (let n = 0; n < 5; n++) { const [x, y] = beside(4 + n); put(`C${1 + ((frame + n) % 2)},${[...looks, 7, 10][n]}`, x + Math.sin(now / 1900 + n) * 5, y) }
    }
    if (a.phase === 'build' && progress(a) > 0.4) this.sphinx(a, queue)
    if (a.phase === 'gold') {
      this.sphinx(a, queue)
      for (let n = 0; n < 7; n++) put(`A${(frame + n) % 2},19`, ...beside(n * 2))
      for (let n = 0; n < 9; n++) { const [x, y] = beside(n * 2 + 1); put(`C${[1, 4][(frame + n) % 2]},${[...looks, 10, 7][n % 5]}`, x, y - 2) }
      if (a.told.includes('king')) put(`C1,11`, left + (w * 16) / 2 - 8, top - 12)
      else put(`A${frame},20`, left + (w * 16) / 2 - 8, top - 13)
    }
    if (a.phase === 'flood') {
      const f = (a.hour - a.since) / (4 * DAY)
      const up = Math.floor(Math.max(0, f - 0.5) * 26)
      for (let n = 0; n < Math.min(11, up); n++) {
        const side = n % 2 ? 1 : -1
        const level = Math.floor(n / 2)
        const [x, y] = [left + (w * 16) / 2 - 8 + side * (6 + level * 9), top + 8 + level * 13 - (n % 3)]
        queue.push({ y: 999, draw: () => g.drawImage(pic(`C${1 + ((frame + n) % 2)},${[...looks, 7, 10][n % 5]}`), x, y) })
      }
    }
    // Rafts lashed around whatever still stands above the water.
    const f = (a.hour - a.since) / DAY
    const rafts = a.phase === 'flood' ? Math.floor((f / 4 - 0.84) * 40) : a.phase === 'crumble' ? 6 + f * 3 : a.phase === 'after' ? 11 + f * 5 : 0
    if (rafts > 0) {
      const spots = Array.from({ length: W * H }, (_, i) => i).filter((i) => {
        const [x, y] = [i % W, Math.floor(i / W)]
        return y >= a.site.y + Math.ceil(h * 0.6) && ring(a.site, x, y) <= 3
      })
      // They gather along the waterline first.
      const far = (i: number) => Math.hypot(((i % W) - a.site.x - w / 2 + 0.5) * 0.6, Math.floor(i / W) - a.site.y - h * 0.6) + noise('raft', i) * 1.6
      spots.sort((p, q) => far(p) - far(q))
      spots.slice(0, Math.floor(rafts)).forEach((i, n) => {
        const x = (i % W) * 16
        const y = Math.floor(i / W) * 16
        queue.push({ y: 900 + y, draw: () => g.drawImage(pic('T4,26'), x, y) })
        const put = (name: string, u: number, v: number) => queue.push({ y: 915 + y, draw: () => g.drawImage(pic(name), u, v) })
        if (n % 4 === 1) put(`T1,3${ROOF[a.towns[n % 3].color][0]}`, x, y - 3)
        else if (n % 7 === 2) put(`A${frame},19`, x, y - 2)
        else if (n % 2 === 0) put(`C${1 + ((frame + n) % 2)},${[...looks, 7, 10][n % 5]}`, x, y - 4)
      })
    }
  }
  private sphinx(a: Age, queue: { y: number; draw: () => void }[]) {
    // On whichever side of the front door is free.
    const [w, h] = SIZE[a.site.kind]
    const y = a.site.y + h - 1
    const x = [a.site.x - 1, a.site.x + w].find((c) => c >= 0 && c < W && !inLake(c, y) && !a.standing.some((o) => ring(o, c, y) === 0))
    if (x !== undefined) queue.push({ y: y * 16 + 13, draw: () => { this.g.drawImage(pic('T4,4'), x * 16, y * 16 - 16); this.g.drawImage(pic('T4,5'), x * 16, y * 16) } })
  }

  private rubble(a: Age, dt: number) {
    const g = this.g
    this.falling = this.falling.filter((f) => {
      f.vy += 150 * dt
      f.x += f.vx * dt
      f.y += f.vy * dt
      if (f.y > f.floor) {
        if (a.water > 0.5) this.splashes.push({ x: Math.round(f.x), y: Math.round(f.floor), t: 0 })
        return false
      }
      const z = ART[f.kind].scale * 2
      g.drawImage(building(f.kind).art, f.s.x * 2, f.s.y * 2, 2, 2, Math.round(f.x), Math.round(f.y), z, z)
      return true
    })
    this.splashes = this.splashes.filter((s) => {
      s.t += dt
      g.fillStyle = css('W')
      const r = Math.floor(s.t * 12)
      g.fillRect(s.x - r, s.y, 2, 2)
      g.fillRect(s.x + r + 4, s.y, 2, 2)
      return s.t < 0.5
    })
  }

  /** Sand on the wind: a little always, more while the jungle dries, and a wall of it in a storm. */
  private sand(a: Age, now: number, dt: number) {
    const g = this.g
    const days = a.hour / DAY
    const storm = stormy(a)
    const drying = a.phase === 'camp' || a.phase === 'settle' ? Math.min(1, 0.45 + days / 3) * Math.max(0, Math.min(1, (6 - days) / 2)) : 0
    const calm = a.phase === 'build' || a.phase === 'gold' || a.phase === 'settle' ? 0.1 : 0
    const ease = Math.min(1, dt * 0.7)
    this.wind += (Math.max(storm ? 1 : 0, drying * 0.8, calm) - this.wind) * ease
    // A storm comes in from the left as a wall, and leaves the same way.
    const front = this.front(a) * 1.25
    let thick = 0
    for (let x = 0; x < W; x++) {
      const from = x ? this.gale[x - 1] : storm ? 1 : 0
      this.gale[x] += (from - this.gale[x]) * Math.min(1, dt * (x ? 14 : 2))
      // While the jungle dries, the dust is thickest where the sand is arriving.
      const off = x / W - front
      const want = drying * (off > 0 ? 0.75 * Math.max(0, 1 - off * 5) : Math.max(0.22, 0.75 + off * 2))
      this.haze[x] += (want - this.haze[x]) * ease
      thick = Math.max(thick, this.gale[x], this.haze[x])
    }
    this.puffs = this.puffs.filter((p) => {
      p.t += dt
      if (p.t < 0) return true
      g.fillStyle = `rgba(240,208,146,${0.8 * (1 - p.t / 1.5)})`
      for (let k = 0; k < 11; k++) {
        const u = noise('puff', p.n, k)
        const z = 2 + Math.floor(p.t * 3)
        g.fillRect(Math.round(p.x + (u - 0.5) * 14 + p.t * (12 + u * 16)), Math.round(p.y - noise('up', p.n, k) * 10 - p.t * 6), z, z)
      }
      return p.t < 1.5
    })
    if (this.wind < 0.01) return
    if (thick > 0.01) {
      // Two banks of dust, the nearer one faster.
      const banks = [[34, 0, 0.42], [70, 60, 0.5]].map(([speed, y, alpha]) => ({ x: Math.floor(((now / 1000) * speed) % (PW * 2) / 2) * 2, y, alpha }))
      for (let c = 0; c < W; c++) {
        const haze = Math.max(this.gale[c], this.haze[c])
        if (haze < 0.01) continue
        g.globalAlpha = 1
        g.fillStyle = `rgba(206,160,94,${0.34 * haze})`
        g.fillRect(c * 16, 0, 16, PH)
        for (const { x, y, alpha } of banks) {
          g.globalAlpha = alpha * haze
          const from = (c * 16 - x + PW * 2) % (PW * 2)
          const first = Math.min(16, PW * 2 - from)
          g.drawImage(this.dustcloud, from, 0, first, PH - y, c * 16, y, first, PH - y)
          if (first < 16) g.drawImage(this.dustcloud, 0, 0, 16 - first, PH - y, c * 16 + first, y, 16 - first, PH - y)
        }
      }
      g.globalAlpha = 1
    }
    const grains = Math.round(330 * this.wind)
    for (let n = 0; n < grains; n++) {
      const u = noise('grit', n)
      const fast = 70 + u * 130 * (0.5 + this.wind)
      const x = ((now / 1000) * fast + n * 137) % (PW + 60) - 30
      const y = (n * 53 + Math.sin(now / 900 + n) * 5 + (x / PW) * 26 * (u - 0.3)) % (PH - 40) + 40
      g.fillStyle = n % 3 ? 'rgba(246,220,164,.85)' : 'rgba(140,98,50,.75)'
      g.fillRect(Math.round(x), Math.round(y), n % 4 ? 3 : 6, 1)
    }
  }

  /** Slow changes of light only. Nothing here may flash. */
  private sky(a: Age, now: number, dt: number) {
    const g = this.g
    this.sand(a, now, dt)
    const p = progress(a)
    const f = (a.hour - a.since) / DAY
    const want = a.phase === 'flood' ? 0.3 : a.phase === 'crumble' ? 0.24 : a.phase === 'after' ? 0.05 : a.phase === 'build' && p > 0.9 ? 0.1 : a.phase === 'gold' && f > 2.4 ? 0.12 : 0
    this.gloom += (want - this.gloom) * Math.min(1, dt * 0.5)
    this.gold += ((a.phase === 'gold' && f < 2.4 ? 0.12 : 0) - this.gold) * Math.min(1, dt * 0.5)
    if (this.gold > 0.005) { g.fillStyle = `rgba(255,190,80,${this.gold})`; g.fillRect(0, 0, PW, PH) }
    if (this.gloom > 0.005) { g.fillStyle = `rgba(20,26,58,${this.gloom * 1.3})`; g.fillRect(0, 0, PW, PH) }
    const rain = a.phase === 'flood' ? Math.min(150, 30 + f * 70) : a.phase === 'crumble' ? 90 : a.phase === 'after' ? Math.max(0, 60 - f * 60) : 0
    g.fillStyle = 'rgba(138,143,196,.6)'
    for (let n = 0; n < rain; n++) {
      const y = ((now / 1000) * (250 + (n % 5) * 30) + n * 71) % PH
      g.fillRect(Math.floor((n * 97 - y * 0.12 + PW) % PW), Math.floor(y), 1, 6)
    }
  }
}

/** A long bank of dust that joins up with itself, cut from small blocks. */
export function dustcloud(): Pic {
  const cols = (PW * 2) / 4
  const rows = PH / 4
  const [small, sg] = canvas(cols, rows)
  for (let n = 0; n < 46; n++) {
    const cx = noise('dx', n) * cols
    const cy = noise('dy', n) * rows
    sg.fillStyle = n % 3 ? 'rgba(222,180,112,.5)' : 'rgba(178,132,74,.5)'
    for (let k = 0; k < 5; k++) {
      const x = cx + (noise('dkx', n, k) - 0.5) * 44
      const y = cy + (noise('dky', n, k) - 0.5) * 10
      const r = 5 + noise('dkr', n, k) * 9
      for (let v = Math.ceil(-r * 0.45); v <= r * 0.45; v++) {
        const half = Math.round(Math.sqrt(1 - (v / (r * 0.45 + 0.01)) ** 2) * r)
        for (const off of [0, -cols, cols]) sg.fillRect(Math.round(x) - half + off, Math.round(y) + v, half * 2, 1)
      }
    }
  }
  const [big, g] = canvas(PW * 2, PH)
  g.drawImage(small, 0, 0, PW * 2, PH)
  return big
}

// ---- The side: how far along, and who has given what ----------------------
export class Side {
  readonly pic: Pic
  private g: CanvasRenderingContext2D
  private key = ''
  constructor() { [this.pic, this.g] = canvas(160, 800) }
  draw(a: Age) {
    const p = progress(a)
    const given = a.towns.map((t) => Math.min(10, Math.round(t.given / 55)))
    const key = [a.seed, Math.floor(p * 200), given, a.phase, a.towns.map((t) => hauling(a, t))].join()
    if (key === this.key) return
    this.key = key
    const g = this.g
    g.clearRect(0, 0, 160, 800)
    const b = building(a.site.kind)
    const z = 4
    const left = 78 - (b.art.width * z) / 2
    g.globalAlpha = 0.25
    g.drawImage(b.art, left, 20, b.art.width * z, b.art.height * z)
    g.globalAlpha = 1
    for (const s of b.stones.slice(0, Math.floor(b.stones.length * p + 1e-6))) g.drawImage(b.art, s.x * 2, s.y * 2, 2, 2, left + s.x * 2 * z, 20 + s.y * 2 * z, 2 * z, 2 * z)
    letters(g, `${Math.floor(p * 100)}%`, 78, 166, 4, css('S'))
    g.fillStyle = css('b')
    g.fillRect(14, 214, 128, 4)
    a.towns.forEach((t, n) => {
      const y = 236 + n * 82
      g.globalAlpha = a.phase === 'build' && !hauling(a, t) ? 0.35 : 1
      g.drawImage(pic(`C0,${t.look}`), 10, y, 48, 48)
      g.globalAlpha = 1
      for (let k = 0; k < 10; k++) {
        g.globalAlpha = k < given[n] ? 1 : 0.13
        g.drawImage(pic('T0,30'), 64 + (k % 5) * 17, y + 28 - Math.floor(k / 5) * 18, 15, 15)
      }
      g.globalAlpha = 1
    })
    // The last age's wonder, for as long as it stands.
    g.fillStyle = css('b')
    g.fillRect(14, 488, 128, 4)
    const old = a.phase === 'after' ? [] : a.standing
    old.forEach((w, n) => {
      const { art } = building(w.kind)
      g.globalAlpha = n ? 0.45 : 0.75
      g.drawImage(art, 78 - art.width, 520 + n * 100, art.width * 2, art.height * 2)
      g.globalAlpha = 1
    })
  }
}
const PERCENT = ['11001', '11010', '00010', '00100', '01000', '01011', '10011']
export function letters(g: CanvasRenderingContext2D, text: string, cx: number, y: number, z: number, color: string) {
  const width = [...text].reduce((n, c) => n + (c === '%' ? 6 : c === ' ' ? 4 : glyph(c)[0].length + 1), -1)
  let x = Math.round(cx - (width * z) / 2)
  g.fillStyle = color
  for (const c of text) {
    if (c === ' ') { x += 4 * z; continue }
    const rows = c === '%' ? PERCENT : glyph(c)
    rows.forEach((r, b) => [...r].forEach((v, a) => { if (v === '1') g.fillRect(x + a * z, y + b * z, z, z) }))
    x += (rows[0].length + 1) * z
  }
}

const INK: Record<Kind, string> = { good: 'Y', gold: 'S', bad: 'O', sad: 'B', water: 'B', sick: 'Z' }
/** The latest news, one message at a time, faded in and out. */
export class Bar {
  readonly pic: Pic
  private g: CanvasRenderingContext2D
  private seen = 0
  private age: { news: News[] } | null = null
  private queue: { text: string; kind: Kind }[] = []
  private since = -9e9
  constructor() { [this.pic, this.g] = canvas(1120, 94) }
  update(a: { news: News[] }, now: number) {
    if (a !== this.age) { this.age = a; this.seen = 0; this.queue = [] }
    // After a jump, only the newest is worth telling.
    if (a.news.length - this.seen > 4) { this.seen = a.news.length - 1; this.queue = []; this.since = -9e9 }
    this.queue.push(...a.news.slice(this.seen))
    this.seen = a.news.length
    // Old news is no news: small things give way first.
    while (this.queue.length > 2) this.queue.splice(Math.max(0, this.queue.findIndex((n) => n.kind === 'good')), 1)
    if (!this.queue.length || now - this.since < 3600) return
    const n = this.queue.shift()!
    this.since = now
    this.pic.style.opacity = '0'
    setTimeout(() => {
      this.g.clearRect(0, 0, 1120, 94)
      const text = n.text.toUpperCase()
      letters(this.g, text, 560, 24, Math.min(7, Math.floor(1100 / textWidth(text))), css(INK[n.kind]))
      this.pic.style.opacity = '1'
    }, 700)
  }
}
