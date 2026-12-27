import { hash, noise } from '../core/rng'
import { H, TOP, W, at, type Cell } from '../wonders/land'
import { ART, Standing } from '../wonders/view'
import { DRAWN, canvas, css, pic, type Pic } from '../view/art'
import { fieldKey, graveKey, houseKey, lookOf } from './crew'
import { golden, type Golden } from './layout'
import { Spectacle } from './perils-view'
import { rough as wild, stain } from './perils'
import { Sailors, plankKey, homeKey, isleKey, type Boat, type Sailor } from './sailors'
import { BRISK, bared, blow, galing, planOf } from './sea'
import { type Isle, type SeaPlan } from './sea-plan'
import { NONE, ICE, LAND } from './snow-view'
import { DAY, LASTS, LONG, crop, hunger, living, progress, snow, type Valley } from './sim'
import type { View } from './view'

const PW = W * 16
const PH = H * 16
type RGB = number[]
const rgb = (c: RGB, m = 1, a = 1) => `rgba(${c.map((v) => Math.min(255, Math.round(v * m))).join()},${a})`
const mix = (a: RGB, b: RGB, t: number) => a.map((v, i) => v + (b[i] - v) * t)
const blend = (l: RGB[], t: number) => mix(l[Math.floor(t)], l[Math.min(l.length - 1, Math.floor(t) + 1)], Math.round((t % 1) * 4) / 4)
/** From deep to shallow, and the sea bed under each. */
const WATER = [[18, 28, 72], [23, 37, 88], [28, 48, 104], [35, 62, 120], [44, 80, 134]]
const MUD = [[62, 54, 66], [74, 62, 64], [88, 72, 64], [102, 84, 68], [116, 96, 72]]
/** The drowned streets, seen through the water, and lying dry. */
const SUNK: Record<string, RGB> = { avenue: [120, 156, 176], plaza: [104, 140, 164], bridge: [92, 110, 150], lawn: [40, 88, 104], yard: [44, 92, 104], field: [36, 60, 96], moat: [16, 26, 66], pool: [16, 26, 66] }
const BARE: Record<string, RGB> = { avenue: [176, 150, 110], plaza: [160, 134, 100], bridge: [120, 80, 60], lawn: [92, 92, 66], yard: [96, 92, 66], field: [84, 66, 56], moat: [44, 48, 84], pool: [44, 48, 84] }
/** The pack's five trees, and the flowers that go with them. */
const TREES = ['T0,21', 'T1,21', 'T2,21', 'T3,21', 'T4,21']
const BLOOM = ['W', 'Y', 'O', 'B', 'S']
/** Pixels of the old pyramid that stand out of the water. */
const LINE = 74
/** Steps in how much of something there is, so pictures are only made again now and then. */
const step = (n: number, of: number) => Math.round(n * of) / of

Object.assign(DRAWN, {
  boat: '................ ................ ................ ................ ................ ................ ................ ................ ................ .r............r. .rOOOOOOOOOOOOr. ..rOrOOrOOrOOr.. ..rRRRRRRRRRRr.. ...rrrrrrrrrr... ................ ................',
  sail: '........r....... .......Wr....... ......WWr....... ......WWrI...... .....WWWrII..... .....WWWrII..... ....WWWWrIII.... ....WWWWrIII.... ...WWWWWrIIII... ........r....... ................ ................ ................ ................ ................ ................',
  rack: '................ ................ ................ .rr..........rr. ..rrrrrrrrrrrr.. ..r..B..B..B.r.. ..r.BB.BB.BB.r.. ..r.BB.BB.BB.r.. ..r..B..B..B.r.. ..r.........r... ..r..........r.. .rr..........rr. ................ ................ ................ ................',
  net: '................ ................ .O.B.O.B.O.B.O.. ................ ..B...B...B..... ................ .O.............. ................ .............O.. ................ ................ ................ ................ ................ ................ ................',
})

const flower = (g: CanvasRenderingContext2D, x: number, y: number, c: string) => {
  g.fillStyle = 'rgb(50,78,40)'
  g.fillRect(x, y + 2, 2, 4)
  g.fillStyle = css(c)
  g.fillRect(x - 2, y, 6, 2)
  g.fillRect(x, y - 2, 2, 6)
  g.fillStyle = css(c === 'S' || c === 'Y' ? 'O' : 'S')
  g.fillRect(x, y, 2, 2)
}

/** Draws the age of water: the sea, the town on planks, the white ring, and the floating gardens. */
export class SeaView {
  crew = new Sailors()
  private plan!: SeaPlan
  private city!: Golden
  /** The drowned city's houses, under water and dry. */
  private ghosts: [Pic, Pic] | null = null
  private land: Pic
  private lg: CanvasRenderingContext2D
  private keys: string[] = []
  private band = ''
  private pyramid: Standing | null = null
  private ringed!: Standing
  /** How much of the old pyramid is seen to have come down, and seconds since it fell. */
  private down = 0
  private fall = -1
  private isles: { key: string; pic: Pic }[] = []
  /** Bridges and lilies, made again only when there are more of them. */
  private over: Pic
  private og: CanvasRenderingContext2D
  private laid = ''
  private basin: { key: string; pic: Pic } | null = null
  private ivy: { key: string; pic: Pic } | null = null
  private pads: Cell[] = []
  private smoke = 0
  private wind = 0
  private waves: Pic[] = []
  readonly show: Spectacle
  constructor(private view: View) {
    [this.land, this.lg] = canvas(PW, PH);
    [this.over, this.og] = canvas(PW, PH)
    this.show = new Spectacle(view, this)
  }

  begin(v: Valley) {
    this.shoals = []
    this.show.begin()
    this.plan = planOf(v)
    this.city = golden(v.seed, v.old!, [])
    const { drowned } = v.sea!
    if (drowned) this.city = { ...this.city, tiles: [], things: drowned.map(([x, y], n) => ({ x, y, what: 'house', look: n % 3 })) as Golden['things'] }
    this.ghosts = null
    this.keys = []
    this.band = this.laid = ''
    this.basin = this.ivy = null
    this.isles = []
    this.pyramid = v.fell === null ? new Standing(v.old!) : null
    this.ringed = new Standing(v.site)
    this.down = v.fallen
    this.fall = -1
    this.wind = blow(v)
    this.smoke = v.sea!.dry > 0.8 ? 1 : 0
    this.crew = new Sailors()
    this.crew.dark = this.view.dark
    this.crew.onLoss = (w, how) => this.view.losses.push({ x: w.x * 16, y: w.y * 16 - 3, t: 0, look: `C5,${w.look}`, big: 1, how: how === 'swept' || w.swims || w.boat ? 'swept' : 'dies' })
    this.crew.onTear = (x, y) => this.show.tear(v, x, y)
    this.crew.onSwept = (id, x, y) => this.view.losses.push({ x: x * 16, y: y * 16, t: 0, look: `C3,${lookOf(id)}`, big: 1, how: 'swept' })
    this.crew.onSplash = (x, y, big) => { for (let k = 0; k < (big ? 3 : 1); k++) this.view.splashes.push({ x: Math.round(x * 16 + 8 + (k - 1) * 5 * +big), y: Math.round(y * 16 + 13), t: -k * 0.06 }) }
    this.crew.catchUp(v)
    this.pads = this.lilies(v)
  }

