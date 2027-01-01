import type { Pastime } from './pastimes'
import { noise } from './rng'
import { H, TOP, W, at, ring, type Cell, HOUSE, N, SIDES, cellOf } from './land'
import { doorOf, lotOf } from './golden'
import { raging } from './blaze'
import type { Ways } from './brigade'
import { Folk, PACE, cellsWhere, lookOf, farFrom, nearest, under, type Body, type Errand } from './folk'
import { fieldKey, graveKey, houseKey, patchKey, tornKey } from './keys'
import { alarmed, front, mist, rough, spoutAt } from './perils'
import { bared, blow, ebbing, galing, lifts, planOf, plucked } from './sea'
import { struck, tip, type SeaPlan, type Isle } from './sea-plan'
import { famished, harsh, hauling, hunger, living, snow, type House, type Valley } from './sim'
import { STACK } from './woodfolk'

/**
 * The people of the age of water. As on land, nothing is shown until one of
 * them has gone and done it. They walk on planks and gardens. Over water they
 * go by boat, and every boat is a real one: it stays where it was left.
 */
export interface Boat { x: number; y: number; /** Who is in it, or who is coming for it. */ who: number | null; sail: boolean; /** Lying on the sea bed. */ aground: boolean; /** Being dragged here. */ to?: Cell; /** Thrown there, through the air. */ thrown?: boolean }
export interface Sailor extends Body {
  /** How each step of the path is made. */
  how: Way[]
  job: Task | null
  /** The boat they're dragging along. */
  tow?: Boat
  boat: Boat | null
  swims: boolean
  /** Can't find the way home in the fog. */
  lost?: boolean
  /** Seconds since the waterspout picked them up, or since something threw them, and where to. */
  whirled?: number
  tossed?: { from: Cell; to: Cell; t: number; high: number }
  /** Others in the same boat. */
  crew?: number[]
  /** How many more times they'll swim off somewhere before they've had enough. */
  dips?: number
}
type Way = 'foot' | 'boat' | 'swim'
type What = 'reap' | 'mason' | 'plank' | 'house' | 'patch' | 'field' | 'grave' | 'boat' | 'weave' | 'soil' | 'plant' | 'span' | 'raise' | 'strip' | 'lift' | 'pull' | 'cut' | 'stack' | 'tend' | 'fish' | 'gather' | 'store' | 'fetch' | 'eat' | 'pick' | 'queue' | 'sit' | 'stroll' | 'beacon' | 'glean' | 'swim' | 'salvage' | 'stash' | 'scrap' | 'stoke' | 'visit' | 'pack' | 'drag' | 'launch' | 'grub'
/** A tree trunk, adrift from somewhere. */
export interface Drift { x: number; y: number; id: number; /** Whoever is on their way to it. */ who: number | null }
interface Task extends Errand { what: What }

export const plankKey = (i: number, hour: number) => `d${i}:${hour}`
const liftKey = (i: number) => `u${i}`
const stripKey = (plot: number) => `s${plot}`
const pullKey = (i: number) => `q${i}`
export const isleKey = (n: number, part: 'w' | 'e' | 'g', k: number) => `${part}${n}:${k}`
export const spanKey = (n: number, k: number) => `b${n}:${k}`
const NO = new Set<number>()
/** The most boats there can ever be. */
const MOST = 26

export class Sailors extends Folk<Sailor> {
  boats: Boat[] = []
  protected ground(): Pick<Ways<Sailor>, 'banks' | 'pools' | 'stands' | 'bears' | 'ice'> & Partial<Ways<Sailor>> {
    const open = (i: number) => this.float[i] === 1 && !this.foot[i]
    return {
      // No boat gets through the ice.
      walk: (w, to) => this.go(w, to, true, w.ablaze !== undefined) && !(snow(this.now!) > 0.5 && !w.boat && w.how.includes('boat') && (w.path = [], w.how = [], true)),
      move: (w, dt, pace) => { this.move(w, dt, w.boat ? pace * 0.7 : pace) },
      banks: () => cellsWhere((i, x, y) => this.planks.has(i) && SIDES.some(([a, b]) => x + a >= 0 && x + a < W && y + b < H && this.float[at(x + a, y + b)])),
      pools: () => cellsWhere((i) => open(i) && !this.boats.some((b) => under(b) === i)),
      bears: (i) => this.bears(this.now!, i),
      stands: (i) => this.foot[i] === 1,
      loose: (w) => !w.boat,
      ice: () => cellsWhere(open),
      rest: (v, w) => this.asleep(v, w.who) || this.hides(v) || rough(v),
      sandy: false,
    }
  }
  /** Tiles that can be walked on, and tiles a boat can cross. A footbridge is both. */
  foot = new Uint8Array(N)
  float = new Uint8Array(N)
  /** Planks that are down. */
  planks = new Set<number>()
  private plan!: SeaPlan
  /** True once anybody has set sail, or set out over the sea bed. */
  sailed = false

