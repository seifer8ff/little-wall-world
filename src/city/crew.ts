import { noise } from '../core/rng'
import { H, SIZE, TOP, W, at, inLake, ring, type Cell } from '../wonders/land'
import { door, given, inside, rafts, rubbleOf, type Golden } from './layout'
import { planOf } from './sea'
import { planOf as greenPlan } from './green'
import { planOf as magmaPlan } from './magma'
import { planOf as pollutedPlan } from './polluted'
import { raging } from './blaze'
import { Brigade, type Hand, type Ways } from './brigade'
import { lotOf } from './golden'
import { Snowfolk } from './snowfolk'
import { OPEN as GROUND, PATH, way } from './steps'
import { Footing, laying } from './trails'
import { Woodfolk } from './woodfolk'
import { DAY, LONG, STONES, cleared, crop, depth, famished, harsh, hunger, isSick, living, stormy, wet, years, type Valley } from './sim'

/**
 * The people who do the work. The simulation decides what gets built and when.
 * Nothing it decides is shown until someone here has walked over and done it.
 * Runs on watching time, so people stroll at the same pace at any speed.
 */
export interface Worker extends Hand {
  look: number
  /** Which person in the simulation this is, so the sick on the map are the sick in the crowd. */
  who: number
  x: number
  y: number
  path: Cell[]
  job: Job | null
  /** Seconds left at the job, or left standing about. */
  busy: number
  working: boolean
  /** Indoors, or still beyond the edge of the map. */
  hidden: boolean
  ill: boolean
  /** Sitting on the ground, too weak to stand. */
  down: boolean
  /** Going in through the nearest door, and out of sight. */
  leaving?: boolean
  /** On the wonder's steps, or on a raft: a place of their own, in tiles, off the ground. */
  aloft?: boolean
  /** Which place on the steps is theirs, in the last flood. */
  perch?: number
  /** Carrying food, into the store or home from it, or sand to the pyramid. */
  load?: 'in' | 'home' | 'sand'
  /** How many sacks, up to three. */
  sacks?: number
  /** Buried up to the arm, until somebody digs them out. */
  held?: boolean
  /** Which raft they're lashing together. */
  raft?: number
}
export type What = 'dig' | 'fence' | 'palm' | 'rescue' | 'dump' | 'level' | 'clear' | 'grave' | 'lay' | 'raise' | 'road' | 'canal' | 'field' | 'house' | 'patch' | 'path' | 'bridge' | 'tend' | 'forage' | 'gather' | 'store' | 'fetch' | 'eat' | 'pick' | 'queue' | 'sit'
export interface Job { /** Their place in the line at the pot. */ slot?: number; key: string; x: number; y: number; takes: number; dust: boolean; what: What; cells?: Cell[]; /** When it was decided, for digging. */ hour?: number }

export const PACE = 2.4
/** If nobody gets to it in this many seconds, it's done out of sight, so the world never falls behind. */
export const PATIENCE = 13
export const LOOKS = [5, 10, 9, 1, 2]
export const lookOf = (id: number) => LOOKS[id % LOOKS.length]

export class Crew {
  workers: Worker[] = []
  private readonly ways: Ways<Worker> = {
    hands: () => this.workers,
    walk: (w, to) => this.walk(this.now!, w, to),
    move: (w, dt, pace) => {
      let left = pace * dt
      while (left > 0 && w.path.length) {
        const [x, y] = w.path[0]
        const far = Math.hypot(x - w.x, y - w.y)
        if (far <= left) { [w.x, w.y] = [x, y]; w.path.shift(); left -= far } else { w.x += ((x - w.x) / far) * left; w.y += ((y - w.y) / far) * left; left = 0 }
      }
    },
    drop: (w) => this.leave(w),
    banks: () => DRY.filter(([x, y]) => !this.pond(at(x, y)) && WIDE.some(([a, b]) => inside(x + a, y + b) && this.pond(at(x + a, y + b)))),
    pools: () => DRY.filter((c) => this.water.has(at(...c))).concat(LAKE),
    bears: () => true,
    stands: (i) => { const [x, y] = [i % W, Math.floor(i / W)]; const v = this.now!; return inside(x, y) && !this.pond(i) && !v.standing.some((o) => ring(o, x, y) === 0) && !(v.stones > 0 && ring(v.site, x, y) === 0) },
    out: (id, plot) => { const v = this.now!; if (!living(v).some((p) => p.id === id)) return null; this.enter(v, id, false); const w = this.workers[this.workers.length - 1]; [w.x, w.y] = door(v.plots[plot]); return w },
    loose: () => true,
    rename: (w, id) => { w.who = id },
    ice: () => LAKE,
    doors: () => this.built(this.now!).map((h) => door(this.now!.plots[h.plot])),
    waiting: () => this.jobs.reduce((n, j) => n + (j.what === 'dig' || this.taken.has(j.key) || this.done.has(j.key) ? 0 : 1), 0),
    rest: (v, w) => this.asleep(v, w.who) || stormy(v) || harsh(v) > 0.72,
    sandy: true,
  }
  /** Whoever is fighting a fire, or on fire, and whoever is out in the snow. */
  readonly brigade: Brigade<Worker> = new Brigade<Worker>(this.ways)
  readonly woodfolk: Woodfolk<Worker> = new Woodfolk<Worker>(this.ways)
  readonly snowfolk: Snowfolk<Worker> = new Snowfolk<Worker>(this.ways, this.woodfolk)
  private now: Valley | null = null
  /** Is there water here, besides what a flood brings? */
  pond(i: number) { return inLake(i % W, Math.floor(i / W)) || this.water.has(i) }
  /** They leave their work as it is. A house half built stays half built. */
  private leave(w: Worker) {
    w.chore = w.timber = undefined
    if (w.job) {
      const from = this.begun.get(w.job.key)
      if (from !== undefined) { this.rested.set(w.job.key, Math.min(1, (this.clock - from) / (3 * this.slow))); this.begun.delete(w.job.key) }
      this.taken.delete(w.job.key)
    }
    w.job = null
    w.working = false
    w.path = []
    w.busy = 0
  }
  private done = new Set<string>()
  private waiting = new Map<string, number>()
  private taken = new Set<string>()
  /** How far along a house was when its builder had to leave it. */
  private rested = new Map<string, number>()
  /** When work on each house began, in seconds of watching. */
  private begun = new Map<string, number>()
  private clock = 0
  private looked = -1
  private hour = 0
  private jobs: Job[] = []
  /** Tiles of the golden city that somebody has laid. */
  private laid = new Set<number>()
  /** For the tests: how many jobs were done by hand, and how many had to be hurried. */
  byHand = 0
  hurried = 0
  /** How much longer each job takes on the clock on the wall, where a house shouldn't go up in seconds. */
  slow = 1
  /** How dark it is, from 0 to 1. */
  dark = 0
  /** Something's on fire, and nobody can sleep. */
  private alarm = false
  /** When the clock runs fast, so do they. */
  haste = 1
  /** Rafts finished so far, in the order rafts() gives. */
  lashed = new Set<number>()
  /** Called when someone on the map dies, or is taken by the water. */
  onLoss: (w: Worker, how: 'dies' | 'swept') => void = () => {}
  /** Called where dirt flies. */
  onDig: (x: number, y: number) => void = () => {}

  /** Sacks and baskets in the store. Each was carried in by somebody, and is carried off by somebody. */
  stock = 0
  /** Tiles where hungry people have stripped everything that grew, until it grows back. */
  picked = new Set<number>()
  /** When there was last too little to eat, in hours. */
  private lean = -999
  /** True once something has grown back. */
  regrown = false

  /** How far up the sand ramp goes, in the same measure as the pyramid. Every basket of it is carried there. */
  ramp = 0
  /** Which tile somebody lies buried under, and whether the last one has been dug out. */
  trapped: number | null = null
  freed = true

  has(key: string) { return this.done.has(key) }
  /** Has this tile been made golden? */
  golden(i: number) { return this.laid.has(i) }