  /** Is it on the screen yet? */
  ready(v: Valley, waits: string): boolean {
    const [what, n] = waits.split(':')
    const { crew, plan } = this
    if (what === 'house') { const h = v.houses.find((o) => o.plot === Number(n)); return !!h && crew.house(houseKey(h.plot, h.since)) >= 0 }
    if (what === 'field') return crew.has(fieldKey(Number(n), 0))
    if (what === 'path') return v.paths[Number(n)].every((c) => crew.planks.has(at(...c)))
    if (what === 'sail') return crew.sailed
    if (what === 'alight') return crew.brigade.caught
    if (what === 'leave') return crew.workers.some((w) => w.going)
    if (what === 'quarry') return crew.workers.some((w) => (w.job?.what === 'cut' && w.working) || w.load === 'stone')
    if (what === 'store') return crew.stock === 0
    if (what === 'picked') return crew.picked.size > 3
    if (what === 'berries') return crew.regrown || !crew.picked.size
    if (what === 'dying' || what === 'green') return v.farms.some((f) => f.cells.some((_, k) => { const c = crop(v, f, k); return what === 'dying' ? c === 'dead' : typeof c === 'number' && c > 0.1 }))
    if (what === 'torn') return blow(v) > 0.3
    if (what === 'mended') return v.sea!.planks.some(([i, hour]) => v.sea!.torn.includes(i) && crew.has(plankKey(i, hour)) && crew.planks.has(i))
    if (what === 'rubble') return this.fall < 0 || this.fall > 3
    if (what === 'woven') return crew.isle(Number(n))[0] > 0.1
    if (what === 'bloom') return this.grown(v, Number(n)) > 2
    if (what === 'lifted') return v.sea!.strip.some((s) => crew.stripped(s.plot))
    if (what === 'isles') return plan.isles.filter((_, k) => crew.isle(k)[2] === 1).length >= (n === 'all' ? plan.isles.length : Number(n))
    if (what === 'spans') return plan.spans.filter((_, k) => crew.span(k) === 1).length >= Number(n)
    if (what === 'bare') return v.sea!.dry > 0.2
    if (what === 'aground') return crew.boats.filter((b) => b.aground).length > 1
    return this.show.ready(v, what)
  }

