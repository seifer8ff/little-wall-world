import { hash, noise } from '../core/rng'
import { H, SIZE, TOP, W, at, inLake, ring, type Cell, type Wonder } from '../wonders/land'
import { ART, Standing, building, dustcloud } from '../wonders/view'
import { canvas, css, pic, type Pic } from '../view/art'
import { cityOf, lotOf } from './golden'
import { Camera, Glide } from './camera'
import { SeaView } from './sea-view'
import { GreenView } from './green-view'
import { MagmaView } from './magma-view'
import { roofKey } from './glaziers'
import { PollutedView } from './polluted-view'
import { Flames } from './flames'
import { SLOPE, SandView } from './sand-view'
import { ARRIVES, windOf } from './sand'
import { ICE, LAND, ROUGH, SnowView } from './snow-view'
import { Prints } from './prints'
import { joined, trailKey } from './trails'
import { hardy } from './wood'
import { WoodView } from './wood-view'
import { cover } from './winter'
import { Crew, canalKey, clearKey, fenceKey, fieldKey, foot, graveKey, houseKey, laneKey, lakeside, lookOf, patchKey, potAt, raiseKey, relayKey, roadKey, shrub, spanKey, storeAt, STORE, storeTiles, type Worker } from './crew'
import { door, golden, rafts, type Golden } from './layout'
import { ageOf, DAY, LASTS, LONG, SAND, STONES, crop, depth, famished, hauling, hunger, living, night, progress, blizzard, sickHome, snow, stormy, wet, type House, type Valley } from './sim'

const PW = W * 16
const PH = H * 16
/** The night is drawn in blocks this big. */
const CELL = 8
type RGB = [number, number, number]
const rgb = (c: RGB, m = 1) => `rgb(${c.map((v) => Math.min(255, Math.round(v * m))).join()})`
const COLORS: Record<string, RGB> = {
  sky: [10, 9, 16], g1: [23, 37, 20], g2: [36, 58, 30], g3: [50, 78, 40], worn: [74, 84, 44], dust: [108, 92, 54], sand: [142, 106, 62], road: [112, 80, 50], lane: [122, 92, 58],
  dune1: [202, 160, 92], dune2: [193, 151, 86], packed: [184, 143, 84], earth: [167, 127, 76],
  debris: [164, 126, 80], soil: [78, 50, 35], dead: [120, 88, 58], bare: [170, 134, 82], stone: [70, 62, 84], deep: [28, 45, 100], shallow: [48, 72, 126],
  plaza: [206, 168, 108], avenue: [228, 192, 126], lawn: [62, 100, 50],
}
/** Tiles drawn without loose specks. */
const SMOOTH = /^(dune|plaza|avenue)/
/** The whole of a figure in shades of one color. */
const GREEN = '@SZWZBZOZYZRzrzbzkz'
/** Art of things that stand on a tile, rather than lie on it. */
const UPRIGHT = /^(T[0-8],(18|19|20|21)|T[67],3|T5,5|T8,28|T[45],28)(@|$)/
const DESERT: Record<string, string> = { 'T4,21': 'T0,18', 'T4,20': 'T6,3', 'T1,18': 'T7,3' }
const SHAPES = ['T1,2', 'T1,3', 'T1,3', 'T5,5', 'T5,4', 'T1,2', 'T2,3']
const PAINT: [string, string][] = [['', ''], ['', ''], ['@OBBb', '@RBrb'], ['@OG', '@RG']]

interface Hauler { road: number; step: number; way: 1 | -1; load: boolean; speed: number; look: number; x: number; y: number; /** On the ramp. */ up?: boolean }
interface Falling { kind: Wonder['kind']; s: { x: number; y: number }; x: number; y: number; vx: number; vy: number; floor: number }
/** Someone who has just died, or something the water has taken. */
interface Lost { x: number; y: number; t: number; look: string; big: number; how: 'dies' | 'swept' | 'adrift' | 'crushed' }
interface Puff { x: number; y: number; t: number; n: number }

/** Mist that drifts and folds, on a coarse grid, cheap enough to redraw many times a second. */
const WAVE = Uint8Array.from({ length: 256 }, (_, i) => Math.round(127.5 + 127.5 * Math.sin((i / 256) * Math.PI * 2)))
export function fog(x: number, y: number, t: number, size = 1): number {
  const a = WAVE[((x * 11) / size + (y * 15) / size - t * 34) & 255]
  const b = WAVE[((x * 20) / size - (y * 13) / size - t * 21 + 60) & 255]
  const c = WAVE[((x * 7) / size + (y * 23) / size + t * 27 + 120) & 255]
  return Math.max(0, Math.min(1, (a + b + c) / 510 - 0.25))
}

/** Is this the next age of the same place, just begun? */
const follows = (v: Valley, from: Valley | null) => !!from && (ageOf(v) !== 'land' || !!v.arid) && v.hour < 3 * DAY && (from.seed === v.seed || (/polluted|green/.test(ageOf(from)) && from.seed === v.seed - 1))

export class View {
  readonly pic: Pic
  readonly crew = { now: new Crew() }
  g: CanvasRenderingContext2D
  private land: Pic
  private lg: CanvasRenderingContext2D
  private keys: string[] = []
  /** Whatever stands up out of the snow: trees, cactus, and what's in the yards. */
  private tall = new Map<number, string>()
  valley: Valley | null = null
  private fine!: Golden
  private wonders: Standing[] = []
  /** How much of the old wonder is seen to have come down. It follows the simulation at its own pace. */
  private down = 0
  private settled = false
  private cover = new Set<number>()
  /** Dust from the fall. A thick one hides the rubble landing under it. */
  billows: { x: number; y: number; t: number; n: number; thick?: boolean }[] = []
  /** Where rubble has yet to land, and in how many seconds. */
  private landing: { i: number; t: number; hid: boolean }[] | null = null
  flat = 0
  falling: Falling[] = []
  splashes: { x: number; y: number; t: number }[] = []
  private haulers: Hauler[] = []
  private owner: (['field' | 'road' | 'quarry', number, number] | ['lane'] | undefined)[] = []
  private canal = new Map<number, [number, number]>()
  /** Tiles beside water, which stay green. */
  private banks: [number, number][][] = []
  /** How ruined each house was when a new family came, until somebody patches it. */
  private chips: number[] = []
  ruins = new Map<number, number>()
  last = 0
  private gold = 0
  private gloom = 0
  private wind = 0
  /** Stones set down along the roads when nobody could carry them any farther. */
  private dropped: { road: number; step: number; x: number; y: number }[] = []
  private crows = 0
  /** The time of day, and how dark it is. */
  private hour = 12
  dark = 0
  /** Everything that gives light this frame: where, how far, and how bright. */
  lamps: [number, number, number, number][] = []
  private shade: Pic
  private sg: CanvasRenderingContext2D
  private sdata: ImageData
  private shaded = 0
  /** How thick the dust is over each column of the valley. */
  private haze = new Float32Array(W)
  private gale = new Float32Array(W)
  /** When the sand reaches each tile, from 0 to 1. */
  private late = new Float32Array(W * H)
  private puffs: Puff[] = []
  losses: Lost[] = []
  washed = 0
  /** Houses that have been seen to go. */
  private carried = new WeakSet<object>()
  private clouds = 0
  private rolled = 0
  private pall = shroud()
  private dust = dustcloud()
  /** The sickness in the air, four pixels to a block. */
  private mist: Pic
  private mg: CanvasRenderingContext2D
  private mdata: ImageData
  private thick = new Float32Array((PW / 4) * (PH / 4))
  private mistAt = 0
  private lens = new Camera()
  private camera = ''
  constructor() {
    [this.pic, this.g] = canvas(PW, PH);
    [this.land, this.lg] = canvas(PW, PH);
    [this.mist, this.mg] = canvas(PW / 4, PH / 4)
    ;[this.shade, this.sg] = canvas(PW / CELL, PH / CELL)
    this.sdata = this.sg.createImageData(PW / CELL, PH / CELL)
    this.mdata = this.mg.createImageData(PW / 4, PH / 4)
  }

  private begin(v: Valley) {
    this.valley = v
    this.keys = []
    this.tall.clear()
    this.falling = []
    this.haulers = []
    this.dropped = []
    this.puffs = []
    this.losses = []
    this.washed = v.hour
    this.clouds = 0
    this.paved = false
    this.ruins.clear()
    this.thick.fill(0)
    this.lateness(v)
    this.fine = golden(v.seed, v.site, v.standing)
    if (v.rings) this.pave(v)
    this.crew.now = new Crew()
    this.crew.now.onLoss = (w: Worker, how) => this.losses.push({ x: w.x * 16, y: w.y * 16 - 3, t: 0, look: `C${how === 'dies' ? 5 : 1},${w.look}`, big: 1, how })
    this.crew.now.onDig = (x, y) => this.puff(x * 16 + 8, y * 16 + 14, 0.4, Math.floor(x * 31 + y * 7 + this.last))
    this.crew.now.dark = this.dark
    this.crew.now.catchUp(v, v.rings ? this.fine : null)
    this.wonders = [...v.standing, v.site].map((w) => new Standing(w))
    this.down = v.fallen
    if (v.standing[0]) this.ruined = v.standing[0].kind
    this.settled = v.fell !== null
    this.cover = new Set(v.rubble.map((c) => at(...c)))
    this.billows = []
    this.landing = null
    this.flat = v.hour
    this.owner = []
    this.canal.clear()
    this.banks = []
    v.canals.forEach((c, n) => c.forEach((t, k) => { if (!this.canal.has(at(...t))) this.canal.set(at(...t), [n, k]) }))
    for (const [i, c] of this.canal) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if ((i % W) + a >= 0 && (i % W) + a < W) (this.banks[i + a + b * W] ??= []).push(c)
    for (const c of v.lanes) this.owner[at(...c)] = ['lane']
    v.farms.forEach((f, n) => f.cells.forEach((c, k) => { this.owner[at(...c)] = ['field', n, k] }))
    v.roads.forEach((r, n) => {
      r.forEach((c, k) => { this.owner[at(...c)] = ['road', n, r.length - 1 - k] })
      this.owner[at(...r[0])] = ['quarry', n, 0]
    })
    this.flames.begin(v)
    this.snows.begin(v)
    this.woods.begin()
    this.prints.begin()
    this.dunes.begin(v)
  }
  private paved = false
  /** The golden city is planned once the graves are known, so it can go around them. */
  private pave(v: Valley) {
    this.paved = true
    this.fine = cityOf(v)
  }