  /** The golden city, stretch by stretch. A house goes up once all the ground under it is laid. */
  private renewal(v: Valley, g: Golden, past = false): Job[] {
    const out: Job[] = this.shovel(v)
    this.undo(v)
    // Nobody builds while something burns.
    if (raging(v) && !past) return out
    if (this.ramp > 0) out.push({ key: `q${Math.ceil(this.ramp * LAYERS)}`, ...foot(v), takes: 1.4, dust: true, what: 'level' })
    v.yard.forEach((_, k) => { if (!this.done.has(graveKey(k))) out.push({ key: graveKey(k), x: v.graves[k][0], y: v.graves[k][1], takes: 0.9, dust: true, what: 'grave' }) })
    for (let i = 0; i < g.ring.length; i++) if (g.tiles[i] && v.rings > g.ring[i] + 0.5 && (g.ring[i] === 0 || given(v.standing, i % W, Math.floor(i / W)))) this.laid.add(i)
    g.strips.forEach((s, n) => {
      if (s.ring > v.rings || this.done.has(`s${n}`)) return
      out.push({ key: `s${n}`, x: s.cells[0][0], y: s.cells[0][1], takes: 0, dust: true, what: 'lay', cells: s.cells })
    })
    for (const [i, hour] of v.broken ?? []) if (!this.laid.has(i) && !this.done.has(relayKey(i, hour))) out.push({ key: relayKey(i, hour), x: i % W, y: Math.floor(i / W), takes: 0, dust: true, what: 'lay', cells: [[i % W, Math.floor(i / W)]] })
    const raise = (key: string, x: number, y: number, w: number) => {
      if (this.done.has(key)) return
      for (let k = 0; k < w * 2; k++) if (!this.laid.has(at(x + (k % w), y + Math.floor(k / w)))) return
      out.push({ key, x, y: Math.min(H - 1, y + 2), takes: 3, dust: false, what: 'raise' })
    }
    g.things.forEach((o, n) => { if (o.what === 'palace') raise(raiseKey(n), o.x, o.y, 3) })
    for (const h of v.houses) if (lotOf(v, h.plot)) raise(houseKey(h.plot, h.since), v.plots[h.plot].x, v.plots[h.plot].y, 2)
    return out
  }
  /** What the water tore up is gone until somebody has laid it again. */
  private undo(v: Valley) { for (const [i, hour] of v.broken ?? []) if (!this.done.has(tornKey(i, hour))) { this.done.add(tornKey(i, hour)); this.laid.delete(i) } }
  /** Whoever is under the sand comes first, and then the sand itself. */
  private shovel(v: Valley): Job[] {
    const s = v.sand
    const out: Job[] = []
    if (!s) return out
    if (s.under) { const { i, hour } = s.under; for (const [k, [x, y]] of beside(v, i).entries()) if (!this.done.has(rescueKey(hour, k))) out.push({ key: rescueKey(hour, k), x, y, takes: 2.4, dust: true, what: 'rescue' }) }
    for (const o of s.dug) { const cells = o.cells.filter((c) => !this.done.has(digKey(at(...c), o.hour))); if (cells.length) out.push({ key: `d${o.hour}:${at(...o.cells[0])}`, x: cells[0][0], y: cells[0][1], takes: 0, dust: true, what: 'dig', cells, hour: o.hour }) }
    return out
  }
  /** How far along a house looks, from 0 to 1, or -1 if nobody has started. */
  house(key: string) {
    if (this.done.has(key)) return 1
    const from = this.begun.get(key)
    if (from === undefined) return this.rested.get(key) ?? -1
    return Math.min(1, (this.clock - from) / (3 * this.slow))
  }

  /** What has been decided on that nobody has done yet. Things in a line are done in order. `past` is for what was done long ago. */
  private wanted(v: Valley, past = false): Job[] {
    // Nothing new is laid on ground that rubble still covers.
    const under = (this.covered = new Set(v.fell === null ? [] : v.rubble.map((c) => at(...c)).filter((i) => !this.done.has(clearKey(i)))))
    const out: Job[] = []
    const add = (what: What, key: string, [x, y]: Cell, takes: number) => {
      if (this.done.has(key)) return false
      out.push({ key, x, y, takes, dust: what !== 'house' && what !== 'patch', what })
      return true
    }
    const line = (what: What, key: (k: number) => string, cells: Cell[], upTo: number, takes: number, gangs = 1) => {
      for (let k = 0, open = 0; k < cells.length && k < upTo && open < gangs; k++) if (!under.has(at(...cells[k])) && add(what, key(k), cells[k], takes)) open++
    }
    const s = v.sand
    const sand = this.shovel(v)
    out.push(...sand.filter((j) => j.what === 'rescue'))
    // Nobody has the strength to build, or the time while something burns. They still bury their dead.
    if ((famished(v) || raging(v)) && !past) { v.yard.forEach((_, k) => add('grave', graveKey(k), v.graves[k], 0.9)); return out }
    for (const h of v.houses) {
      const p = v.plots[h.plot]
      // One that stood there before is still there, with rubble up against it.
      if (!(past && h.since <= v.fell!) && (under.has(at(p.x, p.y)) || under.has(at(p.x + 1, p.y)) || under.has(at(p.x, p.y + 1)) || under.has(at(p.x + 1, p.y + 1)))) continue
      add('house', houseKey(h.plot, h.since), door(p), 3)
      if (!h.worn && !this.done.has(patchKey(h.plot, v.again)) && v.again) add('patch', patchKey(h.plot, v.again), door(p), 2)
    }
    if (s) {
      out.push(...sand.filter((j) => j.what === 'dig'))
      s.fences.forEach((f, n) => { line('fence', (k) => fenceKey(n, k), f.cells, 9, 0.9); if (past || this.done.has(fenceKey(n, f.cells.length - 1))) line('palm', (k) => palmKey(n, k), f.palms, 9, 0.8) })
    }
    let open = 0
    for (const [key, c] of laying(v, (key) => past || this.done.has(key))) if ((past || open < 4) && !under.has(at(...c)) && add('path', key, c, 0.15)) open++
    v.farms.forEach((f, n) => line('field', (k) => fieldKey(n, k), f.cells, f.opened === null ? 0 : (v.hour - f.opened) / 3, 0.45, 2))
    v.canals.forEach((c, n) => line('canal', (k) => canalKey(n, k), c, v.dug[n], 0.6))
    // Planks go over it as soon as there's water to cross.
    for (const [i, key] of this.spans(v)) if (this.done.has(canalKey(...key))) add('bridge', spanKey(i), [i % W, Math.floor(i / W)], 0.6)
    if (v.fell !== null) {
      let k = 0
      for (const row of v.heaps) {
        k += row.length
        if (k > cleared(v) + 5) break
        const key = `z${at(...row[0])}`
        if (!this.done.has(key)) out.push({ key, x: row[0][0], y: row[0][1], takes: 0.5, dust: true, what: 'clear', cells: row })
      }
    }
    v.yard.forEach((_, k) => add('grave', graveKey(k), v.graves[k], 0.9))
    if (v.phase === 'build' || v.stones > 0) v.roads.forEach((r, n) => line('road', (k) => roadKey(n, k), [...r].reverse(), 99, 0.25, 2))
    const n = v.houses.length
    if (n >= 10) line('road', (k) => laneKey(at(...v.lanes[k])), v.lanes, v.quarter === null ? (n - 9) * 9 : 999, 0.25, 3)
    return out
  }

  /** Marks everything as done, as after a jump in time. */
  catchUp(v: Valley, golden: Golden | null = null, jump = true) {
    if (jump) {
      this.ramp = v.phase === 'build' ? v.stones / STONES : 0
      this.brigade.skip(v)
      this.stock = Math.round(stores(v))
      this.picked.clear()
      this.regrown = false
      if (hunger(v) > 0.3) { const wild = this.wild(v); for (const c of wild.slice(0, Math.round(wild.length * hunger(v) * 0.6))) this.picked.add(at(...c)) }
      for (const w of this.workers) w.load = undefined
    }
    if (golden) for (let more = this.renewal(v, golden, true); more.length; more = this.renewal(v, golden, true)) for (const j of more) this.finish(j)
    for (let more = this.wanted(v, true); more.length; more = this.wanted(v, true)) for (const j of more) { this.done.add(j.key); if (j.what === 'clear' || j.what === 'dig') for (const c of j.cells!) this.tread(j, c) }
    if (jump) { this.now = v; this.snowfolk.skip(v); this.woodfolk.skip(v) }
    this.waiting.clear()
    this.taken.clear()
    this.begun.clear()
    this.rested.clear()
    this.jobs = []
    for (const w of this.workers) { w.chore = w.timber = undefined; w.job = null; w.working = false; w.busy = 0; w.path = [] }
  }

