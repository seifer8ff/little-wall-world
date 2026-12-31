import { noise } from '../core/rng'
import { H, TOP, W, at, ring, type Cell } from '../wonders/land'
import { doorOf, lotOf } from './golden'
import { raging } from './blaze'
import { Brigade, type Hand, type Ways } from './brigade'
import { Snowfolk } from './snowfolk'
import { STACK, Woodfolk } from './woodfolk'
import { PACE, PATIENCE, STORE, abed, fieldKey, graveKey, houseKey, lookOf, patchKey, stores, tornKey } from './crew'
import { alarmed, front, mist, rough, spoutAt } from './perils'
import { STEPS, bared, blow, ebbing, galing, lifts, planOf, plucked } from './sea'
import { struck, tip, type SeaPlan, type Isle } from './sea-plan'
import { DAY, LONG, crop, famished, harsh, hauling, hunger, isSick, living, snow, years, type House, type Valley } from './sim'

/**
 * The people of the age of water. As on land, nothing is shown until one of
 * them has gone and done it. They walk on planks and gardens. Over water they
 * go by boat, and every boat is a real one: it stays where it was left.
 */
export interface Boat { x: number; y: number; /** Who is in it, or who is coming for it. */ who: number | null; sail: boolean; /** Lying on the sea bed. */ aground: boolean; /** Being dragged here. */ to?: Cell; /** Thrown there, through the air. */ thrown?: boolean }
export interface Sailor extends Hand {
  who: number
  look: number
  x: number
  y: number
  path: Cell[]
  /** How each step of the path is made. */
  how: Way[]
  job: Task | null
  busy: number
  working: boolean
  hidden: boolean
  ill: boolean
  down: boolean
  boat: Boat | null
  swims: boolean
  leaving?: boolean
  /** Gone from this place for good, over the edge of the map. */
  going?: boolean
  /** Can't find the way home in the fog. */
  lost?: boolean
  /** Seconds since the waterspout picked them up, or since something threw them, and where to. */
  whirled?: number
  tossed?: { from: Cell; to: Cell; t: number; high: number }
  /** Others in the same boat. */
  crew?: number[]
  load?: 'in' | 'home' | 'stone' | 'log'
  /** How many more times they'll swim off somewhere before they've had enough. */
  dips?: number
  sacks?: number
}
type Way = 'foot' | 'boat' | 'swim'
type What = 'plank' | 'house' | 'patch' | 'field' | 'grave' | 'boat' | 'weave' | 'soil' | 'plant' | 'span' | 'raise' | 'strip' | 'lift' | 'pull' | 'cut' | 'stack' | 'tend' | 'fish' | 'gather' | 'store' | 'fetch' | 'eat' | 'pick' | 'queue' | 'sit' | 'stroll' | 'beacon' | 'glean' | 'swim' | 'salvage' | 'stash' | 'scrap'
/** A tree trunk, adrift from somewhere. */
export interface Drift { x: number; y: number; id: number; /** Whoever is on their way to it. */ who: number | null }
interface Task { key: string; x: number; y: number; takes: number; what: What; /** Must they stand on it, or is beside it near enough? */ on: boolean; slot?: number }

export const plankKey = (i: number, hour: number) => `d${i}:${hour}`
const liftKey = (i: number) => `u${i}`
const stripKey = (plot: number) => `s${plot}`
const pullKey = (i: number) => `q${i}`
export const isleKey = (n: number, part: 'w' | 'e' | 'g', k: number) => `${part}${n}:${k}`
export const spanKey = (n: number, k: number) => `b${n}:${k}`
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const N = W * H
const NO = new Set<number>()
/** The most boats there can ever be. */
const MOST = 26

export class Sailors {
  workers: Sailor[] = []
  boats: Boat[] = []
  private readonly ways: Ways<Sailor> = {
    hands: () => this.workers,
    // No boat gets through the ice.
    walk: (w, to) => this.go(w, to, true, w.ablaze !== undefined) && !(snow(this.now!) > 0.5 && !w.boat && w.how.includes('boat') && (w.path = [], w.how = [], true)),
    move: (w, dt, pace) => { this.move(w, dt, w.boat ? pace * 0.7 : pace) },
    drop: (w) => this.drop(w),
    banks: () => [...this.planks].map((i): Cell => [i % W, Math.floor(i / W)]).filter(([x, y]) => SIDES.some(([a, b]) => x + a >= 0 && x + a < W && y + b < H && this.float[at(x + a, y + b)])),
    pools: () => { const out: Cell[] = []; for (let i = TOP * W; i < N; i++) if (this.float[i] && !this.foot[i] && !this.boats.some((b) => at(Math.max(0, Math.min(W - 1, Math.round(b.x))), Math.round(b.y)) === i)) out.push([i % W, Math.floor(i / W)]); return out },
    bears: (i) => this.bears(this.now!, i),
    stands: (i) => this.foot[i] === 1,
    out: (id, plot) => { const v = this.now!; if (!living(v).some((p) => p.id === id)) return null; const w = this.enter(v, id, false); const c: Cell = [v.plots[plot].x, v.plots[plot].y + 2]; if (this.foot[at(...c)]) [w.x, w.y] = c; return w },
    loose: (w) => !w.boat,
    rename: (w, id) => { w.who = id; if (w.boat) w.boat.who = id },
    ice: () => { const out: Cell[] = []; for (let i = TOP * W; i < N; i++) if (this.float[i] && !this.foot[i]) out.push([i % W, Math.floor(i / W)]); return out },
    doors: () => this.doors(this.now!).filter((c) => this.foot[at(...c)]),
    waiting: () => this.jobs.reduce((n, j) => n + (this.taken.has(j.key) || this.done.has(j.key) ? 0 : 1), 0),
    rest: (v, w) => this.asleep(v, w.who) || blow(v) > 0.3 || harsh(v) > 0.72 || alarmed(v) || rough(v),
    sandy: false,
  }
  /** Whoever is fighting a fire, or on fire, and whoever is out in the snow. */
  readonly brigade: Brigade<Sailor> = new Brigade<Sailor>(this.ways)
  readonly woodfolk: Woodfolk<Sailor> = new Woodfolk<Sailor>(this.ways)
  readonly snowfolk: Snowfolk<Sailor> = new Snowfolk<Sailor>(this.ways, this.woodfolk)
  private now: Valley | null = null
  private done = new Set<string>()
  private waiting = new Map<string, number>()
  private taken = new Set<string>()
  private begun = new Map<string, number>()
  private rested = new Map<string, number>()
  private clock = 0
  private looked = -1
  private hour = 0
  private jobs: Task[] = []
  byHand = 0
  hurried = 0
  slow = 1
  dark = 0
  haste = 1
  stock = 0
  /** Kelp that has been eaten, until it grows back. */
  picked = new Set<number>()
  private lean = -999
  regrown = false
  private alarm = false
  private roofs = 0
  /** Tiles that can be walked on, and tiles a boat can cross. A footbridge is both. */
  foot = new Uint8Array(N)
  float = new Uint8Array(N)
  /** Planks that are down. */
  planks = new Set<number>()
  onLoss: (w: Sailor, how: 'dies' | 'swept') => void = () => {}
  onDig: (x: number, y: number) => void = () => {}
  private plan!: SeaPlan
  /** True once anybody has set sail, or set out over the sea bed. */
  sailed = false

  /** Is there something here, planks or a garden or a house against the pyramid, and not just water? */
  bears(v: Valley, i: number): boolean {
    if (this.planks.has(i)) return true
    if (v.farms.some((f, n) => f.cells.some((c, k) => at(...c) === i && this.done.has(fieldKey(n, k)) && !this.pulled(i)))) return true
    return v.houses.some((h) => { const p = v.plots[h.plot]; const [x, y] = [(i % W) - p.x, Math.floor(i / W) - p.y]; return x >= 0 && x < 2 && y >= 0 && y < 2 && this.house(houseKey(h.plot, h.since)) === 1 })
  }
  has(key: string) { return this.done.has(key) }
  /** Nothing of this age is laid in streets. */
  golden(_i: number) { return false }
  house(key: string) {
    if (this.done.has(key)) return 1
    const from = this.begun.get(key)
    if (from === undefined) return this.rested.get(key) ?? -1
    return Math.min(1, (this.clock - from) / (3 * this.slow))
  }
  /** Has this house been taken down for the gardens? */
  stripped(plot: number) { return this.done.has(stripKey(plot)) }
  lifted(i: number) { return this.done.has(liftKey(i)) }
  pulled(i: number) { return this.done.has(pullKey(i)) }
  /** How far along an island is: woven, covered with soil, and planted, each from 0 to 1. */
  isle(n: number): [number, number, number] {
    const { cells } = this.plan.isles[n]
    const part = (p: 'w' | 'e' | 'g') => cells.reduce((m, _, k) => m + (this.done.has(isleKey(n, p, k)) ? 1 : 0), 0) / cells.length
    return [part('w'), part('e'), part('g')]
  }
  span(n: number): number { const { cells } = this.plan.spans[n]; return cells.reduce((m, _, k) => m + (this.done.has(spanKey(n, k)) ? 1 : 0), 0) / cells.length }