  /** The age of water has its own people and its own way of drawing them. */
  readonly sea = new SeaView(this)
  /** And so have the ages after it. */
  readonly magma = new MagmaView(this)
  readonly polluted = new PollutedView(this)
  readonly green = new GreenView(this)
  readonly flames = new Flames(this)
  readonly snows = new SnowView(this)
  readonly woods = new WoodView(this)
  readonly prints = new Prints(this)
  readonly dunes = new SandView(this)
  smoke(x: number, y: number) { this.flames.wisp(x, y) }
  /** Whoever draws the age this valley is in, if it isn't the first. */
  private age(v: Valley) { const age = ageOf(v); return age === 'land' ? null : age === 'water' ? this.sea : this[age] }
  /** Whoever is at work in this valley. */
  hands(v: Valley) { return this.age(v)?.crew ?? this.crew.now }

  /** Can this be seen yet? The message bar holds its news until it can. */
  ready(v: Valley, waits: string): boolean {
    const [what, n] = waits.split(':')
    if (what === 'burning') return this.flames.shows(Number(n))
    if (what === 'bonfire') return this.hands(v).snowfolk.fires.size > 0
    const age = this.age(v)
    if (age) return age.ready(v, waits)
    const crew = this.crew.now
    if (what === 'house') { const h = v.houses.find((o) => o.plot === Number(n)); return !!h && crew.house(houseKey(h.plot, h.since)) >= 0 }
    if (what === 'field') return crew.has(fieldKey(Number(n), 0))
    if (what === 'relaid') return !!v.broken?.some(([i, hour]) => hour === Number(n) && crew.has(relayKey(i, hour)))
    if (what === 'joined') return v.houses.slice(0, 4).every((h) => joined(v, h.plot, (key) => crew.has(key)))
    if (what === 'quarry') return v.roads.some((r, k) => crew.has(roadKey(k, r.length - 1)))
    if (what === 'climb') return crew.climbed
    if (what === 'alight') return crew.brigade.caught
    if (what === 'store') return crew.stock === 0
    if (what === 'picked') return crew.picked.size > 5
    if (what === 'berries') return crew.regrown || !crew.picked.size
    if (what === 'dying' || what === 'green') return v.farms.some((f) => f.cells.some((_, k) => { const c = crop(v, f, k); return what === 'dying' ? c === 'dead' : typeof c === 'number' && c > 0.1 }))
    if (what === 'sand') return this.front(v) > 0.05
    if (what === 'fence') return crew.has(fenceKey(Number(n), 0))
    if (what === 'buried') return crew.trapped !== null
    if (what === 'freed') return crew.freed
    if (what === 'dug') return !v.sand?.dug.some((o) => o.hour <= Number(n) + 26 && o.cells.some((c) => this.dunes.waits(at(...c))))
    if (what === 'clogged' || what === 'runs') return v.canals.some((_, k) => this.dunes.shut(v, k) < 999) === (what === 'clogged')
    if (what === 'rubble') return this.settled
    if (what === 'clear') return v.rubble.some((c) => crew.has(clearKey(at(...c))))
    if (what === 'raft') return crew.lashed.size > 0
    if (what === 'ring') {
      const r = n === 'last' ? this.fine.last - 2 : Number(n)
      const all = this.fine.strips.filter((s) => (n === 'last' ? s.ring <= r : s.ring === r)).flatMap((s) => s.cells)
      return all.filter((c) => crew.golden(at(...c))).length > all.length * 0.9
    }
    return true
  }

  puff(x: number, y: number, t: number, n: number) { if (this.puffs.length < 70) this.puffs.push({ x, y, t, n }) }

  // ---- The land, one tile at a time --------------------------------------
  /** How far across the valley the sand has blown: 0 is the edge the wind comes from, 1 is all of it. */
  private front(v: Valley) { return v.arid ? 9 : (v.hour - SAND) / (ARRIVES * DAY) }
  /** Sand comes in on the wind, in long tongues. Ground behind a wonder is sheltered, and stays green the longest. */
  private lateness(v: Valley) {
    const smooth = (id: string, a: number) => {
      const k = Math.floor(a)
      return noise(v.seed, id, k) * (1 - (a - k)) + noise(v.seed, id, k + 1) * (a - k)
    }
    const wind = windOf(v)
    for (let i = 0; i < W * H; i++) {
      // A mountain is four tiles, and turns as one.
      const y = Math.floor(i / W)
      const x = y < TOP ? (i % W) & ~1 : i % W
      const tongue = smooth('tongue', y < TOP ? 0 : y / 2.3) * 0.7 + noise(v.seed, 'gust', x >> 2, y < TOP ? 0 : y) * 0.3
      let late = ((wind > 0 ? x : W - 1 - x) / W) * 0.7 + tongue * 0.22 + noise('dries', y < TOP ? x : i) * 0.05
      for (const o of v.standing) if (ring(o, x, y) > 0) for (let d = 1; d < 11; d++) if (y >= TOP && x - d * wind >= 0 && x - d * wind < W && ring(o, x - d * wind, y) === 0) { late += 0.2 * (1 - d / 11); break }
      this.late[i] = Math.min(0.97, late)
    }
  }

  private tile(v: Valley, i: number, wave: number, yards: Map<number, string>, worn: Float32Array, cold: number): string {
    const x = i % W
    const y = Math.floor(i / W)
    const n = noise(v.seed, 'look', i)
    const dry = this.late[i] < this.front(v)
    const white = cold > 0 && noise('flake', y < TOP ? x >> 1 : i) * 0.45 + noise('fall', x >> 2, y >> 1) * 0.55 < cold * 1.25
    if (y < TOP) {
      const peak = white ? 24 : dry ? 24 : 26
      const col = white ? 5 : 7
      if (y < 2) return `sky|T${col + (x % 2)},${peak + (y % 2)}`
      return `sky|T${col + (x % 2)},${(white || dry ? (white ? 18 : 16) : 18) + (y - 2) + (white ? 0 : 2)}`
    }
    const crew = this.crew.now
    const ripple = `A${(wave + x + y) % 2},4`
    if (inLake(x, y) || wet(v, i)) {
      const deep = inLake(x, y) || v.water - v.height[i] > 0.08
      return `${deep ? 'deep' : 'shallow'}|${n < 0.8 ? ripple : ''}`
    }
    if (crew.golden(i)) {
      const t = this.fine.tiles[i]!
      if (t === 'moat' || t === 'pool') return `deep|${ripple}`
      if (t === 'bridge') return 'deep|T4,26'
      if (t === 'field') return `soil|T8,29 ${n < 0.5 ? 'A0,2@OY' : 'A0,1'}`
      if (t === 'yard') return `lawn|${n < 0.3 ? 'T1,18' : n < 0.62 ? 'A0,1' : ''}`
      return `${t}|${t === 'lawn' ? (n < 0.4 ? 'A0,1' : '') : ''}`
    }
    const own = this.owner[i]
    const lush = noise(v.seed, 'shade', x >> 2, y >> 1) + (n - 0.5) * 0.12
    const shade = lush < 0.4 ? 'g3' : lush < 0.86 ? 'g2' : 'g1'
    const days = v.hour / DAY
    // Grass wears away only where people walk. Nothing is cleared in a square.
    const wear = worn[i] ? worn[i] + (noise('wear', i) - 0.5) * 0.36 + (noise('patch', x >> 1, y >> 1) - 0.5) * 0.2 : 0
    const ground = dry ? (wear > 0.86 ? 'earth' : wear > 0.62 ? 'packed' : wear > 0.36 ? 'dune2' : '') : wear > 0.86 ? 'sand' : wear > 0.62 ? 'dust' : wear > 0.36 ? 'worn' : ''
    const drift = noise('dune', Math.floor((x + y * 2) / 5), y >> 1) < 0.55 ? '1' : '2'
    const ditch = this.canal.get(i)
    if (ditch && crew.has(canalKey(...ditch)) && ditch[1] > this.choked[ditch[0]] && !crew.has(spanKey(i))) return `dead|${n < 0.5 ? 'T8,29@rk' : 'T0,29@kr'}`
    if (ditch && crew.has(canalKey(...ditch))) return crew.has(spanKey(i)) ? 'deep|T4,26' : `deep|${n < 0.5 ? ripple : ''}`
    const thing = yards.get(i)
    if (this.cover.has(i) && !crew.has(clearKey(i))) {
      // What's left of the old wonder: broken wood and stone, until somebody carries it off.
      return 'debris|'
    }
    if (own?.[0] === 'quarry' && v.stones > 0) return `stone|${n < 0.6 ? 'T0,30' : 'T3,23'}`
    if (own?.[0] === 'road' && crew.has(roadKey(own[1], own[2]))) return `road|${n < 0.55 ? 'T8,30' : ''}`
    if (own?.[0] === 'lane' && crew.has(laneKey(i))) return `lane|${n < 0.2 ? 'T6,30' : ''}`
    if (this.wooded.has(i)) { const tree = this.wood(v, i, dry); if (tree) return `${ground || (dry ? `dune${drift}` : shade)}|${tree}` }
    // Even the gardens are eaten, down to the roots.
    if (thing && crew.picked.has(i)) return `${ground || 'bare'}|T1,30@kr`
    if (thing) return `${ground || (dry ? 'dune1' : 'g3')}|${dry ? (DESERT[thing] ?? thing) : thing}`
    if (own?.[0] === 'field' && crew.has(fieldKey(own[1], own[2]))) {
      const c = crop(v, v.farms[own[1]], own[2])
      if (c === 'dead') return `dead|T8,29 A0,2@OrYnRr`
      if (c === 'bare') return `dead|${n < 0.5 ? 'T8,29@rk' : 'T0,29@kr'}`
      if (c === 'weeds') return `soil|${n < 0.6 ? 'A0,1@Gn' : ''}`
      if (c !== null) return `soil|T8,29 ${c < 0.07 ? '' : c < 0.35 ? '=seedling' : c < 0.85 ? 'A0,1' : 'A0,2@OY'}`
    }
    if (dry) {
      // A little green holds on beside the lake, and along the canals.
      const bank = this.banks[i]?.some(([c, k]) => crew.has(canalKey(c, k)))
      // Stripped by hungry people, down to the stubble.
      if (crew.picked.has(i) && !ground) return lakeside(i) || bank ? `bare|${n < 0.45 ? 'T1,30@kr' : n < 0.8 ? 'T0,29@kr' : ''}` : `dune${drift}|T1,30@kn`
      if ((bank && !own && ground !== 'earth') || (lakeside(i) && !ground)) return `g3|${n < 0.24 ? 'T0,18' : n < 0.6 ? 'A0,1' : n < 0.78 ? 'T1,18' : ''}`
      if (ground) return `${ground}|${n > 0.8 ? 'T1,29@kn' : n > 0.5 ? 'T0,29@kn' : ''}`
      const plant = shrub(v, i) ? noise(v.seed, 'plant', i) : 1
      const band = noise('band', Math.floor((x - y) / 3), (x + y) >> 3)
      const mark = band < 0.42 ? (n < 0.55 ? 'T2,29@kn' : n < 0.8 ? 'T2,29@kN' : 'T1,30@kn') : n < 0.4 ? 'T0,29@kn' : n < 0.5 ? 'T1,29@kN' : n < 0.62 ? 'T1,30@kn' : ''
      return `dune${drift}|${plant < 0.035 ? 'T6,3' : plant < 0.06 ? 'T7,3' : mark}`
    }
    if (ground) return `${ground}|${ground === 'worn' && n < 0.3 ? 'A0,1' : ''}`
    return `${shade}|${n < 0.24 ? 'A0,1' : n < 0.3 ? 'T1,18' : ''}`
  }
  /** The tree on this tile, if there's one standing: green, or gray and bare once the sand has come. */
  private wood(v: Valley, i: number, dry: boolean): string {
    if (dry && !hardy(i)) { this.woods.hide(i); return '' }
    const n = noise(v.seed, 'look', i)
    const name = dry ? (n < 0.4 ? 'T1,20' : n < 0.75 ? 'T0,20' : 'T4,18') : `T4,${19 + (hash(i) % 3)}`
    this.woods.look(i, pic(name), (i % W) * 16 + 8, Math.floor(i / W) * 16 + 16, 16)
    return this.woods.standing(v, i) === 1 ? name : ''
  }