  /** Canals, moats and pools that have been dug, which people walk around, and canals with nothing over them yet. */
  private water = new Set<number>()
  private ditch = new Set<number>()
  /** Ground that rubble still lies on. */
  private covered = new Set<number>()
  /** Where there's a path underfoot. */
  private footing = new Footing()
  /** Where planks go over a canal: wherever a path or a road crosses it, and here and there besides, so that it's never much out of anyone's way. */
  private spans(v: Valley): Map<number, [number, number]> {
    const out = new Map<number, [number, number]>()
    if (!v.dug.some(Boolean)) return out
    const over = new Set([...(v.trails ?? []).flatMap((t) => t.cells), ...(v.phase === 'grow' ? [] : v.roads.flat()), ...(v.houses.length >= 10 ? v.lanes : [])].map((c) => at(...c)))
    v.canals.forEach((c, n) => c.forEach((t, k) => { if (k < v.dug[n] && !inLake(...t) && (over.has(at(...t)) || k % 6 === 4)) out.set(at(...t), [n, k]) }))
    return out
  }
  private survey(v: Valley) {
    this.footing.look(v, (key) => this.done.has(key))
    for (const i of this.ditch) this.water.delete(i)
    this.ditch.clear()
    v.canals.forEach((c, n) => c.forEach((t, k) => { if (k < v.dug[n] && this.done.has(canalKey(n, k)) && !this.done.has(spanKey(at(...t))) && !this.laid.has(at(...t))) { this.ditch.add(at(...t)); this.water.add(at(...t)) } }))
  }

  private home(v: Valley, w: Worker, luck: number): Cell {
    const h = v.houses.length ? v.houses[Math.floor(luck * v.houses.length)] : null
    return h ? door(v.plots[h.plot]) : door(v.plots[0])
  }

  /** Everything that can still be picked, nearest the houses first. */
  private wild(v: Valley): Cell[] {
    const homes = v.houses.map((h) => v.plots[h.plot])
    if (!homes.length) return []
    const lived = new Set(v.houses.filter((h) => v.hour - h.since > 2 * DAY).map((h) => h.plot))
    return growth(v).filter(({ cell, canal, plot }) => (plot === undefined || lived.has(plot)) && !this.picked.has(at(...cell)) && (!canal || this.done.has(canalKey(...canal))) && !deep(v, ...cell))
      .map(({ cell }) => ({ cell, far: homes.reduce((m, p) => Math.min(m, Math.hypot(p.x + 0.5 - cell[0], p.y + 0.5 - cell[1])), 99) }))
      .sort((a, b) => a.far - b.far).map((o) => o.cell)
  }
  /** Once they're fed again, it all grows back, some of it sooner. */
  private regrow(v: Valley) {
    if (hunger(v) > 0.15) { this.lean = v.hour; return }
    if (this.picked.size) for (const i of this.picked) if (v.hour - this.lean > 20 + noise('regrow', i) * 4.5 * DAY) { this.picked.delete(i); this.regrown = true }
  }

  /** One of the few doors nearest the store. */
  private nearby(v: Valley, { x, y }: Store, luck: number): Cell {
    const doors = this.built(v).map((h) => door(v.plots[h.plot])).sort((a, b) => Math.hypot(a[0] - x, a[1] - y) - Math.hypot(b[0] - x, b[1] - y)).slice(0, 6)
    return doors[Math.floor(luck * doors.length)]
  }

  /** Food is carried to the store as it comes in, and home again as it's eaten. */
  private larder(v: Valley, w: Worker): boolean {
    if (w.load === 'sand') { const { x, y } = foot(v); w.job = { key: '', x, y, takes: 0.7, dust: true, what: 'dump' }; if (this.walk(v, w, [x, y])) return true; w.job = null; w.load = undefined }
    const place = storeAt(v)
    if (!place || w.ill || w.leaving || !v.houses.length) return false
    const to = (what: What, cell: Cell, takes: number) => {
      w.job = { key: '', x: cell[0], y: cell[1], takes, dust: false, what }
      if (this.walk(v, w, cell)) return true
      w.job = null
      w.load = undefined
      return false
    }
    const front: Cell = [place.x + Math.floor(noise('front', w.who, this.clock) * place.w), Math.min(H - 1, place.y + place.h)]
    if (w.load === 'in') return to('store', front, 0.4)
    if (w.load === 'home') return to('eat', this.nearby(v, place, noise('eats', w.who, this.clock)), 0.3)
    const want = stores(v)
    const busy = (a: What, b: What, load: 'in' | 'home') => this.workers.filter((o) => o !== w && (o.job?.what === a || o.job?.what === b || o.load === load)).length
    const coming = busy('gather', 'store', 'in')
    const going = this.workers.filter((o) => o !== w && o.job?.what === 'fetch').length
    if (coming < 4 && want - this.stock - coming > 0.6) {
      const from = [ripe(v), growth(v).filter((o) => o.berries).map((o) => o.cell).filter((c) => !this.picked.has(at(...c)) && !wet(v, at(...c)))].find((l) => l.length)
      return !!from && to('gather', from[Math.floor(noise('from', w.who, this.clock) * from.length)], 1)
    }
    if (going < 7 && this.stock - going - want > 0.6) return to('fetch', front, 0.5)
    return false
  }

  /** What the hungry do: strip the bushes, wait at the pot, or sit in a doorway. */
  private scrape(v: Valley, w: Worker, luck: number): boolean {
    const bad = hunger(v)
    if (bad < 0.3 || !v.houses.length || v.phase === 'gold') return false
    const go = (what: What, cell: Cell, takes: number, slot?: number) => {
      w.job = { key: '', x: cell[0], y: cell[1], takes, dust: false, what, slot }
      if (this.walk(v, w, cell)) return true
      w.job = null
      return false
    }
    if (luck < 0.62 && !w.ill) {
      const claimed = new Set(this.workers.flatMap((o) => (o.job?.what === 'pick' ? [at(o.job.x, o.job.y)] : [])))
      const near = this.wild(v).filter((c) => !claimed.has(at(...c))).slice(0, 8)
      if (near.length) return go('pick', near.reduce((a, b) => (Math.hypot(b[0] - w.x, b[1] - w.y) < Math.hypot(a[0] - w.x, a[1] - w.y) ? b : a)), 0.9)
    }
    if (bad < 0.5 || this.stock - stores(v) > 2) return false
    const line = lineAt(v).slice(0, Math.round(bad * 9))
    const slot = line.findIndex((_, k) => !this.workers.some((o) => o.job?.slot === k))
    if (slot >= 0 && luck < 0.9) return go('queue', line[slot], 3, slot)
    if (bad < 0.6) return false
    const [x, y] = door(v.plots[(v.houses.find((h) => h.plot === living(v).find((p) => p.id === w.who)?.home) ?? v.houses[0]).plot])
    return go('sit', [x + (w.who % 2 && x + 1 < W && !inLake(x + 1, y) ? 1 : 0), y], 7 + luck * 8)
  }

  /** Houses somebody has finished building. */
  private built(v: Valley) { return v.houses.filter((h) => h.left === undefined && !(h.burning !== undefined && v.blaze) && this.done.has(houseKey(h.plot, h.since))) }
  private roofs = 0

  /** Is this person in bed? Everyone goes at a time of their own, and a few sit up by the fire. */
  asleep(v: Valley, id: number): boolean { return !this.alarm && this.roofs > 0 && !drowning(v) && abed(v, id, this.dark) }