  /** What a wave or a storm tore out of an island is to be woven, filled and planted again. */
  private undo(v: Valley) {
    for (const [i, hour] of v.broken ?? []) if (!this.done.has(tornKey(i, hour))) {
      this.done.add(tornKey(i, hour))
      this.plan.isles.forEach((o, n) => { const k = o.cells.findIndex((c) => at(...c) === i); if (k >= 0) for (const part of ['w', 'e', 'g'] as const) this.done.delete(isleKey(n, part, k)) })
    }
  }
  /** Has some of what was torn up in this hour been woven again? */
  relaid(v: Valley, hour: number) { return !!v.broken?.some(([i, h]) => h === hour && this.done.has(tornKey(i, h)) && this.plan.isles.some((o, n) => { const k = o.cells.findIndex((c) => at(...c) === i); return k >= 0 && this.done.has(isleKey(n, 'w', k)) })) }

  // ---- The map as it is now ------------------------------------------------
  private survey(v: Valley) {
    const { plan, foot, float } = this
    this.sea = null
    this.undo(v)
    foot.fill(0)
    float.fill(0)
    this.planks.clear()
    for (const [i, hour] of v.sea!.planks) if (this.done.has(plankKey(i, hour)) && !this.done.has(liftKey(i))) { this.planks.add(i); foot[i] = 1 }
    // What is torn up stays until the wave or the waterspout is seen to reach it.
    if (rough(v)) for (const i of v.sea!.torn) if (this.stood.has(i) && !this.hits.has(i)) { this.planks.add(i); foot[i] = 1 }
    this.stood = new Set(this.planks)
    for (let i = TOP * W; i < N; i++) {
      const [x, y] = [i % W, Math.floor(i / W)]
      if (foot[i] || (v.fell === null && tip(v.old!, x, y)) || (v.stones > 0 && ring(v.site, x, y) === 0)) continue
      float[i] = 1
    }
    v.farms.forEach((f, n) => f.cells.forEach((c, k) => { if (this.done.has(fieldKey(n, k)) && !this.done.has(pullKey(at(...c)))) float[at(...c)] = 0 }))
    plan.isles.forEach((o, n) => o.cells.forEach((c, k) => { if (this.done.has(isleKey(n, 'w', k))) { foot[at(...c)] = 1; float[at(...c)] = 0 } }))
    plan.spans.forEach((s, n) => { if (this.span(n) === 1) for (const c of s.cells) if (!(v.stones > 0 && ring(v.site, ...c) === 0)) foot[at(...c)] = 1 })
    if (ebbing(v)) for (let i = TOP * W; i < N; i++) if (float[i] && bared(v, i)) { float[i] = 0; foot[i] = 1 }
    for (const b of this.boats) b.aground = ebbing(v) && !float[at(Math.max(0, Math.min(W - 1, Math.round(b.x))), Math.round(b.y))]
  }
  /** Open water that boats can reach from the quarry, and so from anywhere. */
  private reach(): Set<number> { return (this.sea ??= this.spread()) }
  private sea: Set<number> | null = null
  private spread(): Set<number> {
    const from = at(...this.plan.quarry[0])
    if (!this.float[from]) return NO
    const seen = new Set([from])
    for (const i of seen) for (const [dx, dy] of SIDES) { const [x, y] = [(i % W) + dx, Math.floor(i / W) + dy]; if (x >= 0 && x < W && y >= TOP && y < H && this.float[at(x, y)]) seen.add(at(x, y)) }
    return seen
  }
  /** Water beside planks or a garden, where a boat can be tied up. */
  private moorings(): number[] {
    const busy = new Set(this.boats.map((b) => (b.to ? at(...b.to) : at(Math.max(0, Math.min(W - 1, Math.round(b.x))), Math.round(b.y)))))
    return [...this.reach()].filter((i) => !busy.has(i) && !this.foot[i] && SIDES.some(([dx, dy]) => { const [x, y] = [(i % W) + dx, Math.floor(i / W) + dy]; return x >= 0 && x < W && y >= TOP && y < H && this.foot[at(x, y)] && !this.float[at(x, y)] }))
      .sort((a, b) => noise('moor', a) - noise('moor', b))
  }

  /** A boat left where planks now lie, or shut in by them, is dragged over to open water. */
  private haulOut(v: Valley, dt: number) {
    if (ebbing(v) && !this.boats.some((b) => b.thrown)) return
    for (const b of this.boats) {
      if (b.who !== null || (ebbing(v) && !b.thrown)) continue
      if (!b.to) {
        const i = at(b.x, b.y)
        if (this.reach().has(i) && !this.solid(i)) continue
        const to = this.moorings().sort((p, q) => Math.hypot((p % W) - b.x, Math.floor(p / W) - b.y) - Math.hypot((q % W) - b.x, Math.floor(q / W) - b.y))[0]
        if (to === undefined) continue
        b.to = [to % W, Math.floor(to / W)]
      }
      const [x, y] = b.to
      const far = Math.hypot(x - b.x, y - b.y)
      const pace = dt * (b.thrown ? 5 : 1.2)
      if (far <= pace) { [b.x, b.y] = b.to; b.to = undefined; b.thrown = false } else { b.x += ((x - b.x) / far) * pace; b.y += ((y - b.y) / far) * pace }
    }
  }
  private solid(i: number) { return this.foot[i] === 1 && !this.float[i] }

  // ---- What there is to do -------------------------------------------------
  private lifting: { hour: number; list: ReturnType<typeof lifts> } | null = null
  private wanted(v: Valley, past = false): Task[] {
    const out: Task[] = []
    const { plan } = this
    const sea = v.sea!
    const add = (what: What, key: string, [x, y]: Cell, takes: number, on = false) => {
      if (this.done.has(key)) return false
      out.push({ key, x, y, takes, what, on })
      return true
    }
    const graves = () => v.yard.forEach((_, k) => add('grave', graveKey(k), v.graves[k], 1))
    /** Has the town been turned into gardens, or is it being? */
    const gardens = v.phase !== 'grow' && v.phase !== 'build'
    if (gardens && v.phase !== 'gold' && !past) return out
    if (famished(v) && !past) { graves(); return out }
    if (sea.fog && v.hour >= sea.fog.peak && !past) for (const [k, c] of this.beacons.entries()) add('beacon', `f${sea.fog.from}:${k}`, c, 1.2)
    if ((galing(v) || rough(v) || raging(v)) && !past) return out
    let open = 0
    for (const [i, hour] of sea.planks) if ((past || open < 9) && add('plank', plankKey(i, hour), [i % W, Math.floor(i / W)], 0.5)) open++
    /** Does this house stand on that island? */
    const on = (o: Isle, h: House) => { const { spot } = lotOf(v, h.plot)!; return o.homes.some(([a, b]) => o.x + a === spot[0] && o.y + b === spot[1]) }
    for (const h of v.houses) {
      if (lotOf(v, h.plot)) continue
      const p = v.plots[h.plot]
      const key = houseKey(h.plot, h.since)
      if (past || ([[0, 0], [1, 0], [0, 1], [1, 1], [0, 2]].every(([a, b]) => this.planks.has(at(p.x + a, p.y + b))) || (h.plot === 0 && v.fell === null))) add('house', key, [p.x, p.y + 2], 3, true)
      if (!h.worn && v.again) add('patch', patchKey(h.plot, v.again), [p.x, p.y + 2], 2, true)
    }
    v.farms.forEach((f, n) => { if (f.opened !== null) for (let k = 0, m = 0; k < f.cells.length && k <= (v.hour - f.opened) / 3 && m < 2; k++) if (add('field', fieldKey(n, k), f.cells[k], 0.8)) m++ })
    graves()
    plan.isles.forEach((o, n) => {
      const begun = sea.begun[n] !== null || (gardens && v.rings >= sea.turns[n])
      if (!begun) return
      // Woven from one side to the other, then earth, then plants.
      for (const [what, part, takes] of [['weave', 'w', 0.8], ['soil', 'e', 0.7], ['plant', 'g', 0.6]] as const) {
        let m = 0
        o.cells.forEach((c, k) => { if (m < (past ? 99 : 13) && add(what, isleKey(n, part, k), c, takes)) m++ })
        if (m) return
      }
      for (const h of v.houses) if (lotOf(v, h.plot) && on(o, h)) add('raise', houseKey(h.plot, h.since), doorOf(v, h.plot), 3, true)
    })
    if (!gardens) return out
    const ready = (n: number) => n < 0 || plan.isles[n].cells.every((_, k) => this.done.has(isleKey(n, 'w', k)))
    // A bridge goes up as soon as there's something to join, so the rest can come on foot.
    plan.spans.forEach((s, n) => { if (ready(s.from) && ready(s.to) && !s.cells.some((c) => this.planks.has(at(...c)))) { let m = 0; s.cells.forEach((c, k) => { if (m < (past ? 99 : 4) && add('span', spanKey(n, k), c, 0.6)) m++ }) } })
    if (!this.lifting || this.lifting.hour !== v.sea!.planks.length) this.lifting = { hour: v.sea!.planks.length, list: lifts(v) }
    for (const l of this.lifting.list) {
      if (v.rings < l.step) continue
      if (l.plot >= 0 && add('strip', stripKey(l.plot), [v.plots[l.plot].x, v.plots[l.plot].y + 2], 2)) continue
      let m = 0
      for (const i of [...l.tiles].reverse()) if (m < (past ? 999 : 7) && add('lift', liftKey(i), [i % W, Math.floor(i / W)], 0.4)) m++
    }
    v.farms.forEach((f, n) => { if (f.opened !== null && v.rings >= plucked(v, n)) for (const c of f.cells) add('pull', pullKey(at(...c)), c, 0.5) })
    return out
  }