  /** Every tile where there's a tree, or was one. */
  private wooded = new Set<number>()
  /** How far along each canal there's still water. */
  private choked: number[] = []
  private ground(v: Valley, now: number) {
    if (this.wooded.size !== (v.wood?.trees.length ?? 0)) this.wooded = new Set(v.wood?.trees.map((t) => t.i))
    this.choked = v.canals.map((_, n) => this.dunes.shut(v, n))
    const wave = Math.floor(now / 900) % 2
    const yards = new Map<number, string>()
    const worn = new Float32Array(W * H)
    const tread = (cx: number, cy: number, reach: number, strength: number) => {
      for (let y = Math.max(TOP, Math.floor(cy - reach)); y <= Math.min(H - 1, cy + reach); y++) for (let x = Math.max(0, Math.floor(cx - reach)); x <= Math.min(W - 1, cx + reach); x++) {
        const d = Math.hypot(x - cx, y - cy) / reach
        if (d < 1) worn[at(x, y)] = Math.max(worn[at(x, y)], strength * (1 - d * d * 0.8))
      }
    }
    const crew = this.crew.now
    for (const h of v.houses) {
      if (crew.house(houseKey(h.plot, h.since)) < 0) continue
      const p = v.plots[h.plot]
      const lived = Math.min(1, (v.hour - h.since) / (2 * DAY))
      tread(p.x + 0.5, p.y + 1.6, 2.2, 0.4 + 0.28 * lived)
      p.yard.forEach((o, n) => { if (lived > (n + 1) / (p.yard.length + 1)) yards.set(at(o.x, o.y), o.what) })
    }
    for (const i of storeTiles(v)) yards.delete(i)
    // Grass at first, then dirt, and after some days hard bare earth.
    for (const o of v.trails ?? []) { const age = Math.min(1, (v.hour - o.since) / (5 * DAY)); o.cells.forEach((c, k) => { if (crew.has(trailKey(o.to, k))) tread(...c, 1.12, 1.02 + age * 0.25) }) }
    for (const c of v.lanes) if (crew.has(laneKey(at(...c)))) tread(...c, 1.5, 0.55)
    // The work itself tramples the ground beside the wonder.
    if (v.stones > 0) {
      const busy = Math.min(1, v.stones / 60)
      for (let i = TOP * W; i < W * H; i++) { const r = ring(v.site, i % W, Math.floor(i / W)); if (r <= 3) worn[i] = Math.max(worn[i], busy * [1.05, 0.92, 0.66, 0.45][r]) }
    }
    const cold = snow(v)
    const g = this.lg
    for (let i = 0; i < W * H; i++) {
      const key = this.tile(v, i, wave, yards, worn, cold)
      if (key === this.keys[i]) continue
      const [base, art] = key.split('|')
      const x = (i % W) * 16
      const y = Math.floor(i / W) * 16
      const c = COLORS[base]
      g.fillStyle = rgb(c)
      g.fillRect(x, y, 16, 16)
      if (base === 'plaza' || base === 'avenue') {
        for (const row of [0, 8]) {
          g.fillStyle = rgb(c, 0.88)
          g.fillRect(x, y + row, 16, 1)
          g.fillRect(x + (row ? 0 : 8), y + row, 1, 8)
          g.fillStyle = rgb(c, 1.08)
          g.fillRect(x + (row ? 1 : 9), y + row + 1, 6, 1)
        }
      } else if (base === 'debris') this.wreck(g, i, x, y)
      else if (!SMOOTH.test(base)) for (let k = 0; k < 7; k++) {
        const s = hash('speck', i, k)
        g.fillStyle = rgb(c, k < 4 ? 1.16 : 0.86)
        g.fillRect(x + (s % 8) * 2, y + ((s >>> 4) % 8) * 2, 2, 2)
      }
      for (const p of art.split(' ')) if (p) g.drawImage(pic(p), x, y)
      const was = this.keys[i] ?? ''
      // A breath of dust where green gives way to sand, and where a street is laid.
      if ((base.startsWith('dune') && /^(g\d|worn)/.test(was)) || (was && (base === 'avenue' || base === 'plaza') && !was.startsWith(base))) this.puff(x + 8, y + 10, -noise('late', i) * 0.6, i)
      this.keys[i] = key
      const up = art.split(' ').find((p) => UPRIGHT.test(p))
      if (up) this.tall.set(i, up); else this.tall.delete(i)
    }
    // The volcano, drawn at double size.
    for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) g.drawImage(pic(`T${7 + a},${22 + b}`), 26 * 16 + a * 32, b * 32 + 8, 32, 32)
  }

  // ---- One frame ---------------------------------------------------------
  /** `haste` is how much faster than usual the clock runs, and `slow` how much longer work takes. */
  draw(v: Valley, now: number, haste = 1, slow = 1, clock: number | null = null) {
    // From one age to the next in the same valley, the last picture fades into the first.
    if (v !== this.valley && follows(v, this.valley)) { this.before ??= canvas(PW, PH); this.before[1].drawImage(this.pic, 0, 0); this.blend = 1; this.blended = now }
    this.scene(v, now, haste, slow, clock)
    if (this.blend <= 0) return
    this.blend -= Math.min(0.2, (now - this.blended) / 1000) / 6
    this.g.globalAlpha = Math.max(0, Math.min(1, this.blend))
    this.g.drawImage(this.before![0], 0, 0)
    this.g.globalAlpha = 1
    this.blended = now
  }
  private before: [Pic, CanvasRenderingContext2D] | null = null
  private blend = 0
  private blended = 0
  private scene(v: Valley, now: number, haste: number, slow: number, clock: number | null) {
    const age = this.age(v)
    if (age) {
      if (v !== this.valley) { this.valley = v; this.falling = []; this.puffs = []; this.losses = []; this.billows = []; this.splashes = []; this.washed = this.flat = v.hour; this.ruins.clear(); this.crows = 0; this.mist.dataset.on = ''; this.thick.fill(0); this.clouds = this.gloom = this.gold = 0; age.begin(v); this.woods.begin(); this.prints.begin(); this.flames.begin(v); this.snows.begin(v) }
      this.hour = clock === null ? 12 : clock % DAY
      this.dark += (night(this.hour) - this.dark) * Math.min(1, Math.max(0, now - this.last) / 700)
      this.lamps = []
      const dt = Math.min(0.2, (now - this.last) / 1000)
      this.last = now
      age.crew.exact = clock
      age.draw(v, now, dt, Math.max(1, haste), slow)
      return
    }
    if (v !== this.valley) this.begin(v)
    this.crew.now.haste = Math.max(1, haste)
    this.crew.now.slow = slow
    this.hour = clock === null ? 12 : clock % DAY
    this.dark += (night(this.hour) - this.dark) * Math.min(1, Math.max(0, now - this.last) / 700)
    this.crew.now.dark = this.dark
    this.lamps = []
    const dt = Math.min(0.2, (now - this.last) / 1000)
    this.last = now
    const g = this.g
    if (v.rings && !this.paved) this.pave(v)
    if (v.empty !== null) for (const h of v.houses) if (h.worn) this.ruins.set(h.plot, h.worn)
    this.crew.now.update(v, dt, v.rings ? this.fine : null)
    this.ground(v, now)
    this.haul(v, dt)
    g.drawImage(this.land, 0, 0)
    this.dunes.ground(v, now, dt, slow)
    if (v.sand) this.dunes.plants(this.tall)
    this.prints.draw(v, now / 1000)
    this.snows.ground(v, now, (i) => (this.cover.has(i) && !this.crew.now.has(clearKey(i)) ? ROUGH : this.crew.now.pond(i) || wet(v, i) || (this.canal.has(i) && this.crew.now.has(canalKey(...this.canal.get(i)!))) ? ICE : LAND))
    if (cover(v) > 0.05) for (const [i, art] of this.tall) g.drawImage(pic(art), (i % W) * 16, Math.floor(i / W) * 16)
    this.flames.ground(v, dt)
    const built = progress(v)
    const frame = Math.floor(now / 260) % 2
    const t = now / 1000
    // Things farther up the screen are drawn first.
    const queue: { y: number; draw: () => void }[] = []
    const put = (name: string, x: number, y: number, big = 1) => queue.push({ y: y + 16 * big - 1, draw: () => g.drawImage(pic(name), Math.round(x), Math.round(y), 16 * big, 16 * big) })
    this.toppling(v, dt)
    this.wonders.forEach((s, n) => {
      const isNew = n === this.wonders.length - 1
      if (!isNew && this.settled) return
      // The more it has lost, the grayer and mossier what's left of it is.
      const lost = s.update(isNew ? built : 1, isNew ? 0 : this.down, isNew ? 0 : 1 + Math.round(Math.min(1, (this.down - 0.1) * 4) * 5) / 5)
      const z = ART[s.w.kind].scale * 2
      const base = (s.w.y + SIZE[s.w.kind][1]) * 16
      for (const o of lost.slice(0, 40)) this.falling.push({ kind: s.w.kind, s: o, x: s.w.x * 16 + o.x * z, y: s.w.y * 16 + o.y * z, vx: (noise(o.x, o.y, now) - 0.5) * 46 + (!isNew && v.fell !== null ? v.way * (20 + noise(o.x, now) * 70) : 0), vy: -12 - noise(o.y, now) * 26, floor: base - 4 + noise(now, o.x) * 10 })
      queue.push({ y: base - 6, draw: () => { s.draw(g); if (isNew) { this.dunes.ramp(v, this.climbs(v)); this.site(v, s, built, frame) } this.sunk(v, s.w, now) } })
    })
    for (const p of this.haulers) queue.push({ y: p.up ? (v.site.y + SIZE[v.site.kind][1]) * 16 : p.y + 14, draw: () => {
      g.drawImage(pic(`C${1 + ((frame + p.road) % 2)},${p.look}`), Math.round(p.x), Math.round(p.y))
      if (p.load) g.drawImage(pic('T0,30'), Math.round(p.x) + 3, Math.round(p.y) - 7, 10, 10)
    } })
    const starving = hunger(v)
    for (const h of v.houses) this.house(v, h, queue, frame, t, starving)
    this.flames.feed(v, queue, t)
    this.snows.feed(v, queue, t)
    this.woods.feed(v, queue, t, dt)
    this.dunes.feed(v, queue)
    this.crew.now.workers.forEach((w, n) => {
      if (w.hidden) return
      const beat = (frame + n) % 2
      // Whoever is on the way to a job brings the stone for it.
      if (w.path.length && !w.working && (w.job?.what === 'lay' || w.job?.what === 'raise')) queue.push({ y: w.y * 16 + 13.5, draw: () => g.drawImage(pic('T0,30'), Math.round(w.x * 16) + 3, Math.round(w.y * 16) - 10, 10, 10) })
      const spot = at(Math.max(0, Math.min(W - 1, Math.round(w.x))), Math.max(TOP, Math.min(H - 1, Math.round(w.y))))
      const swim = !w.aloft && !w.chore && (inLake(spot % W, Math.floor(spot / W)) || depth(v, spot) > 0.12)
      const pose = w.down && !swim ? 5 : w.ablaze !== undefined ? 3 + (Math.floor(now / 150 + n) % 2) : w.working && w.bucket ? 3 : w.working && (w.job?.dust || w.job?.what === 'raise') ? 3 + beat : w.path.length ? 1 + beat : w.working && w.job?.what !== 'queue' ? 3 : 1
      const tint = w.ill ? GREEN : ''
      const [x, y] = [w.x * 16, w.y * 16 - 3]
      const art = `C${pose},${w.look}${tint}`
      if (swim) queue.push({ y: y + 15, draw: () => {
        // Up to the waist.
        g.drawImage(pic(art), 0, 0, 16, 9, Math.round(x), Math.round(y + 6), 16, 9)
        g.fillStyle = 'rgba(249,245,239,.8)'
        g.fillRect(Math.round(x) + 1 + beat, Math.round(y) + 15, 13, 1)
      } })
      else if (w.aloft) queue.push({ y: 930 + w.y, draw: () => g.drawImage(pic(art), Math.round(x), Math.round(y)) })
      else put(art, x, y)
      this.flames.person(w, x, y, queue, t)
      this.snows.person(w, x, y, queue, t)
      this.woods.person(v, w, x, y, queue, t)
      if (w.path.length && !w.working && w.job && /^(house|patch|bridge)$/.test(w.job.what) && !this.crew.now.woodfolk.empty(w)) queue.push({ y: y + 15.5, draw: () => g.drawImage(pic('T8,28'), Math.round(x) + 3, Math.round(y) - 7, 11, 11) })
      if (w.load) queue.push({ y: y + 15.5, draw: () => { for (let k = 0; k < (w.load === 'sand' ? 1 : w.sacks ?? 1); k++) g.drawImage(pic(w.load === 'sand' ? 'T2,3' : '=sack'), Math.round(x) + 2 + [0, -4, 4][k], Math.round(y) - 9 - (k ? 0 : (w.sacks ?? 1) > 1 ? 6 : 0), 13, 13) } })
      if (w.ill) queue.push({ y: 990, draw: () => {
        for (let k = 0; k < 4; k++) {
          const q = (t * 0.45 + k / 4 + n * 0.21) % 1
          g.fillStyle = `rgba(${200 - q * 60},${240 - q * 70},100,1)`
          g.fillRect(Math.round(x + 8 + Math.sin(q * 7 + k) * 5), Math.round(y + 4 - q * 24), k % 2 ? 2 : 3, k % 2 ? 2 : 3)
        }
      } })
    })
    this.graveyard(v, queue)
    this.quarries(v, put, frame, t)
    this.scenes(v, put, queue, frame, now)
    if (v.rings) this.finery(v, put, queue, frame)
    for (const q of queue.sort((p, o) => p.y - o.y)) q.draw()
    this.dunes.air(dt)
    this.lost(v, dt, t)
    this.dusting(dt)
    this.rubble(v, dt)
    this.flames.air(v, t, dt)
    this.air(v, now, dt, starving)
    this.nightfall(v, now)
  }

  ruined: Wonder['kind'] = 'tree'
  /** A tile of rubble, made of pieces of the wonder that fell. */
  wreck(g: CanvasRenderingContext2D, i: number, x: number, y: number) {
    const { art, stones } = building(this.ruined)
    // Thick in places, and a few scraps in others.
    const heavy = noise('heavy', (i % W) >> 1, Math.floor(i / W) >> 1) * 0.7 + noise('many', i) * 0.5
    const many = Math.max(1, Math.round(heavy * heavy * 11))
    for (let k = 0; k < many; k++) {
      const s = stones[hash('chunk', i, k) % stones.length]
      // Pieces of different sizes, lying any way up, bigger ones first.
      const n = k < 1 ? 4 : k < 3 ? 3 : 2
      const z = k < 3 ? 2 : 3
      const size = n * z
      const [a, b] = [(hash('wx', i, k) % Math.max(1, (17 - size) >> 1)) * 2, (hash('wy', i, k) % Math.max(1, (17 - size) >> 1)) * 2]
      g.fillStyle = 'rgba(40,24,20,.45)'
      g.fillRect(x + a, y + b + 2, size, size)
      g.save()
      g.translate(x + a + size / 2, y + b + size / 2)
      g.rotate((hash('turn', i, k) % 4) * (Math.PI / 2))
      g.drawImage(art, Math.min(s.x * 2, art.width - n), Math.min(s.y * 2, art.height - n), n, n, -size / 2, -size / 2, size, size)
      g.restore()
    }
  }

  /** The old wonder losing pieces, and one day all of it. It comes down in a few seconds, whatever the speed of the clock. */
  private toppling(v: Valley, dt: number) {
    if (this.settled) return
    const from = this.down
    this.down += Math.min(v.fallen - this.down, dt * (v.fell !== null ? 0.24 : 0.02))
    const old = this.wonders[0].w
    const [w, h] = SIZE[old.kind]
    const puff = (n: number) => this.billows.push({ x: (old.x + noise('bx', n, this.last) * w + (v.fell !== null ? v.way * noise('bw', n, this.last) * 4 : 0)) * 16, y: (old.y + h - noise('by', n, this.last) * (v.fell !== null ? h * 0.8 : 1)) * 16, t: 0, n })
    if (v.fell === null) { if (this.down > from + 1e-5 && noise('bit', this.last) < 0.25) puff(1); return }
    for (let n = 0; n < Math.min(5, dt * 70 + noise('puffs', this.last)); n++) puff(n)
    // The rubble comes down from the middle outward. Dust boils up over each tile first, and it lands unseen.
    this.landing ??= v.rubble.map(([x, y]) => ({ i: at(x, y), t: 0.45 + ring(old, x, y) * 0.26 + noise('lands', x, y) * 0.6, hid: false }))
    this.landing = this.landing.filter((o) => {
      o.t -= dt
      const [x, y] = [(o.i % W) * 16 + 8, Math.floor(o.i / W) * 16 + 8]
      if (!o.hid && o.t < 0.4) { o.hid = true; for (let n = 0; n < 3; n++) this.billows.push({ x: x + (noise('ox', o.i, n) - 0.5) * 14, y: y + 3 + (noise('oy', o.i, n) - 0.5) * 12, t: 0, n: hash('tone', o.i, n) % 12, thick: true }) }
      if (o.t > 0) return true
      this.cover.add(o.i)
      return false
    })
    if (this.down > 0.985 && !this.landing.length) { this.settled = true; this.cover = new Set(v.rubble.map((c) => at(...c))); this.wonders.splice(0, 1); this.keys = [] }
  }
  /** Dust from the fall, rolling outward and thinning. */
  dusting(dt: number) {
    const g = this.g
    this.billows = this.billows.filter((b) => {
      b.t += dt
      const q = b.t / (b.thick ? 3.8 : 3.2)
      if (q >= 1) return false
      // Thick dust swells up at once, hangs, and then thins.
      const z = Math.round((b.thick ? 21 * Math.min(1, b.t / 0.3) + q * 14 : 5 + q * 26) / 2) * 2
      g.fillStyle = `rgba(${(this.valley?.magma || this.valley?.polluted ? ['112,106,122', '140,134,150', '160,154,170', '94,88,106'] : ['176,144,104', '206,176,126', '222,196,150', '154,122,88'])[b.n % (b.thick ? 4 : 2)]},${b.thick ? 0.8 * Math.min(1, (1 - q) * 1.5) : 0.42 * (1 - q)})`
      g.fillRect(Math.round((b.x + Math.sin(b.n + b.x) * q * (b.thick ? 16 : 40) - z / 2) / 2) * 2, Math.round((b.y - q * (b.thick ? 12 : 22) - z / 2) / 2) * 2, z, Math.round(z * (b.thick ? 0.9 : 0.7)))
      return true
    })
  }

  /** Draws something standing on a tile, with as much of it under water as the tile is. */
  private sink(v: Valley, i: number, x: number, y: number, w: number, h: number, draw: () => void) {
    const d = depth(v, i)
    if (d >= 1) return
    if (d <= 0.05) { draw(); return }
    const g = this.g
    const line = Math.round(y + h * (1 - d))
    g.save()
    g.beginPath()
    g.rect(x - 24, y - 40, w + 48, line - y + 40)
    g.clip()
    draw()
    g.restore()
    g.fillStyle = 'rgba(249,245,239,.7)'
    for (let k = 0; k < w; k += 6) g.fillRect(Math.round(x + k), line, 3, 1)
  }

  /** Graves, each dug by somebody. New ones are bare earth and a cross, and old ones stone and weeds. */
  private graveyard(v: Valley, queue: { y: number; draw: () => void }[]) {
    const g = this.g
    v.yard.forEach((dug, n) => {
      if (!this.crew.now.has(graveKey(n))) return
      const [cx, cy] = v.graves[n]
      const i = at(cx, cy)
      const [x, y] = [cx * 16 + (hash('gx', n) % 5) - 2, cy * 16 + (hash('gy', n) % 3) - 2]
      const days = (v.hour - dug) / DAY
      const kept = this.crew.now.golden(i)
      const look = days < 9 ? 'T3,2' : days < 20 ? 'T4,2' : noise('stone', n) < 0.6 ? 'T3,3' : 'T4,3'
      queue.push({ y: y + 14, draw: () => this.sink(v, i, x, y, 16, 16, () => {
        if (days < 4 && !kept && snow(v) < 0.5) {
          // Fresh earth.
          g.fillStyle = `rgba(104,72,44,${Math.min(0.9, (4 - days) * 0.5)})`
          g.fillRect(x + 2, y + 12, 12, 4)
          g.fillRect(x + 4, y + 10, 8, 2)
        }
        g.drawImage(pic(look), x, y)
        if (kept) { if (n % 2) g.drawImage(pic(n % 4 === 1 ? 'A0,1@GO' : 'A0,1@GR'), 2, 4, 12, 10, x + 2, y + 9, 12, 8) }
        else if (days > 14 && snow(v) < 0.5) g.drawImage(pic(days > 28 ? 'A0,1' : 'A0,1@Gn'), x + (n % 2 ? 4 : -4), y + 3)
      }) })
    })
  }

  /** The dead fade where they lay. What the water takes drifts off and goes under. */
  lost(v: Valley, dt: number, t: number) {
    const g = this.g
    for (const o of v.washed) if (o.hour > this.washed && !this.carried.has(o) && !(v.sea && this.sea.crew.holds(v, o.plot))) {
      const p = v.plots[o.plot]
      this.carried.add(o)
      if (o.blown) { this.sea.show.blown(p.x * 16, p.y * 16, this.houseLook(v, o.plot)); continue }
      this.losses.push({ x: p.x * 16, y: p.y * 16, t: 0, look: this.houseLook(v, o.plot), big: 2, how: 'adrift' })
      for (let k = 0; k < 6; k++) this.splashes.push({ x: p.x * 16 + k * 6, y: p.y * 16 + 26 + (k % 3) * 3, t: -k * 0.05 })
    }
    // Houses in its way go under as it comes down on them.
    for (const o of v.flat) if (o.hour > this.flat) {
      const p = v.plots[o.plot]
      this.losses.push({ x: p.x * 16, y: p.y * 16, t: 0, look: this.houseLook(v, o.plot), big: 2, how: 'crushed' })
    }
    this.flat = Math.max(this.flat, ...v.flat.map((o) => o.hour))
    this.losses = this.losses.filter((o) => {
      o.t += dt
      const size = 16 * o.big
      if (o.how === 'dies') {
        g.globalAlpha = Math.min(1, Math.max(0, 3 - o.t))
        g.drawImage(pic(o.look), Math.round(o.x), Math.round(o.y))
        g.globalAlpha = 1
        return o.t < 3
      }
      if (o.how === 'crushed') {
        // It stands until the pieces reach it, and then is driven down into the ground.
        const q = Math.max(0, Math.min(1, (o.t - 1.1) / 0.5))
        if (q >= 1) { for (let k = 0; k < 6; k++) this.billows.push({ x: o.x + k * 6, y: o.y + 28, t: 0, n: k }); return false }
        const show = Math.round(size * (1 - q))
        if (show > 0) g.drawImage(pic(o.look), 0, 0, 16, 16 * (1 - q), Math.round(o.x), Math.round(o.y + size - show), size, show)
        return true
      }
      const long = o.how === 'adrift' ? 7 : 3
      const down = Math.max(0, (o.t - long * 0.35) / (long * 0.65))
      o.x += dt * (o.how === 'adrift' ? 9 : 14)
      const y = o.y + Math.sin(t * 2.4 + o.x * 0.02) * 1.5
      const base = o.how === 'adrift' ? size - 6 : 9
      const show = Math.round(base * (1 - down))
      if (show <= 0) { this.splashes.push({ x: Math.round(o.x + size / 2), y: Math.round(y + base), t: 0 }); return false }
      g.save()
      g.beginPath()
      g.rect(o.x - 12, y - 24, size + 30, 24 + base)
      g.clip()
      g.translate(o.x + size / 2, y + base)
      // It leans further as it goes.
      if (o.how === 'adrift') g.rotate(Math.min(0.32, o.t * 0.05) + Math.sin(t * 1.7) * 0.03)
      g.drawImage(pic(o.look), -size / 2, -base + (base - show), size, size)
      g.restore()
      g.fillStyle = 'rgba(249,245,239,.75)'
      g.fillRect(Math.round(o.x) - 2, Math.round(y + base), size + 4, 1)
      g.fillRect(Math.round(o.x) - 9, Math.round(y + base) + 3, 7, 1)
      return true
    })
  }
  /** Where on the screen a house stands. An old one is a little off the grid. */
  corner(v: Valley, plot: number): [number, number] {
    const lot = lotOf(v, plot)
    if (lot) return [Math.round(lot.spot[0] * 16), Math.round(lot.spot[1] * 16) - 2]
    const { x, y } = v.plots[plot]
    return [x * 16 + (hash(v.seed, 'dx', at(x, y)) % 7) - 3, y * 16 + (hash(v.seed, 'dy', at(x, y)) % 5) - 2]
  }
  houseLook(v: Valley, plot: number): string {
    const lot = lotOf(v, plot)
    if (lot && !v.magma && !v.polluted) return `T5,${4 + (lot.look % 2)}${lot.look % 3 === 1 ? '@RBrb' : v.sea && lot.look % 3 === 2 ? '@RG' : ''}`
    if (v.magma) return this.magma.look(v, plot)
    if (v.polluted) return this.polluted.roof(v, plot)
    const id = at(v.plots[plot].x, v.plots[plot].y)
    const shape = plot === 0 ? 'T1,3' : SHAPES[hash(v.seed, 'shape', id) % SHAPES.length]
    return shape + PAINT[plot === 0 ? 0 : hash(v.seed, 'paint', id) % PAINT.length][shape.startsWith('T5') ? 1 : 0]
  }

  /** A house at double size, set a little off the grid, with its own shape and roof. */
  house(v: Valley, h: House, queue: { y: number; draw: () => void }[], _frame: number, t: number, starving: number) {
    const crew = this.hands(v)
    const built = crew.house(houseKey(h.plot, h.since))
    const p = v.plots[h.plot]
    const lot = lotOf(v, h.plot)
    if (built < 0 || (!lot && [[0, 0], [1, 0], [0, 1], [1, 1]].some(([a, b]) => crew.golden(at(p.x + a, p.y + b)))) || (v.washed.some((o) => o.plot === h.plot && v.hour - o.hour < 4) && !(v.sea && this.sea.crew.holds(v, h.plot)))) return
    const still = !!v.sea && v.washed.some((o) => o.plot === h.plot && v.hour - o.hour < 4)
    const id = at(p.x, p.y)
    const [x, y] = this.corner(v, h.plot)
    const plain = this.houseLook(v, h.plot)
    const fresh = Math.min((v.hour - h.since) / DAY, built)
    if (this.ruins.has(h.plot) && !h.worn && crew.has(h.mended ? roofKey(h.plot, h.mended) : patchKey(h.plot, v.again))) this.ruins.delete(h.plot)
    const worn = h.worn || this.ruins.get(h.plot) || 0
    const white = cover(v) > 0.35 ? '@OWYWGW' : ''
    const burnt = !still && h.burning !== undefined && (v.magma && !v.blaze ? this.magma.charred(v, h) : v.hour > h.burning - 26)
    const look = burnt ? 'T6,2' : fresh < 0.4 ? (h.plot ? 'T6,28' : 'T2,2') : fresh < 0.9 ? 'T2,2' : worn === 2 ? (h.plot % 2 ? 'T7,2' : 'T6,2') : `${plain}${worn ? '@ORRrBbYO' : ''}${white}`
    const ill = sickHome(v, h)
    const g = this.g
    const home = !worn && fresh >= 0.9 && v.empty === null && h.burning === undefined
    const lamplit = home && !ill && this.dark > 0.2 && this.lit(id)
    if (ill) this.lamp(x + 16, y + 24, 30, 0.6)
    else if (lamplit) this.lamp(x + 16, y + 24, 32, 0.8)
    if (h.burning !== undefined && !still) this.lamp(x + 16, y + 14, 110, 1)
    queue.push({ y: y + 31, draw: () => this.sink(v, at(p.x, Math.min(H - 1, p.y + 1)), x, y, 32, 32, () => {
      g.fillStyle = 'rgba(4,3,3,.28)'
      g.fillRect(x + 2, y + 28, 30, 5)
      g.drawImage(v.polluted ? this.polluted.look(look, p.x + 1, p.y + 1.5) : pic(look), x, y, 32, 32)
      if (lamplit) {
        // A lamp inside.
        g.fillStyle = css('O')
        g.fillRect(x + 10, y + 20, 11, 8)
        g.fillStyle = css('S')
        g.fillRect(x + 12, y + 22, 7, 6)
      }
      if (ill) {
        // A green light in the doorway.
        g.fillStyle = css('Z')
        g.fillRect(x + 9, y + 19, 13, 9)
        g.fillStyle = 'rgb(212,246,110)'
        g.fillRect(x + 11, y + 21, 9, 7)
      }
      const cold = blizzard(v)
      if (cold > 0.4) {
        g.fillStyle = css('I')
        for (let k = -3; k < 19; k++) {
          const deep = (cold - 0.3) * (9 + 6 * Math.sin(k * 0.6 + id) + (k < 3 || k > 13 ? 6 : 0))
          if (deep > 0) g.fillRect(x + k * 2, Math.round(y + 34 - deep), 2, Math.ceil(deep))
        }
      }
    }) })
    if (worn || fresh < 0.9) return
    // Smoke tells you how the house is doing: gray is supper, green is fever, none is hunger.
    const fire = h.burning !== undefined
    if (fire) return
    if (!ill && (v.phase === 'gold' || starving > 0.45 || (h.plot + Math.floor(t / 40)) % 3)) return
    queue.push({ y: 980, draw: () => {
      const many = ill ? 7 : 4
      for (let k = 0; k < many; k++) {
        const q = (t * (ill ? 0.2 : 0.14) + k / many + noise('smoke', id)) % 1
        const z = 2 + Math.floor(q * (ill ? 8 : 4)) * 1
        g.fillStyle = `rgba(${ill ? '158,206,62' : '190,188,196'},${(ill ? 0.8 : 0.4) * (1 - q) * Math.min(1, q * 6)})`
        g.fillRect(Math.round(x + 21 + Math.sin(q * 5 + k) * 3 + q * 14 - z / 2), Math.round(y + 4 - q * 32 - z / 2), z, z)
      }
    } })
  }

  /** Scaffolding and builders on the unfinished wonder. */
  site(v: Valley, s: Standing, built: number, frame: number) {
    if (built <= 0 || built >= 1) return
    const g = this.g
    const f = s.front(built)
    for (const x of [f.left - 15, f.right - 1]) for (let y = f.y - 6; y < f.base - 6; y += 16) g.drawImage(pic('T6,28'), x, y)
    for (let x = f.left - 4; x < f.right - 8; x += 16) g.drawImage(pic('T7,28'), x, f.y - 13)
    if (!hauling(v) || this.resting(v)) return
    for (let n = 0; n < 3; n++) g.drawImage(pic(`C${(frame + n) % 2 ? 3 : 4},${lookOf(n + 1)}`), Math.round(f.left + (f.right - f.left - 16) * (0.15 + 0.35 * n)), f.y - 15)
  }

  /** How far along a road the stone has to go: to the wonder, or in golden times to the edge of what's been laid. */
  private reach(road: Cell[]): number {
    const k = road.findIndex((c) => this.crew.now.golden(at(...c)))
    return k < 0 ? road.length - 1 : k - 1
  }
  /** How high the sand ramp goes, in pixels. */
  private climbs(v: Valley): number {
    const built = progress(v)
    const { ramp } = this.crew.now
    if (!ramp || !built) return 0
    const f = this.wonders[this.wonders.length - 1].front(Math.min(built, 0.999))
    return Math.max(0, (f.base - f.y) * Math.min(1, ramp / built) - 4)
  }
  /** Which road leads to the foot of it. */
  private uphill(v: Valley) { const { x, y } = foot(v); return v.roads.findIndex((r) => { const [a, b] = r[r.length - 1]; return Math.hypot(a - x, b - y) < 1.5 }) }
  private carrying(v: Valley) { return hauling(v) || (v.phase === 'gold' && v.rings < this.fine.last) }

  /** Has work stopped for the night? */
  resting(v: Valley) { return this.dark > 0.55 && !v.water }

  /** People bringing stone from the quarries. */
  private haul(v: Valley, dt: number) {
    const rest = this.resting(v)
    const on = this.carrying(v) && !rest
    // When they're too hungry to go on, they set the stone down where they are. Later it's picked up again.
    if (famished(v)) for (const p of this.haulers) if (p.load && p.way > 0) { p.load = false; p.way = -1; this.dropped.push({ road: p.road, step: p.step, x: p.x, y: p.y }) }
    const count = on ? Math.min(v.phase === 'gold' ? 9 : 7, Math.ceil(living(v).length / 13)) : 0
    const steep = v.phase === 'build' ? this.uphill(v) : -1
    const rise = steep < 0 ? 0 : this.climbs(v)
    // One of the roads goes on up the ramp, all the way to the top.
    const far = (n: number) => this.reach(v.roads[n]) + (n === steep ? rise / SLOPE / 16 : 0)
    v.roads.forEach((road, n) => {
      const end = far(n)
      if (end < 1) return
      const mine = this.haulers.filter((p) => p.road === n)
      // They set out one by one, so the line stays spread out.
      const gap = Math.max(1.6, (end * 2) / Math.max(1, count))
      const newest = mine[mine.length - 1]
      if (this.crew.now.has(roadKey(n, road.length - 1)) && !(v.high && depth(v, at(...road[0])) > 0.2) && !stormy(v) && snow(v) < 0.6 && mine.length < Math.min(count, Math.ceil(end / 1.2)) && (!newest || newest.way < 0 || newest.step > gap)) this.haulers.push({ road: n, step: 0, way: 1, load: !this.dropped.some((o) => o.road === n), speed: 1.15 + noise('speed', this.last, n) * 0.25, look: lookOf(hash(this.last, n)), x: 0, y: 0 })
    })
    this.haulers = this.haulers.filter((p) => {
      const road = v.roads[p.road]
      const end = far(p.road)
      const foot = this.reach(road)
      if (v.empty !== null) { this.losses.push({ x: p.x, y: p.y, t: 0, look: `C5,${p.look}`, big: 1, how: 'dies' }); return false }
      if (end < 1) return false
      // In a storm they make for whichever end is nearer, and take cover there.
      const cover = stormy(v) || snow(v) > 0.7 || rest
      if (cover) { p.way = p.step > end / 2 ? 1 : -1; if ((p.way > 0 && p.step >= end - 0.1) || (p.way < 0 && p.step <= 0.1)) return false }
      // Nobody carries stone through deep water: they turn around.
      const ahead = road[Math.max(0, Math.min(foot, Math.floor(p.step) + (p.way > 0 ? 1 : 0)))]
      if (v.high && !cover && depth(v, at(...ahead)) > 0.3) { p.way = p.way > 0 ? -1 : 1; p.step = Math.max(0, Math.min(end, p.step + p.way * 0.05)) }
      p.step += p.way * p.speed * dt * (cover ? (rest ? 1.2 : 2.4) : on ? (v.phase === 'gold' ? 1.4 : 1) : 1.6)
      if (p.step >= end) { p.step = end; p.way = -1; p.load = false }
      if (p.step <= 0 && p.way < 0) {
        if (this.haulers.filter((o) => o.road === p.road).length > count) return false
        p.way = 1
        p.step = 0
        p.load = on && !this.dropped.some((o) => o.road === p.road)
      }
      if (on && p.way > 0 && !p.load) {
        const o = this.dropped.findIndex((d) => d.road === p.road && Math.abs(d.step - p.step) < 0.5)
        if (o >= 0) { this.dropped.splice(o, 1); p.load = true }
      }
      p.up = p.step > foot
      if (p.up) { const [x, y] = this.dunes.climb(v, Math.min(rise, (p.step - foot) * 16 * SLOPE)); p.x = x - 8; p.y = y - 15; return true }
      const k = Math.max(0, Math.floor(p.step))
      const [ax, ay] = road[k]
      const [bx, by] = road[Math.min(foot, k + 1)]
      p.x = (ax + (bx - ax) * (p.step - k)) * 16
      p.y = (ay + (by - ay) * (p.step - k)) * 16 - 3
      if (v.water > 0 && depth(v, at(Math.round(p.x / 16), Math.min(H - 1, Math.round((p.y + 3) / 16)))) > 0.5) { this.losses.push({ x: p.x, y: p.y, t: 0, look: `C1,${p.look}`, big: 1, how: 'swept' }); return false }
      return true
    })
  }

  /** Miners at each quarry, and the stone that has been dropped off. */
  private quarries(v: Valley, put: (name: string, x: number, y: number, big?: number) => void, frame: number, t: number) {
    for (const o of this.dropped) put('T0,30', o.x + 1, o.y + 3)
    // Tools lie where they were put down.
    if (famished(v) && v.phase === 'build') v.roads.forEach((road, n) => {
      const [x, y] = road[0]
      if (!this.crew.now.has(roadKey(n, road.length - 1)) || wet(v, at(x, y))) return
      for (const side of [0, 1]) put('=tool', Math.max(0, Math.min(W - 1, x + (side ? 0.7 : -0.7))) * 16, y * 16 - 2 + side * 5)
    })
    if (!this.carrying(v) || this.resting(v)) return
    v.roads.forEach((road, n) => {
      const end = this.reach(road)
      const [x, y] = road[0]
      if (end < 1 || !this.crew.now.has(roadKey(n, road.length - 1)) || wet(v, at(x, y))) return
      for (const side of [0, 1]) {
        const u = Math.max(0, Math.min(W - 1, x + (side ? 0.7 : -0.7)))
        put(`C${(frame + side) % 2 ? 3 : 4},${lookOf(n * 2 + side + 3)}`, u * 16, y * 16 - 2 + side * 3)
      }
      // Chips fly with every few blows.
      const beat = Math.floor(t * 1.1 + n * 0.4)
      if (beat !== this.chips[n]) { this.chips[n] = beat; this.puff(x * 16 + 8, y * 16 + 12, 0.5, beat * 7 + n) }
      if (v.phase !== 'gold') return
      const [a, b] = road[end]
      put('T0,30', a * 16 - 5, b * 16 - 3)
      put('T0,30', a * 16 + 5, b * 16 + 1)
      put('T0,30', a * 16, b * 16 - 8)
    })
  }

  /** Water rising up the walls. */
  private sunk(v: Valley, w: Wonder, now: number) {
    if (!v.water) return
    const [cols, rows] = SIZE[w.kind]
    const own = v.height[at(Math.min(W - 1, w.x + (cols >> 1)), Math.min(H - 1, w.y + rows - 1))]
    const deep = Math.max(0, Math.min(1, (v.water - own * 0.9) / 0.22)) * (w === v.site ? 0.42 : 0.55)
    const n = Math.round(rows * deep * 4) * 4
    if (!n) return
    const g = this.g
    const base = (w.y + rows) * 16
    g.fillStyle = 'rgba(28,45,100,.93)'
    g.fillRect(w.x * 16, base - n, cols * 16, n)
    for (let x = 0; x < cols; x++) for (let b = base - n; b < base - 8; b += 16) g.drawImage(pic(`A${(Math.floor(now / 900) + x) % 2},4`), 0, 0, 16, Math.min(16, base - b), (w.x + x) * 16, b, 16, Math.min(16, base - b))
  }

  private scenes(v: Valley, put: (name: string, x: number, y: number, big?: number) => void, queue: { y: number; draw: () => void }[], frame: number, now: number) {
    const g = this.g
    const [w, h] = SIZE[v.site.kind]
    const [left, top] = [v.site.x * 16, v.site.y * 16]
    const starving = hunger(v)
    if ((v.phase === 'grow' || v.phase === 'build') && living(v).length) {
      const [x, y] = potAt(v)
      if (!wet(v, at(x, y)) && !(this.cover.has(at(x, y)) && !this.crew.now.has(clearKey(at(x, y))))) {
        // The shared fire. In hard times, a big pot with nothing in it.
        if (starving > 0.6) put('T4,28@BgbakabarrRr', x * 16, y * 16 - 10, 2)
        else if (v.houses.length < 12 || this.dark > 0.2) { put(`A${frame},19`, x * 16, y * 16); this.lamp(x * 16 + 8, y * 16 + 6, 62, 1) }
      }
    }
    this.larder(v, queue)
    if (progress(v) > 0.4) {
      // A sphinx, on whichever side of the front door is free. In golden times, one on each.
      const y = v.site.y + h - 1
      const one = v.sphinx
      const spots: Cell[] = this.crew.now.golden(at(v.site.x + 1, Math.min(H - 1, y + 1))) ? [[v.site.x + 1, y + 1], [v.site.x + w - 2, y + 1]] : one ? [one] : []
      for (const [x, b] of spots) if (b < H) queue.push({ y: b * 16 + 13, draw: () => this.sink(v, at(x, b), x * 16, b * 16 - 16, 16, 32, () => { g.drawImage(pic('T4,4'), x * 16, b * 16 - 16); g.drawImage(pic('T4,5'), x * 16, b * 16) }) })
    }
    if (v.phase === 'gold' && v.rings <= 14) this.lamp(left + w * 8, top - 6, 56, 0.9)
    if (v.phase === 'gold') put(v.rings > 14 ? 'C1,11' : `A${frame},20`, left + (w * 16) / 2 - 8, top - 12)
    // Rafts, each there from the moment somebody has lashed it on. Later ones carry a fire or a hut.
    const { lashed } = this.crew.now
    if (lashed.size) rafts(v.site).forEach(([a, b], n) => {
      if (!lashed.has(n)) return
      const [x, y] = [a * 16, b * 16]
      queue.push({ y: 900 + b, draw: () => g.drawImage(pic('T4,26'), x, y) })
      const grown = lashed.size - n
      if (n % 5 === 2 && grown > 2) queue.push({ y: 929 + b, draw: () => g.drawImage(pic(grown > 4 ? `T1,3${PAINT[n % 4][0]}` : 'T6,28'), x, y - 4) })
      else if (n % 7 === 3 && grown > 2) queue.push({ y: 929 + b, draw: () => g.drawImage(pic(`A${frame},19`), x, y - 2) })
      if (n % 5 !== 2 && n % 7 === 3 && grown > 2) this.lamp(x + 8, y + 4, 52, 1)
    })
    void now
    void top
    void left
  }

  /** The store: a wooden floor with as many sacks and baskets on it as there's food for. */
  larder(v: Valley, queue: { y: number; draw: () => void }[]) {
    const place = storeAt(v)
    const crew = this.hands(v)
    if (!place || !v.houses.length || crew.house(houseKey(v.houses[0].plot, v.houses[0].since)) < 1 || (v.phase !== 'grow' && v.phase !== 'build' && !crew.stock) || crew.golden(at(place.x + 1, place.y))) return
    const [x, y, wide, high] = [place.x * 16, place.y * 16, place.w * 16, place.h * 16]
    const g = this.g
    queue.push({ y: y + high - 5, draw: () => this.sink(v, at(place.x + 1, place.y + place.h - 1), x, y - 30, wide, high + 30, () => {
      g.fillStyle = 'rgba(4,3,3,.28)'
      g.fillRect(x + 1, y + high - 4, wide, 4)
      for (let k = 0; k < (high - 8) / 6; k++) {
        g.fillStyle = k % 2 ? 'rgb(122,72,48)' : 'rgb(136,82,52)'
        g.fillRect(x, y + 4 + k * 6, wide, 6)
        g.fillStyle = 'rgb(78,40,46)'
        g.fillRect(x, y + 9 + k * 6, wide, 1)
      }
      const lift = Math.min(STORE, crew.stock)
      if (lift < 3) { g.drawImage(pic('=empty'), x + 2, y + (place.h > 1 ? 2 : -2)); if (lift < 2) g.drawImage(pic('=empty'), x + wide - 18, y + (place.h > 1 ? 10 : 0)) }
      // Side by side, the back row first, and then another layer on top.
      const across = Math.floor((wide - 3) / 9)
      const deep = place.h > 1 ? 3 : 2
      for (let k = 0; k < lift; k++) {
        const row = Math.floor(k / across) % deep
        const layer = Math.floor(k / (across * deep))
        g.drawImage(pic(hash(v.seed, 'store', k) % 5 < 3 ? '=sack' : '=crate'), x - 1 + (k % across) * 9 + ((row + layer) % 2) * 3, y - 5 + row * (place.h > 1 ? 8 : 5) - layer * 8)
      }
    }) })
  }

  /** Everything that stands in the golden city, as each ring is finished. */
  private finery(v: Valley, put: (name: string, x: number, y: number, big?: number) => void, queue: { y: number; draw: () => void }[], frame: number) {
    const g = this.g
    const crew = this.crew.now
    this.fine.things.forEach((o, n) => {
      if (o.what === 'house') return
      const big = o.what === 'palace'
      const fresh = big ? crew.house(raiseKey(n)) : crew.golden(at(o.x, o.y)) ? 1 : -1
      if (fresh < 0) return
      const [x, y] = [o.x * 16, o.y * 16]
      const tile = at(o.x, Math.min(H - 1, o.y + (big ? 1 : 0)))
      const add = (name: string, a: number, b: number, z = 1) => queue.push({ y: b + 16 * z - 1, draw: () => this.sink(v, tile, a, b, 16 * z, 16 * z, () => g.drawImage(pic(name), a, b, 16 * z, 16 * z)) })
      if (big && fresh >= 1 && this.lit(n * 7 + 3)) this.lamp(x + 24, y + 24, 40, 0.8)
      if (o.what === 'palace') {
        if (fresh < 1) { add('T6,28', x, y + 16); add('T7,28', x + 16, y + 16); add('T6,28', x + 32, y + 16) }
        else queue.push({ y: y + 31, draw: () => this.sink(v, tile, x, y, 48, 32, () => { for (let b = 0; b < 2; b++) for (let a = 0; a < 3; a++) g.drawImage(pic(`T${6 + a},${14 + b}`), x + a * 16, y + b * 16) }) })
      } else if (o.what === 'gate') return
      else if (o.what === 'lamp') { this.lamp(x + 8, y + 6, 40, 0.95); add(`A${(frame + o.x) % 2},19`, x, y) }
      else add(o.what === 'wall' ? 'T7,5@BYbO' : o.what === 'tree' ? 'T4,21' : o.what === 'fir' ? 'T4,20' : o.what === 'palm' ? 'T0,18' : `A${(frame + o.x) % 2},19`, x, y)
    })
    void put
  }

  rubble(v: Valley, dt: number) {
    const g = this.g
    this.falling = this.falling.filter((f) => {
      f.vy += 150 * dt
      f.x += f.vx * dt
      f.y += f.vy * dt
      if (f.y > f.floor) {
        if (v.water > 0.5 || v.sea) this.splashes.push({ x: Math.round(f.x), y: Math.round(f.floor), t: 0 })
        return false
      }
      const z = ART[f.kind].scale * 2
      g.drawImage(building(f.kind).art, f.s.x * 2, f.s.y * 2, 2, 2, Math.round(f.x), Math.round(f.y), z, z)
      return true
    })
    this.splashes = this.splashes.filter((s) => {
      s.t += dt
      if (s.t < 0) return true
      g.fillStyle = css('W')
      const r = Math.floor(s.t * 12)
      g.fillRect(s.x - r, s.y, 2, 2)
      g.fillRect(s.x + r + 4, s.y, 2, 2)
      return s.t < 0.5
    })
  }

  snowfall(v: Valley, t: number) {
    const g = this.g
    const cold = snow(v)
    if (cold > 0.02) {
      g.fillStyle = `rgba(70,80,140,${cold * 0.17})`
      g.fillRect(0, 0, PW, PH)
      g.fillStyle = 'rgba(248,248,252,.92)'
      const flakes = Math.round(60 + cold * 420)
      for (let n = 0; n < flakes; n++) {
        const u = noise('flakes', n)
        const y = (t * (16 + u * 26) * (0.6 + cold) + n * 61) % PH
        const x = (n * 97 + t * (6 + 52 * cold) * (0.6 + u) + Math.sin(t * 0.9 + n) * 5) % PW
        g.fillRect(Math.round(x), Math.round(y), n % 5 ? 1 : 2, n % 5 ? 1 : 2)
      }
    }
  }

  // ---- What's in the air. Nothing here may flash --------------------------
  private air(v: Valley, now: number, dt: number, starving: number) {
    const g = this.g
    const t = now / 1000
    const slow = Math.min(1, dt * 0.5)
    this.murder(v, t, dt, starving)
    this.sickness(v, now)
    this.sand(v, now, dt)
    this.snowfall(v, t)
    const f = (v.hour - v.since) / DAY
    // Dark clouds come up from the west before the last flood, and stay until it's over.
    const pall = v.phase === 'gold' ? Math.max(0, f - LASTS.gold! + 1) : v.phase === 'flood' ? 1 + f : v.phase === 'after' && f < 1.5 ? 5 : 0
    this.clouds += (Math.min(1.6, pall) - this.clouds) * Math.min(1, dt * (pall ? 1.4 : 0.6))
    if (this.clouds > 0.01) {
      // They roll in from the edge, and thin out where they are.
      this.rolled = pall ? Math.max(this.rolled, this.clouds) : this.clouds < 0.05 ? 0 : this.rolled
      const x = Math.min(-PW * 0.15, -PW * 2 + this.rolled * PW * 1.25)
      g.globalAlpha = pall ? 0.62 : Math.min(0.62, this.clouds * 0.4)
      g.drawImage(this.pall, Math.round(x + Math.sin(t * 0.12) * 10), 0)
      g.globalAlpha = 1
    }
    const want = v.phase === 'flood' ? 0.3 : v.phase === 'after' ? (f < 1.5 ? 0.24 : 0.05) : v.phase === 'gold' && f > 7 * LONG ? 0.13 : v.high && v.hour < v.high.to ? 0.13 : 0
    this.gloom += (want - this.gloom) * slow
    this.gold += ((v.phase === 'gold' && f < 7 * LONG ? 0.08 : 0) - this.gold) * slow
    if (this.gold > 0.005) { g.fillStyle = `rgba(255,190,80,${this.gold})`; g.fillRect(0, 0, PW, PH) }
    if (this.gloom > 0.005) { g.fillStyle = `rgba(20,26,58,${this.gloom * 1.3})`; g.fillRect(0, 0, PW, PH) }
    const rain = v.phase === 'flood' ? Math.min(150, 30 + f * 70) : v.phase === 'after' ? Math.max(0, 90 - f * 45) : v.high && v.hour < v.high.to - 30 ? 70 : 0
    g.fillStyle = 'rgba(138,143,196,.6)'
    for (let n = 0; n < rain; n++) {
      const y = (t * (250 + (n % 5) * 30) + n * 71) % PH
      g.fillRect(Math.floor((n * 97 - y * 0.12 + PW) % PW), Math.floor(y), 1, 6)
    }
  }

  lamp(x: number, y: number, far: number, bright: number) {
    if (this.dark < 0.02) return
    // Water puts out whatever it reaches, but the rafts float.
    const v = this.valley!
    const i = at(Math.max(0, Math.min(W - 1, Math.floor(x / 16))), Math.max(TOP, Math.min(H - 1, Math.floor(y / 16))))
    if (v.phase !== 'after' && depth(v, i) > 0.45) return
    this.lamps.push([x, y, far, bright])
  }
  /** Is there a lamp lit in this house? They go out one by one toward midnight, and a few come on before dawn. */
  lit(id: number) {
    const u = noise('lamp', id)
    return this.hour > 12 ? this.hour < 20.6 + u * 3.6 : u > 0.93 || (this.hour > 4.4 + u * 1.2 && this.hour < 7)
  }
  /** Night comes down over everything, except around fires and lamps. It fades in steps, block by block. */
  nightfall(v: Valley, now: number) {
    if (this.dark < 0.02) return
    const cols = PW / CELL
    const rows = PH / CELL
    if (now - this.shaded > 160) {
      this.shaded = now
      const glow = new Float32Array(cols * rows)
      this.lamps.forEach(([x, y, far, bright], n) => {
        // Firelight breathes, very slightly.
        const r = far * (0.97 + 0.03 * Math.sin(now / 900 + n * 1.7))
        for (let b = Math.max(0, Math.floor((y - r) / CELL)); b <= Math.min(rows - 1, (y + r) / CELL); b++) for (let a = Math.max(0, Math.floor((x - r) / CELL)); a <= Math.min(cols - 1, (x + r) / CELL); a++) {
          const d = Math.hypot((a + 0.5) * CELL - x, ((b + 0.5) * CELL - y) * 1.15) / r
          if (d < 1) { const k = b * cols + a; glow[k] = Math.max(glow[k], bright * Math.min(1, (1 - d) * 1.7)) }
        }
      })
      // Sunset first, and then the blue of night. Snow keeps it lighter.
      const blue = Math.max(0, Math.min(1, (this.dark - 0.25) / 0.5))
      const sky = [150 + (14 - 150) * blue, 62 + (17 - 62) * blue, 58 + (56 - 58) * blue]
      const deep = Math.min(0.3 + 0.36 * blue, 0.66 - this.gloom * 0.9 - snow(v) * 0.14) * this.dark
      const d = this.sdata.data
      for (let k = 0; k < cols * rows; k++) {
        const l = Math.round(glow[k] * 5) / 5
        const cold = deep * (1 - l)
        const warm = l * 0.16 * this.dark
        const all = cold + warm
        const o = k * 4
        d[o] = (sky[0] * cold + 255 * warm) / all
        d[o + 1] = (sky[1] * cold + 150 * warm) / all
        d[o + 2] = (sky[2] * cold + 50 * warm) / all
        d[o + 3] = all * 255
      }
      this.sg.putImageData(this.sdata, 0, 0)
    }
    this.g.drawImage(this.shade, 0, 0, PW, PH)
  }

  /** Crows. One or two turn up before the food runs out, then more and more. */
  murder(v: Valley, t: number, dt: number, starving: number) {
    this.crows += ((v.blight && v.hour < v.blight.to ? Math.max(0.14, starving) : v.empty !== null ? 0.2 : starving * 0.6) - this.crows) * Math.min(1, dt * 0.6)
    const many = Math.round(this.crows * 14)
    if (!many) return
    const g = this.g
    const open = v.farms.filter((f) => f.opened !== null)
    const homes = v.houses.filter((h) => h.burning === undefined && !(v.sea && v.phase !== 'grow' && v.phase !== 'build') && (!v.rings || v.rings < 1))
    for (let n = 0; n < many; n++) {
      const [cx, cy] = open.length ? open[n % open.length].cells[0] : door(v.plots[0])
      const a = t * (0.5 + noise('wing', n) * 0.25) + n * 2.4
      const [rx, ry] = [30 + noise('rx', n) * 42, 14 + noise('ry', n) * 18]
      const x = Math.round(cx * 16 + 14 + Math.cos(a) * rx)
      const y = Math.max(24, Math.round(cy * 16 - 14 + Math.sin(a) * ry))
      const left = Math.sin(a) > 0
      g.fillStyle = 'rgba(4,3,3,.2)'
      g.fillRect(x + 2, y + 26, 9, 2)
      // They flap for a moment, then glide.
      const up = Math.sin(a * 2 + n) > 0.2 && Math.floor(t * 6 + n) % 2 === 0
      g.fillStyle = 'rgb(18,14,18)'
      for (const [u, b] of up ? [[0, 0], [1, 1], [5, 1], [6, 0]] : [[0, 3], [1, 2], [5, 2], [6, 3]]) g.fillRect(x + u * 2, y + b * 2, 2, 2)
      g.fillRect(x + 4, y + 4, 6, 3)
      g.fillStyle = css('O')
      g.fillRect(left ? x + 2 : x + 10, y + 5, 2, 1)
    }
    if (this.crows < 0.4 || !homes.length) return
    for (let n = 0; n < Math.min(homes.length, many >> 1); n++) {
      const p = v.plots[homes[(n * 3) % homes.length].plot]
      g.drawImage(pic(`=perch${Math.floor(t * 0.7 + n * 0.37) % 4 ? 0 : 1}@WkBkbk`), p.x * 16 + 2 + (n % 3) * 5, p.y * 16 - 17, 24, 24)
    }
  }

  /** Green mist that gathers around sick houses and spreads down the streets. */
  sickness(v: Valley, now: number) {
    if (now - this.mistAt > 66) {
      const cols = PW / 4
      const rows = PH / 4
      const ill = v.houses.filter((h) => sickHome(v, h))
      const pass = Math.min(0.3, (now - this.mistAt) / 1000)
      this.mistAt = now
      let any = false
      const d = this.mdata.data
      for (let y = 16; y < rows; y++) for (let x = 0; x < cols; x++) {
        const k = y * cols + x
        let want = 0
        for (const h of ill) {
          const p = v.plots[h.plot]
          const dx = x - p.x * 4 - 4
          const dy = (y - p.y * 4 - 6) * 1.25
          const far = dx * dx + dy * dy
          if (far < 324) want = Math.max(want, 1.2 - Math.sqrt(far) / 15)
        }
        const c = (this.thick[k] += (Math.min(1, want) - this.thick[k]) * pass * 0.45)
        const o = k * 4
        if (c < 0.02) { d[o + 3] = 0; continue }
        any = true
        d[o] = 150
        d[o + 1] = 196
        d[o + 2] = 58
        // In a few steps, so it stays chunky.
        d[o + 3] = Math.round(Math.min(1, c * (fog(x, y, now / 1000, 0.9) * 1.25 + 0.05)) * 5) * 38
      }
      this.mist.dataset.on = any ? '1' : ''
      if (any) this.mg.putImageData(this.mdata, 0, 0)
    }
    if (this.mist.dataset.on) this.g.drawImage(this.mist, 0, 0, PW, PH)
  }

  /** Sand on the wind: a little always, more while the jungle dries, and a wall of it in a storm. */
  private sand(v: Valley, now: number, dt: number) {
    const g = this.g
    const days = v.arid ? 99 : (v.hour - SAND) / DAY
    const storm = stormy(v)
    const drying = days <= 0 ? 0 : Math.min(1, 0.45 + days / 3) * Math.max(0, Math.min(1, (6 - days) / 2))
    const calm = (v.phase === 'grow' || v.phase === 'build' || v.phase === 'gold') && !snow(v) && days > 0 ? 0.08 : 0
    const ease = Math.min(1, dt * 0.7)
    this.wind += (Math.max(storm ? 1 : 0, drying * 0.8, calm) - this.wind) * ease
    // A storm comes in on the wind as a wall, and leaves the same way.
    const wind = windOf(v)
    const front = this.front(v) * 1.25
    let thick = 0
    for (let x = 0; x < W; x++) {
      const from = x ? this.gale[x - 1] : storm ? 1 : 0
      this.gale[x] += (from - this.gale[x]) * Math.min(1, dt * (x ? 14 : 2))
      // While the jungle dries, the dust is thickest where the sand is arriving.
      const off = x / W - front
      const want = drying * (off > 0 ? 0.75 * Math.max(0, 1 - off * 5) : Math.max(0.16, 0.75 + off * 2))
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
    if (thick > 0.01) {
      // Two banks of dust, the nearer one faster.
      const banks = [[34, 0, 0.42], [70, 60, 0.5]].map(([speed, y, alpha]) => ({ x: Math.floor(((now / 1000) * speed) % (PW * 2) / 2) * 2, y, alpha }))
      for (let c = 0; c < W; c++) {
        const haze = Math.max(this.gale[c], this.haze[c])
        if (haze < 0.01) continue
        const left = (wind > 0 ? c : W - 1 - c) * 16
        g.globalAlpha = 1
        g.fillStyle = `rgba(206,160,94,${0.2 * haze})`
        g.fillRect(left, 0, 16, PH)
        for (const { x, y, alpha } of banks) {
          g.globalAlpha = alpha * haze * 0.6
          const from = (left - x * wind + PW * 4) % (PW * 2)
          const first = Math.min(16, PW * 2 - from)
          g.drawImage(this.dust, from, 0, first, PH - y, left, y, first, PH - y)
          if (first < 16) g.drawImage(this.dust, 0, 0, 16 - first, PH - y, left + first, y, 16 - first, PH - y)
        }
      }
      g.globalAlpha = 1
    }
    const grains = Math.round(this.wind * (330 + 900 * this.gale[W >> 1]))
    for (let n = 0; n < grains; n++) {
      const u = noise('grit', n)
      const fast = 70 + u * 130 * (0.5 + this.wind)
      const x = ((now / 1000) * fast + n * 137) % (PW + 60) - 30
      const y = (n * 53 + Math.sin(now / 900 + n) * 5 + (x / PW) * 26 * (u - 0.3)) % (PH - 40) + 40
      g.fillStyle = n % 3 ? 'rgba(246,220,164,.85)' : 'rgba(140,98,50,.75)'
      g.fillRect(Math.round(wind > 0 ? x : PW - x), Math.round(y), n % 4 ? 3 : 6, 1)
    }
  }

  // ---- The camera --------------------------------------------------------
  /** The browser does the moving, so it costs nothing to draw. */
  aim(v: Valley) {
    this.glide.aim(this.lens.aim(v, ageOf(v) === 'land' ? this.crew.now.workers : this.hands(v).workers.filter((w) => !('going' in w && w.going) && w.x >= 0 && w.x < W && w.y < H), this.last / 1000))
    if (v !== this.aimed) {
      // From one age to the next in the same valley, the picture only drifts.
      const next = follows(v, this.aimed)
      this.aimed = v
      if (!next) this.glide.jump()
    }
  }
  private aimed: Valley | null = null
  private glide = new Glide()
  /** Moves the picture. Cheap enough for every frame the screen can show, even when the valley is drawn less often. */
  pan(now: number) {
    const still = !this.glide.moving
    const { x, y, zoom } = this.glide.step(now / 1000)
    // Whole screen pixels when it stands still, so the art is crisp.
    const [a, b] = [PW - x * 32 * zoom, PH - y * 32 * zoom].map((n) => (still ? Math.round(n) : Math.round(n * 100) / 100))
    const move = `translate(${a}px, ${b}px) scale(${still ? zoom : zoom.toFixed(5)})`
    if (move !== this.camera) { this.camera = move; this.pic.style.transform = move }
  }
}

/** A bank of storm clouds, ragged at its front edge, cut from small blocks. */
function shroud(): Pic {
  const cols = (PW * 2) / 4
  const rows = PH / 4
  const [small, sg] = canvas(cols, rows)
  for (let n = 0; n < 260; n++) {
    const u = noise('cx', n)
    const x = u * cols
    const y = noise('cy', n) * rows * (0.4 + 0.75 * (1 - u))
    const r = 7 + noise('cr', n) * 12
    sg.fillStyle = n % 3 ? 'rgba(34,36,58,.16)' : 'rgba(20,20,36,.2)'
    for (let b = Math.ceil(-r * 0.5); b <= r * 0.5; b++) {
      const half = Math.round(Math.sqrt(1 - (b / (r * 0.5 + 0.01)) ** 2) * r)
      sg.fillRect(Math.round(x) - half, Math.round(y) + b, half * 2, 1)
    }
  }
  const [big, g] = canvas(PW * 2, PH)
  g.drawImage(small, 0, 0, PW * 2, PH)
  return big
}