  /** Finds a way on foot. False if there isn't one. */
  private walk(v: Valley, w: Worker, to: Cell, swim = false, through = false): boolean {
    const start = at(Math.round(w.x), Math.round(w.y))
    const goal = at(...to)
    // Around the flames, unless there's no other way.
    const hot = this.brigade.hot[start] || through ? null : this.brigade.hot
    const path = way(start, to, (i) => i === goal, (_, i) => {
      if (i === goal) return GROUND
      const [x, y] = [i % W, Math.floor(i / W)]
      if (inLake(x, y) || (hot && hot[i]) || v.standing.some((o) => ring(o, x, y) === 0) || (v.stones > 0 && ring(v.site, x, y) === 0) || (!swim && deep(v, x, y))) return 0
      // Through a ditch only where there's no other way at all.
      if (!swim && this.water.has(i)) return this.ditch.has(i) ? 200 : 0
      return this.footing.trod[i] ? PATH : GROUND
    })
    w.path = path ?? []
    return !!path || (!!v.blaze && !!hot && this.walk(v, w, to, swim, true))
  }

  private next(v: Valley, w: Worker, golden: Golden | null) {
    const luck = noise('stroll', this.clock, w.who, w.x, w.y)
    const go = (what: What, cells: Cell[], takes: number, dust: boolean) => {
      // In a flood there may be nowhere to go.
      if (!cells.length) { w.busy = 1; return }
      const [x, y] = cells[Math.floor(noise('spot', this.clock, w.x, w.who) * cells.length)]
      w.job = { key: '', x, y, takes, dust, what }
      if (!this.walk(v, w, [x, y])) { w.job = null; w.busy = 0.5 }
    }
    if (golden) {
      // Nothing left to build just now, so they enjoy it.
      if (!this.jobs.some((j) => !this.taken.has(j.key) && !this.done.has(j.key))) {
        const walks = golden.tiles.flatMap((t, i): Cell[] => ((t === 'avenue' || t === 'plaza' || t === 'bridge') && golden.ring[i] && this.laid.has(i) ? [[i % W, Math.floor(i / W)]] : []))
        const hour = v.hour % DAY
        // In the evening they come together at the foot of the pyramid. By day there are gardens to see to.
        const square = hour >= 19 && hour < 23 ? walks.filter(([x, y]) => ring(v.site, x, y) < 4) : []
        const beds = golden.tiles.flatMap((t, i): Cell[] => ((t === 'lawn' || t === 'field') && this.laid.has(i) ? [[i % W, Math.floor(i / W)]] : []))
        const slow = this.slow > 1 ? 8 : 1
        if (square.length) go('queue', square, (2 + luck * 5) * slow, false)
        else if (luck < 0.45 && beds.length && !w.ill) go('tend', beds, (1.5 + luck * 4) * slow, true)
        else go('forage', walks, 1 + luck * 3, false)
        return
      }
    }
    if (deep(v, w.x, w.y)) {
      // Out of the water first, by the shortest way.
      const dry = DRY.filter(([x, y]) => depth(v, at(x, y)) <= 0)
      const near = dry.length ? dry.reduce((a, b) => (Math.hypot(a[0] - w.x, a[1] - w.y) <= Math.hypot(b[0] - w.x, b[1] - w.y) ? a : b)) : null
      if (near) this.walk(v, w, near, true)
      w.busy = 0.2
      return
    }
    if (!w.load && (this.snowfolk.take(v, w) || (!golden && this.woodfolk.take(v, w)))) return
    // A roof comes before anything else, while there are only a few of them.
    const roof = this.workers.length < 4 && !w.load && this.jobs.some((j) => j.what === 'house' && !this.taken.has(j.key) && !this.done.has(j.key))
    if (!roof && (!golden || this.stock || w.load) && (this.dark < 0.6 || w.load) && this.larder(v, w)) return
    if (this.dark > 0.6 && !golden) {
      // Whoever is still up sits by the fire.
      const [px, py] = potAt(v)
      const seats = [[-1, 0], [1, 1], [0, 1], [2, 0], [-1, 1], [2, 1]].map(([a, b]): Cell => [px + a, py + b]).filter(([x, y]) => inside(x, y) && !inLake(x, y))
      if (seats.length) { go('queue', seats, 12 + luck * 30, false); return }
    }
    // What's under water waits until it isn't. And there's more to do than dig.
    const spare = this.workers.filter((o) => o.job?.what === 'dig' || o.load === 'sand').length < this.workers.length * 0.4
    const mine = this.jobs.filter((j) => (spare || j.what !== 'dig') && !this.taken.has(j.key) && !this.done.has(j.key) && !deep(v, j.x, j.y) && this.woodfolk.ready(v, j.what))
    if (mine.length && !w.ill) {
      // The nearest thing, but what has waited longest pulls harder.
      const cost = (j: Job) => Math.hypot(j.x - w.x, j.y - w.y) - (this.waiting.get(j.key) ?? 0) * 1.2 - (j.what === 'rescue' ? 99 : j.what === 'house' || j.what === 'raise' ? 5 : j.what === 'dig' ? (this.ditch.has(at(j.x, j.y)) ? 9 : 1) : j.what === 'road' ? 3 : j.what === 'clear' ? 4 : j.what === 'bridge' ? 9 : j.what === 'patch' ? 3 : 0)
      const job = mine.reduce((p, q) => (cost(q) < cost(p) ? q : p))
      this.taken.add(job.key)
      w.job = job
      const there = this.woodfolk.by(v, w, job.what, () => this.walk(v, w, [job.x, Math.min(H - 1, job.y)]))
      this.woodfolk.sets(w, job)
      // Nobody stands in the ditch they're digging.
      if ((job.what === 'canal' || job.what === 'bridge') && w.path.length > 1) w.path.pop()
      if (!there) {
        w.job = null
        this.taken.delete(job.key)
        // Walled in by new canals: they turn up again beside somebody else.
        const free = golden && this.workers.find((o) => o !== w && !o.hidden && o.job)
        if (free) { [w.x, w.y] = [Math.round(free.x), Math.round(free.y)]; w.hidden = true; w.busy = 0.6 } else { this.finish(job); this.hurried++ }
      }
      return
    }
    if (this.scrape(v, w, luck)) return
    // Nothing to build: bring in the harvest, pick berries, or wander.
    const grain = ripe(v)
    if (grain.length && luck < 0.55 && !w.ill) { go('tend', grain, 1.6, false); return }
    if (living(v).length < 26 && luck < 0.85 && !w.ill) { go('forage', BUSHES.filter(([x, y]) => !wet(v, at(x, y))).slice(0, 40), 2.2, false); return }
    if (this.slow > 1 && !w.ill && !golden) {
      // An ordinary day: hoeing and weeding, gathering beside the lake, and now and then a rest.
      const plots = v.farms.filter((f) => f.opened !== null && !f.weeds).flatMap((f) => f.cells).filter((c) => !deep(v, ...c))
      if (plots.length && luck < 0.6) { go('tend', plots, 14 + luck * 40, true); return }
      if (luck < 0.8) { go('forage', BUSHES.filter(([x, y]) => !wet(v, at(x, y))), 8 + luck * 14, false); return }
    }
    this.walk(v, w, this.home(v, w, luck))
    w.busy = 1.5 + luck * 4
  }