  catchUp(v: Valley, _golden: unknown = null, jump = true) {
    this.plan = planOf(v)
    if (jump) {
      this.brigade.skip(v)
      this.stock = Math.round(stores(v))
      this.picked.clear()
      this.regrown = false
      if (hunger(v) > 0.3) for (const c of this.plan.kelp.slice(0, Math.round(this.plan.kelp.length * hunger(v) * 0.7))) this.picked.add(at(...c))
      for (const w of this.workers) w.load = undefined
    }
    this.survey(v)
    for (let more = this.wanted(v, true); more.length; more = this.wanted(v, true)) for (const j of more) this.done.add(j.key)
    this.survey(v)
    if (jump) { this.now = v; this.snowfolk.skip(v); this.woodfolk.skip(v); this.drifts = [] }
    this.waiting.clear()
    this.taken.clear()
    this.begun.clear()
    this.rested.clear()
    this.jobs = []
    for (const w of this.workers) { w.dips = undefined; w.chore = w.timber = undefined; w.whirled = w.tossed = undefined; w.lost = false; w.job = null; w.working = false; w.busy = 0; w.path = []; w.how = [] }
    if (!jump) return
    // The boats are tied up here and there.
    if (this.workers.some((w) => !w.hidden && !this.foot[at(Math.round(Math.max(0, w.x)), Math.round(w.y))])) this.workers = []
    this.boats = []
    this.stood.clear()
    this.hits.clear()
    this.soft = v.hour
    if (v.sea!.fog && v.hour >= v.sea!.fog.peak) { this.lightUp(v); this.beacons.forEach((_, k) => this.done.add(`f${v.sea!.fog!.from}:${k}`)) }
    if (!ebbing(v)) for (const i of this.moorings().slice(0, this.fleet(v))) this.boats.push({ x: i % W, y: Math.floor(i / W), who: null, sail: noise('sail', i) < 0.35, aground: false })
    this.survey(v)
    // They came on rafts, and most of them mean to sail on.
    if (v.hour - v.founded! < 5 && !v.sea!.left.length) this.sailed = false
    if (this.boats.length) this.launched = Math.max(this.launched, this.boats.length)
  }
  private launched = 0
  private fleet(v: Valley) { return v.phase === 'gold' ? Math.min(18, 8 + Math.floor(v.rings * 3)) : Math.min(12, 3 + Math.floor(living(v).length / 6)) }

  // ---- Getting about -------------------------------------------------------
  /**
   * The quickest way there, on foot and by whatever boats are lying about.
   * `must` is for when they have to go, and will swim if there's no other way.
   * `on` is false if a tile beside it will do.
   */
  private go(w: Sailor, [gx, gy]: Cell, on: boolean, must = false, swim = false, through = false): boolean {
    // Children at play go on foot, and leave the boats alone.
    const rows = this.workers.includes(w)
    if (!swim && rows) this.letGo(w)
    const free = new Map<number, Boat>()
    // Someone on fire doesn't stop for a boat.
    if (rows && w.ablaze === undefined) for (const b of this.boats) if (b.who === null && !b.aground && !b.to) free.set(at(b.x, b.y), b)
    const goal = at(gx, gy)
    const heat = this.brigade.hot
    const near = (i: number) => i === goal || (!on && Math.abs((i % W) - gx) + Math.abs(Math.floor(i / W) - gy) === 1)
    const from = at(Math.max(0, Math.min(W - 1, Math.round(w.x))), Math.max(TOP, Math.min(H - 1, Math.round(w.y))))
    BACK.fill(-2)
    const start = from + (w.boat ? N : 0)
    BACK[start] = -1
    OPEN[0] = start
    let end = 1
    let found = -1
    for (let n = 0; n < end; n++) {
      const s = OPEN[n]
      const sailing = s >= N
      const i = sailing ? s - N : s
      if (near(i) && (this.foot[i] || sailing || swim) && !(on && sailing && this.foot[i])) { found = s; break }
      const x = i % W
      const y = Math.floor(i / W)
      for (const [dx, dy] of Math.abs(gx - x) > Math.abs(gy - y) ? SIDES : TALL) {
        const [a, b] = [x + dx, y + dy]
        if (a < 0 || a >= W || b < TOP || b >= H) continue
        const j = at(a, b)
        const reach = (t: number) => { if (BACK[t] === -2) { BACK[t] = s; OPEN[end++] = t } }
        if (this.foot[j] && (through || !heat[j] || j === goal || heat[from])) reach(j)
        if (this.float[j] && (sailing || (!this.foot[j] && free.has(j)))) reach(j + N)
        if (swim && this.float[j]) reach(j)
      }
    }
    // Through the flames, if that's the only way.
    if (found < 0 && !through && this.now?.blaze) return this.go(w, [gx, gy], on, must, swim, true)
    // Nobody swims anywhere if they can help it. They build themselves something to cross on.
    if (found < 0) return must && !swim && (this.peril(w) || !this.raft(w) ? this.go(w, [gx, gy], on, true, true) : true)
    w.path = []
    w.how = []
    for (let s = found; s !== start; s = BACK[s]) { const i = s >= N ? s - N : s; w.path.unshift([i % W, Math.floor(i / W)]); w.how.unshift(s >= N ? 'boat' : this.foot[i] ? 'foot' : 'swim') }
    // The boat they mean to take is theirs from now on.
    if (!w.boat) { const k = w.how.indexOf('boat'); if (k >= 0) { const b = free.get(at(...w.path[k])); if (b) b.who = w.who } }
    return true
  }
  /** Is this no time to be building boats? */
  private peril(w: Sailor) { const v = this.now; return !v || w.swims || w.ablaze !== undefined || !!w.boat || blow(v) > 0.3 || alarmed(v) || rough(v) || v.groaned !== null && v.fell === null || this.boats.length > MOST }
  /** Cut off from where they want to be, with no boat in reach: they put one together at the water's edge. */
  private raft(w: Sailor): boolean {
    if (this.rafting(w)) return true
    const far = (i: number) => Math.hypot((i % W) - w.x, Math.floor(i / W) - w.y)
    for (const i of this.moorings().sort((a, b) => far(a) - far(b)).slice(0, 5)) {
      const to: Cell = [i % W, Math.floor(i / W)]
      if (!this.go(w, to, false)) continue
      w.job = { key: `r${this.clock.toFixed(2)}`, x: to[0], y: to[1], takes: 1.5, what: 'boat', on: false }
      w.working = false
      return true
    }
    return false
  }
  private rafting(w: Sailor) { return w.job?.what === 'boat' && w.job.key[0] === 'r' }
  private letGo(w: Sailor) { for (const b of this.boats) if (b.who === w.who && b !== w.boat) b.who = null }
  private drop(w: Sailor) {
    if (w.job) {
      const from = this.begun.get(w.job.key)
      if (from !== undefined) { this.rested.set(w.job.key, Math.min(1, (this.clock - from) / (3 * this.slow))); this.begun.delete(w.job.key) }
      this.taken.delete(w.job.key)
    }
    w.job = null
    w.working = false
    w.path = []
    w.how = []
    w.busy = 0
    this.letGo(w)
    for (const o of this.drifts) if (o.who === w.who) o.who = null
    w.chore = w.timber = undefined
    w.dips = undefined
  }

  /** Moves someone along their path. True when they've arrived. */
  private move(w: Sailor, dt: number, pace: number): boolean {
    let left = pace * dt
    while (left > 0 && w.path.length) {
      const [x, y] = w.path[0]
      const how = w.how[0]
      if (how === 'boat' && !w.boat) {
        const b = this.boats.find((o) => o.x === x && o.y === y && (o.who === w.who || o.who === null) && !o.aground && !o.to)
        // Somebody else has taken it, or it lies on the sand now.
        if (!b) { this.drop(w); w.busy = 0.5; return false }
        b.who = w.who
      }
      const far = Math.hypot(x - w.x, y - w.y)
      const speed = how === 'swim' ? 0.45 : 1
      if (far <= left * speed) {
        [w.x, w.y] = [x, y]
        left -= far / speed
        w.path.shift()
        w.how.shift()
        if (how === 'swim' && !w.swims) this.onSplash(x, y, true)
        w.swims = how === 'swim'
        if (how === 'boat') w.boat ??= this.boats.find((o) => o.who === w.who && o.x === x && o.y === y) ?? null
      } else {
        if (how !== 'boat' && w.boat) { [w.boat.x, w.boat.y] = [Math.round(w.x), Math.round(w.y)]; w.boat.who = null; w.boat = null }
        w.x += ((x - w.x) / far) * left * speed
        w.y += ((y - w.y) / far) * left * speed
        left = 0
      }
      if (w.boat) [w.boat.x, w.boat.y] = [w.x, w.y]
    }
    return !w.path.length
  }

  // ---- Everyday life -------------------------------------------------------
  private built(v: Valley) { return v.houses.filter((h) => !(h.burning !== undefined && v.blaze) && this.done.has(houseKey(h.plot, h.since)) && !this.stripped(h.plot)) }
  /** Every doorstep there is, old and new. */
  private doors(v: Valley): Cell[] {
    const out = this.built(v).map((h) => doorOf(v, h.plot))
    const good = out.filter((c) => this.foot[at(...c)])
    return good.length ? good : [this.plan.pot]
  }
  private shoreline(): Cell[] {
    const out: Cell[] = []
    for (let i = TOP * W; i < N; i++) if (this.foot[i]) out.push([i % W, Math.floor(i / W)])
    return out.length ? out : [this.plan.pot]
  }
  private near(cells: Cell[], w: Sailor) { return cells.reduce((a, b) => (Math.hypot(b[0] - w.x, b[1] - w.y) < Math.hypot(a[0] - w.x, a[1] - w.y) ? b : a)) }
  asleep(v: Valley, id: number): boolean { return !this.alarm && this.roofs > 0 && v.phase !== 'after' && abed(v, id, this.dark) }