  // ---- The sea, one tile at a time -----------------------------------------
  private smooth(x: number, y: number) {
    const [a, b] = [Math.floor(x / 5), Math.floor(y / 5)]
    const [u, w] = [x / 5 - a, y / 5 - b]
    return (noise('sea', a, b) * (1 - u) + noise('sea', a + 1, b) * u) * (1 - w) + (noise('sea', a, b + 1) * (1 - u) + noise('sea', a + 1, b + 1) * u) * w
  }
  private haunt(): [Pic, Pic] {
    return [0, 1].map((dry) => {
      const [c, g] = canvas(PW, PH)
      const [cx, cy] = [this.plan.standing[0].x + 3.5, this.plan.standing[0].y + 4]
      for (const t of this.city.things) {
        if (Math.hypot(t.x - cx, t.y - cy) > 12.5) continue
        g.globalAlpha = dry ? 0.95 : 0.3
        if (t.what === 'house') g.drawImage(pic(dry ? 'T5,5@OrYnRrbb' : 'T5,4@OBYBRbrb'), t.x * 16, t.y * 16, 32, 32)
        else if (t.what === 'tree' || t.what === 'palm') g.drawImage(pic(dry ? 'T1,20' : 'T3,20'), t.x * 16, t.y * 16)
      }
      return c
    }) as [Pic, Pic]
  }
  private paint(v: Valley, now: number) {
    const g = this.lg
    const cold = snow(v)
    const { dry } = v.sea!
    const wave = Math.floor(now / 900) % 2
    const { planks } = this.crew
    const band = `${step(cold, 4)}${dry > 0.5}`
    if (band !== this.band) { this.band = band; this.mountains(cold, dry > 0.5) }
    this.ghosts ??= this.haunt()
    const [cx, cy] = [v.old!.x + 3.5, v.old!.y + 4]
    const tint = v.phase === 'gold' ? step(Math.min(1, v.rings / 5), 5) : v.phase === 'flood' || v.phase === 'after' ? step(Math.max(0, 1 - dry * 2), 5) : 0
    for (let i = TOP * W; i < W * H; i++) {
      const x = i % W
      const y = Math.floor(i / W)
      const has = (a: number, b: number) => planks.has(at(x + a, y + b)) && x + a >= 0 && x + a < W && y + b < H
      const bare = bared(v, i)
      const red = v.sea!.tide ? step(stain(v, i), 5) : 0
      let key: string
      if (planks.has(i)) key = `p${has(1, 0) ? 1 : 0}${has(-1, 0) ? 1 : 0}${has(0, 1) ? 1 : 0}${has(0, -1) ? 1 : 0}`
      else key = `${bare ? 'm' : `s${noise('rip', x, y) < 0.62 ? (wave + x + y) % 2 : ''}${tint}${red ? `r${red}` : ''}`}${has(0, -1) ? 'u' : ''}`
      if (key === this.keys[i]) continue
      this.keys[i] = key
      const [X, Y] = [x * 16, y * 16]
      if (key[0] === 'p') { this.plank(g, x, y, has); continue }
      const d = Math.hypot(x - cx, (y - cy) * 1.2)
      const shallow = Math.max(0, Math.min(1, 1.02 - d / 13)) * 0.72 + (y < 5 ? 0.16 : 0) + this.smooth(x, y) * 0.34 + noise('sea2', x, y) * 0.06 - 0.1
      const s = Math.max(0, Math.min(4, shallow * 5 - 0.4))
      const c = bare ? blend(MUD, s) : red ? mix(blend(WATER, s), [148, 34, 48], 0.58 * red) : mix(blend(WATER, s), [54, 112, 156], 0.34 * tint)
      g.fillStyle = rgb(c)
      g.fillRect(X, Y, 16, 16)
      for (let k = 0; k < 6; k++) { const q = hash('sp', x, y, k); g.fillStyle = rgb(c, k < 4 ? 1.14 : 0.86); g.fillRect(X + (q % 8) * 2, Y + ((q >>> 4) % 8) * 2, 2, 2) }
      // The last age's city, down there.
      const t = this.city.tiles[i]
      if (t) {
        const fade = Math.max(0, Math.min(1, 1.35 - d / 11.5))
        g.fillStyle = rgb((bare ? BARE : SUNK)[t], 1, fade * (bare ? 0.75 : 0.36 - 0.12 * tint))
        g.fillRect(X, Y, 16, 16)
        if (t === 'avenue' || t === 'plaza') { g.fillStyle = `rgba(16,26,66,${0.22 * fade})`; g.fillRect(X, Y + 7, 16, 1); g.fillRect(X + 7, Y, 1, 8); g.fillRect(X + 15, Y + 8, 1, 8) }
      }
      g.drawImage(this.ghosts[bare ? 1 : 0], X, Y, 16, 16, X, Y, 16, 16)
      if (!bare && noise('rip', x, y) < 0.62) { g.globalAlpha = 0.55; g.drawImage(pic(`A${(wave + x + y) % 2},4`), X, Y); g.globalAlpha = 1 }
      else if (bare && noise('rip', x, y) < 0.4) g.drawImage(pic(['T1,30@kr', 'T0,29@kr', 'T2,29@kr'][hash('m', x, y) % 3]), X, Y)
      if (has(0, -1)) {
        // The shadow and the posts of the planks above.
        g.fillStyle = bare ? 'rgba(20,14,18,.4)' : 'rgba(8,12,40,.55)'
        g.fillRect(X, Y, 16, bare ? 7 : 5)
        g.fillStyle = css('r')
        g.fillRect(X + 2, Y, 2, bare ? 7 : 3)
        g.fillRect(X + 11, Y, 2, bare ? 7 : 3)
      }
    }
  }
  private plank(g: CanvasRenderingContext2D, x: number, y: number, has: (a: number, b: number) => boolean) {
    const [X, Y] = [x * 16, y * 16]
    for (let k = 0; k < 4; k++) {
      const s = hash('plank', x, y, k)
      g.fillStyle = rgb(mix([146, 92, 56], [170, 114, 66], (s % 100) / 100))
      g.fillRect(X, Y + k * 4, 16, 4)
      g.fillStyle = 'rgb(98,56,48)'
      g.fillRect(X, Y + k * 4 + 3, 16, 1)
      if (s % 3 === 0) g.fillRect(X + (s % 13) + 1, Y + k * 4, 1, 3)
    }
    g.fillStyle = 'rgb(84,46,46)'
    if (!has(-1, 0)) g.fillRect(X, Y, 1, 16)
    if (!has(1, 0)) g.fillRect(X + 15, Y, 1, 16)
    if (!has(0, 1)) g.fillRect(X, Y + 14, 16, 2)
    if (!has(0, -1)) { g.fillStyle = 'rgb(196,140,84)'; g.fillRect(X, Y, 16, 1) }
  }
  private mountains(cold: number, dry: boolean) {
    const g = this.lg
    const white = cold > 0.45
    for (let y = 0; y < TOP; y++) for (let x = 0; x < W; x++) { g.fillStyle = y < 2 ? 'rgb(10,9,16)' : dry ? 'rgb(88,72,64)' : cold > 0.7 ? 'rgb(150,164,214)' : 'rgb(28,48,104)'; g.fillRect(x * 16, y * 16, 16, 16); if (y < 2) g.drawImage(pic(`T${(white ? 5 : 7) + (x % 2)},${(white ? 24 : 26) + y}`), x * 16, y * 16) }
    for (let x = 0; x < W; x += 2) {
      // Only the peaks of the nearer row stand out of the water, and not all of them.
      if (!dry && noise('peak', x) < 0.28) continue
      for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) g.drawImage(pic(`T${(white ? 5 : 7) + a},${(white ? 18 : 20) + b}`), (x + a) * 16, 32 + b * 16)
      if (!dry) { g.fillStyle = 'rgba(249,245,239,.5)'; g.fillRect(x * 16 + 1, 63, 30, 1) }
    }
    for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) g.drawImage(pic(`T${7 + a},${22 + b}`), 26 * 16 + a * 32, b * 32 + 8, 32, 32)
  }

  // ---- The gardens ---------------------------------------------------------
  /** Days an island has been growing, or -1 if it isn't planted yet. */
  private grown(v: Valley, n: number): number {
    if (this.crew.isle(n)[2] < 1) return -1
    const from = v.sea!.begun[n] ?? (v.phase === 'gold' ? v.since : v.since - LASTS.gold! * DAY) + (v.sea!.turns[n] / BRISK + 0.1) * LONG * DAY
    return Math.max(0, (v.hour - from) / DAY - 1)
  }
  private isle(v: Valley, n: number): Pic | null {
    const o = this.plan.isles[n]
    const { crew } = this
    const marks = o.cells.map((_, k) => (crew.has(isleKey(n, 'g', k)) ? 3 : crew.has(isleKey(n, 'e', k)) ? 2 : crew.has(isleKey(n, 'w', k)) ? 1 : 0))
    if (!marks.some(Boolean)) return null
    const dry = step(Math.max(0, (v.sea!.dry - 0.35) / 0.5), 4)
    const cold = snow(v) > 0.55
    const days = this.grown(v, n)
    const bloom = days > 1.6 && dry < 0.5
    const key = `${marks.join('')}${dry}${cold}${bloom}`
    const had = this.isles[n]
    if (had?.key === key) return had.pic
    const [rx, ry] = [o.rx * 16, o.ry * 16]
    const [p, g] = canvas(Math.ceil(rx * 2) + 12, Math.ceil(ry * 2) + 24)
    const [X, Y] = [p.width / 2, ry + 6]
    /** What has been done where this pixel is. */
    const mark = (x: number, y: number) => {
      const [a, b] = [Math.floor(o.x + (x / 16) * 0.8), Math.floor(o.y + (y / 16) * 0.8)]
      const k = o.cells.findIndex((c) => c[0] === a && c[1] === b)
      return k < 0 ? Math.max(...marks) : marks[k]
    }
    const oval = (grow: number, dy: number, least: number, f: (x: number, y: number, e: number) => string) => {
      for (let y = -Math.floor((ry + grow) / 2) * 2; y <= ry + grow; y += 2) for (let x = -Math.floor((rx + grow) / 2) * 2; x <= rx + grow; x += 2) {
        const e = (x / (rx + grow)) ** 2 + (y / (ry + grow)) ** 2
        if (e < 1 && mark(x, y) >= least) { g.fillStyle = f(x, y, e); g.fillRect(Math.round((X + x) / 2) * 2, Math.round((Y + y + dy) / 2) * 2, 2, 2) }
      }
    }
    const mud = v.sea!.dry > 0.5
    oval(3, mud ? 9 : 7, 1, () => (mud ? 'rgb(48,38,46)' : 'rgb(14,24,64)'))
    oval(2, 4, 1, (x) => ((x + 400) % 8 < 2 ? 'rgb(98,56,48)' : 'rgb(146,92,56)'))
    oval(2, 0, 1, (x, y) => ((Math.round(x / 2) + Math.round(y / 2) + 400) % 4 === 0 ? 'rgb(224,184,116)' : 'rgb(164,126,70)'))
    oval(-1, 0, 2, (x, y, e) => {
      const s = noise('grass', n, x + 99, y + 99)
      const green = e > 0.86 ? [66, 98, 48] : [84, 122, 56]
      const c = mark(x, y) < 3 ? [92, 60, 42] : cold && noise('white', x + 99, (y + 99) >> 2) < 0.7 ? [206, 212, 236] : mix(green, [112, 106, 54], dry)
      return rgb(c, s < 0.12 ? 0.86 : s > 0.9 ? 1.16 : 1)
    })
    if (bloom && !cold && o.kind !== 'kitchen') {
      // Flowers follow the shore, all of one color.
      const many = Math.round((rx + ry) * 0.62)
      for (let k = 0; k < many; k++) { const t = (k / many) * Math.PI * 2; flower(g, Math.round((X + Math.cos(t) * (rx - 6)) / 2) * 2, Math.round((Y + Math.sin(t) * (ry - 6)) / 2) * 2, BLOOM[o.tree]) }
    }
    this.isles[n] = { key, pic: p }
    return p
  }
  /** Trees and vegetables: seedlings at first, then small, then full grown. */
  private garden(v: Valley, o: Isle, n: number, put: (name: string, x: number, y: number, z: number, to?: number) => void) {
    const days = this.grown(v, n)
    if (days < 0) return
    const dead = v.sea!.dry > 0.7
    const cold = snow(v) > 0.55
    const tree = TREES[o.tree]
    const spots: [number, number, string, boolean][] = o.kind === 'home' ? [[-1.6, 0.3, tree, true], [1.6, 0.3, tree, true], [0.75, 1.3, tree, false], [-1.15, -0.35, 'T4,20', false], [1.15, -0.4, 'T4,20', false]]
      : o.kind === 'two' ? [[-1.95, 0.6, tree, false], [2, 0.6, tree, false], [0, -0.5, 'T4,20', false], [-0.1, 1.3, tree, false]]
        : o.kind === 'field' ? [[-1.85, 0.5, tree, false], [1.8, 0.6, tree, true], [0.9, 1.35, 'T0,21', false]]
          : o.kind === 'grave' ? [[-1.7, 0.1, tree, true], [1.7, 0.1, tree, true], [0, -0.5, tree, true]] : []
    for (const [a, b, name, big] of spots) {
      const z = days < 1.2 ? 12 : (big ? 28 : 16) * (days < 3 ? 0.62 : 1)
      const look = days < 1.2 ? '=seedling' : dead ? 'T1,20' : cold ? 'T2,20' : name
      put(look, (o.x + a) * 16 - z / 2, (o.y + b) * 16 - z, z)
    }
    if (o.bed) {
      const [a, b, across] = o.bed
      for (let k = 0; k < across; k++) {
        const [x, y] = [Math.round((o.x + a + k) * 16), Math.round((o.y + b) * 16)]
        put('soil', x, y, 16, y - 8)
        // Each bed is at its own point between sowing and harvest.
        const ripe = dead ? 0.2 : (v.hour / (5.5 * DAY) + noise('bed', n) + noise('row', n, k) * 0.12) % 1
        if (ripe > 0.12) put(cold ? 'A0,1@GiZIzi' : ripe < 0.4 ? '=seedling' : ripe < 0.8 ? 'A0,1' : 'A0,2@OY', x, y, 16, y - 7)
      }
    }
  }
  /** Where water lilies spread, once there are gardens for them to spread from. */
  private lilies(v: Valley): Cell[] {
    const { isles, spans } = this.plan
    const { site } = v
    const [cx, cy] = [site.x + 4.5, 12.8]
    const [bx, by] = [v.old!.x + 4.3, v.old!.y + 3.8]
    const out: Cell[] = []
    const open = (x: number, y: number) => y > 4.3 && y < 21.5 && x > 0.4 && x < 34.4 && isles.every((i) => ((x + 0.3 - i.x) / (i.rx + 0.75)) ** 2 + ((y - i.y) / (i.ry + 0.65)) ** 2 > 1) && !(x > site.x - 0.8 && x < site.x + 9.4 && y > site.y - 0.5 && y < site.y + 6.4)
      && spans.every(({ a, b }) => { for (let t = 0; t <= 1; t += 0.1) if (Math.hypot(a[0] + (b[0] - a[0]) * t - x - 0.3, a[1] + (b[1] - a[1]) * t - y) < 1) return false; return true })
    for (let k = 0; k < 28; k++) { const t = (k / 28) * Math.PI * 2; for (const p of [[cx + Math.cos(t) * 5.9, cy - 0.8 + Math.sin(t) * 4.2], [bx + Math.cos(t) * 4.2, by + Math.sin(t) * 3.6]] as Cell[]) if (open(...p) && out.every(([a, b]) => Math.hypot(a - p[0], b - p[1]) > 1.25)) out.push(p) }
    for (let n = 0; n < 40 && out.length < 34; n++) { const p: Cell = [noise('lx', n) * 34, 4.6 + noise('ly', n) * 16.6]; if (open(...p) && out.every(([a, b]) => Math.hypot(a - p[0], b - p[1]) > 2.6)) out.push(p) }
    return out
  }
  /** Lilies, and the bridges over them. */
  private overlay(v: Valley) {
    const { crew, plan } = this
    const spread = v.phase === 'grow' || v.phase === 'build' ? 0 : v.phase === 'gold' ? Math.max(0, Math.min(1, (v.rings - 3.5) / 6)) : 1
    const mud = v.sea!.dry > 0.5
    const built = plan.spans.map((_, n) => step(crew.span(n), 8))
    const key = `${Math.floor(spread * this.pads.length)}|${mud}|${spread && spread < 1 ? crew.planks.size : ''}|${built.join()}`
    if (key === this.laid) return
    this.laid = key
    const g = this.og
    g.clearRect(0, 0, PW, PH)
    for (const [x, y] of this.pads.slice(0, Math.floor(spread * this.pads.length))) {
      if (crew.planks.has(at(Math.floor(x), Math.floor(y))) || crew.planks.has(at(Math.floor(x + 0.6), Math.floor(y)))) continue
      const [X, Y] = [Math.round(x * 8) * 2, Math.round(y * 8) * 2]
      const n = hash('pad', X, Y)
      for (const [a, b, w] of [[0, 0, 0], [9, 4, 1], [-8, 5, 2]].slice(0, 2 + (n % 2))) {
        g.fillStyle = mud ? 'rgb(96,82,48)' : 'rgb(40,82,62)'
        g.fillRect(X + a, Y + b + 1, 8, 4)
        g.fillStyle = mud ? 'rgb(112,96,54)' : w % 2 ? 'rgb(84,122,56)' : 'rgb(108,140,80)'
        g.fillRect(X + a, Y + b, 8, 3)
        g.fillRect(X + a + 2, Y + b - 1, 4, 5)
      }
      if (n % 3 === 0 && !mud) { g.fillStyle = css('W'); g.fillRect(X + 1, Y - 3, 6, 3); g.fillRect(X + 3, Y - 5, 2, 2); g.fillStyle = css('S'); g.fillRect(X + 3, Y - 2, 2, 1) }
    }
    plan.spans.forEach(({ a, b }, n) => {
      if (!built[n]) return
      const [x1, y1, x2, y2] = [a[0] * 16, a[1] * 16, b[0] * 16, b[1] * 16]
      const d = Math.hypot(x2 - x1, y2 - y1)
      const flat = Math.abs(x2 - x1) > Math.abs(y2 - y1)
      for (let k = 0; k <= d * built[n]; k += 2) {
        const t = k / d
        const [x, y] = [Math.round((x1 + (x2 - x1) * t) / 2) * 2, Math.round((y1 + (y2 - y1) * t) / 2) * 2]
        const h = Math.round(Math.sin(t * Math.PI) * 3) * 2
        g.fillStyle = mud ? 'rgba(30,22,30,.5)' : 'rgba(10,16,48,.5)'
        g.fillRect(x - 4, y + 5, 8, 4)
        g.fillStyle = k % 6 < 2 ? 'rgb(98,56,48)' : 'rgb(170,114,66)'
        if (flat) { g.fillRect(x, y - 5 - h, 2, 10); g.fillStyle = css('N'); g.fillRect(x, y - 6 - h, 2, 1); g.fillStyle = 'rgb(84,46,46)'; g.fillRect(x, y + 5 - h, 2, 2) }
        else { g.fillRect(x - 5, y - h, 11, 2); g.fillStyle = css('N'); g.fillRect(x - 6, y - h, 1, 2); g.fillRect(x + 6, y - h, 1, 2) }
      }
    })
  }
  /** People on a bridge follow its line, not the tiles. */
  private lift(x: number, y: number): number {
    const i = at(Math.round(x), Math.round(y))
    for (const [n, s] of this.plan.spans.entries()) {
      if (this.crew.span(n) < 1 || !s.cells.some((c) => at(...c) === i) || this.plan.isles.some((o) => o.cells.some((c) => at(...c) === i))) continue
      const [dx, dy] = [s.b[0] - s.a[0], s.b[1] - s.a[1]]
      if (Math.abs(dx) <= Math.abs(dy)) return 0
      const t = Math.max(0, Math.min(1, (x + 0.5 - s.a[0]) / dx))
      return s.a[1] + dy * t - 0.75 - (Math.sin(t * Math.PI) * 6) / 16 - y
    }
    return 0
  }

  // ---- Life in the water ----------------------------------------------------
  /** Four shoals wander about the open water. The hungrier the year, the fewer fish. */
  private shoals: { x: number; y: number; to: Cell; turn: number }[] = []
  private swam = 0
  private swim(v: Valley, t: number) {
    const dt = Math.min(0.2, Math.max(0, t - this.swam))
    this.swam = t
    const { float } = this.crew
    const wet = (x: number, y: number) => x > 0.5 && x < W - 1.5 && y > TOP + 0.5 && y < H - 0.5 && float[at(Math.floor(x), Math.floor(y))] === 1
    if (!this.shoals.length) this.shoals = [0, 1, 2, 3].map((k) => ({ x: 3 + noise('fx', k) * 29, y: 6 + noise('fy', k) * 14, to: [0, 0], turn: 0 }))
    for (const [k, s] of this.shoals.entries()) {
      if (t > s.turn || Math.hypot(s.to[0] - s.x, s.to[1] - s.y) < 0.5) {
        s.turn = t + 14 + noise('ft', k, Math.floor(t)) * 16
        for (let n = 0; n < 9; n++) { const to: Cell = [1 + noise('gx', k, n, Math.floor(t)) * (W - 3), TOP + 1 + noise('gy', k, n, Math.floor(t)) * (H - TOP - 2)]; if (wet(...to)) { s.to = to; break } }
      }
      const far = Math.hypot(s.to[0] - s.x, s.to[1] - s.y) || 1
      s.x += ((s.to[0] - s.x) / far) * dt * 0.7
      s.y += ((s.to[1] - s.y) / far) * dt * 0.7
    }
    this.crew.schools = this.shoals.map((s): Cell => [s.x, s.y])
  }
  private fish(v: Valley, t: number) {
    if (v.sea!.dry > 0.6 || snow(v) > 0.7) return
    const g = this.view.g
    if (wild(v)) return
    const many = Math.round(15 * (1 - hunger(v) * 0.85) * (1 - v.sea!.dry))
    for (const [k, s] of this.shoals.entries()) {
      const left = s.to[0] < s.x
      for (let n = 0; n < many; n++) {
        // Each keeps its place in the shoal, more or less.
        const a = noise('fa', k, n) * Math.PI * 2
        const r = Math.sqrt(noise('fr', k, n)) * 1.7
        const [x, y] = [s.x + Math.cos(a) * r * 1.25 + Math.sin(t * 0.7 + n) * 0.22, s.y + Math.sin(a) * r * 0.7 + Math.sin(t * 0.9 + n * 2) * 0.14]
        const i = at(Math.max(0, Math.min(W - 1, Math.floor(x))), Math.max(0, Math.min(H - 1, Math.floor(y))))
        if (!this.crew.float[i] || y < TOP + 0.3 || bared(v, i) || stain(v, i) > 0.35) continue
        const [X, Y] = [Math.round(x * 16), Math.round(y * 16)]
        const wag = Math.floor(t * 3 + n) % 2
        const d = left ? -1 : 1
        g.fillStyle = 'rgba(10,18,52,.45)'
        g.fillRect(X - 3, Y + 3, 7, 1)
        g.fillStyle = css(n % 5 === 0 ? 'O' : k % 2 ? 'B' : 'W')
        g.globalAlpha = 0.85
        g.fillRect(X - 2, Y, 5, 2)
        g.fillRect(X - 1, Y - 1, 3, 4 - wag)
        g.fillRect(X - 4 * d + (d < 0 ? 0 : 0), Y - 1 + wag, 2, 2)
        g.globalAlpha = 1
      }
      // Now and then one jumps, and leaves a ring.
      const beat = (t / 7 + noise('leap', k)) % 1
      if (many > 5 && !v.sea!.tide && beat < 0.13) {
        const q = beat / 0.13
        const [x, y] = [s.x + (q - 0.5) * 0.9 * (left ? -1 : 1), s.y]
        if (this.crew.float[at(Math.max(0, Math.min(W - 1, Math.floor(x))), Math.max(TOP, Math.min(H - 1, Math.floor(y))))]) {
          const [X, Y] = [Math.round(x * 16), Math.round(y * 16 - Math.sin(q * Math.PI) * 9)]
          g.fillStyle = css('W')
          g.fillRect(X - 3, Y, 7, 3)
          g.fillRect(X + (left ? 4 : -5), Y - 1, 2, 5)
          g.fillStyle = 'rgba(249,245,239,.6)'
          g.fillRect(Math.round(s.x * 16) - 6, Math.round(s.y * 16) + 5, 12, 1)
        }
      }
    }
  }

  // ---- One frame -----------------------------------------------------------
  draw(v: Valley, now: number, dt: number, haste: number, slow: number) {
    const { view, crew, plan } = this
    const g = view.g
    crew.haste = haste
    crew.slow = slow
    crew.dark = view.dark
    if (v.empty !== null) for (const h of v.houses) if (h.worn) view.ruins.set(h.plot, h.worn)
    const t = now / 1000
    this.swim(v, t)
    crew.update(v, dt)
    this.paint(v, now)
    g.drawImage(this.land, 0, 0)
    this.fish(v, t)
    const frame = Math.floor(now / 260) % 2
    const starving = hunger(v)
    const queue: { y: number; draw: () => void }[] = []
    const put = (name: string, x: number, y: number, z = 16, to = y + z - 1) => queue.push({ y: to, draw: () => { if (name === 'soil') { g.fillStyle = 'rgb(78,50,35)'; g.fillRect(x, y, 16, 16); g.drawImage(pic('T8,29'), x, y) } else g.drawImage(pic(name), Math.round(x), Math.round(y), z, z) } })
    if (progress(v) > 0.5 || v.fell !== null) this.reef(v)
    this.kelp(v, frame)
    this.floats(v, false)
    this.show.under(v, t)
    view.prints.draw(v, now / 1000)
    view.snows.ground(v, now, (i) => (bared(v, i) ? NONE : crew.planks.has(i) || crew.bears(v, i) ? LAND : ICE))
    this.floats(v, true)
    view.flames.ground(v, dt)
    this.overlay(v)
    // Lilies and bridges lie over the water, and islands over the ends of the bridges.
    plan.isles.forEach((o, n) => { const p = this.isle(v, n); if (p) g.drawImage(p, Math.round((o.x * 16 - p.width / 2) / 2) * 2, Math.round((o.y * 16 - o.ry * 16 - 6) / 2) * 2) })
    if (this.laid[0] !== '0' || plan.spans.some((_, n) => crew.span(n) > 0)) g.drawImage(this.over, 0, 0)
    plan.isles.forEach((o, n) => this.garden(v, o, n, put))
    this.ruin(v, queue, now, dt)
    this.wall(v, queue, frame)
    for (const h of v.houses) if (!crew.stripped(h.plot)) view.house(v, h, queue, frame, t, starving)
    this.homes(v, queue)
    view.flames.feed(v, queue, t)
    view.snows.feed(v, queue, t)
    view.woods.feed(v, queue, t, dt)
    // A trunk going by, low in the water.
    for (const o of crew.drifts) queue.push({ y: o.y * 16 + 10, draw: () => {
      const [x, y] = [Math.round(o.x * 16), Math.round(o.y * 16 + Math.sin(t * 1.1 + o.id) * 1.2)]
      g.fillStyle = 'rgba(8,12,40,.45)'; g.fillRect(x - 1, y + 11, 18, 3)
      g.drawImage(pic('T8,28'), 0, 0, 16, 12, x, y, 16, 12)
      g.fillStyle = 'rgba(249,245,239,.6)'; g.fillRect(x - 1 + (Math.floor(t * 1.5) % 2), y + 12, 17, 1)
    } })
    // What lies about on the planks.
    for (const h of v.houses) if (!crew.stripped(h.plot)) v.plots[h.plot].yard.forEach((o, k) => { if (crew.planks.has(at(o.x, o.y)) && v.hour - h.since > (k + 1) * 14 && crew.house(houseKey(h.plot, h.since)) === 1) put(o.what, o.x * 16, o.y * 16) })
    this.hearth(v, queue, put, frame, starving)
    view.larder(v, queue)
    this.show.beacons(v, queue, frame)
    v.yard.forEach((dug, n) => {
      if (!crew.has(graveKey(n))) return
      const [x, y] = v.graves[n]
      if (!crew.has(isleKey(plan.grave, 'w', plan.isles[plan.grave].cells.findIndex((c) => c[0] === x && c[1] === y)))) queue.push({ y: y * 16 - 4, draw: () => { g.fillStyle = 'rgba(8,12,40,.5)'; g.fillRect(x * 16 + 1, y * 16 + 6, 14, 11); g.fillStyle = 'rgb(146,92,56)'; g.fillRect(x * 16, y * 16 + 5, 16, 10); g.fillStyle = 'rgb(98,56,48)'; g.fillRect(x * 16, y * 16 + 9, 16, 1); g.fillRect(x * 16, y * 16 + 14, 16, 1) } })
      put((v.hour - dug) / DAY < 9 ? 'T3,2' : (v.hour - dug) / DAY < 20 ? 'T4,2' : 'T3,3', x * 16, y * 16 - 2)
    })
    for (const b of crew.boats) this.boat(v, b, queue, t)
    crew.workers.forEach((w, n) => this.person(v, w, n, queue, frame, t))
    for (const q of queue.sort((a, b) => a.y - b.y)) q.draw()
    this.plunge(v, dt)
    view.lost(v, dt, t)
    view.dusting(dt)
    view.rubble(v, dt)
    view.flames.air(v, t, dt)
    view.murder(v, t, dt, starving)
    view.sickness(v, now)
    this.storm(v, t, dt)
    this.show.over(v, t, dt)
    view.snowfall(v, t)
    this.volcano(v, t, dt)
    if (view.dark > 0.02) this.glints()
    view.nightfall(v, now)
  }

  private kelp(v: Valley, frame: number) {
    const { g } = this.view
    const { crew, plan } = this
    for (const [x, y] of plan.kelp) {
      const i = at(x, y)
      if (crew.foot[i] && !bared(v, i)) continue
      const eaten = crew.picked.has(i) || stain(v, i) > 0.6
      if (bared(v, i)) { g.drawImage(pic('A0,1@Gz'), x * 16, y * 16); continue }
      if (snow(v) > 0.72) continue
      g.fillStyle = 'rgba(22,74,72,.62)'
      g.fillRect(x * 16, y * 16, 16, 16)
      if (eaten) { g.drawImage(pic('T1,30@kz'), x * 16, y * 16); continue }
      g.drawImage(pic(`A${(x + y + (frame & 0)) % 2},5`), x * 16, y * 16)
      g.drawImage(pic('A0,1'), x * 16, y * 16)
    }
  }
  /** Gardens on rafts, each a little apart from the planks. Their wooden edges stand out of the snow. */
  private floats(v: Valley, rims: boolean) {
    const { g } = this.view
    const { crew } = this
    v.farms.forEach((f, n) => {
      if (f.opened === null) return
      const down = (k: number) => crew.has(fieldKey(n, k)) && !crew.pulled(at(...f.cells[k]))
      const has = (x: number, y: number) => f.cells.some((c, k) => c[0] === x && c[1] === y && down(k))
      f.cells.forEach(([x, y], k) => {
        if (!down(k)) return
        const [X, Y] = [x * 16, y * 16]
        if (rims) {
          g.fillStyle = css('n')
          const [l, r, u, d] = [has(x - 1, y) ? 0 : 2, has(x + 1, y) ? 0 : 2, has(x, y - 1) ? 0 : 2, has(x, y + 1) ? 0 : 2]
          if (l) g.fillRect(X - l, Y - u, l, 16 + u + d); if (r) g.fillRect(X + 16, Y - u, r, 16 + u + d); if (u) g.fillRect(X, Y - u, 16, u); if (d) g.fillRect(X, Y + 16, 16, d)
          g.fillStyle = css('O')
          if (u) for (const o of [0, 6, 12]) g.fillRect(X + o, Y - 2, 2, 2)
          if (d) { for (const o of [0, 6, 12]) g.fillRect(X + o, Y + 16, 2, 2); g.fillStyle = 'rgba(8,12,40,.5)'; g.fillRect(X - l, Y + 18, 16 + l + r, 3) }
          return
        }
        g.fillStyle = 'rgb(78,50,35)'
        g.fillRect(X, Y, 16, 16)
        g.drawImage(pic('T8,29'), X, Y)
        const c = crop(v, f, k)
        const look = c === 'dead' ? 'A0,2@OrYnRr' : c === 'weeds' ? 'A0,1@Gn' : typeof c === 'number' ? (c < 0.07 ? '' : c < 0.35 ? '=seedling' : c < 0.85 ? 'A0,1' : 'A0,2@OY') : ''
        if (look) g.drawImage(pic(v.sea!.dry > 0.5 ? 'A0,1@Gn' : look), X, Y)
      })
    })
  }
  /** What's left of the pyramid, on the sea bed. */
  private reef(v: Valley) {
    if (v.fell === null || (this.fall >= 0 && this.fall < 4)) return
    const g = this.view.g
    const dry = v.sea!.dry > 0.6
    g.globalAlpha = dry ? 1 : 0.5
    for (let k = 0; k < 80; k++) {
      const [x, y] = [v.old!.x * 16 + 16 + noise('rx', k) * 100, v.old!.y * 16 + 22 + noise('ry', k) * 60]
      if (this.crew.foot[at(Math.floor(x / 16), Math.floor(y / 16))] && !dry) continue
      g.fillStyle = rgb(dry ? [150, 84, 60] : [95, 77, 92], 0.75 + noise('rc', k) * 0.4)
      g.fillRect(Math.round(x / 2) * 2, Math.round(y / 2) * 2, 6 + (k % 3) * 2, 4 + (k % 2) * 2)
    }
    g.globalAlpha = 1
  }

  /** The old pyramid, as much of it as stands out of the water, losing pieces until the day it goes down. */
  private ruin(v: Valley, queue: { y: number; draw: () => void }[], now: number, dt: number) {
    if (!this.pyramid) return
    const { view } = this
    const g = view.g
    const old = v.old!
    if (v.fell !== null && this.fall < 0) this.fall = 0
    if (this.fall >= 0) this.fall += dt
    this.down += Math.min(v.fallen - this.down, dt * (v.fell !== null ? 0.13 : 0.02))
    // It breaks up from the top while the rest slides under.
    const lost = this.pyramid.update(1, Math.min(0.9, this.down), 1 + step(Math.min(1, this.down * 3), 5))
    const sunk = this.fall < 0 ? 0 : Math.max(0, this.fall - 0.4) ** 1.7 * 9
    const z = ART[old.kind].scale * 2
    const [X, Y] = [old.x * 16, old.y * 16]
    for (const o of lost.slice(0, 40)) {
      const y = Y + o.y * z + sunk
      if (y > Y + LINE) continue
      view.falling.push({ kind: old.kind, s: o, x: X + o.x * z, y, vx: (noise(o.x, o.y, now) - 0.5) * (this.fall < 0 ? 40 : 150), vy: -20 - noise(o.y, now) * (this.fall < 0 ? 20 : 90), floor: Y + LINE - 4 + noise(now, o.x) * 14 })
    }
    if (sunk > LINE + 10) { this.pyramid = null; return }
    queue.push({ y: Y + LINE, draw: () => {
      g.save()
      g.beginPath()
      g.rect(X - 20, Y - 20, 168, LINE + 20)
      g.clip()
      g.translate(X + 64, Y + LINE)
      if (sunk) g.rotate(v.way * Math.min(0.32, sunk * 0.006))
      g.translate(-X - 64, -Y - LINE + Math.round(sunk))
      this.pyramid!.draw(g)
      g.restore()
      g.fillStyle = css('W')
      const wide = Math.max(0, 74 - sunk * 0.2)
      for (let k = 0; k < wide; k += 7) g.fillRect(X + 64 - wide / 2 + k + (k % 3), Y + LINE - 1 + (k % 2), 5, 1)
    } })
  }
  /** Spray and rings of waves where it went down. */
  private plunge(v: Valley, dt: number) {
    if (this.fall < 0 || this.fall > 9) return
    if (!this.pyramid) this.fall += dt
    const g = this.view.g
    const [cx, cy] = [v.old!.x * 16 + 64, v.old!.y * 16 + LINE - 8]
    for (const [late, far] of [[0.8, 210], [1.9, 190], [3, 170]]) {
      const q = (this.fall - late) / 4.5
      if (q <= 0 || q >= 1) continue
      const r = 50 + q * far
      for (let k = 0; k < 360; k += 3) {
        if (noise('gap', k >> 3, late) < 0.18) continue
        const a = (k / 180) * Math.PI
        const [x, y] = [cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.62]
        if (y < 66 || x < 0 || x >= PW || y >= PH || !this.crew.float[at(Math.floor(x / 16), Math.floor(y / 16))]) continue
        g.fillStyle = `rgba(249,245,239,${0.85 * (1 - q)})`
        g.fillRect(Math.round(x), Math.round(y), 5, 2)
      }
    }
    for (let k = 0; k < 150; k++) {
      const q = this.fall - 0.5 - noise('when', k) * 3.4
      if (q < 0 || q > 1.1) continue
      const a = (noise('sa', k) - 0.5) * 2
      const [x, y] = [cx + a * (54 + q * 50), cy + 8 - (1 - Math.abs(a) * 0.6) * (150 * q - 150 * q * q) * (0.5 + noise('su', k) * 0.7)]
      g.fillStyle = k % 3 ? 'rgba(249,245,239,.88)' : 'rgba(138,143,196,.8)'
      g.fillRect(Math.round(x), Math.round(y), 2 + (k % 4), 2 + (k % 4))
    }
  }

  /** The ring, and the ground it holds dry. */
  private wall(v: Valley, queue: { y: number; draw: () => void }[], frame: number) {
    const built = progress(v)
    if (!built) return
    const { view } = this
    const g = view.g
    const s = this.ringed
    s.update(built, 0, 0)
    const green = v.phase === 'gold' && v.rings > 0.6
    const dead = v.sea!.dry > 0.6
    const [cx, cy] = [(v.site.x + 4.5) * 16, (v.site.y + 2.4) * 16]
    const key = `${green}${dead}${v.phase}`
    if (this.basin?.key !== key) {
      const [p, b] = canvas(140, 60)
      const c = dead ? [98, 88, 58] : green || v.phase === 'flood' || v.phase === 'after' ? [62, 100, 50] : [92, 72, 56]
      for (let y = 0; y < 60; y += 2) for (let x = 0; x < 140; x += 2) if (((x - 69) / 66) ** 2 + ((y - 29) / 28) ** 2 < 1) { b.fillStyle = rgb(c, 0.9 + noise('in', x, y) * 0.22); b.fillRect(x, y, 2, 2) }
      this.basin = { key, pic: p }
    }
    const vines = v.phase === 'gold' ? step(Math.max(0, Math.min(1, (v.rings - 2) / 5)), 6) : v.phase === 'flood' || v.phase === 'after' ? 1 : 0
    if (vines && this.ivy?.key !== `${vines}${dead}`) {
      const [p, b] = canvas(150, 80)
      for (let k = 0; k < 15; k++) {
        const x = 8 + k * 8.8
        const e = (x - 72) / 72
        const y = 6 + Math.sqrt(Math.max(0, 1 - e * e)) * 30
        const long = (6 + (hash('vine', k) % 5) * 4) * vines
        b.fillStyle = dead ? css('n') : css('G')
        for (let j = 0; j < long; j += 2) b.fillRect(Math.round(x / 2) * 2 + (j % 8 < 4 ? 0 : 2), Math.round((y + j) / 2) * 2, 4, 2)
        if (k % 2 && vines > 0.6 && !dead) flower(b, Math.round(x / 2) * 2, Math.round(y / 2) * 2, k % 4 === 1 ? 'W' : 'S')
      }
      this.ivy = { key: `${vines}${dead}`, pic: p }
    }
    queue.push({ y: (v.site.y + 6) * 16 - 8, draw: () => {
      // The ground inside comes up only as the wall does.
      g.globalAlpha = Math.min(1, Math.max(0, (built - 0.04) / 0.26))
      g.drawImage(this.basin!.pic, cx - 69, Math.round(cy) - 29)
      g.globalAlpha = 1
      if (vines) { const z = 16; for (const [a, b, n] of [[-46, -8, 'T0,21'], [-26, -20, 'T1,21'], [30, -20, 'T1,21'], [48, -8, 'T0,21'], [-30, 6, 'T4,21'], [34, 6, 'T4,21']] as const) g.drawImage(pic(dead ? 'T1,20' : vines < 0.5 ? '=seedling' : n), cx + a - 8, Math.round(cy) + b - 8, z, z) }
      s.draw(g)
      if (vines) g.drawImage(this.ivy!.pic, Math.round(cx - 72), Math.round(cy) - 4)
      view.site(v, s, built, frame)
    } })
  }

  /** Houses on the garden islands. */
  private homes(v: Valley, queue: { y: number; draw: () => void }[]) {
    const { view, crew } = this
    const g = view.g
    const white = snow(v) > 0.35 ? '@OWYWGW' : ''
    this.plan.isles.forEach((o, n) => o.homes.forEach(([a, b], k) => {
      const up = crew.house(homeKey(n, k))
      if (up < 0) return
      const [x, y] = [Math.round((o.x + a) * 16), Math.round((o.y + b) * 16) - 2]
      const id = hash('house', n, k)
      const look = white ? `T5,${4 + (id % 2)}${white}` : `T5,${4 + (id % 2)}${id % 3 === 1 ? '@RBrb' : id % 3 === 2 ? '@RG' : ''}`
      const lit = up === 1 && view.dark > 0.2 && v.phase !== 'after' && view.lit(id % 997)
      if (lit) view.lamp(x + 16, y + 26, 34, 0.8)
      queue.push({ y: y + 31, draw: () => {
        g.fillStyle = 'rgba(4,3,3,.28)'
        g.fillRect(x + 2, y + 28, 30, 5)
        g.drawImage(pic(up < 0.5 ? 'T6,28' : up < 1 ? 'T2,2' : look), x, y, 32, 32)
        if (lit) { g.fillStyle = css('O'); g.fillRect(x + 10, y + 20, 11, 8); g.fillStyle = css('S'); g.fillRect(x + 12, y + 22, 7, 6) }
      } })
    }))
    // Braziers where the longer bridges come ashore.
    const beat = Math.floor(view.last / 260)
    this.plan.spans.forEach((s, n) => {
      if (crew.span(n) < 1 || Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1]) < 1.8 || v.phase === 'after') return
      for (const [x, y] of [s.a, s.b]) { view.lamp(x * 16, y * 16 - 8, 40, 0.95); queue.push({ y: y * 16 + 1, draw: () => g.drawImage(pic(`A${(beat + n) % 2},19`), Math.round(x * 16) - 8, Math.round(y * 16) - 16) }) }
    })
  }

  /** The fire they share, or in hard times the empty pot. */
  private hearth(v: Valley, queue: { y: number; draw: () => void }[], put: (name: string, x: number, y: number, z?: number) => void, frame: number, starving: number) {
    const [x, y] = this.plan.pot
    if (!living(v).length || !this.crew.planks.has(at(x, y)) || galing(v)) return
    if (starving > 0.6) { put('T4,28@BgbakabarrRr', x * 16 - 4, y * 16 - 10, 24); return }
    put(`A${frame},19`, x * 16, y * 16)
    this.view.lamp(x * 16 + 8, y * 16 + 6, 62, 1)
    void queue
  }

  private boat(v: Valley, b: Boat, queue: { y: number; draw: () => void }[], t: number) {
    const w = b.who === null ? null : this.crew.workers.find((o) => o.boat === b) ?? null
    const { view } = this
    const g = view.g
    const rough = this.wind
    const n = hash('boat', Math.round(b.x), Math.round(b.y)) % 97
    // It rides up and down with the sea.
    const [X, Y] = [Math.round(b.x * 16), Math.round(b.y * 16 + (b.aground ? 0 : Math.sin(t * 1.3 + n) * (0.6 + rough * 2.4)) - this.show.boatAloft(b))]
    const tilt = b.thrown ? Math.round(t * 5) * 0.4 : b.aground ? (n % 2 ? 0.36 : -0.32) : Math.sin(t * 1.1 + n) * rough * 0.2
    if (w && view.dark > 0.2) view.lamp(X + 14, Y + 6, 26, 0.75)
    queue.push({ y: b.y * 16 + 15, draw: () => {
      g.save()
      g.translate(X + 8, Y + 12)
      if (tilt) g.rotate(tilt)
      g.translate(-8, -12)
      if (!b.aground) { g.fillStyle = 'rgba(249,245,239,.55)'; g.fillRect(-1, 13, 18, 1); g.fillStyle = 'rgba(8,12,40,.45)'; g.fillRect(1, 14, 14, 2) }
      if (b.sail && !(rough > 0.4 && !w)) g.drawImage(pic('=sail'), -4, -16, 24, 24)
      if (w) {
        const at0 = b.sail ? 2 : -1
        const bend = w.working && (w.job?.what === 'fish' || w.job?.what === 'cut' || w.job?.key) ? 3 + (Math.floor(t * 1.6 + n) % 2) : 1
        for (const [k, look] of (w.crew ?? []).entries()) g.drawImage(pic(`C1,${look}`), 0, 0, 16, 11, k ? 6 : -6, -2, 16, 11)
        g.drawImage(pic(`C${bend},${w.look}${w.ill ? '@SZWZBZOZYZRzrzbzkz' : ''}`), 0, 0, 16, 11, at0, -2, 16, 11)
      }
      g.drawImage(pic('=boat'), 0, 0)
      if (w?.load === 'log') g.drawImage(pic('T8,28'), 5, 2, 11, 11)
      if (w?.load === 'stone') { g.drawImage(pic('T0,30'), 1, 1, 10, 10); g.drawImage(pic('T0,30'), 7, 2, 9, 9) }
      if (w?.load === 'in' || w?.load === 'home') g.drawImage(pic(w.load === 'in' ? '=crate' : '=sack'), 4, -1, 12, 12)
      g.restore()
      if (w?.working && w.job?.what === 'fish') g.drawImage(pic('=net'), X + 14, Y + 6)
      if (w && view.dark > 0.2) { g.fillStyle = css('S'); g.fillRect(X + 14, Y + 5, 2, 3) }
    } })
    void v
  }

  private person(v: Valley, w: Sailor, n: number, queue: { y: number; draw: () => void }[], frame: number, t: number) {
    if (w.hidden || w.boat) return
    const g = this.view.g
    const beat = (frame + n) % 2
    const walking = w.path.length > 0
    const pose = w.whirled !== undefined || w.tossed ? 3 + (Math.floor(t * 5 + n) % 2) : w.down ? 5 : w.ablaze !== undefined ? 3 + (Math.floor(t * 6.6 + n) % 2) : w.working && w.bucket ? 3 : w.working && !walking && w.job?.what !== 'queue' && w.job?.what !== 'stroll' ? 3 + (w.job?.key ? beat : 0) : walking ? 1 + beat : 1
    const [x, y] = [w.x * 16, (w.y + this.lift(Math.max(0, Math.min(W - 1, w.x)), Math.max(TOP, Math.min(H - 1, w.y)))) * 16 - 3 - this.show.aloft(w)]
    const flies = w.whirled !== undefined || w.tossed !== undefined
    const art = `C${pose},${w.look}${w.ill ? '@SZWZBZOZYZRzrzbzkz' : ''}`
    queue.push({ y: flies ? 900 : y + 15 + (w.swims ? 0 : 1), draw: () => {
      if (flies) {
        g.save()
        g.translate(Math.round(x + 8), Math.round(y + 8))
        g.rotate(Math.round(t * 4 + n) * 0.39)
        g.drawImage(pic(art), -8, -8)
        g.restore()
        return
      }
      if (w.swims && w.job?.what === 'swim' && w.working && (w.who + (w.dips ?? 0)) % 2) {
        // Floating on their back, going nowhere.
        const bob = Math.round(Math.sin(t * 1.4 + n))
        g.fillStyle = 'rgba(249,245,239,.7)'
        g.fillRect(Math.round(x), Math.round(y) + 13 + bob, 16, 1)
        g.drawImage(pic(`C5,${w.look}`), 0, 6, 16, 9, Math.round(x), Math.round(y) + 5 + bob, 16, 9)
        return
      }
      if (w.swims) { g.drawImage(pic(art), 0, 0, 16, 9, Math.round(x), Math.round(y + 6), 16, 9); g.fillStyle = 'rgba(249,245,239,.8)'; g.fillRect(Math.round(x) + 1 + beat, Math.round(y) + 15, 13, 1); return }
      g.drawImage(pic(art), Math.round(x), Math.round(y))
      // Whoever is on the way to a job brings what it takes.
      const what = walking && !w.working ? w.job?.what : undefined
      const bring = what === 'plank' || what === 'beacon' || what === 'weave' || what === 'span' || what === 'house' || what === 'raise' || what === 'boat' ? 'T8,28' : what === 'soil' || what === 'field' ? '=sack' : what === 'plant' ? '=seedling' : ''
      if (bring && !this.crew.woodfolk.empty(w)) g.drawImage(pic(bring), Math.round(x) + 3, Math.round(y) - 8, 11, 11)
      if (w.load === 'log') g.drawImage(pic('T8,28'), Math.round(x) + 2, Math.round(y) - 8, 13, 13)
      if (w.load === 'in' || w.load === 'home') for (let k = 0; k < (w.sacks ?? 1); k++) g.drawImage(pic(w.load === 'in' ? '=crate' : '=sack'), Math.round(x) + 2 + [0, -4, 4][k], Math.round(y) - 9, 12, 12)
      if (w.going) g.drawImage(pic('=sack'), Math.round(x) + 4, Math.round(y) - 8, 11, 11)
    } })
    this.view.flames.person(w, x, y, queue, t)
    this.view.snows.person(w, x, y, queue, t)
    this.view.woods.person(v, w, x, y, queue, t)
    if (w.ill) queue.push({ y: 990, draw: () => { for (let k = 0; k < 4; k++) { const q = (t * 0.45 + k / 4 + n * 0.21) % 1; g.fillStyle = `rgb(${200 - q * 60},${240 - q * 70},100)`; g.fillRect(Math.round(x + 8 + Math.sin(q * 7 + k) * 5), Math.round(y + 4 - q * 24), k % 2 ? 2 : 3, k % 2 ? 2 : 3) } } })
  }

  // ---- The weather ----------------------------------------------------------
  private swell(): Pic[] {
    return [22, 36, 50].map((w) => {
      const [p, g] = canvas(w + 4, 16)
      for (let a = 0; a < w; a += 2) {
        const h = Math.round(Math.sin((a / w) * Math.PI) * 8)
        g.fillStyle = 'rgba(16,26,66,.8)'
        g.fillRect(a, 13 - h, 2, h + 2)
        g.fillStyle = a % 6 < 4 ? css('W') : css('B')
        g.fillRect(a, 11 - h, 2, 2)
        if (a % 10 === 0) { g.fillStyle = 'rgba(249,245,239,.7)'; g.fillRect(a + 3, 8 - h, 2, 1) }
      }
      return p
    })
  }
  private storm(v: Valley, t: number, dt: number) {
    this.wind += (blow(v) - this.wind) * Math.min(1, dt * 0.6)
    if (this.wind < 0.02) return
    const g = this.view.g
    if (!this.waves.length) this.waves = this.swell()
    for (let k = 0; k < 46 * this.wind; k++) {
      // Each one swells up, runs a little way, and sinks back.
      const life = t * 0.22 + noise('wt', k)
      const q = life % 1
      const n = Math.floor(life)
      const p = this.waves[k % 3]
      const x = noise('wx', k, n) * (PW + 40) - 40 + q * 46
      const y = 82 + noise('wy', k, n) * (PH - 96)
      if ([0, 0.5, 1].some((a) => { const i = at(Math.max(0, Math.min(W - 1, Math.floor((x + p.width * a) / 16))), Math.floor((y + 10) / 16)); return this.crew.foot[i] || !this.crew.float[i] })) continue
      g.globalAlpha = Math.min(1, Math.sin(q * Math.PI) * 1.6)
      g.drawImage(p, Math.round(x), Math.round(y))
    }
    g.globalAlpha = 1
    g.fillStyle = `rgba(22,26,52,${0.3 * this.wind})`
    g.fillRect(0, 0, PW, PH)
    g.fillStyle = 'rgba(160,168,214,.55)'
    for (let n = 0; n < 190 * this.wind; n++) { const y = (t * (260 + (n % 5) * 30) + n * 71) % PH; g.fillRect(Math.floor((n * 97 - y * 0.4 + PW * 2) % PW), Math.floor(y), 1, 7) }
    // Broken planks, drifting off.
    const s = v.sea!.gale
    if (!s || v.hour < s.peak || !v.sea!.torn.length) return
    const gone = Math.min(1, (v.hour - s.peak) / 16)
    v.sea!.torn.forEach((i, n) => {
      g.save()
      g.globalAlpha = Math.min(1, (1 - gone) * 2)
      g.translate((i % W) * 16 + 8 + (noise('tx', i) - 0.3) * 60 * gone, Math.floor(i / W) * 16 + 8 + (noise('ty', i) - 0.5) * 40 * gone + Math.sin(t * 1.5 + n) * 2)
      g.rotate((noise('tr', i) - 0.5) * 2.4 * Math.min(1, gone * 3))
      for (let k = 0; k < 3; k++) { g.fillStyle = 'rgb(156,100,60)'; g.fillRect(-8, -5 + k * 5, 15, 3); g.fillStyle = 'rgb(84,46,46)'; g.fillRect(-8, -2 + k * 5, 15, 1) }
      g.restore()
    })
  }
  /** The mountain wakes as the sea runs out. */
  private volcano(v: Valley, t: number, dt: number) {
    const want = v.sea!.dry > 0.78 ? 1 : 0
    this.smoke += (want - this.smoke) * Math.min(1, dt * 0.4)
    if (this.smoke < 0.02) return
    const g = this.view.g
    const x = 26 * 16 + 32
    g.globalAlpha = Math.min(1, this.smoke * 1.2)
    const beat = Math.floor(t / 1.4) % 2
    for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) g.drawImage(pic(`A${a},${7 + b}`), 26 * 16 + a * 32, b * 32 + 8, 32, 32)
    void beat
    for (let k = 0; k < 40; k++) {
      const q = (t * 0.07 + k / 40) % 1
      const z = 6 + q * 20
      g.fillStyle = `rgba(66,56,62,${0.6 * (1 - q) * this.smoke})`
      g.fillRect(Math.round(x - 6 - q * 110 + (noise('sx', k) - 0.5) * 26 * (0.4 + q)), Math.round(14 - q * 10 + (noise('sy', k) - 0.5) * 16), Math.round(z), Math.round(z * 0.7))
    }
    for (let k = 0; k < 16; k++) { const q = (t * 0.16 + k / 16) % 1; g.fillStyle = k % 2 ? css('O') : css('S'); g.fillRect(Math.round(x + (noise('ex', k) - 0.5) * 90 * q), Math.round(12 - 60 * q + 110 * q * q), 2, 2) }
    g.globalAlpha = 1
    g.fillStyle = `rgba(200,70,30,${0.1 * this.smoke})`
    g.fillRect(0, 0, PW, PH)
  }
  /** Lamps shine back from the water below them. */
  private glints() {
    const { g, lamps, dark } = this.view
    for (const [x, y, far, b] of lamps) for (let k = 0; k < 6; k++) {
      const Y = y + 12 + k * 5
      if (Y >= PH || x < 0 || x >= PW) break
      const i = at(Math.floor(x / 16), Math.floor(Y / 16))
      if (this.crew.foot[i] || !this.crew.float[i]) continue
      g.fillStyle = `rgba(255,190,90,${0.5 * dark * b * (1 - k / 6) * Math.min(1, far / 40)})`
      const w = 8 - k + ((k * 3) % 4)
      g.fillRect(Math.round(x - w / 2 + ((k * 5) % 3) - 1), Math.round(Y), w, 1)
    }
  }
}