  update(v: Valley, dt: number, golden: Golden | null) {
    if (v.hour - this.hour > 60 || v.hour < this.hour) this.catchUp(v, golden)
    this.hour = v.hour
    dt *= this.haste
    this.clock += dt
    this.roofs = this.built(v).length
    this.alarm = !!v.blaze || v.houses.some((h) => h.burning !== undefined)
    this.now = v
    this.brigade.slow = this.slow
    if (v.phase !== 'flood' && v.phase !== 'after') {
      this.brigade.look(v, dt)
      this.snowfolk.slow = this.slow
      this.snowfolk.look(v, dt, v.hour, this.dark)
    }
    if (v.phase === 'grow' || v.phase === 'build') {
      this.woodfolk.slow = this.slow
      this.woodfolk.look(v, dt, v.hour, this.dark)
    }
    this.unearth(v)
    const lively = (v.phase === 'grow' || v.phase === 'build' || v.phase === 'gold') && v.empty === null
    if (v.fell !== null && !this.fell) { this.fell = true; this.crush(v) }
    if (this.clock - this.looked > 0.3) {
      const passed = this.clock - Math.max(0, this.looked)
      this.looked = this.clock
      this.jobs = !lively ? [] : v.phase === 'gold' ? (golden ? this.renewal(v, golden) : []) : this.wanted(v)
      if (!lively && !drowning(v)) this.catchUp(v, golden, false)
      this.regrow(v)
      this.survey(v)
      if (golden) for (const i of this.laid) if (golden.tiles[i] === 'moat' || golden.tiles[i] === 'pool') this.water.add(i)
      if (!stormy(v) && harsh(v) < 0.5 && this.dark < 0.5 && !raging(v)) for (const j of this.jobs) {
        // Sand lies there until somebody has really dug it up.
        if (j.what === 'dig' || deep(v, j.x, j.y) || !this.woodfolk.ready(v, j.what)) continue
        const w = (this.waiting.get(j.key) ?? 0) + passed
        this.waiting.set(j.key, w)
        if (w > PATIENCE * this.slow && !this.taken.has(j.key)) { this.finish(j); this.hurried++ }
      }
      this.match(v, lively)
    }
    for (const w of this.workers) if (drowning(v)) this.flee(v, w, dt); else this.act(v, w, dt * (v.phase === 'gold' ? 1.35 : 1), golden)
    // Not in a ditch, and not under rubble.
    for (const w of this.workers) if (!drowning(v) && !this.water.has(at(Math.round(w.x), Math.round(w.y))) && !this.covered.has(at(Math.round(w.x), Math.round(w.y)))) for (const key of this.footing.under(w)) this.done.add(key)
    this.workers = this.workers.filter((w) => !gone.has(w))
    gone.clear()
  }

  /** Somebody caught by a storm lies where they fell until enough hands have dug there. */
  private unearth(v: Valley) {
    // The pyramid can't get far ahead of the way up it.
    if (v.phase === 'build') this.ramp = Math.max(this.ramp, v.stones / STONES - 0.1)
    const o = v.sand?.under
    const w = this.workers.find((q) => q.held)
    if (o && this.trapped === null && !this.done.has(`u${o.hour}`)) {
      if (!this.workers.some((q) => q.who === o.id) && living(v).some((p) => p.id === o.id)) this.enter(v, o.id, false)
      const q = this.workers.find((k) => k.who === o.id)
      if (!q) return
      this.leave(q)
      Object.assign(q, { x: o.i % W, y: Math.floor(o.i / W), held: true, hidden: true, leaving: false, load: undefined })
      this.trapped = o.i
      this.freed = false
    } else if (this.trapped !== null && (!o || beside(v, o.i).every((_, k) => this.done.has(rescueKey(o.hour, k))))) {
      if (o) this.done.add(`u${o.hour}`)
      if (w) { w.held = w.hidden = false; w.busy = 1.5; for (let k = 0; k < 4; k++) this.onDig(w.x + (k % 2) * 0.6 - 0.3, w.y - (k >> 1) * 0.3) }
      this.trapped = null
      this.freed = true
    }
  }

  private fell = false
  /**
   * The old wonder has come down. Those who died in it are the people seen
   * standing under it, and everybody else close by runs clear.
   */
  private crush(v: Valley) {
    const under = new Set(v.rubble.map((c) => at(...c)))
    const below = (w: Worker) => !w.hidden && under.has(at(Math.round(w.x), Math.round(w.y)))
    const dead = new Set(v.crushed)
    const spare = () => living(v).map((p) => p.id).find((id) => !this.workers.some((w) => w.who === id))
    // Nobody drops dead far from it: they turn out to be somebody else.
    for (const w of this.workers) if (dead.has(w.who) && !below(w)) {
      const other = this.workers.find((o) => below(o) && !dead.has(o.who))
      const id = w.who
      if (other) { w.who = other.who; other.who = id; continue }
      const free = spare()
      if (free !== undefined) w.who = free
    }
    const near = this.workers.filter((w) => !dead.has(w.who) && below(w))
    for (const w of near) {
      if (w.job) this.taken.delete(w.job.key)
      w.job = null
      w.working = false
      w.busy = 0.2
      const clear = DRY.filter(([x, y]) => !under.has(at(x, y)))
      const to = clear.reduce((a, b) => (Math.hypot(a[0] - w.x, a[1] - w.y) <= Math.hypot(b[0] - w.x, b[1] - w.y) ? a : b))
      this.walk(v, w, to)
    }
  }

  /** Everyone on the map is somebody in the crowd. */
  private match(v: Valley, lively: boolean) {
    const people = living(v)
    if (drowning(v)) {
      // Nobody new comes out now. Those who reach the top are out first.
      for (const id of v.saved) if (!this.workers.some((w) => w.who === id) && people.some((p) => p.id === id)) this.enter(v, id, false)
      this.workers.forEach((w) => { w.leaving = false })
      return
    }
    // Babies stay home until they've grown a little.
    const grown = people.filter((p) => v.hour - p.born > 5 * LONG * DAY)
    const most = lively ? (v.phase === 'gold' ? 40 : v.fell !== null && v.quarter === null ? 26 : v.phase === 'build' ? 16 : 18) : 0
    const here = new Map(people.map((p) => [p.id, p]))
    for (const w of this.workers) {
      const p = here.get(w.who)
      if (!p) { this.onLoss(w, 'dies'); if (w.job) this.taken.delete(w.job.key); gone.add(w); continue }
      w.ill = isSick(v, p)
      if (years(v, p) === 'old' && w.look !== 10) w.look = 7
    }
    const out = this.workers.filter((w) => !gone.has(w) && !w.leaving)
    const seen = new Set(this.workers.map((w) => w.who))
    // Newcomers are always seen walking in, and somebody else goes home to make room.
    const fresh = grown.filter((p) => p.came !== undefined && v.hour - p.came < 30 && !seen.has(p.id))
    const rest = grown.filter((p) => !seen.has(p.id) && !fresh.includes(p))
    const over = out.length + fresh.length - most
    if (over > 0) out.filter((w) => !w.job?.key && w.ablaze === undefined && !fresh.some((p) => p.id === w.who) && !(v.hour - (here.get(w.who)!.came ?? -99) < 60)).slice(0, over).forEach((w) => { w.leaving = true; w.job = null; w.path = []; w.working = false; w.busy = 0 })
    fresh.forEach((p) => this.enter(v, p.id, true))
    rest.slice(0, Math.max(0, most - out.length - fresh.length)).forEach((p) => this.enter(v, p.id, false))
  }

  /** Someone steps out of a door, or walks in from the left, above or below the lake. */
  private enter(v: Valley, id: number, afar: boolean) {
    const p = living(v).find((o) => o.id === id)!
    const w: Worker = { who: id, look: years(v, p) === 'old' && lookOf(id) !== 10 ? 7 : lookOf(id), x: 0, y: 0, path: [], job: null, busy: 0, working: false, hidden: false, ill: isSick(v, p), down: false }
    if (afar) {
      const high = door(v.plots[0])[1] < 12
      w.y = high ? 7 : 16
      if (wet(v, at(0, w.y))) w.y = high ? TOP : H - 1
      w.hidden = true
      w.busy = (this.workers.filter((o) => o.hidden).length + 1) * 0.7
    } else {
      const h = v.houses.find((o) => o.plot === p.home) ?? v.houses[0];
      [w.x, w.y] = h ? door(v.plots[h.plot]) : door(v.plots[0])
    }
    // Those who are in bed stay there.
    if (!afar && this.asleep(v, id)) w.hidden = true
    this.workers.push(w)
  }

  /** One tile of a long job is done: a street laid, or rubble or sand cleared. */
  private tread(j: Job, c: Cell) {
    // However often it was asked for, a tile only has to be dug out once.
    if (j.what === 'dig') { for (const o of this.now?.sand?.dug ?? []) if (o.cells.some((q) => at(...q) === at(...c))) this.done.add(digKey(at(...c), o.hour)); this.done.add(digKey(at(...c), j.hour!)) } else if (j.what === 'clear') this.done.add(clearKey(at(...c))); else this.laid.add(at(...c))
  }

  private finish(j: Job) {
    if (!j.key) return
    this.done.add(j.key)
    this.waiting.delete(j.key)
    this.taken.delete(j.key)
    this.begun.delete(j.key)
    this.rested.delete(j.key)
    if (j.cells) for (const c of j.cells) this.tread(j, c)
  }