  private task(w: Sailor, what: What, cell: Cell, takes: number, on = false, slot?: number): boolean {
    w.job = { key: '', x: cell[0], y: cell[1], takes, what, on, slot }
    if (this.go(w, cell, on)) return true
    w.job = null
    return false
  }
  private pick<T>(list: T[], w: Sailor, id: string): T { return list[Math.floor(noise(id, this.clock, w.who) * list.length)] }
  /** Where the shoals are swimming now, in tiles. Boats go out to them. */
  schools: Cell[] = []
  /** Open water a little way off, where the fish are. */
  private shoals(): Cell[] {
    const out: Cell[] = []
    // Never far from home: a few boat lengths off the nearest planks or garden.
    const home = new Uint8Array(N)
    for (let i = TOP * W; i < N; i++) if (this.foot[i]) for (let b = -4; b <= 4; b++) for (let a = -5; a <= 5; a++) { const [x, y] = [(i % W) + a, Math.floor(i / W) + b]; if (x >= 0 && x < W && y >= 0 && y < H) home[at(x, y)] = 1 }
    const close = this.roofs < 4
    const [px, py] = this.plan.pot
    for (const i of this.reach()) { const [x, y] = [i % W, Math.floor(i / W)]; if (!this.foot[i] && home[i] && y > TOP && !(close && Math.hypot(x - px, y - py) > 8) && x > 0 && x < W - 1 && !SIDES.some(([a, b]) => y + b < H && this.foot[at(x + a, y + b)])) out.push([x, y]) }
    // Beside a shoal, if one is near enough.
    const among = out.filter(([x, y]) => this.schools.some(([a, b]) => Math.hypot(a - x, b - y) < 2))
    return among.length ? among : out
  }
  private ripe(v: Valley): Cell[] { return v.farms.flatMap((f) => f.cells.filter((_, k) => { const c = crop(v, f, k); return typeof c === 'number' && c > 0.86 })) }

  /** Food is brought to the store as it comes in, and carried home as it's eaten. */
  private larder(v: Valley, w: Sailor): boolean {
    if (w.ill || !v.houses.length || v.phase === 'flood' || v.phase === 'after') return false
    const { store } = this.plan
    const front: Cell = [store.x + (w.who % 2), Math.min(H - 1, store.y + 1)]
    if (w.load === 'in') return this.task(w, 'store', front, 0.4)
    if (w.load === 'home') return this.task(w, 'eat', this.near(this.doors(v), w), 0.3)
    const want = stores(v)
    const coming = this.workers.filter((o) => o !== w && (o.job?.what === 'gather' || o.job?.what === 'fish' || o.load === 'in')).length
    const going = this.workers.filter((o) => o !== w && o.job?.what === 'fetch').length
    // Planks come before fish, as long as there's some food in the store.
    const short = this.stock > 2 && this.jobs.some((j) => (j.what === 'plank' || j.what === 'house') && !this.taken.has(j.key))
    if (coming < (short ? 1 : 4) && want - this.stock - coming > 0.6) {
      const grain = this.ripe(v)
      if (grain.length && noise('grain', this.clock, w.who) < 0.6) return this.task(w, 'gather', this.pick(grain, w, 'from'), 1)
      const sea = this.shoals()
      return sea.length > 0 && this.fair(v) && this.task(w, 'fish', this.pick(sea, w, 'cast'), 3)
    }
    if (going < 7 && this.stock - going - want > 0.6) return this.task(w, 'fetch', front, 0.5)
    return false
  }
  /** What the hungry do: strip the kelp, wait at the pot, or sit in a doorway. */
  private scrape(v: Valley, w: Sailor, luck: number): boolean {
    const bad = hunger(v)
    if (bad < 0.3 || !v.houses.length || v.phase === 'gold') return false
    if (luck < 0.62 && !w.ill) {
      const claimed = new Set(this.workers.flatMap((o) => (o.job?.what === 'pick' ? [at(o.job.x, o.job.y)] : [])))
      const left = this.plan.kelp.filter((c) => !this.picked.has(at(...c)) && !claimed.has(at(...c)))
      if (left.length) return this.task(w, 'pick', this.near(left, w), 1)
    }
    if (bad < 0.5 || this.stock - stores(v) > 2) return false
    const line = this.line().slice(0, Math.round(bad * 9))
    const slot = line.findIndex((_, k) => !this.workers.some((o) => o.job?.slot === k))
    if (slot >= 0 && luck < 0.9) return this.task(w, 'queue', line[slot], 3, true, slot)
    return bad > 0.6 && this.task(w, 'sit', this.near(this.doors(v), w), 7 + luck * 8, true)
  }
  /** Planks near the pot, nearest first. */
  private line(): Cell[] {
    const { pot, store } = this.plan
    return [...this.planks].map((i): Cell => [i % W, Math.floor(i / W)])
      .filter(([x, y]) => !(x === pot[0] && y === pot[1]) && !(x >= store.x && x < store.x + 2 && y >= store.y && y < store.y + 2))
      .sort((a, b) => Math.hypot(a[0] - pot[0], a[1] - pot[1]) - Math.hypot(b[0] - pot[0], b[1] - pot[1])).slice(0, 9)
  }