  /** Is there something here, planks or a garden or a house against the pyramid, and not just water? */
  bears(v: Valley, i: number): boolean {
    if (this.planks.has(i)) return true
    if (v.farms.some((f, n) => f.cells.some((c, k) => at(...c) === i && this.done.has(fieldKey(n, k)) && !this.pulled(i)))) return true
    return v.houses.some((h) => { const p = v.plots[h.plot]; const [x, y] = [(i % W) - p.x, Math.floor(i / W) - p.y]; return x >= 0 && x < 2 && y >= 0 && y < 2 && this.house(houseKey(h.plot, h.since)) === 1 })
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
    for (const b of this.boats) b.aground = ebbing(v) && !float[under(b)]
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
    const busy = new Set(this.boats.map((b) => (b.to ? at(...b.to) : under(b))))
    return [...this.reach()].filter((i) => !busy.has(i) && !this.foot[i] && this.ashore(i))
      .sort((a, b) => noise('moor', a) - noise('moor', b))
  }

  /** A boat left where planks now lie, or shut in by them, is dragged over to open water. One that's out where nobody can reach it drifts in. */
  private haulOut(v: Valley, dt: number) {
    if (ebbing(v) && !this.boats.some((b) => b.thrown)) return
    for (const b of this.boats) {
      if (b.who !== null || (ebbing(v) && !b.thrown)) continue
      if (!b.to) {
        const i = at(b.x, b.y)
        if (this.reach().has(i) && !this.solid(i) && this.ashore(i)) continue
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
  /** The sea is going, and the boats won't be any use where they lie. They're dragged down to what's left of it. */
  protected pastimes(v: Valley, w: Sailor): Pastime[] {
    const out = super.pastimes(v, w)
    if (w.ill) return out
    const beds = this.beds.filter((c) => farFrom(w, c) < 14)
    // What's buried in the mud is worth digging for too.
    const mud = ebbing(v) ? cellsWhere((i, x, y) => this.foot[i] === 1 && !this.planks.has(i) && bared(v, i) && farFrom(w, [x, y]) < 8) : []
    const pools = cellsWhere((i) => this.float[i] === 1 && !this.boats.some((b) => under(b) === i))
    const stuck = pools.length ? this.boats.filter((b) => b.aground && b.who === null && !b.to && !this.workers.some((o) => o.tow === b)) : []
    return [this.spell(w, 'glean', 3, beds, 50), this.spell(w, 'grub', 6, mud, 24), ...(stuck.length ? [{ what: 'drag', most: 2, go: () => { const b = nearest(stuck.map((o): Cell => [o.x, o.y]), w); return this.task(w, 'drag', [Math.round(b[0]), Math.round(b[1])], 2) } }] : []), ...out]
  }
  /** Whoever has hold of a boat pulls it along behind them. */
  private towing() {
    for (const w of this.workers) {
      const b = w.tow
      if (!b) continue
      if (w.job?.what !== 'launch' || w.hidden) { w.tow = undefined; continue }
      const far = Math.hypot(w.x - b.x, w.y - b.y)
      if (far > 0.9) { b.x += ((w.x - b.x) / far) * (far - 0.9); b.y += ((w.y - b.y) / far) * (far - 0.9) }
    }
  }
  /** Can somebody step into a boat here? */
  private ashore(i: number) { return SIDES.some(([dx, dy]) => { const [x, y] = [(i % W) + dx, Math.floor(i / W) + dy]; return x >= 0 && x < W && y >= TOP && y < H && this.foot[at(x, y)] && !this.float[at(x, y)] }) }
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

  catchUp(v: Valley) {
    this.plan = planOf(v)
    this.reset(v)
    if (hunger(v) > 0.3) for (const c of this.plan.kelp.slice(0, Math.round(this.plan.kelp.length * hunger(v) * 0.7))) this.picked.add(at(...c))
    this.survey(v)
    for (let more = this.wanted(v, true); more.length; more = this.wanted(v, true)) for (const j of more) this.done.add(j.key)
    this.survey(v)
    this.snowfolk.skip(v)
    this.woodfolk.skip(v)
    this.drifts = []
    for (const w of this.workers) { w.whirled = w.tossed = undefined; w.lost = false }
    // The boats are tied up here and there.
    if (this.workers.some((w) => !w.hidden && !this.foot[under(w)])) this.workers = []
    this.boats = []
    this.stood.clear()
    this.hits.clear()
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
  protected go(w: Sailor, [gx, gy]: Cell, on: boolean, must = false, swim = false, through = false): boolean {
    // Children at play go on foot, and leave the boats alone.
    const rows = this.workers.includes(w)
    if (!swim && rows) this.letGo(w)
    const free = new Map<number, Boat>()
    // Someone on fire doesn't stop for a boat.
    if (rows && w.ablaze === undefined) for (const b of this.boats) if (b.who === null && !b.aground && !b.to) free.set(at(b.x, b.y), b)
    const goal = at(gx, gy)
    const heat = this.brigade.hot
    const near = (i: number) => i === goal || (!on && Math.abs((i % W) - gx) + Math.abs(Math.floor(i / W) - gy) === 1)
    const from = under(w)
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
  /** There are boats enough, but all of them somewhere else. One that nobody is near drifts over. */
  private beckon(w: Sailor) {
    const far = (b: Boat) => Math.hypot(b.x - w.x, b.y - w.y)
    const idle = this.boats.filter((b) => b.who === null && !b.to && !b.aground && !this.workers.some((o) => !o.hidden && Math.hypot(b.x - o.x, b.y - o.y) < 3))
    const spots = this.moorings().map(cellOf)
    if (!idle.length || !spots.length || this.boats.filter((b) => b.to).length > 3) return
    idle.reduce((a, b) => (far(b) < far(a) ? b : a)).to = nearest(spots, w)
  }
  private rafting(w: Sailor) { return w.job?.what === 'boat' && w.job.key[0] === 'r' }
  private letGo(w: Sailor) { for (const b of this.boats) if (b.who === w.who && b !== w.boat) b.who = null }
  protected dropped(w: Sailor) {
    w.how = []
    this.letGo(w)
    for (const o of this.drifts) if (o.who === w.who) o.who = null
    w.dips = undefined
  }
  protected rename(w: Sailor, id: number) { w.who = id; if (w.boat) w.boat.who = id }
  protected vanished(w: Sailor) {
    if (!w.boat) return
    if (w.going || w.x < 0 || w.x > W - 1) this.boats = this.boats.filter((b) => b !== w.boat)
    else this.moor(w)
  }
  /** Gets out, and leaves the boat where it is. */
  private moor(w: Sailor) { const b = w.boat; if (!b) return; [b.x, b.y] = [Math.round(w.x), Math.round(w.y)]; b.who = null; w.boat = null }

  /** Moves someone along their path. True when they've arrived. */
  protected move(w: Sailor, dt: number, pace: number): boolean {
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
        if (how !== 'boat') this.moor(w)
        w.x += ((x - w.x) / far) * left * speed
        w.y += ((y - w.y) / far) * left * speed
        left = 0
      }
      if (w.boat) [w.boat.x, w.boat.y] = [w.x, w.y]
    }
    return !w.path.length
  }

  // ---- Everyday life -------------------------------------------------------
  protected step(v: Valley, plot: number): Cell { return doorOf(v, plot) }
  protected doors(v: Valley): Cell[] {
    const good = this.built(v).map((h) => this.step(v, h.plot)).filter((c) => this.foot[at(...c)])
    return good.length ? good : [this.plan.pot]
  }
  private shoreline(): Cell[] { const all = cellsWhere((i) => this.foot[i] === 1); return all.length ? all : [this.plan.pot] }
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
  protected front(_v: Valley, w: Sailor): Cell { const { store } = this.plan; return [store.x + (w.who % 2), Math.min(H - 1, store.y + 1)] }
  // Planks come before fish, as long as there's some food in the store.
  protected porters() { return this.stock > 2 && this.jobs.some((j) => (j.what === 'plank' || j.what === 'house') && !this.taken.has(j.key)) ? 1 : 4 }
  protected supply(v: Valley, w: Sailor): boolean {
    const grain = this.ripe(v)
    if (grain.length && noise('grain', this.clock, w.who) < 0.6) return this.task(w, 'gather', this.pick(grain, w, 'from'), 1)
    const sea = this.shoals()
    return sea.length > 0 && this.fair(v) && this.task(w, 'fish', this.pick(sea, w, 'cast'), 3)
  }
  protected forage(_v: Valley, w: Sailor): boolean {
    const claimed = new Set(this.workers.flatMap((o) => (o.job?.what === 'pick' ? [at(o.job.x, o.job.y)] : [])))
    const left = this.plan.kelp.filter((c) => !this.picked.has(at(...c)) && !claimed.has(at(...c)))
    return left.length > 0 && this.task(w, 'pick', nearest(left, w), 1)
  }
  /** Planks near the pot, nearest first. */
  protected line(): Cell[] {
    const { pot, store } = this.plan
    return [...this.planks].map((i): Cell => [i % W, Math.floor(i / W)])
      .filter(([x, y]) => !(x === pot[0] && y === pot[1]) && !(x >= store.x && x < store.x + 2 && y >= store.y && y < store.y + 2))
      .sort((a, b) => Math.hypot(a[0] - pot[0], a[1] - pot[1]) - Math.hypot(b[0] - pot[0], b[1] - pot[1])).slice(0, 9)
  }

  protected next(v: Valley, w: Sailor) {
    // One more dive.
    const left = (w.dips ?? 0) - 1
    if (w.swims && left >= 0 && this.balmy(v) && this.plunge(w, w.x, w.y, 3.2)) { w.dips = left; return }
    w.dips = undefined
    // Out of the water first, whatever else there is to do.
    if (w.swims && this.go(w, nearest(this.shoreline(), w), true, true)) return
    if (!w.load && !w.boat && (this.snowfolk.take(v, w) || this.woodfolk.take(v, w))) return
    const luck = noise('stroll', this.clock, w.who, w.x, w.y)
    if (!this.larder(v, w)) this.choose(v, w, luck)
  }
  private choose(v: Valley, w: Sailor, luck: number) {
    if (this.dark > 0.6) {
      if (v.phase !== 'gold') { const seats = this.line().slice(0, 6); if (this.evening(v, w, seats, luck)) return }
      w.busy = 4 + luck * 8
      return
    }
    if (w.load === 'stone') { this.stack(v, w); return }
    if (w.load === 'log') { const pile = v.wood?.pile; if (pile && this.task(w, 'stash', pile, 0.8)) return; w.load = undefined }
    // Without wood nothing else gets done, so somebody always goes out for it first.
    if (this.woodfolk.stock < 4 && this.salvage(v, w)) return
    if (this.man(v, w) || this.work(v, w)) return
    // Work that nobody has had a boat for in a long time is worth another boat.
    if (!w.ill && this.jobs.some((j) => !this.taken.has(j.key) && !this.done.has(j.key) && this.woodfolk.ready(v, j.what) && (this.waiting.get(j.key) ?? 0) > 4 * this.slow)) {
      this.wants = this.clock
      // With no boat anywhere near, somebody builds one here, and the rest wait for it to come back.
      if (this.boats.length + this.workers.filter((o) => this.rafting(o)).length >= MOST) this.beckon(w)
      else if (!this.peril(w) && !this.workers.some((o) => o !== w && this.rafting(o) && Math.hypot(o.x - w.x, o.y - w.y) < 5) && this.raft(w)) return
    }
    // The sea bed lies bare, with fish all over it. Nobody asks why.
    if (ebbing(v) && !w.ill && !alarmed(v) && this.beds.length && luck < 0.8) { const [x, y] = this.pick(this.beds, w, 'bed'); if (Math.hypot(x - w.x, y - w.y) < 12 && this.task(w, 'glean', [x, y], 0.8, true)) return }
    if (this.scrape(v, w, luck)) return
    // Stone comes by boat, from the foot of the mountains.
    if (hauling(v) && this.fair(v) && snow(v) < 0.4 && this.cart(w, this.plan.quarry, Math.min(6, Math.ceil(living(v).length / 14)))) return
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
    this.handOver(w, spots.filter(([a, b]) => b < H && this.float[at(a, b)]).concat([this.plan.quarry[0]]), 1.2)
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

  protected finish(j: Task) {
    super.finish(j)
    if (j.what === 'scrap') { const b = this.boats.find((o) => o.who === null && o.x === j.x && o.y === j.y); if (b) { this.boats = this.boats.filter((o) => o !== b); this.woodfolk.stock = Math.min(STACK, this.woodfolk.stock + 1) } }
    if (j.what === 'boat') { this.launched++; this.boats.push({ x: j.x, y: j.y, who: null, sail: noise('sail', this.launched) < 0.35, aground: false }) }
  }

  protected tilled(farm: number, k: number) { return super.tilled(farm, k) && !this.pulled(at(...this.now!.farms[farm].cells[k])) }
  protected stations(v: Valley) { return this.masons(v, (i) => this.foot[i] === 1 || this.float[i] === 1) }
  protected rush(j: Task) { return j.what === 'house' || j.what === 'raise' ? 5 : j.what === 'plank' ? 4 : j.what === 'strip' ? 3 : 0 }
  protected fine(v: Valley) { return !galing(v) && !rough(v) && snow(v) < 0.5 && super.fine(v) }
  protected hides(v: Valley) { return blow(v) > 0.3 || harsh(v) > 0.72 || alarmed(v) }
  protected lands(w: Sailor) { return !w.boat }
  protected limp(w: Sailor) { return super.limp(w) && !w.boat && !w.swims }
  protected lasts(j: Task) { return j.what === 'fish' ? j.takes * Math.min(6, this.slow) : super.lasts(j) }
  protected most(v: Valley) { return v.phase === 'gold' ? 34 : v.phase === 'after' ? 24 : v.phase === 'build' ? 23 : 20 }
  protected bound(w: Sailor) { return !!w.boat || !!w.lost || !!w.tossed || w.whirled !== undefined }

  protected look(v: Valley) {
    if (this.changed || v.blaze || ebbing(v) || rough(v) || galing(v) || v.fell === null || this.sank !== v.fell || this.torn !== v.sea!.planks.length) { this.survey(v); this.changed = false; this.torn = v.sea!.planks.length }
    this.beds = ebbing(v) && !alarmed(v) ? cellsWhere((i) => this.foot[i] === 1 && !this.planks.has(i) && !this.gleaned.has(i) && bared(v, i) && stranded(v, i)) : []
    this.jobs = v.empty === null && v.phase !== 'after' ? [...this.wanted(v), ...this.launch(v)] : []
  }
  protected falling(v: Valley) { return (x: number, y: number) => struck(v.old!, x, y) }
  protected seasons(v: Valley, dt: number) { this.weather(v); super.seasons(v, dt) }
  protected drift(v: Valley, dt: number) { this.current(v, dt); this.haulOut(v, dt); this.towing() }
  // ---- Fog, waterspouts and the great wave ---------------------------------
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
  holds(v: Valley, plot: number) { const p = v.plots[plot]; return rough(v) && !HOUSE.some(([a, b]) => this.hits.has(at(p.x + a, p.y + b))) }
  private lightUp(v: Valley) {
    // At the farthest corners of the planks, well apart.
    const all = v.sea!.planks.map(([i]): Cell => [i % W, Math.floor(i / W)]).filter(([x, y]) => !v.houses.some((h) => { const p = v.plots[h.plot]; return x >= p.x && x < p.x + 2 && y >= p.y - 1 && y < p.y + 2 }) && SIDES.some(([a, b]) => !v.sea!.planks.some((q) => q[0] === at(x + a, y + b))))
    this.beacons = []
    for (const [a, b] of [[-1, 0.4], [1, 0.4], [0, 1], [0.3, -1]]) {
      const far = [...all].sort((p, q) => q[0] * a + q[1] * b - p[0] * a - p[1] * b).find((c) => this.beacons.every((o) => Math.hypot(o[0] - c[0], o[1] - c[1]) > 4))
      if (far) this.beacons.push(far)
    }
  }
  private weather(v: Valley) {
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
          this.rename(w, out.who)
          this.rename(out, id)
          w = out
        }
        w.lost = true
        w.hidden = false
        this.drop(w)
      }
      if (v.hour > s.fog.to) for (const w of this.workers) if (w.lost && here(v, w.who)) { w.lost = false; this.drop(w) }
    } else { this.gave.clear(); this.strayed = false }
    if (!rough(v)) { this.hits.clear(); this.swept = 0; if (!s.dry) this.gleaned.clear(); return }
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
    for (let i = TOP * W; i < N; i++) if (!this.foot[i] && (this.float[i] || ebbing(this.now!))) { const d = Math.hypot((i % W) - x, Math.floor(i / W) - y); if (d < near && !this.boats.some((b) => (b.to ? at(...b.to) : under(b)) === i)) { near = d; best = [i % W, Math.floor(i / W)] } }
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
  private torn = -1

  protected fate(v: Valley, w: Sailor): 'stays' | 'gone' | null {
    // Rows on and on, until nobody can see the light.
    if (w.lost && w.boat) { this.drop(w); w.lost = false; w.going = true; this.strayed = true; return 'stays' }
    if (!rough(v) || !v.sea!.wave?.swept.some((o) => o.id === w.who)) return null
    if (w.hidden) return 'gone'
    if (!this.passed(v, w.x)) return 'stays'
    this.onLoss(w, 'swept')
    return 'gone'
  }
  protected match(v: Valley) {
    // Those who sail on share boats. Over the dry sea bed everybody walks.
    const off = v.sea!.left.filter((o) => v.hour - o.hour < 20)
    const since = v.hour - v.founded!
    const now = off.filter((o) => !this.off.has(o.id)).map((o) => o.id)
    for (const id of now) this.off.add(id)
    if (since < 40) for (let k = 0; k < now.length; k += 3) this.sail(v, now.slice(k, k + 3), k / 3)
    else for (const id of now) if (this.setOut(v, id)) this.sailed = true
    // They're still on their rafts.
    super.match(v, since < 6 && !off.length && living(v).length > 5 ? 9 : 99)
  }
  private off = new Set<number>()
  private sail(v: Valley, ids: number[], n: number) {
    const [x0, y0] = [this.plan.start[0][0], this.plan.start[0][1]]
    // From the rafts themselves, out to the open side.
    const spots = this.moorings().sort((a, b) => Math.hypot((a % W) - x0, Math.floor(a / W) - y0) - Math.hypot((b % W) - x0, Math.floor(b / W) - y0))
    const at0 = spots[Math.min(spots.length - 1, n)]
    if (at0 === undefined) return
    for (const w of this.workers) if (ids.includes(w.who)) { this.drop(w); if (w.boat) w.boat.who = null }
    this.workers = this.workers.filter((w) => !ids.includes(w.who))
    const boat: Boat = { x: at0 % W, y: Math.floor(at0 / W), who: ids[0], sail: true, aground: false }
    this.boats.push(boat)
    this.workers.push({ ...this.sailor(v, ids[0]), x: boat.x, y: boat.y, busy: n * 1.6 * Math.min(8, this.slow), boat, going: true, crew: ids.slice(1).map(lookOf) })
    this.sailed = true
  }

  private sailor(v: Valley, id: number): Sailor { return { ...this.body(v, id), job: null, how: [], boat: null, swims: false } }
  protected enter(v: Valley, id: number, afar: boolean): Sailor {
    const w = this.sailor(v, id)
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
    } else this.atHome(v, w)
    this.workers.push(w)
    return w
  }

  protected act(v: Valley, w: Sailor, dt: number) {
    // The deck burnt away under somebody with a bucket.
    if (w.bucket && w.swims && w.ablaze === undefined && !w.path.length) { w.bucket = undefined; w.busy = 0; w.working = false; this.go(w, nearest(this.shoreline(), w), true, true) }
    if ((v.blaze || w.ablaze !== undefined || w.bucket) && !(w.swims && w.path.length && w.ablaze === undefined) && !w.going && this.brigade.act(v, w, dt)) { w.swims = !w.boat && !this.foot[under(w)]; return }
    if (this.thrown(v, w, dt)) return
    if (w.boat && !w.going && !w.lost && snow(v) > 0.72 && this.snowfolk.ashore(w)) { const chore = w.chore; this.drop(w); w.chore = chore; this.moor(w) }
    if (w.chore && !w.going && !w.boat && this.snowfolk.act(v, w, dt)) { w.swims = false; return }
    if (w.timber && !w.going && !w.boat && this.woodfolk.act(v, w, dt)) return
    const pace = PACE * (w.boat ? 0.9 : 1)
    if (w.going) {
      if (w.busy > 0) { w.busy -= dt; return }
      if (w.x < -1 || w.x > W) { this.gone.add(w); return }
      if (!w.path.length) {
        // To the nearest edge that can be reached.
        const y = Math.max(TOP + 1, Math.min(H - 1, Math.round(w.y)))
        if (w.x < 0.1 || w.x > W - 1.1) { const out = w.x < 1 ? -1 : W; w.path = [[out, Math.round(w.y)], [out < 0 ? -2 : W + 1, Math.round(w.y)]]; w.how = w.path.map(() => (w.boat ? 'boat' : 'foot')) }
        else {
          const side = noise('side', w.who) < 0.5 ? 0 : W - 1
          const tries: Cell[] = [[side, y], [W - 1 - side, y], [side, 5], [W - 1 - side, 5]]
          if (!tries.some((c) => (w.boat ? this.float[at(...c)] : this.foot[at(...c)]) && this.go(w, c, true)) && !this.go(w, [side, y], false, true)) { this.gone.add(w); return }
        }
      }
      this.move(w, dt, pace * 0.75)
      return
    }
    const rafting = this.rafting(w)
    if (!rafting && this.retire(v, w)) return
    if (w.lost && this.stray(v, w, dt, pace)) return
    if (v.sea!.spout && this.flee(v, w, dt, pace)) return
    if (!(rafting && !this.hides(v)) && this.goIn(v, w, dt, pace)) return
    // The planks have gone from under them, or the water from under their boat.
    const here = under(w)
    if (w.boat && !this.float[here] && w.x >= 0 && w.x <= W - 1) { this.drop(w); this.moor(w) }
    // Stepping into a boat or out of one, nobody gets their feet wet.
    if (!w.how[0] || w.how[0] === 'swim' || w.boat || this.foot[here]) w.swims = !w.boat && !this.foot[here] && this.float[here] === 1
    if (w.path.length && w.busy > 0 && w.x < 0) { w.busy -= dt; return }
    this.toil(v, w, dt, pace * (this.weak(v, w) ? 0.55 : 1))
  }
  protected toils(_v: Valley, w: Sailor, dt: number) { if (w.job?.what === 'swim' && Math.floor(w.busy / 1.7) !== Math.floor((w.busy - dt) / 1.7)) this.onSplash(w.x + (noise('sp', this.clock) - 0.5) * 0.6, w.y, false) }
  protected finished(_v: Valley, w: Sailor, j: Task) {
    switch (j.what) {
      case 'house': if (!this.done.has(j.key) && !this.foot[under(w)]) { this.drop(w); return false } break
      case 'drag': {
        const b = this.boats.find((o) => o.aground && o.who === null && !o.to && farFrom(w, [o.x, o.y]) < 2)
        const pools = cellsWhere((i) => this.float[i] === 1 && !this.boats.some((o) => under(o) === i))
        this.letGo(w)
        w.job = null
        w.working = false
        if (b && pools.length && this.task(w, 'launch', nearest(pools, w), 2)) { w.tow = b; return false }
        return
      }
      case 'launch': {
        const b = w.tow
        const pool = b && cellsWhere((i) => this.float[i] === 1).filter((c) => farFrom(w, c) < 1.6)[0]
        if (pool) { [b.x, b.y] = pool; this.onSplash(pool[0], pool[1], true) }
        w.tow = undefined
        break
      }
      case 'glean': this.gleaned.add(at(j.x, j.y)); w.load = 'in'; w.sacks = 1; break
      case 'salvage': { const o = this.drifts.find((d) => d.who === w.who); if (o) { this.drifts = this.drifts.filter((d) => d !== o); w.load = 'log' } break }
      case 'stash': w.load = undefined; this.woodfolk.stock = Math.min(STACK, this.woodfolk.stock + 3); break
      case 'pick': for (const [a, b] of this.plan.kelp) if (Math.abs(a - j.x) + Math.abs(b - j.y) <= 1) this.picked.add(at(a, b))
    }
    this.letGo(w)
  }
}
const TALL = [[0, 1], [0, -1], [1, 0], [-1, 0]]
const BACK = new Int16Array(N * 2)
const OPEN = new Int16Array(N * 2)
const here = (v: Valley, id: number) => living(v).some((p) => p.id === id)
/** Does a fish lie here when the sea draws back? */
export const stranded = (v: Valley, i: number) => noise(v.sea!.wave?.from ?? v.seed, 'fish', i) < 0.2