  /** The last flood. They run for the wonder, climb it, and lash rafts together at the waterline. */
  private flee(v: Valley, w: Worker, dt: number) {
    const f = v.phase === 'flood' ? (v.hour - v.since) / (4 * DAY) : 1
    const pace = PACE * dt * 1.9
    const [sx, sy] = [v.site.x, v.site.y]
    w.hidden = false
    w.down = false
    const rank = v.saved.indexOf(w.who)
    const go = (x: number, y: number): boolean => {
      const far = Math.hypot(x - w.x, y - w.y)
      if (far <= pace) { [w.x, w.y] = [x, y]; return true }
      w.x += ((x - w.x) / far) * pace
      w.y += ((y - w.y) / far) * pace
      return false
    }
    if (w.aloft) {
      const order = rafts(v.site)
      // Rafts are lashed on one after another, each from the one before.
      const due = f < 0.8 ? 0 : v.phase === 'flood' ? Math.ceil((f - 0.8) * 30) : 7 + (v.hour - v.since) / 6
      if (w.raft === undefined && this.lashed.size < due) {
        const next = order.findIndex((_, k) => !this.lashed.has(k) && !this.workers.some((o) => o.raft === k))
        // Whoever stands lowest goes, so the top stays full.
        if (next >= 0 && next < due && (next === 0 || this.lashed.has(next - 1) || next < 3) && !this.workers.some((o) => o.aloft && o.raft === undefined && o.y > w.y + 0.01 && !o.leaving)) { w.raft = next; w.busy = 1.1; w.working = false }
      }
      if (w.raft !== undefined) {
        const [x, y] = order[w.raft]
        // They work from the raft beside it, or from the lowest dry step.
        const from = order.findIndex(([a, b], k) => this.lashed.has(k) && Math.abs(a - x) + Math.abs(b - y) === 1)
        const [u, b] = this.lashed.has(w.raft) ? [x, y] : from >= 0 ? order[from] : [sx + 3.5, sy + 4.1]
        if (!go(u, b - 0.15)) { w.working = false; w.path = [[Math.round(u), Math.round(b)]]; return }
        w.path = []
        if (this.lashed.has(w.raft)) { w.working = false; return }
        w.working = true
        w.busy -= dt
        if (w.busy <= 0) { this.lashed.add(w.raft); w.working = false }
        return
      }
      const [x, y] = PERCH[(w.perch ??= rank < 0 ? PERCH.length - 1 : rank % PERCH.length)]
      w.path = go(sx + x, sy + y) ? [] : [[sx, sy]]
      return
    }
    // The water has them.
    const here = at(Math.round(w.x), Math.min(H - 1, Math.round(w.y)))
    if (rank < 0 && depth(v, here) > 0.75) { this.onLoss(w, 'swept'); gone.add(w); return }
    if (f < 0.1 + noise('flee', w.who) * 0.12 + (rank < 0 ? 0.12 : 0)) return
    if (!w.path.length) {
      // To the foot of the nearest side, and then up.
      const feet = [[sx + 3, sy + 8], [sx + 4, sy + 8], [sx - 1, sy + 7], [sx + 8, sy + 7], [sx - 1, sy + 5], [sx + 8, sy + 5]].filter(([x, y]) => inside(x, y) && !v.standing.some((o) => ring(o, x, y) === 0)) as Cell[]
      const near = feet.reduce((a, b) => (Math.hypot(a[0] - w.x, a[1] - w.y) <= Math.hypot(b[0] - w.x, b[1] - w.y) ? a : b))
      if (Math.hypot(near[0] - w.x, near[1] - w.y) < 0.1) { if (rank >= 0) { w.aloft = true; w.path = [[sx, sy]]; this.climbed = true } return }
      w.job = null
      w.working = false
      if (!this.walk(v, w, near) && !this.walk(v, w, near, true)) w.path = [near]
      if (!w.path.length) w.path = [near]
    }
    const [x, y] = w.path[0]
    if (go(x, y)) w.path.shift()
  }
  /** True once somebody is on their way up. */
  climbed = false

  private act(v: Valley, w: Worker, dt: number, golden: Golden | null) {
    if (w.held) return
    if (w.soaked && !inLake(w.x, w.y)) w.soaked = false
    if ((v.blaze || w.ablaze !== undefined || w.bucket) && this.brigade.act(v, w, dt)) return
    if (w.chore && this.snowfolk.act(v, w, dt)) return
    if (w.timber && this.woodfolk.act(v, w, dt)) return
    if (w.leaving && !w.path.length && !w.hidden) {
      // Home, and in through the door.
      const doors = this.built(v).map((h) => door(v.plots[h.plot]))
      const far = (c: Cell) => Math.hypot(c[0] - w.x, c[1] - w.y)
      const home = doors.length ? doors.reduce((p, q) => (far(q) < far(p) ? q : p)) : null
      if (!home || far(home) < 0.6 || !this.walk(v, w, home) || !w.path.length) { gone.add(w); return }
    }
    const bed = this.asleep(v, w.who)
    const storm = stormy(v) || harsh(v) > 0.72
    const shelter = storm || bed
    w.down = false
    if (shelter) {
      // Drop everything and get indoors.
      if (w.job) {
        // A house half built stays half built.
        const from = this.begun.get(w.job.key)
        if (from !== undefined) { this.rested.set(w.job.key, Math.min(1, (this.clock - from) / (3 * this.slow))); this.begun.delete(w.job.key) }
        this.taken.delete(w.job.key)
        w.job = null
        w.working = false
        w.path = []
        w.busy = 0
      }
      if (w.hidden) return
      if (!w.path.length) {
        if (w.busy < 0) { w.hidden = true; return }
        const doors = this.built(v).map((h) => door(v.plots[h.plot]))
        const far = (c: Cell) => Math.hypot(c[0] - w.x, c[1] - w.y)
        this.walk(v, w, doors.length ? doors.reduce((p, q) => (far(q) < far(p) ? q : p)) : [Math.round(w.x), Math.round(w.y)])
        w.busy = -1
      }
    } else if (w.hidden) {
      if (w.busy > 0) { w.busy -= dt; return }
      w.hidden = false
      w.busy = noise('out', w.x, w.y) * 2
    }
    if (v.high && w.job && deep(v, w.x, w.y) && !w.leaving) {
      // The water has reached them: they leave everything.
      this.taken.delete(w.job.key)
      w.job = null
      w.working = false
      w.path = []
      w.busy = 0
    } else if (v.high && w.path.length && !deep(v, w.x, w.y) && deep(v, ...w.path[0])) {
      if (w.job) this.taken.delete(w.job.key)
      w.job = null
      w.path = []
      w.busy = 0.3
    }
    const weak = w.ill || hunger(v) > 0.8
    // On the clock on the wall, they stay a while at every tile of a long job.
    if (w.path.length && w.working && w.job?.cells && w.busy > 0 && this.slow > 1 && !shelter) {
      const was = Math.floor(w.busy / 2)
      w.busy -= dt
      if (Math.floor(w.busy / 2) !== was) this.onDig(w.x, w.y)
      return
    }
    if (w.path.length) {
      let left = PACE * dt * (storm ? 1.5 : weak ? 0.55 : w.working ? 0.9 : 1)
      while (left > 0 && w.path.length) {
        const [x, y] = w.path[0]
        const far = Math.hypot(x - w.x, y - w.y)
        if (far <= left) {
          [w.x, w.y] = [x, y]
          w.path.shift()
          left -= far
          // Laying a street: each tile is done as they step off it.
          if (w.working && w.job?.cells) { const k = w.job.cells.findIndex(([a, b]) => a === x && b === y); if (k > 0) this.tread(w.job, w.job.cells[k - 1]); this.onDig(x, y); if (this.slow > 1) { w.busy = (w.job.what === 'clear' ? 1.3 : w.job.what === 'dig' ? 0.8 : 0.42) * this.slow; left = 0 } }
        } else { w.x += ((x - w.x) / far) * left; w.y += ((y - w.y) / far) * left; left = 0 }
      }
      if (!w.path.length && w.job) {
        if (w.job.cells && !w.working) w.path = w.job.cells.slice(1)
        w.working = true
        w.busy = w.job.takes * (w.job.key ? this.slow : 1)
        if (w.job.what === 'house' || w.job.what === 'raise') { const part = this.rested.get(w.job.key) ?? 0; this.rested.delete(w.job.key); this.begun.set(w.job.key, this.clock - part * 3 * this.slow); w.busy *= 1 - part }
      }
      return
    }
    if (shelter) return
    // The line at the pot moves up.
    if (w.job?.slot && w.busy > 0) {
      const slot = w.job.slot - 1
      if (!this.workers.some((o) => o.job?.slot === slot)) { const cell = lineAt(v)[slot]; if (cell && this.walk(v, w, cell)) { w.job.slot = slot; return } }
      // Nobody is served until they're at the front.
      if (hunger(v) > 0.4) w.busy = Math.max(w.busy, 2)
    }
    const beat = this.slow > 1 ? 0.5 : 2
    const was = Math.floor(w.busy * beat)
    w.busy -= dt
    w.down = w.busy > 0 && (w.job?.what === 'sit' || (w.ill && w.who % 2 === 0 && !w.job?.key))
    if (w.working && w.job?.dust && Math.floor(w.busy * beat) !== was) this.onDig(w.x, w.y)
    if (w.busy > 0) return
    if (w.job?.what === 'gather') { w.load = 'in'; w.sacks = Math.max(1, Math.min(3, Math.round((stores(v) - this.stock) / 3))) }
    else if (w.job?.what === 'store') { this.stock = Math.min(STORE, this.stock + (w.sacks ?? 1)); w.load = undefined }
    else if (w.job?.what === 'fetch') { const n = Math.min(this.stock, 3, Math.max(1, Math.round((this.stock - stores(v)) / 2))); if (n > 0) { this.stock -= n; w.sacks = n; w.load = 'home' } }
    else if (w.job?.what === 'eat') w.load = undefined
    else if (w.job?.what === 'dump') { w.load = undefined; this.ramp = Math.min(v.stones / STONES, this.ramp + 0.05) }
    else if (w.job?.what === 'level') this.ramp = Math.max(0, (Math.ceil(this.ramp * LAYERS) - 1) / LAYERS)
    // What's dug up isn't wasted.
    else if (w.job?.what === 'dig' && v.phase === 'build' && this.ramp < v.stones / STONES) w.load = 'sand'
    else if (w.job?.what === 'pick') {
      // This tile, and whatever they can reach from it.
      const { x, y } = w.job
      for (const [a, b] of this.wild(v)) if (Math.abs(a - x) + Math.abs(b - y) <= 1) this.picked.add(at(a, b))
    }
    if (w.job) { if (w.job.key && !this.done.has(w.job.key)) this.byHand++; this.finish(w.job); w.job = null; w.working = false }
    if (!w.leaving) this.next(v, w, golden)
  }
}
/** Too deep to work or walk in. */
const deep = (v: Valley, x: number, y: number) => (v.high !== null || v.water > 0) && depth(v, at(Math.round(x), Math.max(TOP, Math.min(H - 1, Math.round(y))))) > 0.3
const DRY: Cell[] = Array.from({ length: W * H }, (_, i): Cell => [i % W, Math.floor(i / W)]).filter(([x, y]) => inside(x, y) && !inLake(x, y))
const LAKE: Cell[] = Array.from({ length: W * H }, (_, i): Cell => [i % W, Math.floor(i / W)]).filter(([x, y]) => inside(x, y) && inLake(x, y))
const WIDE = [[1, 0], [-1, 0], [0, 1], [0, -1]]
/** Off the map by the end of this step. */
const gone = new Set<Worker>()
const drowning = (v: Valley) => v.phase === 'flood' || v.phase === 'after'
/** Dry places on the steps, from the top down, in tiles from the wonder's corner. The water stops well below the last. */
export const PERCH: Cell[] = [8, 19, 30, 41, 52, 62].flatMap((y) => {
  const half = y * 0.5 - 4
  const n = Math.max(1, Math.floor((half * 2) / 10) + 1)
  return Array.from({ length: n }, (_, k): Cell => [3.5 + (n === 1 ? 0 : (k / (n - 1) - 0.5) * half * 2) / 16, (y - 12) / 16])
})