  private next(v: Valley, w: Sailor) {
    // Out of the water first, whatever else there is to do.
    if (w.swims && this.go(w, this.near(this.shoreline(), w), true, true)) return
    if (!w.load && !w.boat && (this.snowfolk.take(v, w) || this.woodfolk.take(v, w))) return
    const luck = noise('stroll', this.clock, w.who, w.x, w.y)
    if (!this.larder(v, w)) this.choose(v, w, luck)
  }
  private choose(v: Valley, w: Sailor, luck: number) {
    if (this.dark > 0.6) {
      if (v.phase !== 'gold') { const seats = this.line().slice(0, 6); if (seats.length && this.task(w, 'queue', this.pick(seats, w, 'seat'), 12 + luck * 30, true)) return }
      w.busy = 4 + luck * 8
      return
    }
    if (w.load === 'stone') { this.stack(v, w); return }
    if (w.load === 'log') { const pile = v.wood?.pile; if (pile && this.task(w, 'stash', pile, 0.8)) return; w.load = undefined }
    // Without wood nothing else gets done, so somebody always goes out for it first.
    if (this.woodfolk.stock < 4 && this.salvage(v, w)) return
    const mine = w.ill ? [] : this.jobs.filter((j) => !this.taken.has(j.key) && !this.done.has(j.key) && this.woodfolk.ready(v, j.what))
    if (mine.length) {
      const cost = (j: Task) => Math.hypot(j.x - w.x, j.y - w.y) - (this.waiting.get(j.key) ?? 0) * 1.2 - (j.what === 'house' || j.what === 'raise' ? 5 : j.what === 'plank' ? 4 : j.what === 'strip' ? 3 : 0)
      mine.sort((a, b) => cost(a) - cost(b))
      for (const job of mine.slice(0, 4)) {
        if (!this.woodfolk.by(v, w, job.what, () => this.go(w, [job.x, job.y], job.on))) continue
        this.taken.add(job.key)
        w.job = job
        this.woodfolk.sets(w, job)
        return
      }
      // Work that nobody has had a boat for in a long time is worth another boat.
      if (mine.some((j) => (this.waiting.get(j.key) ?? 0) > PATIENCE * 0.3 * this.slow)) {
        this.wants = this.clock
        // With no boat anywhere near, somebody builds one here, and the rest wait for it to come back.
        if (!this.peril(w) && this.boats.length < MOST && !this.workers.some((o) => o !== w && this.rafting(o) && Math.hypot(o.x - w.x, o.y - w.y) < 5) && this.raft(w)) return
      }
    }
    // The sea bed lies bare, with fish all over it. Nobody asks why.
    if (v.sea!.wave && !w.ill && !alarmed(v) && this.beds.length && luck < 0.8) { const [x, y] = this.pick(this.beds, w, 'bed'); if (Math.hypot(x - w.x, y - w.y) < 12 && this.task(w, 'glean', [x, y], 0.8, true)) return }
    if (this.scrape(v, w, luck)) return
    // Stone comes by boat, from the foot of the mountains.
    const cutters = this.workers.filter((o) => o !== w && (o.job?.what === 'cut' || o.load === 'stone')).length
    if (hauling(v) && !w.ill && this.fair(v) && cutters < Math.min(6, Math.ceil(living(v).length / 14)) && snow(v) < 0.4) { if (this.task(w, 'cut', this.pick(this.plan.quarry, w, 'cut'), 2.5, true)) return }
    if (this.bathe(v, w, luck) || this.salvage(v, w)) return
    const afloat = this.workers.filter((o) => o.boat || o.job?.what === 'fish').length
    if (luck < (v.phase === 'gold' ? 0.25 : 0.45) && !w.ill && afloat < Math.min(v.phase === 'gold' ? 7 : 5, this.boats.length / 2) && this.fair(v)) { const sea = this.shoals(); if (sea.length && this.task(w, 'fish', this.pick(sea, w, 'cast'), 6 + luck * 14)) return }
    if (v.phase === 'gold') {
      const paths = this.plan.isles.flatMap((o, n) => (this.done.has(isleKey(n, 'g', 0)) ? o.cells : []))
      if (paths.length && this.task(w, 'tend', this.pick(paths, w, 'walk'), 2 + luck * 5, true)) return
    }
    const plots = v.farms.flatMap((f, n) => (f.opened !== null ? f.cells.filter((c, k) => this.done.has(fieldKey(n, k)) && !this.pulled(at(...c))) : []))
    if (plots.length && luck < 0.75 && !w.ill && v.sea!.dry === 0) { if (this.task(w, 'tend', this.pick(plots, w, 'hoe'), this.slow > 1 ? 14 + luck * 40 : 2)) return }
    if (this.task(w, 'stroll', this.pick(this.doors(v), w, 'door'), 1.5 + luck * 4, true)) return
    if (this.task(w, 'stroll', this.pick(this.shoreline(), w, 'shore'), 1.5 + luck * 4, true)) return
    w.busy = 2
  }
  /** When somebody last couldn't get to their work for want of a boat. */
  private wants = -1e9
  onSplash: (x: number, y: number, big: boolean) => void = () => {}
  /** A fine day for it: calm, light and warm. */
  private balmy(v: Valley) { return this.fair(v) && snow(v) < 0.05 && this.dark < 0.35 && !this.alarm && hunger(v) < 0.3 && v.phase !== 'flood' }
  /** Off the end of the deck, just for fun. They stay close by, and swim about a while before they climb out. */
  private bathe(v: Valley, w: Sailor, luck: number): boolean {
    if (w.ill || w.boat || !this.balmy(v) || (this.slow === 1 && this.jobs.length > 4) || noise('dip', this.clock, w.who) > 0.1) return false
    if (this.workers.filter((o) => o.job?.what === 'swim').length >= Math.min(4, 1 + Math.floor(this.workers.length / 6))) return false
    if (!this.plunge(w, w.x, w.y, 7)) return false
    w.dips = 2 + Math.floor(luck * 4)
    return true
  }
  /** Swims to some open water near here, never far from something to hold on to. */
  private plunge(w: Sailor, x: number, y: number, r: number): boolean {
    const near = (i: number, d: number) => { for (let b = -d; b <= d; b++) for (let a = -d; a <= d; a++) { const [p, q] = [(i % W) + a, Math.floor(i / W) + b]; if (p >= 0 && p < W && q >= TOP && q < H && this.foot[at(p, q)]) return true } return false }
    const spots: Cell[] = []
    for (const i of this.reach()) { const [a, b] = [i % W, Math.floor(i / W)]; const d = Math.hypot(a - x, b - y); if (d > 0.8 && d < r && b > TOP && !this.foot[i] && near(i, 2) && !this.boats.some((o) => Math.hypot(o.x - a, o.y - b) < 1)) spots.push([a, b]) }
    if (!spots.length) return false
    const [a, b] = this.pick(spots, w, 'plunge')
    w.job = { key: '', x: a, y: b, takes: 3 + noise('float', this.clock, w.who) * 6, what: 'swim', on: true }
    if (this.go(w, [a, b], true, true, true) && w.how.filter((h) => h === 'swim').length < 6) return true
    w.job = null
    w.path = []
    w.how = []
    return false
  }
  /** Tree trunks that the current brings past. Somebody rows out for them, and that's where wood comes from here. */
  drifts: Drift[] = []
  private drifted = 0
  private salvage(v: Valley, w: Sailor): boolean {
    if (w.ill || !v.wood?.pile || this.woodfolk.stock > STACK - 3 || !this.fair(v) || this.workers.some((o) => o !== w && o.load === 'log')) return false
    const free = this.drifts.filter((o) => o.who === null && o.x >= 0 && o.x < W - 2)
    if (!free.length) return false
    const o = free.reduce((a, b) => (Math.hypot(b.x - w.x, b.y - w.y) < Math.hypot(a.x - w.x, a.y - w.y) ? b : a))
    if (!this.task(w, 'salvage', [Math.round(o.x), Math.round(o.y)], 1.5)) return false
    o.who = w.who
    return true
  }
  private current(v: Valley, dt: number) {
    if (ebbing(v)) { this.drifts = []; return }
    const n = Math.floor(this.soft / 3)
    if (n !== this.drifted) {
      this.drifted = n
      const y = TOP + 1.5 + noise('from', v.seed, n) * (H - TOP - 3)
      if (this.drifts.length < 4 && noise('trunk', v.seed, n) < 0.8 && this.float[at(0, Math.round(y))]) this.drifts.push({ x: -1, y, id: n, who: null })
    }
    for (const o of this.drifts) {
      if (o.who !== null) continue
      const x = o.x + (dt * 0.3) / Math.min(this.slow, 8)
      const y = Math.max(TOP + 1, Math.min(H - 1.2, o.y + (Math.sin(x * 0.7 + o.id) * dt * 0.12) / Math.min(this.slow, 8)))
      // Against a deck it stays where it is, until somebody comes for it.
      const i = at(Math.max(0, Math.min(W - 1, Math.round(x + 0.6))), Math.round(y))
      if (this.float[i] && !this.foot[i]) { o.x = x; o.y = y }
      else if (o.x < 2) o.y = Math.max(TOP + 1, Math.min(H - 1.2, o.y + ((o.id % 2 ? 1 : -1) * dt * 0.2) / Math.min(this.slow, 8)))
    }
    this.drifts = this.drifts.filter((o) => o.x < W + 1)
  }
  /** Stone is handed up to the masons from a boat beside the wall. */
  private stack(v: Valley, w: Sailor) {
    const { x, y } = v.site
    const spots: Cell[] = [[x + 1, y + 6], [x + 4, y + 6], [x + 7, y + 6], [x - 1, y + 3], [x + 9, y + 3], [x + 3, y - 1], [x + 6, y - 1]]
    if (this.task(w, 'stack', this.near(spots.filter(([a, b]) => b < H && this.float[at(a, b)]).concat([this.plan.quarry[0]]), w), 1.2, true)) return
    w.load = undefined
  }
  /** A new boat, built at the edge of the planks. */
  private launch(v: Valley): Task[] {
    const more = this.clock - this.wants < 6 * this.slow ? 8 : 0
    if (this.boats.length > this.fleet(v) + 4 && !more && !ebbing(v) && !rough(v)) {
      // More than they need: one that lies idle is taken apart for its wood.
      const b = this.boats.find((o) => o.who === null && !o.to && !o.aground)
      return b ? [{ key: `k${b.x},${b.y},${this.boats.length}`, x: b.x, y: b.y, takes: 2, what: 'scrap', on: false }] : []
    }
    if (this.boats.length >= Math.min(MOST, this.fleet(v) + more) || ebbing(v) || rough(v) || mist(v) > 0.4 || !this.roofs) return []
    const spot = this.moorings()[0]
    return spot === undefined ? [] : [{ key: `n${this.launched}`, x: spot % W, y: Math.floor(spot / W), takes: 4, what: 'boat', on: false }]
  }

  private finish(j: Task) {
    if (!j.key) return
    this.done.add(j.key)
    this.waiting.delete(j.key)
    this.taken.delete(j.key)
    this.begun.delete(j.key)
    this.rested.delete(j.key)
    if (j.what === 'scrap') { const b = this.boats.find((o) => o.who === null && o.x === j.x && o.y === j.y); if (b) { this.boats = this.boats.filter((o) => o !== b); this.woodfolk.stock = Math.min(STACK, this.woodfolk.stock + 1) } }
    if (j.what === 'boat') { this.launched++; this.boats.push({ x: j.x, y: j.y, who: null, sail: noise('sail', this.launched) < 0.35, aground: false }) }
    this.changed = true
  }
  private changed = true

