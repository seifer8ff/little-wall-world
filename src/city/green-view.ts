import { hash, noise } from '../core/rng'
import { H, TOP, W, at, type Cell } from '../wonders/land'
import { canvas, pic, type Pic } from '../view/art'
import { Shell } from './bubble-view'
import { fieldKey, houseKey, pathKey, roadKey } from './crew'
import { arch, along, bed, bier, burst, caught, eyes, foe, gardenView, greatTree, grip, grove, lintel, logs, leafy, pod, pollen, portrait, put as stick, rearing, rising, shoot, spikes, splinters, sapling, swing, toppled, tower, wear, type Heart, type Skin } from './green-art'
import { fortsOf, within } from './fort'
import { autumn, drowned, frost, level, planOf, poured, yearDay, type Foe } from './green'
import { FLOWERS, TREES, type GreenPlan } from './green-plan'
import { GH, GW, LandView, N, PH, PW, cloud, mix, mountains, pack, seg, smooth, type Queue, type RGB } from './land-view'
import { crop, hunger, progress, type House, type Valley } from './sim'
import { ICE, LAND, ROUGH } from './snow-view'
import type { Walker } from './walkers'
import { BLOW, FLIGHT, PAVILION, PRIES, Wardens, againKey, TURNED, chopKey, fellKey, gapKey, lampKey, mendKey, plantKey, railKey, ridKey, statueKey } from './wardens'

const GRASS: RGB[] = [[74, 104, 58], [104, 138, 72]]
const FALLEN: RGB = [150, 116, 62]
const SNOW: RGB[] = [[190, 198, 228], [212, 218, 240]]
const SAND: RGB[] = [[193, 151, 86], [212, 170, 102]]
/** Earth trodden hard, behind the walls. */
const EARTH: RGB[] = [[126, 98, 72], [150, 120, 88]]
const BLOOMS: RGB[] = [[244, 212, 110], [246, 246, 250], [236, 130, 156]]
const DEEP: RGB = [28, 45, 100]
const SHALLOW: RGB = [40, 62, 118]
const MUD: RGB[] = [[96, 70, 54], [150, 116, 80], [170, 134, 92]]
const HEAT = ['rgb(44,28,30)', 'rgb(150,48,28)', 'rgb(236,122,46)', 'rgb(255,214,120)']
/** Which of the pack's trees each letter of the plan is. */
const TILE = (sort: string, i: number) => (sort === 'P' ? 'T4,20' : sort === 'b' ? 'T1,18' : sort === 'u' ? 'T7,3' : i % 3 ? 'T4,21' : 'T4,19')
const WOODS = ['T4,19', 'T4,21', 'T4,20', 'T4,21']
const THORNS = ['T4,19', 'T4,21', 'T4,20', 'T1,18']
/** Seconds something takes to turn from one thing into another. */
const TURN = 1.6
/** Hours a young tree takes to grow. */
const GROWS = 30

interface Runner { x: number; y: number; w: number; h: number; t: number; id: number; ends: number[]; tip: number }

/** Draws the green age: the garden, the great tree and everything it sends out, and the people who fight it. */
export class GreenView extends LandView<Wardens> {
  crew = new Wardens()
  protected soil() {}
  protected molten() { return [0, 0, 0, 0, 0] }
  private plan!: GreenPlan
  private of: Valley | null = null
  private keys: string[] = []
  private marks: string[] = []
  private hills: Record<string, Pic> = {}
  private wall = new Shell()
  /** What grows on each spot now, what it's turning into, and how far that has got. */
  private shows = new Map<string, { look: string; to: string; t: number }>()
  /** When each piece of the garden was planted, as it was seen. */
  private born = new Map<string, number>()
  private runners: Runner[] = []
  /** How far each vine, seed and thorn has come up, from 0 to 1. */
  private grown = new Map<string, number>()
  private struck = new Map<number, number>()
  /** Seconds since each tree came down. */
  private toppling = new Map<number, number>()
  private gloom = 0
  private dusty = 0
  private haze = 0
  private open = 0
  private blaze = 0
  private crown = 0
  private leaves = 0
  private clock = 0
  private puffs = new Map<string, Pic>()

  begin(v: Valley) {
    this.plan = planOf(v)
    // About one valley in five has a dark one.
    wear(noise(v.seed, 'grove') < 0.2 ? 'dark' : 'lush')
    this.clear(v)
    this.of = v
    this.keys = []
    this.marks = []
    this.shows.clear()
    this.born.clear()
    this.grown.clear()
    this.struck.clear()
    this.toppling.clear()
    for (const b of v.wild!.storm?.bolts ?? []) if (v.hour >= b.hour) this.struck.set(b.hour, 99)
    this.gloom = v.wild!.storm ? 1 : 0
    this.dusty = v.wild!.dry
    this.haze = v.wild!.pollen ? 1 : 0
    this.open = v.phase === 'build' ? 1 - frost(v) : 0
    this.blaze = v.phase === 'flood' && v.wild!.end === 'fire' ? 1 : 0
    this.crown = this.leafed(v)
    this.lay(v)
    this.crew = new Wardens()
    this.watch(this.crew)
    this.crew.catchUp(v)
    // Whatever is here already is full grown, and whatever has fallen has fallen.
    for (const f of v.wild!.foes) if (this.crew.has(fellKey(f.id))) this.toppling.set(f.id, 9)
    this.plan.patches.forEach((_, k) => { if (this.crew.planted(k)) this.born.set(plantKey(k), -999); if (this.crew.has(againKey(k))) this.born.set(againKey(k), -999) })
    for (const r of this.runners) this.grown.set(`r${r.id}`, this.has(r) ? 1 : 0)
  }
  protected fire() { return this.plan.pot }
  private skin(v: Valley): Skin { return v.wild!.end ? 'dead' : frost(v, this.crew.soft) > 0.5 ? 'frost' : 'live' }

  /** Where vines run out from the tree, in arches, whichever way there's land. */
  private lay(v: Valley) {
    this.runners = []
    const [hx, hy] = [this.plan.heart[0] + 0.5, this.plan.heart[1] + 0.4]
    const many = 7
    let id = 0
    for (let k = 0; k < many; k++) {
      let a = ((k + (noise(v.seed, 'arm', k) - 0.5) * 0.5) / many) * Math.PI * 2
      let [x, y] = [hx + Math.cos(a) * 3.6, hy + Math.sin(a) * 2.6]
      for (let n = 0; n < 7; n++) {
        const long = 2.3 + noise(v.seed, 'long', k, n) * 0.9
        a += (noise(v.seed, 'bend', k, n) - 0.5) * 0.8
        const [u, w] = [x + Math.cos(a) * long, y + Math.sin(a) * long * 0.8]
        const ok = ([[x, y], [u, w]] as [number, number][]).every(([p, q]) => p > 0.5 && p < W - 0.5 && q > TOP + 0.8 && q < H - 0.2 && !drowned(v, Math.floor(p), Math.floor(q)) && !v.plots.some((o) => p > o.x - 0.4 && p < o.x + 2.4 && q > o.y - 0.2 && q < o.y + 2.2))
        if (ok) this.runners.push({ x: (x + u) / 2, y: (y + w) / 2, w: (u - x) * 16, h: (w - y) * 16, t: 8 - Math.min(2, n >> 1), id: id++, ends: [at(Math.floor(x), Math.floor(y)), at(Math.floor(u), Math.floor(w))], tip: Math.sign(u - x) || 1 })
        // Under the ground for a bit, and up again.
        x = u + Math.cos(a) * 0.9
        y = w + Math.sin(a) * 0.7
      }
    }
  }
  private has(r: Runner) { return r.ends.every((i) => this.crew.lost[i] === 1) }

  // ---- Is it on the screen yet? ----------------------------------------------------
  ready(v: Valley, waits: string): boolean {
    const [what, n] = waits.split(':')
    const known = this.seen(v, what, n)
    if (known !== null) return known
    const { crew } = this
    const w = v.wild!
    const id = Number(n)
    switch (what) {
      case 'planted': return crew.share() >= id
      case 'sapling': return w.sprout !== null && v.stones > 2
      case 'watering': return crew.workers.some((o) => o.working && o.job?.what === 'watering')
      case 'wilting': return w.hold > 0.8
      case 'eyes': return this.open > 0.4
      case 'hunt': return crew.workers.some((o) => o.working && o.job?.what === 'hunt' && o.job.cap === id) || crew.has(fellKey(id))
      case 'fell': return crew.has(fellKey(id))
      case 'seized': return w.seized.some((s) => s.plot === id) ? (this.grown.get(`h${id}`) ?? 0) > 0.3 : true
      case 'turned': return (crew.turning.get(id)?.t ?? 0) > 0.5 || !w.foes.some((f) => f.id === id)
      case 'killed': return true
      case 'wall': return crew.logs(v).length > 8
      case 'breach': return crew.logs(v).some((o) => o.broken) || crew.has(gapKey(id, Number(waits.split(':')[2])))
      case 'falls': return crew.logs(v).some((o) => o.ring === 0 && o.broken)
      case 'march': return w.foes.some((f) => f.at !== undefined && crew.stands.get(f.id)?.walks)
      case 'foe': return w.foes.some((f) => f.felled === null)
      case 'raid': return crew.workers.some((o) => o.job?.what === 'raid')
      case 'frost': return frost(v, crew.soft) > 0.35
      case 'thaw': return frost(v, crew.soft) < 0.45
      case 'retake': return crew.workers.some((o) => o.working && o.job?.what === 'retake')
      case 'pollen': return this.haze > 0.3
      case 'dark': return this.gloom > 0.4
      case 'bolt': return [...this.struck.values()].some((t) => t < 6)
      case 'scar': return crew.charred.size > 0
      case 'seeds': return crew.pods.size > 1
      case 'weeded': return ![...crew.pods.keys()].some((k) => !crew.has(k))
      case 'sprouts': return [...this.grown].some(([k, t]) => k.startsWith('g') && t > 0.4)
      case 'ablaze': return this.blaze > 0.3
      case 'drop': return w.foes.length === 0 || w.foes.some((f) => (this.toppling.get(f.id) ?? 0) > 0.5)
      case 'drying': return w.dry > 0.06
      case 'dusty': return this.dusty > 0.5
      case 'replant': return this.plan.patches.some((_, k) => crew.has(againKey(k)))
      case 'ember': return w.ember > 0.12
    }
    return true
  }