/** How many times over they dig at the ramp before it's gone. */
const LAYERS = 10
/** Where sand for the ramp is tipped out, and stones start up it: the near corner of the pyramid. */
export const foot = (v: Valley) => ({ x: Math.max(0, v.site.x - 1), y: Math.min(H - 1, v.site.y + SIZE[v.site.kind][1]) })
/** Room for three to dig, around somebody buried. */
const beside = (v: Valley, i: number): Cell[] => [[-1, 0], [1, 0], [0, 1], [0, -1], [1, 1], [-1, 1]].map(([a, b]): Cell => [(i % W) + a, Math.floor(i / W) + b]).filter((c) => inside(...c) && !inLake(...c) && !v.canals.flat().some((o) => o[0] === c[0] && o[1] === c[1])).slice(0, 3)
/** Ground beside the lake where berries grow. */
export const BUSHES: Cell[] = Array.from({ length: W * H }, (_, i): Cell => [i % W, Math.floor(i / W)])
  .filter(([x, y]) => inside(x, y) && !inLake(x, y) && Math.sqrt((x - 3) ** 2 / 9 + (y - 12) ** 2 / 3) < 1.9)
/** Which map this is. The same seed is laid out differently around a great tree. */
const map = (v: Valley) => (v.arid && v.old ? `${v.seed}:${v.old.x},${v.old.y}` : String(v.seed))
const pots = new Map<string, Cell>()
/** Where the shared pot stands: in front of the first cabin. */
export function potAt(v: Valley): Cell {
  if (v.sea) return planOf(v).pot
  if (v.magma) return magmaPlan(v).pot
  if (v.polluted) return pollutedPlan(v).pot
  if (v.wild) return greenPlan(v).pot
  let found = pots.get(map(v))
  if (found) return found
  const [x, y] = door(v.plots[0])
  const want: Cell = [Math.min(W - 3, x + 1), Math.min(H - 3, y + 1)]
  // On dry land, with room for a big pot, and not on anybody's doorstep.
  const used = spare(v, false)
  found = want
  let top = Infinity
  for (let b = TOP + 1; b < H - 2; b++) for (let a = 0; a < W - 2; a++) {
    if (used[at(a, b)] || used[at(a + 1, b)] || used[at(a, b - 1)] || used[at(a + 1, b - 1)]) continue
    const score = Math.hypot(a - want[0], b - want[1])
    if (score < top) { top = score; found = [a, b] }
  }
  pots.set(map(v), found)
  return found
}

/** Grain ready to be brought in. */
const ripe = (v: Valley) => v.farms.flatMap((f) => f.cells.filter((c0, k) => { if (deep(v, ...c0)) return false; const c = crop(v, f, k); return typeof c === 'number' && c > 0.86 }))

/** How many sacks the store should hold: as full as the valley is fed, and bigger for a bigger village. */
export function stores(v: Valley): number {
  if ((v.phase !== 'grow' && v.phase !== 'build') || !v.houses.length) return 0
  return Math.min(STORE, 4 + living(v).length / 7) * Math.min(1, v.food / 6)
}
export const STORE = 15