  update(v: Valley, dt: number, _golden: unknown = null) {
    if (!this.plan || v.hour - this.hour > 60 || v.hour < this.hour) this.catchUp(v)
    this.hour = v.hour
    dt *= this.haste
    this.clock += dt
    this.roofs = this.built(v).length
    this.alarm = !!v.blaze || v.houses.some((h) => h.burning !== undefined)
    this.now = v
    this.weather(v, dt / this.haste)
    this.brigade.slow = this.slow
    this.brigade.look(v, dt)
    this.snowfolk.slow = this.slow
    this.snowfolk.look(v, dt, this.soft, this.dark)
    this.woodfolk.slow = this.slow
    this.woodfolk.look(v, dt, this.soft, this.dark)
    this.current(v, dt)
    const lively = v.empty === null && v.phase !== 'after'
    if (v.blaze) this.changed = true
    if (this.clock - this.looked > 0.3) {
      const passed = this.clock - Math.max(0, this.looked)
      this.looked = this.clock
      if (this.changed || ebbing(v) || rough(v) || galing(v) || v.fell === null || this.sank !== v.fell) { this.survey(v); this.changed = false }
      if (v.fell !== null && this.sank !== v.fell) { this.sank = v.fell; this.crush(v) }
      if (this.torn !== v.sea!.planks.length) { this.torn = v.sea!.planks.length; this.survey(v) }
      this.jobs = lively ? this.wanted(v) : []
      if (lively) this.jobs.push(...this.launch(v))
      if (hunger(v) > 0.15) this.lean = v.hour
      else for (const i of this.picked) if (v.hour - this.lean > 20 + noise('regrow', i) * 4 * DAY) { this.picked.delete(i); this.regrown = true }
      if (!galing(v) && !rough(v) && snow(v) < 0.5 && this.dark < 0.5) for (const j of this.jobs) {
        const w = (this.waiting.get(j.key) ?? 0) + passed
        this.waiting.set(j.key, w)
        if (w > PATIENCE * 7 * this.slow && !this.taken.has(j.key)) { this.finish(j); this.hurried++ }
      }
      this.match(v)
    }
    this.haulOut(v, dt)
    for (const w of this.workers) this.act(v, w, dt * (v.phase === 'gold' ? (this.slow > 1 ? 1.35 : 1.6) : 1))
    this.workers = this.workers.filter((w) => { if (!gone.has(w)) return true; this.drop(w); if (w.boat) { if (w.going || w.x < 0 || w.x > W - 1) this.boats = this.boats.filter((b) => b !== w.boat); else { w.boat.who = null; [w.boat.x, w.boat.y] = [Math.round(w.boat.x), Math.round(w.boat.y)] } } return false })
    gone.clear()
  }
  // ---- Fog, waterspouts and the great wave ---------------------------------
  /** The hour as it is seen, running smoothly up to the hour that has been worked out. */
  soft = 0
  /** The hour to the minute, if whoever draws this knows it. */
  exact: number | null = null
  private tick = 0
  private per = 0.3
  private heard = -1
  /** Tiles the wave or the waterspout has been seen to reach. */
  hits = new Set<number>()
  /** Planks that were there when last looked at. */
  private stood = new Set<number>()
  beacons: Cell[] = []
  /** Bare sea bed near home, and where the fish have been picked up already. */
  private beds: Cell[] = []
  gleaned = new Set<number>()
  tears = 0
  strayed = false
  adrift = false
  /** Everyone the wave took has been seen in it. */
  swept = 0
  onTear: (x: number, y: number) => void = () => {}
  onSwept: (id: number, x: number, y: number) => void = () => {}
  /** Good weather for a boat. */
  private fair(v: Valley) { return snow(v) < 0.5 && !ebbing(v) && !rough(v) && !v.sea!.tide && mist(v) < 0.4 }
  private passed(v: Valley, x: number) { const w = v.sea!.wave; if (!w || this.soft < w.hit) return false; const f = front(v, this.soft); return f === null || (w.way > 0 ? x + 0.5 < f : x + 0.5 > f) }
  /** A house that's still to be reached. */
  holds(v: Valley, plot: number) { const p = v.plots[plot]; return rough(v) && ![[0, 0], [1, 0], [0, 1], [1, 1]].some(([a, b]) => this.hits.has(at(p.x + a, p.y + b))) }
  private lightUp(v: Valley) {
    // At the farthest corners of the planks, well apart.
    const all = v.sea!.planks.map(([i]): Cell => [i % W, Math.floor(i / W)]).filter(([x, y]) => !v.houses.some((h) => { const p = v.plots[h.plot]; return x >= p.x && x < p.x + 2 && y >= p.y - 1 && y < p.y + 2 }) && SIDES.some(([a, b]) => !v.sea!.planks.some((q) => q[0] === at(x + a, y + b))))
    this.beacons = []
    for (const [a, b] of [[-1, 0.4], [1, 0.4], [0, 1], [0.3, -1]]) {
      const far = [...all].sort((p, q) => q[0] * a + q[1] * b - p[0] * a - p[1] * b).find((c) => this.beacons.every((o) => Math.hypot(o[0] - c[0], o[1] - c[1]) > 4))
      if (far) this.beacons.push(far)
    }
  }
  private weather(v: Valley, dt: number) {
    this.tick += dt
    if (v.hour !== this.heard) { if (v.hour - this.heard === 1) this.per = Math.max(0.05, this.tick); else if (v.hour - this.heard > 1 && this.heard > 0) this.per = Math.max(0.02, this.tick / (v.hour - this.heard)); this.heard = v.hour; this.tick = 0 }
    if (this.exact !== null) this.soft = Math.max(v.hour - 1, Math.min(v.hour, this.exact - 1))
    else this.soft = Math.max(this.soft > v.hour || this.soft < v.hour - 1.5 ? 0 : this.soft, v.hour - 1 + Math.min(1, this.tick / this.per))
    const s = v.sea!
    if (s.fog && v.hour >= s.fog.peak - 1 && !this.beacons.length) this.lightUp(v)
    if (!s.fog) { this.beacons = []; this.adrift = false }
    else if (v.hour >= s.fog.peak) {
      for (const o of s.fog.lost) {
        let w = this.workers.find((q) => q.who === o.id)
        const here = living(v).some((p) => p.id === o.id)
        if (!w && here && !this.gave.has(o.id)) w = this.enter(v, o.id, false)
        if (!w || w.going || w.lost || this.gave.has(o.id)) continue
        this.gave.add(o.id)
        // Whoever happens to be out there already is the one who's lost.
        const out = w.boat ? null : this.workers.find((q) => q.boat && !q.lost && !q.going && q.x >= 0 && q.x <= W - 1 && !s.fog!.lost.some((k) => k.id === q.who))
        if (out) {
          this.drop(w)
          this.drop(out)
          const id = w.who
          w.who = out.who
          out.who = id
          out.boat!.who = id
          w = out
        }
        w.lost = true
        w.hidden = false
        this.drop(w)
      }
      if (v.hour > s.fog.to) for (const w of this.workers) if (w.lost && here(v, w.who)) { w.lost = false; this.drop(w) }
    } else { this.gave.clear(); this.strayed = false }
    if (!rough(v)) { this.hits.clear(); this.gleaned.clear(); this.beds = []; this.swept = 0; return }
    const c = spoutAt(v, this.soft)
    const f = front(v, this.soft)
    const wide = this.hits.size
    // The waterspout spares most of what it passes, so only what it does take is of interest.
    const taken = c ? new Set([...s.torn, ...v.washed.filter((o) => v.hour - o.hour < 6).flatMap((o) => { const p = v.plots[o.plot]; return [at(p.x, p.y), at(p.x + 1, p.y), at(p.x, p.y + 1), at(p.x + 1, p.y + 1)] })]) : null
    for (let i = TOP * W; i < N; i++) {
      if (this.hits.has(i)) continue
      const [x, y] = [i % W, Math.floor(i / W)]
      if ((c && taken!.has(i) && Math.hypot(x + 0.5 - c[0], y + 0.5 - c[1]) < 1.9) || (s.wave && this.passed(v, x))) { this.hits.add(i); if (this.planks.has(i) && !s.planks.some((p) => p[0] === i)) (this.onTear(x, y), this.tears++) }
    }
    if (this.hits.size !== wide) this.survey(v)
    if (s.wave) {
      for (const o of s.wave.swept.slice(this.swept)) { const p = v.plots[o.plot]; if (!this.passed(v, p.x + 1)) break; this.swept++; if (!this.workers.some((w) => w.who === o.id && !w.hidden)) this.onSwept(o.id, p.x + 0.5, p.y + 1.2) }
      if (!alarmed(v)) { this.beds = []; for (let i = TOP * W; i < N; i++) if (this.foot[i] && !this.planks.has(i) && bared(v, i) && !this.gleaned.has(i) && stranded(s.wave.from, i)) this.beds.push([i % W, Math.floor(i / W)]) }
    }
    // Boats in its way are thrown about.
    for (const b of this.boats) {
      if (b.thrown) continue
      const struckBy = c ? Math.hypot(b.x - c[0], b.y - c[1]) < 1.6 : f !== null && Math.abs(b.x - f) < 0.9
      if (!struckBy || b.who !== null) continue
      const n = noise('fling', b.x, b.y, this.clock)
      const to = this.wet([b.x + (f !== null ? s.wave!.way * (2 + n * 4) : Math.cos(n * 6.3) * 4.5), b.y + (f !== null ? (n - 0.5) * 3 : Math.sin(n * 6.3) * 3.5)])
      if (to) { b.to = to; b.thrown = true; b.aground = false }
    }
  }
  private gave = new Set<number>()
  /** The nearest open water to a place. */
  private wet([x, y]: Cell): Cell | null {
    let best: Cell | null = null
    let near = 9
    for (let i = TOP * W; i < N; i++) if (!this.foot[i] && (this.float[i] || ebbing(this.now!))) { const d = Math.hypot((i % W) - x, Math.floor(i / W) - y); if (d < near && !this.boats.some((b) => (b.to ? at(...b.to) : at(Math.max(0, Math.min(W - 1, Math.round(b.x))), Math.round(b.y))) === i)) { near = d; best = [i % W, Math.floor(i / W)] } }
    return best
  }
  /** Whoever the wind or the wave has hold of. True while they're in the air. */
  private thrown(v: Valley, w: Sailor, dt: number): boolean {
    const c = v.sea!.spout ? spoutAt(v, this.soft) : null
    if (w.whirled !== undefined) {
      w.whirled += dt
      if (c) { const a = w.whirled * 3.4 + w.who; const r = 0.7 + Math.min(1, w.whirled / 2) * 0.9; const near = Math.min(1, dt * 3 + w.whirled ** 2 * 0.7); const [p, q] = [(c[0] - 0.5 + Math.cos(a) * r - w.x) * near, (c[1] - 0.5 + Math.sin(a) * r * 0.45 - w.y) * near]; const slow = Math.min(1, (10 * dt) / (Math.hypot(p, q) || 1)); w.x += p * slow; w.y += q * slow }
      if (c && w.whirled < 5) return true
      const n = noise('out', w.who, this.clock) * 6.28
      const to = this.wet([w.x + Math.cos(n) * 5, w.y + Math.sin(n) * 4]) ?? this.plan.pot
      w.tossed = { from: [w.x, w.y], to, t: 0, high: 3.4 }
      w.whirled = undefined
    }
    if (w.tossed) {
      const o = w.tossed
      o.t += dt / 1.5
      const q = Math.min(1, o.t);
      [w.x, w.y] = [o.from[0] + (o.to[0] - o.from[0]) * q, o.from[1] + (o.to[1] - o.from[1]) * q]
      if (q === 1) { w.tossed = undefined; w.swims = true; w.busy = 0; w.path = []; w.how = [] }
      return true
    }
    if (!rough(v) || w.hidden || w.going) return false
    const f = front(v, this.soft)
    const taken = c && Math.hypot(w.x + 0.5 - c[0], w.y + 0.5 - c[1]) < 1.05 && !w.swims
    const hit = f !== null && Math.abs(w.x + 0.5 - f) < 0.8
    if (!taken && !hit) return false
    this.drop(w)
    if (w.boat) { w.boat.who = null; w.boat = null }
    if (taken) { w.whirled = 0; return true }
    const way = v.sea!.wave!.way
    w.tossed = { from: [w.x, w.y], to: this.wet([Math.max(0, Math.min(W - 1, w.x - way * 1.5)), w.y + (noise('dn', w.who, this.clock) - 0.5) * 4]) ?? [w.x, w.y], t: 0, high: 0.9 }
    return true
  }
  /** Away from the waterspout, as far as the planks go. */
  private flee(v: Valley, w: Sailor, dt: number, pace: number): boolean {
    const c = spoutAt(v, this.soft)
    if (!c) return false
    const d = Math.hypot(w.x + 0.5 - c[0], w.y + 0.5 - c[1])
    if (w.hidden) { if (d < 4) w.hidden = false; else return false }
    if (d > 6) return false
    if (w.job || !w.path.length) {
      this.drop(w)
      const safe = this.shoreline().map((p): [Cell, number] => [p, Math.hypot(p[0] - c[0], p[1] - c[1]) - Math.hypot(p[0] - w.x, p[1] - w.y) * 0.35 + noise('run', w.who, p[0], p[1])]).sort((a, b) => b[1] - a[1])
      if (!safe.slice(0, 3).some((s) => this.go(w, s[0], true)) || !w.path.length) return d < 2.5 ? false : (w.busy = 0.5, true)
    }
    this.move(w, dt, pace * 1.6)
    return true
  }
  /** Rowing round and round in the fog. */
  private stray(v: Valley, w: Sailor, dt: number, pace: number): boolean {
    if (!w.path.length) {
      const sea = [...this.reach()].filter((i) => !this.foot[i] && Math.floor(i / W) > TOP)
      if (!sea.length) return false
      const k = Math.floor(this.clock * 3)
      // In a boat they drift a little at a time. Without one, they go and fetch it.
      const some = sea.filter((i) => { const d = Math.hypot((i % W) - w.x, Math.floor(i / W) - w.y); return w.boat ? d > 2 && d < 6 : d > 5 && d < 14 })
      const list = some.length ? some : sea
      for (let n = 0; n < 4; n++) { const i = list[Math.floor(noise('astray', k, w.who, n) * list.length)]; if (this.go(w, [i % W, Math.floor(i / W)], false)) break }
      if (!w.path.length) return false
    }
    this.move(w, dt, pace * (w.boat ? 0.45 : 1.3))
    if (w.boat) this.adrift = true
    void v
    return true
  }
  private sank: number | null = null
  private torn = -1