  // ---- The ground ----------------------------------------------------------------
  /** Everything that decides how the ground looks is put into a word for each tile. Only tiles whose word has changed are painted again. */
  private ground(v: Valley, now: number) {
    if (now - this.looked < 220) return
    this.looked = now
    const { crew, plan } = this
    const hour = crew.soft
    const word: string[] = new Array(N).fill('')
    const steps: number[][] = []
    const trail = (cells: Cell[], key: (k: number) => string, id: string) => cells.forEach(([x, y], k) => {
      if (!crew.has(key(k))) return
      const j = k + 1 < cells.length && crew.has(key(k + 1)) ? k + 1 : k
      steps.push([x + 0.5, y + 0.5, cells[j][0] + 0.5, cells[j][1] + 0.5])
      for (let b = Math.max(TOP, y - 1); b <= Math.min(H - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(W - 1, x + 1); a++) word[at(a, b)] += `t${id}.${k}${j > k}`
    })
    for (const h of v.houses) if (crew.house(houseKey(h.plot, h.since)) >= 0) trail(v.paths[h.plot], (k) => pathKey(h.plot, k), String(h.plot))
    v.roads.forEach((r, n) => trail(r, (k) => roadKey(n, k), `r${n}`))
    // Snow is drawn over all of this. Here it only takes the color out of the tree's ground.
    const cold = Math.round(frost(v, hour) * 10) / 10
    const fall = Math.round(autumn(v, hour) * 6) / 6
    const dry = Math.round(this.dusty * 14) / 14
    const wave = Math.floor(now / 900) % 2
    const laid = (x: number, y: number) => { const k = x < 0 || x >= W || y < TOP || y >= H ? undefined : crew.pieceAt(at(x, y)); return k !== undefined && crew.planted(k) ? plan.garden[at(x, y)] : null }
    const sunk = Math.round(level(v) * 5) / 5
    const spring = v.wild!.war !== null && yearDay(v, hour) < 2 && cold < 0.4 ? 1 : 0
    const fort = v.wild!.fort
    const inside = fort && v.phase !== 'after' ? fortsOf(plan)[fort.ring] : null
    const trampled = fort && inside ? Math.max(0, Math.min(4, Math.floor((hour - fort.since[fort.ring]) / 9))) : 0
    let any = false
    for (let i = TOP * W; i < N; i++) {
      const [x, y] = [i % W, Math.floor(i / W)]
      let near = ''
      let soot = ''
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) near += x + a >= 0 && x + a < W && y + b >= TOP && y + b < H && crew.lost[at(x + a, y + b)] ? 1 : 0
      if (crew.charred.size) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const from = crew.charred.get(at(Math.max(0, Math.min(W - 1, x + a)), Math.max(TOP, Math.min(H - 1, y + b)))); soot += from === undefined ? 0 : Math.max(0, 6 - Math.floor((hour - from) / 18)) }
      if (!/[1-9]/.test(soot)) soot = ''
      const sort = laid(x, y)
      const ditch = sort === 'w' || sort === 'O' || sort === 'B' ? [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => ('wOB'.includes(laid(x + a, y + b) ?? '-') || drowned(v, x + a, y + b) ? 1 : 0)).join('') : ''
      const flood = drowned(v, x, y)
      let key = `${cold}|${fall}|${dry}|${near}|${sort ?? ''}${ditch}|${soot}|${word[i]}|${near.includes('1') ? spring : ''}`
      const earth = inside && within(inside, i) ? trampled : 0
      if (earth) key += `e${earth}`
      const lake = plan.lake(x + 0.5, y + 0.5)
      if (lake < 0.8) key += `|l${lake + sunk > -1.4 && lake < 0.8 ? sunk : ''}`
      if (flood) key = `W${[[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => y + b < TOP || y + b >= H || x + a < 0 || x + a >= W || drowned(v, x + a, y + b)) ? 'd' : 's'}${cold}`
      if (key !== this.keys[i]) { this.keys[i] = key; any = true; this.tile(v, x, y, flood, { cold, fall, dry, sort, ditch, soot, earth, spring, steps }) }
      this.mark(v, i, flood, sort, wave, cold, dry)
    }
    if (any) this.g2.putImageData(this.image, 0, 0)
  }
  private tile(v: Valley, tx: number, ty: number, flood: boolean, o: { cold: number; fall: number; dry: number; sort: string | null; ditch: string; soot: string; earth: number; spring: number; steps: number[][] }) {
    const { crew, plan } = this
    const key = this.keys[at(tx, ty)]
    const trod = flood ? [] : o.steps.filter((s) => Math.min(s[0], s[2]) < tx + 1.6 && Math.max(s[0], s[2]) > tx - 0.6 && Math.min(s[1], s[3]) < ty + 1.6 && Math.max(s[1], s[3]) > ty - 0.6)
    const tone = Math.round((smooth('sn', tx, ty, 4) * 0.8 + noise('st', tx, ty) * 0.2) * 3) / 3
    const lost = (x: number, y: number) => (x < 0 || x >= W || y < TOP || y >= H ? crew.lost[at(Math.max(0, Math.min(W - 1, x)), Math.max(TOP, Math.min(H - 1, y)))] : crew.lost[at(x, y)])
    const any = key.split('|')[3]?.includes('1')
    const paved = o.sort === 's'
    const look = grove()
    const water = o.sort === 'w' || o.sort === 'O'
    for (let b = ty * 8; b < ty * 8 + 8; b++) for (let a = tx * 8; a < tx * 8 + 8; a++) {
      const k = b * GW + a
      const [x, y] = [(a + 0.5) / 8, (b + 0.5) / 8]
      const [ia, ib] = [a & 7, b & 7]
      this.deep[k] = 9
      const speck = hash('wsp', a, b) % 46
      if (flood) {
        let c = key[1] === 'd' ? DEEP : SHALLOW
        // It freezes from the banks.
        if (o.cold > 0.3 && key[1] !== 'd' && noise('ice', a >> 1, b >> 1) < o.cold * 0.85) c = [142, 156, 206]
        this.paint32[k] = pack(c, speck < 3 ? 1.14 : speck < 5 ? 0.86 : 1)
        continue
      }
      let c = mix(GRASS[0], GRASS[1], tone)
      if (o.fall) c = mix(c, FALLEN, 0.36 * o.fall)
      const white = o.cold > 0.02 && smooth('fall', x, y, 2.2) * 0.6 + noise('fk', a >> 1, b >> 1) * 0.4 < o.cold * 0.72
      if (white) c = mix(SNOW[0], SNOW[1], tone)
      const sandy = o.dry > 0.02 && smooth('dr', x, y, 3) * 0.7 + noise('ds', a >> 1, b >> 1) * 0.3 < o.dry * 1.05
      if (sandy) c = mix(SAND[0], SAND[1], tone); else if (o.dry) c = mix(c, [142, 116, 66], 0.7 * o.dry)
      // How far inside the lost ground this is, from tile to tile, with a ragged edge.
      let deep = 0
      if (any) {
        const [px, py] = [x - 0.5, y - 0.5]
        const [i, j] = [Math.floor(px), Math.floor(py)]
        const [p, q] = [px - i, py - j]
        deep = (lost(i, j) * (1 - p) + lost(i + 1, j) * p) * (1 - q) + (lost(i, j + 1) * (1 - p) + lost(i + 1, j + 1) * p) * q + (smooth('hd', x, y, 0.9) - 0.5) * 0.5 - 0.5
        if (deep > 0) {
          c = smooth('dk', x, y, 2.2) > 0.52 ? mix(look.ground[0], look.ground[1], tone) : mix(look.ground[2], look.ground[3], tone)
          // Grass so thick that the blades stand up, and full of flowers in spring.
          const blade = b + (a % 3)
          if (noise('bl', a, blade >> 2) > 0.8) c = mix(c, look.ground[4], 0.45 - (blade % 4) * 0.1)
          if (!o.cold && !o.dry && noise('bm', a, b) < (o.spring ? 0.07 : 0.014) && smooth('bq', x, y, 1.1) > 0.4) c = [look.spring[2], look.spring[1], [250, 226, 120] as RGB][hash('bc', a, b) % 3]
          if (o.cold) c = white && smooth('fall', x, y, 1.6) > 0.5 ? [150, 156, 190] : mix(c, [104, 104, 134], 0.5 * o.cold)
          if (deep < 0.09) c = look.edge[0]; else if (deep < 0.17) c = look.edge[1]
          if (o.dry) c = mix(c, [120, 92, 64], o.dry * 0.8)
        }
      }
      let plain = true
      if (o.earth && deep <= 0 && smooth('ea', x, y, 1.9) * 0.75 + smooth('eb', x, y, 0.5) * 0.25 < 0.14 + o.earth * 0.125) { c = mix(EARTH[0], EARTH[1], tone); if (white) c = mix(c, SNOW[1], 0.55); plain = false }
      const shore = plan.lake(x, y)
      if (shore < 0.1 && shore + level(v) >= 0 && level(v) > 0.05) { c = smooth('cr', x, y, 0.45) > 0.62 ? MUD[0] : mix(MUD[1], MUD[2], tone); plain = false }
      if (paved || water || o.sort === 'B') {
        const row = b >> 2
        const gap = (a + (row % 2) * 2) % 4 === 0 || b % 4 === 0
        const slab = (a + (row % 2) * 2) >> 2
        // Stone along the sides of the water, wherever it doesn't run on.
        const curb = water && ((ia === 7 && o.ditch[0] === '0') || (ia === 0 && o.ditch[1] === '0') || (ib === 7 && o.ditch[2] === '0') || (ib === 0 && o.ditch[3] === '0'))
        let q: RGB | null = paved ? (gap ? [86, 108, 66] : mix([138, 140, 136], [172, 174, 170], noise('slab', slab, row))) : o.sort === 'B' ? (ib % 2 ? [150, 100, 64] : [112, 72, 52]) : curb ? [168, 172, 184] : SHALLOW
        const gone = deep > 0 || v.wild!.war !== null
        if (water && !curb) { if (deep > 0) q = [46, 34, 40]; else if (o.dry > 0.4) q = [128, 96, 68]; else if (gone) q = ia % 5 && ib % 5 ? [78, 62, 56] : [62, 48, 48]; else if (o.cold > 0.3 && noise('ice', a >> 1, b >> 1) < o.cold) q = [142, 156, 206]; else if (speck < 5) q = SHALLOW.map((n) => n * (speck < 3 ? 1.14 : 0.86)) }
        else if (gone && noise('wo', a >> 2, b >> 2) < (deep > 0 ? 0.5 : 0.2)) q = null
        else if (gone) q = mix(q, c, deep > 0 ? 0.5 : 0.2)
        else if (white && !water) q = noise('ws', a >> 1, b >> 1) < o.cold * 0.5 ? null : mix(q, SNOW[1], 0.3 * o.cold)
        if (q) { c = q; plain = false }
        if (sandy && !plain && !water) c = mix(c, SAND[1], 0.5)
      } else if (trod.length && deep <= 0 && trod.some((s) => seg(x, y, s[0], s[1], s[2], s[3]) < 0.32 + (noise('tr', a >> 1, b >> 1) - 0.5) * 0.12)) { c = noise('ps', a >> 1, b >> 1) > 0.8 ? [150, 122, 92] : [128, 100, 76]; if (white) c = mix(c, SNOW[0], 0.4); plain = false }
      if (o.soot && deep <= 0) {
        // One black patch with a brown rim, that shrinks as the grass comes back.
        const [px, py] = [x - 0.5 - tx + 1, y - 0.5 - ty + 1]
        const [i, j] = [Math.floor(px), Math.floor(py)]
        const [p, q] = [px - i, py - j]
        const level = (n: number, m: number) => Number(o.soot[m * 3 + n]) / 6
        const burnt = (level(i, j) * (1 - p) + level(i + 1, j) * p) * (1 - q) + (level(i, j + 1) * (1 - p) + level(i + 1, j + 1) * p) * q + (smooth('soot', x, y, 1.6) - 0.5) * 0.7 - 0.36
        if (burnt > 0) { c = burnt < 0.08 ? [82, 66, 48] : burnt < 0.18 ? [58, 47, 42] : mix([38, 33, 36], [47, 41, 42], tone); plain = false }
      }
      const s = hash('sp', a, b) % 40
      if (s < 3) c = mix(c, [255, 235, 225], 0.08); else if (s < 6) c = mix(c, [0, 0, 0], 0.18)
      if (plain && deep <= 0 && !white && o.dry < 0.2 && o.fall < 0.6 && smooth('fl', x, y, 1.3) > 0.64 && hash('fw', a, b) % 11 === 0) c = BLOOMS[hash('fc', a >> 3, b >> 3) % 3]
      this.paint32[k] = pack(c)
    }
  }
  /** Ripples, fields, flower beds, fences and tufts: whatever lies flat. */
  private mark(v: Valley, i: number, flood: boolean, sort: string | null, wave: number, cold: number, dry: number) {
    const { crew } = this
    const [x, y] = [i % W, Math.floor(i / W)]
    const own = this.fieldAt.get(i)
    const lost = crew.lost[i] === 1
    const n = noise('mk', x, y)
    let key = ''
    if (flood || ((sort === 'w' || sort === 'O') && !lost && v.wild!.war === null)) key = cold > 0.5 ? '' : `w|${noise('rip', x, y) < 0.7 ? (x + y + wave) % 2 : ''}`
    else if (lost) key = ''
    else if (own && crew.has(fieldKey(...own))) {
      const c = crop(v, v.farms[own[0]], own[1])
      key = `f${cold > 0.4 ? 'w' : ''}|${c === 'dead' || (c === 'weeds' && v.phase === 'build') || dry > 0.4 ? 'A0,3' : c === 'weeds' ? 'A0,1@Gn' : typeof c === 'number' ? (c < 0.07 ? '' : c < 0.35 ? '=seedling' : c < 0.85 ? 'A0,1' : 'A0,2@GOYS') : ''}`
    } else if (sort && FLOWERS.includes(sort) && v.wild!.war === null) key = `b|${sort}|${i}|${this.sick(i) ? 1 : 0}`
    else if (sort === 'f' && v.wild!.war === null) key = `e|${i}`
    else if (!sort && !/t/.test(this.keys[i].split('|')[6] ?? '') && !crew.charred.has(i) && cold < 0.4 && dry < 0.3) key = n < 0.1 ? 'p|A0,1' : n < 0.13 ? 'p|T1,29@kG' : ''
    if (key === (this.marks[i] ?? '')) return
    this.marks[i] = key
    const g = this.bg
    const [X, Y] = [x * 16, y * 16]
    g.clearRect(X, Y, 16, 16)
    const [head, name, id, wilted] = key.split('|')
    if (head === 'w') { if (name) { g.globalAlpha = 0.6; g.drawImage(pic(`A${name},4`), X, Y); g.globalAlpha = 1 } }
    else if (head[0] === 'f') { g.fillStyle = head[1] ? 'rgb(168,170,196)' : 'rgb(70,50,44)'; g.fillRect(X, Y, 16, 16); g.drawImage(pic(head[1] ? 'T8,29@kiri' : 'T8,29'), X, Y); if (name && !head[1]) g.drawImage(pic(name), X, Y) }
    else if (head === 'b') stick(g, bed(name, Number(id), wilted === '1'), X + 8, Y + 16)
    else if (head === 'e') { g.drawImage(pic('T7,5@BNbn'), X, Y); if (hash('ivy', name) % 3 === 0) { g.fillStyle = 'rgb(70,112,50)'; g.fillRect(X + 3, Y + 6, 6, 4); g.fillStyle = 'rgb(226,122,160)'; g.fillRect(X + 5, Y + 5, 3, 3); g.fillStyle = 'rgb(98,144,60)'; g.fillRect(X + 10, Y + 9, 4, 3) } }
    else if (head === 'p') { g.globalAlpha = 0.55; g.drawImage(pic(name), X, Y); g.globalAlpha = 1 }
  }
  /** Flowers near the young tree die before anything else does. */
  private sick(i: number) { const w = this.of!.wild!; return w.sprout !== null && w.hold > 0.05 && Math.hypot((i % W) - this.plan.heart[0], Math.floor(i / W) - this.plan.heart[1]) < 2.6 + w.hold * 2.4 }

  private range(v: Valley, g: CanvasRenderingContext2D, now: number) {
    const white = frost(v, this.crew.soft)
    const range = (kind: 'bare' | 'white' | 'dry') => (this.hills[kind] ??= mountains(kind))
    g.drawImage(range('bare'), 0, 0)
    // Snow comes down them a mountain at a time.
    for (const [kind, part] of [['white', white], ['dry', (this.dusty - 0.4) / 0.6]] as const) if (part > 0.02) for (let x = 0; x < W; x += 2) if (noise('peak', x) < part * 1.1) g.drawImage(range(kind), x * 16, 0, 32, TOP * 16, x * 16, 0, 32, TOP * 16)
    const w = v.wild!
    if (w.flows.length) for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) g.drawImage(pic(`T${7 + a},${20 + b}`), 25 * 16 + a * 32, b * 32 + 2, 32, 32)
  }

  // ---- One frame -------------------------------------------------------------------
  draw(v: Valley, now: number, dt: number, haste: number, slow: number) {
    const { view, crew } = this
    const g = view.g
    const t = now / 1000
    this.clock += dt
    crew.haste = haste
    crew.slow = slow
    crew.dark = view.dark
    if (v.empty !== null) for (const h of v.houses) if (h.worn) view.ruins.set(h.plot, h.worn)
    crew.update(v, dt)
    this.ease(v, dt)
    this.ground(v, now)
    const w = v.wild!
    const rumble = (v.phase === 'after' && w.ember > 0.86) || (w.raid && !w.raid.wins && crew.soft > w.raid.to - 3.2)
    g.save()
    if (rumble) g.translate(Math.round(Math.sin(t * 23) * Math.max(0, Math.sin(t * 0.7)) * 0.9), 0)
    g.imageSmoothingEnabled = false
    g.drawImage(this.low, 0, 0, PW, PH)
    g.drawImage(this.bits, 0, 0)
    this.range(v, g, now)
    this.roots(v, g, t)
    view.snows.ground(v, now, (i) => (drowned(v, i % W, Math.floor(i / W)) ? ICE : crew.lost[i] ? ROUGH : LAND))
    view.flames.ground(v, dt)
    const frame = Math.floor(now / 260) % 2
    const starving = hunger(v)
    const queue: Queue = []
    const put = (name: string, x: number, y: number, z = 16) => { if (crew.lost[at(Math.max(0, Math.min(W - 1, Math.round(x / 16))), Math.max(TOP, Math.min(H - 1, Math.round(y / 16))))]) return; queue.push({ y: y + z - 1, draw: () => g.drawImage(pic(name), Math.round(x), Math.round(y), z, z) }) }
    this.ruins(queue)
    this.growths(v, queue, dt)
    this.garden(v, queue)
    this.vines(v, queue, dt)
    for (const h of v.houses) this.homestead(v, h, queue, frame, t, starving, dt)
    view.flames.feed(v, queue, t)
    view.snows.feed(v, queue, t)
    this.yards(v, put)
    this.hearth(v, put, frame, starving)
    if (!crew.lost[at(this.plan.store.x, this.plan.store.y + 1)]) view.larder(v, queue)
    this.graves(v, put)
    this.heart(v, queue, t)
    this.army(v, queue, t, dt)
    this.walls(v, queue, t)
    this.seeds(v, queue, dt)
    this.snare(queue, t)
    crew.workers.forEach((o, n) => this.person(v, o, n, queue, frame, t))
    for (const q of queue.sort((a, b) => a.y - b.y)) q.draw()
    this.blows(g)
    view.lost(v, dt, t)
    view.dusting(dt)
    view.flames.air(v, t, dt)
    view.murder(v, t, dt, starving)
    view.sickness(v, now)
    this.weather(v, g, t, dt)
    g.restore()
    view.nightfall(v, now)
  }
  /** Whatever changes by degrees, eased so that nothing snaps. */
  private ease(v: Valley, dt: number) {
    const w = v.wild!
    const to = (a: number, b: number, s: number) => a + Math.max(-dt * s, Math.min(dt * s, b - a))
    this.gloom = to(this.gloom, w.storm ? 1 : 0, 0.35)
    this.dusty = to(this.dusty, w.dry, 0.06)
    this.haze = to(this.haze, w.pollen ? 1 : 0, 0.25)
    this.open = to(this.open, v.phase === 'build' ? (w.raid && !(!w.raid.wins && this.crew.soft > w.raid.to - 3) ? 0 : 1 - Math.min(1, frost(v, this.crew.soft) * 1.4)) || (w.raid && !w.raid.wins && this.crew.soft > w.raid.to - 3 ? 1 : 0) : 0, 0.4)
    const hours = v.hour - v.since
    this.blaze = to(this.blaze, w.end === 'fire' && v.phase === 'flood' ? Math.min(1, hours / 14) * Math.min(1, Math.max(0, (92 - hours) / 24)) : 0, 0.12)
    this.crown = to(this.crown, this.leafed(v), 0.05)
    this.leaves = to(this.leaves, w.end === 'drink' && v.phase === 'flood' && w.dry > 0.25 ? 1 : 0, 0.2)
  }
  /** How many of its leaves the great tree has. */
  private leafed(v: Valley) {
    const w = v.wild!
    if (w.end === 'fire') return v.phase === 'after' ? 0 : Math.max(0, 1 - (v.hour - v.since) / 70)
    if (w.end === 'drink') return Math.max(0.35, 1 - w.dry * 0.65)
    return Math.min(1, 0.45 + progress(v) * 0.9)
  }

  // ---- What stands on the ground -------------------------------------------------------
  /** The wall the old bubble stood on, as much of it as nobody has taken for stone. */
  private ruins(queue: Queue) {
    const left = this.crew.wall()
    if (left <= 0) return
    const { bubble, rooms } = this.plan.was
    const g = this.view.g
    // Its small bubbles went with the last geyser, but their walls run on from the first one's.
    this.wall.paint(bubble, bubble.lobes.slice(0, bubble.lobes.length - rooms.length), { wall: left, glass: 0, gap: null, ruined: true }, `${Math.round(left * PRIES)}`)
    queue.push({ y: this.wall.head * 16 + 2, draw: () => g.drawImage(this.wall.back, 0, 0, PW, PH) })
    queue.push({ y: this.wall.foot * 16 + 3, draw: () => g.drawImage(this.wall.front, 0, 0, PW, PH) })
  }
  /** What a plant looks like in this season, each turning in its own time. */
  private dress(v: Valley, pal: string, id: number): string {
    const turn = noise('dress', id) * 0.6
    if (this.dusty > 0.25 + turn) return 'dust'
    if (frost(v, this.crew.soft) > 0.3 + turn) return 'snow'
    if (autumn(v, this.crew.soft) > 0.25 + turn && !'PpWVYR'.includes(pal)) return `fall${id % 3}`
    return pal
  }
  /** Something that grows. It shrinks away and comes up as something else when what's there changes, but only turns with the seasons. */
  private show(id: string, x: number, y: number, want: string, size: number, queue: Queue, dt: number, part = 1) {
    let s = this.shows.get(id)
    if (!s) this.shows.set(id, (s = { look: want, to: want, t: 1 }))
    const kind = (o: string) => (o ? o.split('|')[0] + (o.split('|')[2] ?? '') : '')
    if (s.to !== want) { if (kind(s.to) === kind(want)) { if (s.look === s.to) s.look = want; s.to = want } else if (s.t >= 1) { s.to = want; s.t = -1 } }
    if (s.t < 1) { s.t = Math.min(1, s.t + (dt / TURN) * 2); if (s.t >= 0 && s.look !== s.to) s.look = s.to }
    const z = Math.round((size * Math.abs(s.t) * part) / 2) * 2
    if (!s.look || z < 4) return
    const [tile, pal] = s.look.split('|')
    const g = this.view.g
    const p = pal ? leafy(tile, pal) : pic(tile)
    queue.push({ y: y * 16, draw: () => { g.fillStyle = 'rgba(12,8,26,.34)'; g.fillRect(Math.round(x * 16 - z * 0.34), Math.round(y * 16) - 2, Math.round(z * 0.68), 3); g.drawImage(p, Math.round(x * 16 - z / 2), Math.round(y * 16 - z) + 1, z, z) } })
  }
  private growths(v: Valley, queue: Queue, dt: number) {
    const { crew, plan } = this
    const bald = v.wild!.end && v.phase === 'after'
    plan.growth.forEach((o, k) => {
      const i = at(Math.floor(o.x), Math.min(H - 1, Math.floor(o.y)))
      const gone = !crew.stood(k) && !(crew.picked.has(k) && !crew.lost[i])
      const own = this.fieldAt.get(i)
      this.show(`w${k}`, o.x, o.y, gone || (own && crew.has(fieldKey(...own))) ? '' : o.bush ? (crew.picked.has(k) ? 'A0,1' : `T1,18|${this.dress(v, 'u', k)}`) : `${WOODS[o.look]}|${this.dress(v, o.look === 2 ? 'P' : 'T', k)}`, o.bush ? 18 : o.size, queue, dt)
    })
    // Thorns, wherever it has the ground.
    plan.thorns.forEach((o, k) => {
      const i = at(Math.floor(o.x), Math.min(H - 1, Math.floor(o.y)))
      const up = crew.lost[i] && !bald && !v.houses.some((h) => { const p = v.plots[h.plot]; return o.x > p.x - 0.3 && o.x < p.x + 2.3 && o.y > p.y && o.y < p.y + 2.6 })
      const turn = noise('dress', k) * 0.5
      const pal = v.wild!.end === 'drink' || this.blaze > 0.2 ? 'dust' : frost(v, crew.soft) > 0.35 + turn ? 'snow' : autumn(v, crew.soft) > 0.25 + turn && k % 4 ? `fall${k % 3}` : yearDay(v, crew.soft) < 1.6 + turn ? `bloom${k % 3}` : `thorn${k % 3}`
      this.show(`x${k}`, o.x, o.y, up ? `${THORNS[o.look]}|${pal}|!` : '', o.size, queue, dt)
    })
  }
  /** The great garden: trees and bushes, lanterns and statues, and the pavilion at the end of it. */
  private garden(v: Valley, queue: Queue) {
    const { crew, plan, view } = this
    const g = view.g
    const w = v.wild!
    const dt = 0.05
    if (crew.share() > 0) plan.patches.forEach((p, k) => {
      const tree = TREES.includes(p.sort)
      if (!tree && p.sort !== 'b' && p.sort !== 'u') return
      const [x, y] = p.cells[0]
      const i = at(x, y)
      // After the war some of it is planted again.
      const again = crew.has(againKey(k)) && w.war !== null
      const key = again ? againKey(k) : plantKey(k)
      if (!crew.has(key)) return
      if (!this.born.has(key)) this.born.set(key, crew.soft)
      const age = Math.min(1, 0.3 + ((crew.soft - this.born.get(key)!) / GROWS) * 0.7)
      const taken = crew.lost[i] === 1 || crew.charred.has(i) || (w.war !== null && !again && (w.end !== null || noise('spared', k) < 0.12)) || (Math.abs(x - plan.heart[0]) < 5 && y > v.site.y && y < v.site.y + 6 && v.stones > 200)
      const size = tree ? (p.sort === 'P' ? 28 : p.sort === 'T' ? 26 : 24) : p.sort === 'b' ? 19 : 17
      const at0: [number, number] = [x + 0.5 + (p.sort === 'A' || !tree ? 0 : ((hash('jx', k) % 5) - 2) / 16), y + 0.98]
      const pal = this.sick(i) && !taken ? 'wilt' : this.dress(v, p.sort === 'b' ? 'u' : p.sort, k)
      this.show(`p${k}`, ...at0, taken ? '' : `${TILE(p.sort, x + y)}|${pal}`, size, queue, dt, again ? age : Math.max(age, 0.3))
      if (taken || pal === 'snow' || pal === 'dust' || pal === 'wilt' || age < 0.9) return
      if (p.sort === 'A' || p.sort === 'b') queue.push({ y: y * 16 + 16.1, draw: () => { g.fillStyle = p.sort === 'A' ? ((x + y) % 4 < 2 ? 'rgb(232,74,62)' : 'rgb(250,196,72)') : (x + y) % 2 ? 'rgb(226,72,72)' : 'rgb(250,246,238)'; for (const [a, b] of p.sort === 'A' ? [[1, -3], [8, -5], [13, 0], [4, 3], [10, 4]] : [[4, 3], [10, 2], [7, 7], [12, 8]]) g.fillRect(x * 16 + a, y * 16 + b, p.sort === 'A' ? 3 : 2, p.sort === 'A' ? 3 : 2) } })
    })
    const fine = (i: number) => !crew.overrun[i] && !crew.charred.has(i)
    if (plan.pavilion && crew.has(PAVILION)) { const [x, y] = plan.pavilion; if (fine(at(x + 1, y + 1))) queue.push({ y: y * 16 + 30, draw: () => { for (let b = 0; b < 2; b++) for (let a = 0; a < 3; a++) g.drawImage(pic(`T${6 + a},${14 + b}@bz`), (x + a) * 16, (y + b) * 16) } }) }
    plan.lanterns.forEach(([x, y], k) => { if (crew.has(lampKey(k)) && fine(at(x, y)) && !w.end) { if (view.dark > 0.1) view.lamp(x * 16 + 8, y * 16 + 6, 44, 0.9); queue.push({ y: y * 16 + 15, draw: () => g.drawImage(pic('T5,2'), x * 16, y * 16) }) } })
    plan.statues.forEach(([x, y], k) => { if (crew.has(statueKey(k)) && fine(at(x, y))) queue.push({ y: y * 16 + 15, draw: () => g.drawImage(pic(k % 2 ? 'T7,1' : 'T6,1'), x * 16, y * 16) }) })
    plan.rail.forEach(([x, y], k) => { if (crew.has(railKey(k)) && fine(at(x, y))) queue.push({ y: y * 16 + 13, draw: () => g.drawImage(pic('T7,5@BYbO'), x * 16, y * 16) }) })
    // Lilies on the pool.
    const pool = plan.patches.map((p, k) => [p, k] as const).filter(([p, k]) => p.sort === 'O' && crew.planted(k)).flatMap(([p]) => p.cells)
    if (pool.length > 8 && w.war === null && frost(v, crew.soft) < 0.4) for (const [x, y] of pool) if (Math.abs(x - plan.heart[0]) > 1 && hash('lily', x, y) % 3 === 0) queue.push({ y: 1, draw: () => g.drawImage(pic('T8,5'), x * 16, y * 16) })
  }
  /** Moves something from 0 to 1, or back again. */
  private reach(key: string, up: boolean, dt: number, s = 0.7) { const q = Math.max(0, Math.min(1, (this.grown.get(key) ?? 0) + (up ? dt : -dt) * s)); if (q > 0) this.grown.set(key, q); else this.grown.delete(key); return q }
  private vines(v: Valley, queue: Queue, dt: number) {
    const g = this.view.g
    const skin = this.skin(v)
    const w = v.wild!
    for (const r of this.runners) {
      const q = this.reach(`r${r.id}`, w.war !== null && this.has(r) && !(w.end && this.blaze > 0.5), dt)
      if (!q) continue
      const s = arch(r.w, r.h, r.t, skin, r.id % 12)
      queue.push({ y: r.y * 16 + Math.abs(r.h) / 2, draw: () => rising(g, s, r.x * 16, r.y * 16, q) })
      if (r.id % 3 === 0 && q === 1) { const p = rearing(r.tip, 6, skin, r.id); const [x, y] = [r.x * 16 + r.w / 2 + r.tip * 12, r.y * 16 + r.h / 2 + 6]; const u = this.reach(`t${r.id}`, true, dt); queue.push({ y, draw: () => rising(g, p, x, y, u) }) }
    }
  }
  private homestead(v: Valley, h: House, queue: Queue, frame: number, t: number, starving: number, dt: number) {
    const { view, crew } = this
    const g = view.g
    const s = v.wild!.seized.find((o) => o.plot === h.plot)
    if (h.worn) view.ruins.set(h.plot, h.worn)
    else if (h.mended && crew.has(mendKey(h.plot, h.mended))) view.ruins.delete(h.plot)
    view.house(v, h, queue, frame, t, starving)
    const q = this.reach(`h${h.plot}`, !!s && !crew.has(ridKey(h.plot, s.hour)), dt, 0.45)
    if (!q) return
    const p = v.plots[h.plot]
    const art = grip(h.plot, this.skin(v))
    queue.push({ y: p.y * 16 + 32.5, draw: () => rising(g, art, p.x * 16 + 16, p.y * 16 + 32, q) })
  }

  // ---- The great tree --------------------------------------------------------------------
  /** How big it is: a sapling at first, and three times the size of a house in the end. */
  private size(v: Valley) { const s = v.wild!.end ? 1000 : v.stones; const z = s < 80 ? 0.3 + (s / 80) * 0.7 : 1 + 2 * Math.pow((s - 80) / 920, 0.62); return Math.round(z * 12) / 12 }
  private mood(v: Valley): Heart { const w = v.wild!; return w.end === 'fire' ? (v.phase === 'after' ? 'dead' : this.blaze > 0.35 || v.hour - v.since > 40 ? 'burn' : 'war') : w.end === 'drink' ? (w.dry > 0.3 ? 'gold' : 'war') : frost(v, this.crew.soft) > 0.5 ? 'winter' : v.phase === 'build' && yearDay(v, this.crew.soft) < 2 ? 'spring' : 'war' }
  private heart(v: Valley, queue: Queue, t: number) {
    const w = v.wild!
    if (w.sprout === null || v.stones + (w.end ? 1 : 0) <= 0) return
    const { view, crew } = this
    const g = view.g
    const [x, y] = [this.plan.heart[0] * 16 + 8, (this.plan.heart[1] + 1) * 16]
    const z = this.size(v)
    if (v.stones < 40 && !w.end) { const young = sapling(8 + Math.round(v.stones * 0.7 / 2) * 2); queue.push({ y: y - 1, draw: () => stick(g, young, x, y - 6) }); return }
    const mood = this.mood(v)
    const r = w.raid
    const cut = r ? Math.max(0, Math.min(1, (crew.soft - r.from - 3) / 6)) : w.end === 'fire' ? 1 : 0
    const s = greatTree(z, Math.round(this.crown * 26) / 26, mood, Math.round(cut * 5) / 5)
    queue.push({ y: y - 1, draw: () => {
      stick(g, s, x, y)
      eyes(g, x, y, z, v.stones > 40 && v.phase === 'gold' ? 0 : this.open)
      if (this.blaze > 0.02) {
        const many = Math.round(46 * this.blaze)
        for (let k = 0; k < many; k++) { const q = 16 + Math.floor(noise('bz', k) * 3) * 8; g.drawImage(pic(`A${(Math.floor(t * 4) + k) % 2},18`), Math.round(x - 74 * (z / 3) * 1.2 + noise('bx', k) * 178 * (z / 3) - q / 2), Math.round(y - 140 * (z / 3) + noise('by', k) * 134 * (z / 3) - q / 2), q, q) }
      }
    } })
    if (this.open > 0.1 && view.dark > 0.1) for (const d of [-1, 1]) view.lamp(x + d * 6.5 * z, y - 20 * z, 26 * this.open, 0.7 * this.open)
    if (this.blaze > 0.05) view.lamp(x, y - 60, 240 * this.blaze, 1)
    // Smoke while it burns, and for days from what's left.
    const smoky = Math.max(this.blaze, v.phase === 'after' && w.end === 'fire' ? 0.35 : 0)
    if (smoky > 0.03) queue.push({ y: 981, draw: () => this.smoke(g, x, y - 34 * z * (v.phase === 'after' ? 0.8 : 1.2), t, smoky, [84, 78, 90], 1) })
  }
  private puff(r: number, c: RGB): Pic {
    const key = `${c.join()},${r}`
    let p = this.puffs.get(key)
    if (!p) this.puffs.set(key, (p = cloud([mix(c, [255, 255, 255], 0.2), c, mix(c, [20, 16, 26], 0.35), mix(c, [20, 16, 26], 0.55)], r)))
    return p
  }
  private smoke(g: CanvasRenderingContext2D, X: number, Y: number, t: number, power: number, c: RGB, id: number) {
    const many = Math.round(5 + power * 13)
    const move = (t * 0.5) % 1
    for (let k = many - 1; k >= 0; k--) {
      const q = (k + move) / 18
      const r = Math.max(2, Math.round((5 + q * 17) * (0.5 + power * 0.7)))
      const p = this.puff(r, c)
      const n = k - Math.floor(t * 0.5)
      const fade = Math.min(1, (many - k - move) / 5) * 0.8 * Math.min(1, (k + move) * 2)
      if (fade <= 0) continue
      g.globalAlpha = fade
      g.drawImage(p, Math.round((X + (q * q * 3.4 + (noise('pl', id, n + 9000) - 0.5) * (0.3 + q)) * 16) / 2) * 2 - r - 2, Math.round((Y - (k + move) * 6.7) / 2) * 2 - r - 2)
    }
    g.globalAlpha = 1
  }
  /** Fire on its way along the deepest root. It can only be seen where the ground has cracked over it. */
  private roots(v: Valley, g: CanvasRenderingContext2D, t: number) {
    const w = v.wild!
    if (w.end !== 'fire' || !w.ember) return
    const line = along(this.plan.root.map(([x, y]) => [x * 16 + 8, y * 16 + 8] as [number, number]), 2)
    const far = Math.floor(line.length * w.ember)
    /** From here on it's lava, on its way back from the mountain. */
    const cut = w.flows.length ? Math.floor(line.length * (1 - poured(v, this.crew.soft))) : line.length
    const beat = Math.floor(t * 2)
    if (cut < line.length) {
      const lava = line.slice(cut)
      // One river, painted crust first and brightest last, with hot patches drifting along it.
      const wide = (i: number) => 1 + (smooth('lw', (i + cut) / 10, 0, 1) - 0.5) * 0.5
      const hot = (i: number) => smooth('lh', (i + cut + t * 5) / 9, 0, 1)
      for (const [z, c] of [[18, 0], [14, 1], [10, 2]]) lava.forEach(([x, y], i) => { const r = Math.round((z * wide(i)) / 4) * 2; g.fillStyle = HEAT[c]; for (let b = -r; b < r; b += 2) { const h = Math.round(Math.sqrt(1 - ((b + 1) / r) ** 2) * r / 2) * 2; g.fillRect(Math.round(x / 2) * 2 - h, Math.round(y / 2) * 2 + b, h * 2, 2) } })
      g.fillStyle = HEAT[3]
      lava.forEach(([x, y], i) => { const q = hot(i); if (q > 0.55) { const r = q > 0.68 ? 6 : 4; g.fillRect(Math.round(x / 2) * 2 - r / 2, Math.round(y / 2) * 2 - r / 2, r, r) } })
    }
    for (let i = 0; i < Math.min(far, cut); i++) {
      const [x, y] = [Math.round(line[i][0] / 2) * 2 + Math.round((noise('ej', i >> 2) - 0.5) * 3) * 2, Math.round(line[i][1] / 2) * 2]
      const head = i > far - 7
      if (noise('eb', i >> 2) > 0.8 || this.crew.pool[at(Math.floor(x / 16), Math.floor(y / 16))]) continue
      g.fillStyle = HEAT[0]
      g.fillRect(x - 2, y - 1, 4, 4)
      if (head || noise('ee', i >> 2) < 0.6) { g.fillStyle = HEAT[head ? 3 : (i + beat) % 7 ? 2 : 1]; g.fillRect(x - (head ? 1 : 0), y, head ? 4 : 2, 2) }
    }
    if (far > 2) { const [x, y] = line[far - 1]; this.view.lamp(x, y, 26, 0.8); if (cut === line.length) this.smoke(g, x, y - 2, t, 0.05, [104, 96, 104], 3) }
    for (let i = cut; i < line.length; i += 20) this.view.lamp(...line[i], 34, 0.8)
  }

  // ---- Its trees ------------------------------------------------------------------------------
  private army(v: Valley, queue: Queue, t: number, dt: number) {
    const { crew } = this
    const g = this.view.g
    const cold = frost(v, crew.soft) > 0.5
    for (const f of new Set([...v.wild!.foes, ...crew.bodies.values()])) {
      const s = crew.stands.get(f.id)
      if (!s || crew.has(chopKey(f.id)) || !crew.awake(f)) continue
      const [x, y] = [s.x * 16 + 8, s.y * 16 + 15]
      const look = f.who === undefined ? 0 : this.lookOf(f)
      if (crew.has(fellKey(f.id))) {
        // It tips, slowly at first, and comes down with a crash.
        const age = (this.toppling.get(f.id) ?? 0) + dt
        const was = this.toppling.get(f.id) ?? 0
        this.toppling.set(f.id, age)
        const q = Math.min(1, age / 0.9) ** 2
        const way = f.id % 2 ? 1 : -1
        if (was < 0.9 && age >= 0.9) for (let k = 0; k < 7; k++) this.view.billows.push({ x: x + way * (10 + k * 7), y: y + (noise('cb', k) - 0.5) * 10, t: 0, n: k })
        if (q < 1) { const p = foe(f.kind, 'walks', look); queue.push({ y, draw: () => { g.save(); g.translate(Math.round(x), Math.round(y)); g.rotate((Math.PI / 2) * way * q); stick(g, p, 0, 0); g.restore() } }) }
        else { const p = toppled(f.kind, way, look); queue.push({ y: y - 2, draw: () => stick(g, p, x, y) }); if (f.burnt && age < 24) queue.push({ y: y + 1, draw: () => { for (let k = 0; k < 4; k++) g.drawImage(pic(`A${(Math.floor(t * 4) + k) % 2},18`), Math.round(x + way * (6 + k * 11)) - 9, Math.round(y - 14 - (k % 2) * 4), 18, 18) } }) }
        continue
      }
      const p = foe(f.kind, s.walks ? 'walks' : cold ? 'asleep' : 'awake', look)
      const hop = s.walks ? Math.abs(Math.sin(t * 7 + f.id)) * 3 : 0
      const lean = s.walks ? Math.round(Math.sin(t * 7 + f.id) * 1.5) : cold ? 0 : Math.round(Math.sin(t * 1.6 + f.id) * 0.8)
      const up = this.reach(`f${f.id}`, true, dt, f.kind === 'turned' ? 5 : 1)
      queue.push({ y, draw: () => { if (up < 1) rising(g, p, x, y, up); else stick(g, p, x + lean, y - hop) } })
      if (!cold && this.view.dark > 0.1) this.view.lamp(x, y - 30, 26, 0.6)
    }
  }
  /** The walls, as much of them as people have put up, with their towers and gates. */
  private walls(v: Valley, queue: Queue, t: number) {
    const { crew, view } = this
    const g = view.g
    const f = v.wild!.fort
    if (!f) return
    const snowy = frost(v, crew.soft) > 0.5
    const forts = fortsOf(this.plan)
    const up = crew.logs(v)
    for (const { at: [x, y], ring, broken } of up) {
      const o = forts[ring]
      const side = (x === o.x0 || x === o.x1) && y !== o.y0 && y !== o.y1
      const p = broken ? splinters(x + y) : logs(side, x * 3 + y, snowy)
      queue.push({ y: y * 16 + 14, draw: () => stick(g, p, x * 16 + 8, y * 16 + 15) })
    }
    const whole = new Set(up.filter((o) => !o.broken).map((o) => `${o.ring}:${o.at}`))
    forts.forEach((o, ring) => {
      if (ring < f.ring) return
      for (const k of o.towers) {
        const [x, y] = o.wall[k]
        if (!whole.has(`${ring}:${o.wall[k]}`)) continue
        const [X, Y] = [x * 16 + 8, y * 16 + 16]
        queue.push({ y: Y, draw: () => { stick(g, tower(snowy), X, Y); if (k < 2 || k % 2) g.drawImage(pic(`A${(Math.floor(t * 4) + k) % 2},18`), X - 6, Y - 52, 12, 12) } })
        if (view.dark > 0.1) view.lamp(X, Y - 40, 58, 0.9)
      }
      const [x, y] = o.gate
      if (o.towers.length > 1 && whole.has(`${ring}:${o.wall[0]}`) && whole.has(`${ring}:${o.wall[1]}`) && (y === o.y0 || y === o.y1)) queue.push({ y: y * 16 + 15, draw: () => stick(g, lintel(), x * 16 + 8, y * 16 + 15) })
    })
  }
  private lookOf(f: Foe) { return this.looks.get(f.who!) ?? this.keepLook(f.who!) }
  private looks = new Map<number, number>()
  private keepLook(id: number) { const n = 1 + (id % 11 === 6 ? 2 : id % 11); const look = Math.min(10, n); this.looks.set(id, look); return look }
  /** Fruit, needles, branches and roots, each on its way at somebody. */
  private blows(g: CanvasRenderingContext2D) {
    for (const s of this.crew.shots) {
      const q = s.t / BLOW
      const [x, y] = [s.x * 16 + 8, s.y * 16 - 14]
      const [tx, ty] = [s.to[0] * 16 + 8, s.to[1] * 16 + 10]
      if (s.foe.kind === 'fruit') {
        const u = Math.min(1, q / 0.5)
        const at0 = (p: number): [number, number] => [x + (tx - x) * p, y + (ty - y) * p - Math.sin(p * Math.PI) * 34]
        if (u < 1) {
          for (let k = 1; k < 7; k++) { const [a, b] = at0(Math.max(0, u - k * 0.05)); g.fillStyle = `rgba(255,150,120,${0.5 - k * 0.07})`; g.fillRect(Math.round(a) - 2, Math.round(b) - 2, 4, 4) }
          const [a, b] = at0(u).map(Math.round)
          for (const [c, d, e] of [['rgb(60,16,22)', 6, 12], ['rgb(232,74,62)', 5, 10]] as const) { g.fillStyle = c; g.fillRect(a - d, b - d, e, e) }
          g.fillStyle = 'rgb(255,180,140)'
          g.fillRect(a - 4, b - 4, 4, 2)
        } else for (let k = 0; k < 18; k++) { const a = noise('sa', s.n, k) * 6.3; const d = (4 + noise('sb', s.n, k) * 18) * Math.min(1, (q - 0.5) * 6); g.fillStyle = k % 3 ? `rgba(206,52,50,${1 - (q - 0.5) * 2})` : `rgba(255,160,110,${1 - (q - 0.5) * 2})`; g.fillRect(Math.round(tx + Math.cos(a) * d), Math.round(ty + Math.sin(a) * d * 0.6), 4, 4) }
      } else if (s.foe.kind === 'pine') {
        const l = Math.hypot(tx - x, ty - y) || 1
        const [u, w] = [(tx - x) / l, (ty - y) / l]
        for (let k = 0; k < 20; k++) { const p = q * 1.9 - noise('nu', s.n, k) * 0.7; if (p < 0 || p > 1.05) continue; const off = (noise('nw', s.n, k) - 0.5) * 34 * p; const [a, b] = [x + u * l * p - w * off, y + w * l * p + u * off]; for (let j = 0; j < 9; j++) { g.fillStyle = j > 6 ? 'rgb(240,250,190)' : 'rgb(120,176,84)'; g.fillRect(Math.round(a + u * j), Math.round(b + w * j), 2, 2) } }
      } else if (s.foe.kind === 'bare') {
        const up = Math.min(1, q / 0.16) * Math.min(1, (1 - q) / 0.3)
        rising(g, spikes(), tx, ty + 4, up)
      } else swing(g, x, y + 6, tx, ty, Math.min(1, q / 0.45))
    }
  }
  /** Seeds coming down, and what grows out of them, and out of graves. */
  private seeds(v: Valley, queue: Queue, dt: number) {
    const { crew } = this
    const g = this.view.g
    const [hx, hy] = [this.plan.heart[0] * 16 + 8, this.plan.heart[1] * 16 - 34 * this.size(v)]
    let k = 0
    for (const [key, { i, roof, t: age }] of crew.pods) {
      k++
      const [x, y] = [(i % W) * 16 + (roof ? 16 : 8), Math.floor(i / W) * 16 + (roof ? 20 : 14)]
      const done = crew.has(key)
      if (age < 2.2) {
        const u = age / 2.2
        const [a, b] = [hx + (x - hx) * u, hy + (y - hy) * u - Math.sin(u * Math.PI) * 60]
        queue.push({ y: 985, draw: () => { for (let j = 1; j < 9; j++) { const p = Math.max(0, u - j * 0.03); g.fillStyle = `rgba(190,224,96,${0.5 - j * 0.05})`; g.fillRect(Math.round(hx + (x - hx) * p) - 2, Math.round(hy + (y - hy) * p - Math.sin(p * Math.PI) * 60 - 8), 4, 4) } stick(g, pod(), a, b) } })
        queue.push({ y: y - 3, draw: () => { g.fillStyle = `rgba(10,8,18,${0.45 * u})`; g.fillRect(Math.round(x - 7 * u), y - 2, Math.round(14 * u), 4) } })
        continue
      }
      const up = this.reach(key, !done && age > 3, dt, 0.5)
      if (!done) queue.push({ y: y - 1, draw: () => stick(g, pod(), x, y) })
      const id = k
      if (up) queue.push({ y, draw: () => rising(g, shoot(id), x, y, up) })
    }
    for (const [key, n] of crew.shoots) {
      const [gx, gy] = v.graves[n]
      const up = this.reach(`g${key}`, !crew.has(key), dt, 0.4)
      if (up) queue.push({ y: gy * 16 + 15, draw: () => rising(g, shoot(n), gx * 16 + 8, gy * 16 + 15, up) })
    }
  }
  /** Whoever a root has come up under: it has them, there's a burst of leaves, and then there's a tree. */
  private snare(queue: Queue, t: number) {
    const g = this.view.g
    for (const [id, o] of this.crew.turning) {
      if (o.t < 0 || o.t > TURNED + 1.2) continue
      const [x, y] = [o.x * 16 + 8, o.y * 16 + 13]
      if (o.t < TURNED) queue.push({ y: y + 1, draw: () => rising(g, caught(o.look), x + Math.round(Math.sin(t * 24) * 1.2), y, Math.min(1, o.t / 0.35)) })
      const q = (o.t - TURNED + 0.25) / 1.45
      if (q > 0) queue.push({ y: y + 40, draw: () => burst(g, x, y, q, id) })
    }
  }

  // ---- People ------------------------------------------------------------------------------------
  protected person(v: Valley, w: Walker, n: number, queue: Queue, frame: number, t: number) {
    // The roots are drawn with whoever is in them.
    for (const o of this.crew.turning.values()) if (o.who === w.who && o.t >= 0) return
    const f = this.crew.flung.get(w.who)
    if (f && f.t < FLIGHT) {
      if (f.t < 0) { queue.push({ y: f.y * 16 + 13, draw: () => this.figure(`C1,${w.look}`, w, Math.round(f.x * 16), Math.round(f.y * 16 - 3)) }); return }
      const q = f.t / FLIGHT
      const [x, y] = [(f.x + (w.x - f.x) * q) * 16 + 8, (f.y + (w.y - f.y) * q) * 16 + 5 - Math.sin(q * Math.PI) * 26]
      const g = this.view.g
      queue.push({ y: 984, draw: () => { g.save(); g.translate(Math.round(x), Math.round(y)); g.rotate(q * Math.PI * 1.5 * (w.x < f.x ? -1 : 1)); g.drawImage(pic(`C4,${w.look}`), -8, -8); g.restore(); g.fillStyle = 'rgba(255,255,255,.7)'; for (let k = 1; k < 4; k++) g.fillRect(Math.round(x - Math.sign(w.x - f.x) * (8 + k * 4)), Math.round(y + k * 2), 6, 1) } })
      return
    }
    super.person(v, w, n, queue, frame, t)
  }
  /** Which way what they're working on is. */
  private facing(w: Walker): 1 | -1 {
    const v = this.of!
    const j = w.job
    const f = j?.cap !== undefined && (j.what === 'hunt') ? this.crew.stands.get(j.cap) : null
    const x = f ? f.x : j?.what === 'raid' ? this.plan.heart[0] : j ? j.x : w.x - 1
    return x > w.x + 0.2 ? 1 : -1
  }
  protected carries(w: Walker, x: number, y: number) {
    const g = this.view.g
    const t = this.clock
    const what = w.job?.what
    const [X, Y] = [Math.round(x), Math.round(y)]
    if (what === 'grave' && w.path.length) { stick(g, bier(), X + 8, Y + 2); return }
    if (what === 'water' && w.working) { g.drawImage(pic('=pail'), X + 9, Y - 2, 10, 10); g.fillStyle = 'rgb(110,154,236)'; for (let k = 0; k < 6; k++) { const q = (t * 1.6 + k / 6) % 1; g.fillRect(X + 16 + Math.round(q * 4), Y + 5 + Math.round(q * q * 10), 2, 2) } return }
    if (what === 'watering') { g.drawImage(pic('=pail'), X + 9, Y - 2, 10, 10); if (w.working) { g.fillStyle = 'rgb(110,154,236)'; for (let k = 0; k < 6; k++) { const q = (t * 1.6 + k / 6) % 1; g.fillRect(X + 16 + Math.round(q * 4), Y + 5 + Math.round(q * q * 10), 2, 2) } } return }
    if (!what || !/hunt|raid|fell|hack|rid|retake|stake|chop|pry/.test(what)) return
    const arms = what === 'raid' ? (w.job!.cap === 1 ? 'torch' : 'axe') : what === 'retake' ? (w.who % 2 ? 'torch' : 'axe') : what === 'hunt' && w.job!.slot === 2 ? 'bow' : what === 'stake' && w.path.length ? '' : 'axe'
    if (!arms) return
    const way = this.facing(w)
    g.save()
    if (way > 0) { g.translate(2 * X + 16, 0); g.scale(-1, 1) }
    const line = (a: number, b: number, c: number, d: number, col: string, z = 2) => { const n = Math.max(1, Math.hypot(c - a, d - b)); g.fillStyle = col; for (let i = 0; i <= n; i++) g.fillRect(Math.round(X + a + ((c - a) * i) / n), Math.round(Y + b + ((d - b) * i) / n), z, z) }
    if (arms === 'torch') {
      line(11, 11, 13, 4, 'rgb(120,78,52)')
      g.drawImage(pic(`A${(Math.floor(t * 4) + w.who) % 2},18`), X + 8, Y - 5, 11, 11)
      this.view.lamp(X + 8, Y - 2, 52, 0.95)
    } else if (arms === 'bow') {
      g.fillStyle = 'rgb(190,140,90)'
      for (let k = -5; k <= 5; k++) g.fillRect(Math.round(X - 1 - Math.sqrt(25 - k * k) * 0.8), Math.round(Y + 8 + k * 1.4), 2, 2)
      const q = (t * 0.7 + w.who * 0.37) % 1
      // One arrow after another.
      if (w.working && q > 0.6) { const far = (q - 0.6) * 2.5 * 44; line(-6 - far, 8 - far * 0.35, -15 - far, 8 - far * 0.42, 'rgb(236,240,250)', 1) } else line(-7, 8, 3, 8, 'rgb(236,240,250)', 1)
    } else {
      const beat = w.working && !w.path.length ? (t * 1.7 + w.who * 0.31) % 1 : 0.2
      const up = beat < 0.55
      const [ax, ay, hx, hy] = up ? [-1, 1, 3, 9] : [-6, 9, 3, 9]
      line(hx, hy, ax, ay, 'rgb(178,124,78)')
      for (const [a, b, c, d, col] of (up ? [[-4, -3, 6, 5, 'rgb(20,18,30)'], [-3, -2, 4, 3, 'rgb(222,230,246)'], [-3, -2, 1, 3, 'rgb(255,255,255)']] : [[-2, -3, 5, 6, 'rgb(20,18,30)'], [-1, -2, 3, 4, 'rgb(222,230,246)'], [-1, 1, 3, 1, 'rgb(255,255,255)']]) as [number, number, number, number, string][]) { g.fillStyle = col; g.fillRect(X + ax + a, Y + ay + b, c, d) }
      if (!up) {
        const q = (beat - 0.55) / 0.45
        g.fillStyle = `rgba(255,255,255,${0.5 * (1 - q)})`
        for (let k = 0; k < 9; k++) { const a = -1.9 - k * 0.17; g.fillRect(Math.round(X + 5 + Math.cos(a) * 12), Math.round(Y + 8 + Math.sin(a) * 10), 2, 2) }
        for (let k = 0; k < 6; k++) { g.fillStyle = k % 2 ? 'rgb(190,224,96)' : 'rgb(226,180,110)'; g.fillRect(Math.round(X + ax - 6 - noise('ch', w.who, k) * 14 * q), Math.round(Y + ay - 6 + noise('ci', w.who, k) * 14 + q * q * 8), 2, 2) }
      }
    }
    g.restore()
  }

  // ---- What's in the air ----------------------------------------------------------------------------
  private weather(v: Valley, g: CanvasRenderingContext2D, t: number, dt: number) {
    const w = v.wild!
    const { crew } = this
    if (this.haze > 0.01 && (w.pollen || this.haze > 0)) {
      // It rolls off the tree and over the houses, as thick as snow.
      const p = w.pollen
      const q = p ? Math.max(0, Math.min(1, (crew.soft - p.from) / 30)) : 1
      const way = p?.way ?? 1
      const mid = this.plan.heart[0] * 16 + way * q * PW * 0.7
      g.globalAlpha = Math.min(1, this.haze * 1.2)
      for (let k = 0; k < 34; k++) { const s = pollen(k); const drift = t * (5 + (k % 5)); const x = mid + (noise('px', k) - 0.5) * 420 + Math.sin(t * 0.3 + k) * 14 + ((drift + k * 37) % 60) * way - 30 * way; const y = 80 + noise('py', k) * 270 + Math.sin(t * 0.5 + k * 2) * 8; stick(g, s, Math.round(x / 2) * 2, Math.round(y / 2) * 2) }
      g.globalAlpha = 1
    }
    if (this.gloom > 0.01) {
      g.fillStyle = `rgba(8,8,30,${0.4 * this.gloom})`
      g.fillRect(0, 0, PW, PH)
      g.globalAlpha = Math.min(1, this.gloom * 1.2)
      for (let k = 0; k < 26; k++) { const r = 26 + (k % 4) * 6; const p = this.puff(r, [66, 66, 102]); const x = ((noise('cx', k) * (PW + 120) + t * (3 + (k % 3))) % (PW + 120)) - 60; g.drawImage(p, Math.round(x) - r, Math.round(noise('cy', k) * 34 - 30 * (1 - this.gloom)) - r) }
      g.globalAlpha = 1
      g.fillStyle = 'rgba(150,170,226,.7)'
      for (let k = 0; k < 200 * this.gloom; k++) { const y = (t * (220 + (k % 5) * 26) + k * 71) % (PH + 20); const x = (k * 97 - y * 0.3 + PW * 2) % PW; const n = 4 + (k % 3) * 2; if (y < 20) continue; g.fillRect(Math.round(x), Math.round(y), 1, n); g.fillRect(Math.round(x) - 1, Math.round(y) + n, 1, n) }
    }
    for (const b of w.storm?.bolts ?? []) {
      if (crew.soft < b.hour && v.hour < b.hour + 1) continue
      const age = (this.struck.get(b.hour) ?? -dt) + dt
      this.struck.set(b.hour, age)
      if (age < 5) this.bolt(b.i, b.hour, age, t, [150, 150, 236])
    }
    if (!w.storm && this.gloom < 0.05) this.struck.clear()
    // Snow, but not much, and leaves in autumn.
    const cold = frost(v, crew.soft)
    if (cold > 0.1) { g.fillStyle = 'rgba(255,255,255,.85)'; for (let k = 0; k < 70 * cold; k++) { const y = (t * (14 + (k % 5) * 4) + noise('wy', k) * PH) % PH; g.fillRect(Math.round(noise('wx', k) * PW + Math.sin(t * 0.6 + k) * 6), Math.round(y), k % 3 ? 2 : 3, k % 3 ? 2 : 3) } }
    const [fall, heavy] = [autumn(v, crew.soft) * (cold < 0.3 ? 1 : 0), this.leaves]
    if (fall > 0.3 || heavy > 0) for (let k = 0; k < 26 * fall + 90 * heavy; k++) { const q = (t * (0.05 + (k % 5) * 0.012) + noise('ly', k)) % 1; const from = heavy > 0.1 && k > 25 ? this.plan.heart[0] * 16 + (noise('lx', k) - 0.5) * 220 : noise('lx', k) * PW; g.fillStyle = k % 3 ? 'rgb(226,164,70)' : 'rgb(196,96,48)'; g.fillRect(Math.round(from + Math.sin(q * 14 + k) * 10 + q * 40), Math.round(70 + q * (PH - 80)), 3, 2) }
    if (w.flows.length) this.eruption(g, t)
    else if (w.end === 'fire' && w.ember > 0.72) this.smoke(g, 27 * 16, 10, t, 0.3 + (w.ember - 0.72) * 2, [110, 102, 114], 5)
  }
  /** The mountain, awake. */
  private eruption(g: CanvasRenderingContext2D, t: number) {
    const [x, y] = [27 * 16, 10]
    // Smoke rolls out both ways along the mountains, and never stops coming.
    for (let k = 0; k < 44; k++) {
      const q = (t * 0.06 + noise('ep', k)) % 1
      const r = Math.round((8 + q * 26) / 2) * 2
      const way = k % 2 ? 1 : -1
      const p = this.puff(r, [84, 68, 78])
      g.globalAlpha = Math.min(1, q * 8, (1 - q) * 3)
      g.drawImage(p, Math.round((x + way * (q ** 0.8 * (120 + noise('ew', k) * 240))) / 2) * 2 - r, Math.round((22 - Math.sin(q * 2.6) * 26 + noise('eh', k) * 14) / 2) * 2 - r)
    }
    g.globalAlpha = 1
    // And fire runs down its face.
    for (const [z, c] of [[8, 1], [4, 2], [2, 3]]) for (const [a, long] of [[-10, 40], [0, 52], [9, 34]]) for (let k = 0; k < long; k += 2) { if (c === 3 && smooth('lf', (k - t * 14) / 8, a, 1) < 0.5) continue; g.fillStyle = HEAT[c]; g.fillRect(x + a + Math.round(Math.sin(k * 0.3 + a) * 1.5) * 2 + Math.round((a * k) / 40) - z / 2, 14 + k, z, 2) }
    for (let k = 0; k < 60; k++) {
      const q = (t * (0.35 + (k % 4) * 0.06) + noise('ek', k)) % 1
      const a = -Math.PI * (0.14 + noise('ea', k) * 0.72)
      const r = 26 + noise('er', k) * 96
      const [u, w] = [x + Math.cos(a) * r * q * 1.3, y + Math.sin(a) * r * q * 0.8 + q * q * 130]
      for (let j = 0; j < 3; j++) { g.fillStyle = j ? `rgba(226,96,36,${(1 - q) * (0.7 - j * 0.2)})` : `rgba(255,220,120,${1 - q * 0.6})`; g.fillRect(Math.round(u - Math.cos(a) * j * 4), Math.round(w - j * 3), j ? 4 : 5, j ? 4 : 5) }
    }
    this.view.lamp(x, 30, 190, 1)
  }

  /** What the side panel shows: the tree, as big as it has got. */
  portrait(v: Valley): Pic {
    const mood = this.mood(v)
    if (v.stones < 40 && !v.wild!.end) return gardenView(this.crew.share()).pic
    return portrait(progress(v), v.phase === 'after' && v.wild!.end === 'fire' ? 'dead' : mood).pic
  }
}