/** Ground nobody has plans for. */
function spare(v: Valley, yards = true): Uint8Array {
  const used = new Uint8Array(W * H)
  const take = (x: number, y: number) => { if (inside(x, y)) used[at(x, y)] = 1 }
  for (const p of v.plots) { if (p === v.plots[v.green ?? -1]) continue; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) take(p.x + a, p.y + b); if (yards) for (const o of p.yard) take(o.x, o.y) }
  for (const c of [...v.farms.flatMap((f) => f.cells), ...v.canals.flat(), ...v.roads.flat(), ...v.lanes, ...v.graves]) take(...c)
  for (let i = 0; i < W * H; i++) { const [x, y] = [i % W, Math.floor(i / W)]; if (!inside(x, y) || inLake(x, y) || ring(v.site, x, y) === 0 || v.standing.some((o) => ring(o, x, y) === 0)) used[i] = 1 }
  return used
}
export interface Store { x: number; y: number; w: number; h: number }
const places = new Map<string, Store | null>()
/** Where food is kept, near the first cabin and the pot. Big if there's room, or small and piled high. */
export function storeAt(v: Valley): Store | null {
  if (v.sea) return planOf(v).store
  if (v.magma) return magmaPlan(v).store
  if (v.polluted) return pollutedPlan(v).store
  if (v.wild) return greenPlan(v).store
  const key = `${map(v)}:${v.wood?.pile ?? ''}`
  let found = places.get(key)
  if (found !== undefined) return found
  // Somebody's garden can make way for it.
  const used = spare(v, false)
  const [px, py] = potAt(v)
  for (const [x, y] of [[px, py], [px + 1, py], [px, py - 1], [px + 1, py - 1], ...v.paths[0], ...(v.paths[1] ?? []), door(v.plots[0])]) used[at(x, y)] = 1
  if (v.wood?.pile) for (const a of [0, 1]) used[at(...v.wood.pile) + a] = 1
  // Not where the old wonder will come down.
  const danger = new Set((v.standing[0] ? rubbleOf(v.standing[0], v.way, v.site) : v.rubble).map((c) => at(...c)))
  let top = Infinity
  found = null
  for (const [w, h, cost] of [[3, 2, 0], [2, 2, 1.2], [3, 1, 1.8], [2, 1, 3]]) for (let y = TOP; y < H - h; y++) for (let x = 0; x <= W - w; x++) {
    const cells = cellsOf({ x, y, w, h })
    if (cells.some((i) => used[i])) continue
    const score = cost + Math.hypot(x + w / 2 - 0.5 - px, y + h / 2 - 0.5 - py) + (cells.some((i) => danger.has(i)) ? 40 : 0) + (ring(v.site, x + 1, y) < 3 ? 2 : 0)
    if (score < top) { top = score; found = { x, y, w, h } }
  }
  places.set(key, found)
  return found
}
const cellsOf = (s: Store) => Array.from({ length: s.w * s.h }, (_, k) => at(s.x + (k % s.w), s.y + Math.floor(k / s.w)))
/** The tiles the store stands on. */
export const storeTiles = (v: Valley) => { const s = storeAt(v); return s ? cellsOf(s) : [] }
const lines = new Map<string, Cell[]>()
/** The line at the pot: straight out from it, whichever way there's most room. */
export function lineAt(v: Valley): Cell[] {
  const key = `${v.seed}:${v.houses.length}:${v.standing.length}:${v.fell}`
  const known = lines.get(key)
  if (known) return known
  const [px, py] = potAt(v)
  const shut = new Set([...v.houses.map((h) => v.plots[h.plot]).flatMap((p) => [at(p.x, p.y), at(p.x + 1, p.y), at(p.x, p.y + 1), at(p.x + 1, p.y + 1)]), ...v.rubble.map((c) => at(...c))])
  for (const i of storeTiles(v)) shut.add(i)
  const free = (x: number, y: number) => inside(x, y) && !inLake(x, y) && !shut.has(at(x, y)) && !v.standing.some((o) => ring(o, x, y) === 0) && ring(v.site, x, y) > 0
  let best: Cell[] = []
  for (const [x, y, dx, dy] of [[px + 2, py, 1, 0], [px - 1, py, -1, 0], [px, py + 1, 0, 1], [px + 2, py + 1, 1, 0], [px - 1, py + 1, -1, 0]]) {
    const out: Cell[] = []
    for (let k = 0; k < 9 && free(x + dx * k, y + dy * k); k++) out.push([x + dx * k, y + dy * k])
    if (out.length > best.length) best = out
  }
  if (best.length < 5) {
    // No room for a straight one, so it winds between the houses.
    const from = new Map<number, number>()
    const open: Cell[] = []
    const reach = (x: number, y: number, back: number) => { if (free(x, y) && !from.has(at(x, y))) { from.set(at(x, y), back); open.push([x, y]) } }
    for (let r = 1; r < 4 && !open.length; r++) for (let y = py - 1 - r; y <= py + r; y++) for (let x = px - r; x <= px + 1 + r; x++) reach(x, y, -1)
    open.splice(1)
    for (const k of [...from.keys()]) if (!open.length || k !== at(...open[0])) from.delete(k)
    for (let n = 0; n < open.length; n++) { const [x, y] = open[n]; for (const [dx, dy] of WIDE) reach(x + dx, y + dy, at(x, y)) }
    const way = (c: Cell) => { const out: Cell[] = []; for (let i = at(...c); i >= 0; i = from.get(i)!) out.push([i % W, Math.floor(i / W)]); return out.reverse() }
    const longest = open.map(way).reduce<Cell[]>((p, q) => (q.length <= 9 && q.length > p.length ? q : p), [])
    if (longest.length > best.length) best = longest
  }
  lines.clear()
  lines.set(key, best)
  return best
}
interface Growth { cell: Cell; plot?: number; canal?: [number, number]; berries: boolean }
const grown = new Map<string, Growth[]>()
/** Garden plants, by the names of their pictures. */
export const GREENS = /^(A0,1|A0,2|=seedling|T4,2[01]|T1,18|T0,18)/
/** Is this tile green because the lake is near? */
export const lakeside = (i: number) => Math.sqrt(((i % W) - 3) ** 2 / 9 + (Math.floor(i / W) - 12) ** 2 / 3) - noise('edge', i) * 0.35 < 1.65
/** A cactus or a bush out on the sand. */
export const shrub = (v: Valley, i: number) => noise(v.seed, 'plant', i) < 0.06
/** Everything that grows wild, and might be eaten: the green beside the lake and canals, and bushes on the sand. */
export function growth(v: Valley): Growth[] {
  const key = `${v.seed}:${v.plots.length}`
  let out = grown.get(key)
  if (out) return out
  out = []
  const used = spare(v)
  for (const i of storeTiles(v)) used[i] = 1
  v.plots.forEach((p, plot) => { for (const o of p.yard) if (GREENS.test(o.what)) out!.push({ cell: [o.x, o.y], plot, berries: false }) })
  const bank = new Map<number, [number, number]>()
  v.canals.forEach((c, n) => c.forEach(([x, y], k) => { for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (inside(x + a, y + b) && !bank.has(at(x + a, y + b))) bank.set(at(x + a, y + b), [n, k]) }))
  for (let i = TOP * W; i < W * H; i++) {
    if (used[i]) continue
    const cell: Cell = [i % W, Math.floor(i / W)]
    if (lakeside(i) || shrub(v, i)) out.push({ cell, berries: lakeside(i) })
    else if (bank.has(i)) out.push({ cell, canal: bank.get(i), berries: false })
  }
  if (grown.size > 4) grown.clear()
  grown.set(key, out)
  return out
}

/** Some go to bed early and some late, and they get up the same way. In golden times more stay out. */
export const abed = (v: Valley, id: number, dark: number) => dark > 0.3 + noise('bed', id) * 0.55 && noise('owl', id) > (v.phase === 'gold' ? 0.4 : 0.1)
export const houseKey = (plot: number, since: number) => `h${plot}:${since}`
export const patchKey = (plot: number, again: number) => `p${plot}:${again}`
/** Planks over a canal. */
export const spanKey = (i: number) => `b${i}`
export const roadKey = (n: number, k: number) => `r${n}:${k}`
export const laneKey = (i: number) => `l${i}`
export const fieldKey = (farm: number, k: number) => `f${farm}:${k}`
/** Rubble taken away from a tile. */
export const clearKey = (i: number) => `x${i}`
export const graveKey = (n: number) => `y${n}`
/** Sand cleared off a tile, at that hour. */
export const digKey = (i: number, hour: number) => `d${i}@${hour}`
export const fenceKey = (n: number, k: number) => `e${n}:${k}`
export const palmKey = (n: number, k: number) => `e${n}p${k}`
const rescueKey = (hour: number, k: number) => `u${hour}:${k}`
export const canalKey = (n: number, k: number) => `c${n}:${k}`
/** A house or palace of the golden city. */
export const raiseKey = (n: number) => `g${n}`
/** Golden ground torn up in this hour, and laid again. */
export const tornKey = (i: number, hour: number) => `torn${i}:${hour}`
export const relayKey = (i: number, hour: number) => `relay${i}:${hour}`