  /** The pyramid comes down. Whoever died in it was under it, and everybody else close by gets clear. */
  private crush(v: Valley) {
    const below = (w: Sailor) => !w.hidden && struck(v.old!, Math.round(w.x), Math.round(w.y))
    const dead = new Set(v.crushed)
    for (const w of this.workers) if (dead.has(w.who) && !below(w)) {
      const other = this.workers.find((o) => below(o) && !dead.has(o.who))
      const id = w.who
      if (other) { this.letGo(w); this.letGo(other); w.who = other.who; other.who = id; if (w.boat) w.boat.who = w.who; if (other.boat) other.boat.who = other.who; continue }
      const free = living(v).map((p) => p.id).find((k) => !this.workers.some((o) => o.who === k))
      if (free !== undefined) { this.letGo(w); w.who = free; if (w.boat) w.boat.who = free }
    }
    for (const w of this.workers) if (!dead.has(w.who) && below(w)) { this.drop(w); const safe = this.doors(v).filter((c) => !struck(v.old!, ...c)); if (safe.length) this.go(w, this.near(safe, w), true, true) }
  }

  /** Everyone on the map is somebody in the crowd. */
  private match(v: Valley) {
    const people = living(v)
    const here = new Map(people.map((p) => [p.id, p]))
    const seen = new Set(this.workers.map((w) => w.who))
    const off = v.sea!.left.filter((o) => v.hour - o.hour < 20)
    const early = v.hour - v.founded! < 40
    // Those who sail on share boats. Over the dry sea bed everybody walks.
    const setOut = off.filter((o) => !this.off.has(o.id))
    if (setOut.length) {
      for (const o of setOut) this.off.add(o.id)
      if (early) for (let k = 0; k < setOut.length; k += 3) this.sail(setOut.slice(k, k + 3).map((o) => o.id), k / 3)
      else for (const o of setOut) {
        const w = this.workers.find((q) => q.who === o.id) ?? (this.workers.length < 70 ? this.enter(v, o.id, false) : null)
        if (!w) continue
        this.drop(w)
        w.hidden = false
        w.leaving = false
        w.going = true
        this.sailed = true
      }
    }
    const grown = people.filter((p) => v.hour - p.born > 5 * LONG * DAY)
    const most = v.empty !== null ? 0 : v.phase === 'gold' ? 34 : v.phase === 'after' ? 24 : 20
    for (const w of this.workers) {
      if (w.going) continue
      const p = here.get(w.who)
      if (!p) {
        // Rows on and on, until nobody can see the light.
        if (w.lost && w.boat) { this.drop(w); w.lost = false; w.going = true; this.strayed = true; continue }
        if (rough(v) && (v.sea!.wave?.swept.some((o) => o.id === w.who))) { if (w.hidden) gone.add(w); else if (this.passed(v, w.x)) { this.onLoss(w, 'swept'); gone.add(w) } continue }
        this.onLoss(w, 'dies'); gone.add(w); continue
      }
      w.ill = isSick(v, p)
      if (years(v, p) === 'old' && w.look !== 10) w.look = 7
    }
    const out = this.workers.filter((w) => !gone.has(w) && !w.leaving && !w.going)
    const fresh = grown.filter((p) => p.came !== undefined && v.hour - p.came < 30 && !seen.has(p.id))
    const rest = grown.filter((p) => !seen.has(p.id) && !fresh.includes(p))
    const over = out.length + fresh.length - most
    if (over > 0) out.filter((w) => !w.job?.key && !w.boat && !w.lost && !w.tossed && w.whirled === undefined && w.ablaze === undefined && !fresh.some((p) => p.id === w.who) && !(v.hour - (here.get(w.who)?.came ?? -99) < 60)).slice(0, over).forEach((w) => { this.drop(w); w.leaving = true })
    fresh.forEach((p) => this.enter(v, p.id, true))
    if (!(early && off.length === 0 && people.length > 5 && v.hour - v.founded! < 6)) rest.slice(0, Math.max(0, most - out.length - fresh.length)).forEach((p) => this.enter(v, p.id, false))
    else rest.slice(0, 9 - out.length).forEach((p) => this.enter(v, p.id, false))
  }
  private off = new Set<number>()
  private sail(ids: number[], n: number) {
    const [x0, y0] = [this.plan.start[0][0], this.plan.start[0][1]]
    // From the rafts themselves, out to the open side.
    const spots = this.moorings().sort((a, b) => Math.hypot((a % W) - x0, Math.floor(a / W) - y0) - Math.hypot((b % W) - x0, Math.floor(b / W) - y0))
    const at0 = spots[Math.min(spots.length - 1, n)]
    if (at0 === undefined) return
    for (const w of this.workers) if (ids.includes(w.who)) { this.drop(w); if (w.boat) w.boat.who = null }
    this.workers = this.workers.filter((w) => !ids.includes(w.who))
    const boat: Boat = { x: at0 % W, y: Math.floor(at0 / W), who: ids[0], sail: true, aground: false }
    this.boats.push(boat)
    this.workers.push({ who: ids[0], look: lookOf(ids[0]), x: boat.x, y: boat.y, path: [], how: [], job: null, busy: n * 1.6 * Math.min(8, this.slow), working: false, hidden: false, ill: false, down: false, boat, swims: false, going: true, crew: ids.slice(1).map(lookOf) })
    this.sailed = true
  }

  private enter(v: Valley, id: number, afar: boolean): Sailor {
    const p = living(v).find((o) => o.id === id)
    const w: Sailor = { who: id, look: p && years(v, p) === 'old' && lookOf(id) !== 10 ? 7 : lookOf(id), x: 0, y: 0, path: [], how: [], job: null, busy: 0, working: false, hidden: false, ill: !!p && isSick(v, p), down: false, boat: null, swims: false }
    const sea = this.reach()
    const edge = afar ? [...sea].filter((i) => (i % W === 0 || i % W === W - 1) && Math.floor(i / W) > TOP) : []
    if (edge.length) {
      // They come in from the open sea, in a boat of their own.
      const i = edge[Math.floor(noise('shore', id) * edge.length)]
      const left = i % W === 0
      w.x = left ? -1.6 : W + 0.6
      w.y = Math.floor(i / W)
      w.boat = { x: w.x, y: w.y, who: id, sail: true, aground: false }
      this.boats.push(w.boat)
      w.path = [[i % W, w.y]]
      w.how = ['boat']
      w.busy = this.workers.filter((o) => o.x < 0 || o.x > W - 1).length * 0.8
    } else {
      const h = p && v.houses.find((o) => o.plot === p.home && !this.stripped(o.plot))
      const home: Cell = h ? [v.plots[h.plot].x, v.plots[h.plot].y + 2] : this.pick(this.doors(v), w, 'born');
      [w.x, w.y] = this.foot[at(...home)] ? home : this.doors(v)[0]
      if (this.asleep(v, id)) w.hidden = true
    }
    this.workers.push(w)
    return w
  }

  private act(v: Valley, w: Sailor, dt: number) {
    // The deck burnt away under somebody with a bucket.
    if (w.bucket && w.swims && w.ablaze === undefined && !w.path.length) { w.bucket = undefined; w.busy = 0; w.working = false; this.go(w, this.near(this.shoreline(), w), true, true) }
    if ((v.blaze || w.ablaze !== undefined || w.bucket) && !(w.swims && w.path.length && w.ablaze === undefined) && !w.going && this.brigade.act(v, w, dt)) { w.swims = !w.boat && !this.foot[at(Math.max(0, Math.min(W - 1, Math.round(w.x))), Math.max(TOP, Math.min(H - 1, Math.round(w.y))))]; return }
    if (this.thrown(v, w, dt)) return
    if (w.boat && !w.going && !w.lost && snow(v) > 0.72 && this.snowfolk.ashore(w)) { const b = w.boat; const chore = w.chore; this.drop(w); w.chore = chore; b.who = null; [b.x, b.y] = [Math.round(w.x), Math.round(w.y)]; w.boat = null }
    if (w.chore && !w.going && !w.boat && this.snowfolk.act(v, w, dt)) { w.swims = false; return }
    if (w.timber && !w.going && !w.boat && this.woodfolk.act(v, w, dt)) return
    const pace = PACE * (w.boat ? 0.9 : 1)
    if (w.going) {
      if (w.busy > 0) { w.busy -= dt; return }
      if (w.x < -1 || w.x > W) { gone.add(w); return }
      if (!w.path.length) {
        // To the nearest edge that can be reached.
        const y = Math.max(TOP + 1, Math.min(H - 1, Math.round(w.y)))
        if (w.x < 0.1 || w.x > W - 1.1) { const out = w.x < 1 ? -1 : W; w.path = [[out, Math.round(w.y)], [out < 0 ? -2 : W + 1, Math.round(w.y)]]; w.how = w.path.map(() => (w.boat ? 'boat' : 'foot')) }
        else {
          const side = noise('side', w.who) < 0.5 ? 0 : W - 1
          const tries: Cell[] = [[side, y], [W - 1 - side, y], [side, 5], [W - 1 - side, 5]]
          if (!tries.some((c) => (w.boat ? this.float[at(...c)] : this.foot[at(...c)]) && this.go(w, c, true)) && !this.go(w, [side, y], false, true)) { gone.add(w); return }
        }
      }
      this.move(w, dt, pace * 0.75)
      return
    }
    if (w.leaving && !w.path.length && !w.hidden && !this.rafting(w)) {
      const home = this.near(this.doors(v), w)
      if (Math.hypot(home[0] - w.x, home[1] - w.y) < 0.6 || !this.go(w, home, true, true) || !w.path.length) { gone.add(w); return }
    }
    if (w.lost && this.stray(v, w, dt, pace)) return
    if (v.sea!.spout && this.flee(v, w, dt, pace)) return
    const bed = this.asleep(v, w.who)
    const hard = blow(v) > 0.3 || harsh(v) > 0.72 || alarmed(v)
    w.down = false
    if ((bed || hard) && this.roofs && !(this.rafting(w) && !hard)) {
      if (w.job) this.drop(w)
      if (w.hidden) return
      if (!w.path.length) {
        const home = this.near(this.doors(v), w)
        if (Math.hypot(home[0] - w.x, home[1] - w.y) < 0.6 && !w.boat) { w.hidden = true; return }
        if (!this.go(w, home, true, true)) { w.busy = 1; return }
      }
      this.move(w, dt, pace * (hard ? 1.6 : 1))
      return
    }
    if (w.hidden) {
      if (w.busy > 0) { w.busy -= dt; return }
      w.hidden = false
      w.busy = noise('out', w.x, w.y) * 2
    }
    // The planks have gone from under them, or the water from under their boat.
    const here = at(Math.max(0, Math.min(W - 1, Math.round(w.x))), Math.max(TOP, Math.min(H - 1, Math.round(w.y))))
    if (w.boat && !this.float[here] && w.x >= 0 && w.x <= W - 1) { this.drop(w); w.boat.who = null; [w.boat.x, w.boat.y] = [Math.round(w.x), Math.round(w.y)]; w.boat = null }
    // Stepping into a boat or out of one, nobody gets their feet wet.
    if (!w.how[0] || w.how[0] === 'swim' || w.boat || this.foot[here]) w.swims = !w.boat && !this.foot[here] && this.float[here] === 1
    if (w.path.length) {
      if (w.busy > 0 && w.x < 0) { w.busy -= dt; return }
      if (this.move(w, dt, pace * (w.ill || hunger(v) > 0.8 ? 0.55 : 1)) && w.job) {
        w.working = true
        w.busy = w.job.takes * (w.job.key ? this.slow : w.job.what === 'cut' || w.job.what === 'fish' ? Math.min(6, this.slow) : 1)
        if (w.job.what === 'house' || w.job.what === 'raise') { const part = this.rested.get(w.job.key) ?? 0; this.rested.delete(w.job.key); this.begun.set(w.job.key, this.clock - part * 3 * this.slow); w.busy *= 1 - part }
      }
      return
    }
    if (w.job && !w.working) { w.working = true; w.busy = w.job.takes * (w.job.key ? this.slow : 1); if (w.job.what === 'house' || w.job.what === 'raise') this.begun.set(w.job.key, this.clock) }
    if (w.job?.slot && w.busy > 0) {
      const slot = w.job.slot - 1
      if (!this.workers.some((o) => o.job?.slot === slot)) { const cell = this.line()[slot]; if (cell && this.go(w, cell, true)) { w.job.slot = slot; w.job.x = cell[0]; w.job.y = cell[1]; return } }
      if (hunger(v) > 0.4) w.busy = Math.max(w.busy, 2)
    }
    if (w.job?.what === 'swim' && Math.floor(w.busy / 1.7) !== Math.floor((w.busy - dt) / 1.7)) this.onSplash(w.x + (noise('sp', this.clock) - 0.5) * 0.6, w.y, false)
    w.busy -= dt
    w.down = w.busy > 0 && (w.job?.what === 'sit' || (w.ill && w.who % 2 === 0 && !w.job?.key && !w.boat && !w.swims))
    if (w.busy > 0) return
    const j = w.job
    if (j) {
      if (j.what === 'glean') { this.gleaned.add(at(j.x, j.y)); w.load = 'in'; w.sacks = 1 }
      else if (j.what === 'gather' || j.what === 'fish') { if (stores(v) - this.stock > 0.6) { w.load = 'in'; w.sacks = Math.max(1, Math.min(3, Math.round((stores(v) - this.stock) / 3))) } }
      else if (j.what === 'store') { this.stock = Math.min(STORE, this.stock + (w.sacks ?? 1)); w.load = undefined }
      else if (j.what === 'fetch') { const n = Math.min(this.stock, 3, Math.max(1, Math.round((this.stock - stores(v)) / 2))); if (n > 0) { this.stock -= n; w.sacks = n; w.load = 'home' } }
      else if (j.what === 'eat') w.load = undefined
      else if (j.what === 'cut') w.load = 'stone'
      else if (j.what === 'stack') w.load = undefined
      else if (j.what === 'salvage') { const o = this.drifts.find((d) => d.who === w.who); if (o) { this.drifts = this.drifts.filter((d) => d !== o); w.load = 'log' } }
      else if (j.what === 'stash') { w.load = undefined; this.woodfolk.stock = Math.min(STACK, this.woodfolk.stock + 3) }
      else if (j.what === 'pick') { for (const [a, b] of this.plan.kelp) if (Math.abs(a - j.x) + Math.abs(b - j.y) <= 1) this.picked.add(at(a, b)) }
      else if (j.what === 'house' && !this.done.has(j.key) && !this.foot[here]) { this.drop(w); return }
      if (j.key && !this.done.has(j.key)) this.byHand++
      this.finish(j)
      w.job = null
      w.working = false
      this.letGo(w)
      if (j.what === 'swim' && w.swims && (w.dips ?? 0) > 0 && this.balmy(v)) { const left = w.dips! - 1; if (this.plunge(w, w.x, w.y, 3.2)) { w.dips = left; return } }
    }
    if (v.phase === 'after') { w.busy = 3 + noise('wait', w.who, this.clock) * 5; return }
    if (!w.leaving) this.next(v, w)
  }
}
const TALL = [[0, 1], [0, -1], [1, 0], [-1, 0]]
const BACK = new Int16Array(N * 2)
const OPEN = new Int16Array(N * 2)
const gone = new Set<Sailor>()
export { STEPS }
const here = (v: Valley, id: number) => living(v).some((p) => p.id === id)
/** Does a fish lie here when the sea draws back? */
export const stranded = (from: number, i: number) => noise(from, 'fish', i) < 0.2
