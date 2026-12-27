import { noise } from '../core/rng'
import { H, TOP, W, at, type Cell } from '../wonders/land'
import { Brigade, type Hand, type Ways } from './brigade'
import { Snowfolk } from './snowfolk'
import { PACE, PATIENCE, STORE, abed, houseKey, lookOf, stores } from './crew'
import { DAY, LONG, crop, harsh, hunger, isSick, living, years, type Valley } from './sim'

/**
 * People who get about on foot: what the ages after the water have in common.
 * Nothing is shown until one of them has gone and done it. Each age says what
 * there is to do, where the ground can be walked on, and what they like doing.
 */
export interface Walker extends Hand {
  look: number
  path: Cell[]
  job: Task | null
  /** Walking off the map for good. */
  going?: boolean
  load?: 'pail' | 'in' | 'home' | 'stone' | 'sand' | 'glass' | 'lantern'
  sacks?: number
  /** Which color of lantern. */
  tint?: number
}
export type What = 'house' | 'patch' | 'path' | 'road' | 'field' | 'grave' | 'dike' | 'fill' | 'sweep' | 'clear' | 'strip' | 'dig' | 'bridge' | 'raise'
  | 'tend' | 'gather' | 'store' | 'fetch' | 'eat' | 'pick' | 'queue' | 'sit' | 'stroll' | 'warm' | 'cut' | 'melt' | 'stack' | 'lantern' | 'open' | 'brick' | 'pane' | 'join' | 'kiln' | 'mend' | 'raft' | 'scrub' | 'plant' | 'draw' | 'water' | 'rest' | 'lost'
  | 'pave' | 'fence' | 'pry' | 'statue' | 'watering' | 'stake' | 'retake' | 'fell' | 'chop' | 'hack' | 'rid' | 'hunt' | 'raid' | 'stunned' | 'cheer'
export interface Task { key: string; x: number; y: number; takes: number; what: What; /** Must they stand on it, or is beside it near enough? */ on: boolean; slot?: number; cap?: number; /** Up a ladder, in pixels on the map. */ perch?: [number, number] }

export const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const TALL = [[0, 1], [0, -1], [1, 0], [-1, 0]]
export const HOUSE: Cell[] = [[0, 0], [1, 0], [0, 1], [1, 1]]
export const N = W * H
/** How much sooner some work is taken on, in tiles it's worth walking for it. */
const FIRST: Partial<Record<What, number>> = { house: 5, raise: 5, open: 5, strip: 3, bridge: 3, kiln: 5 }
const clampX = (x: number) => Math.max(0, Math.min(W - 1, x))

export abstract class Walkers {
  workers: Walker[] = []
  private readonly ways: Ways<Walker> = {
    hands: () => this.workers,
    walk: (w, to) => this.go(w, to, true),
    move: (w, dt, pace) => { this.move(w, dt, pace) },
    drop: (w) => this.drop(w),
    banks: () => { const out: Cell[] = []; for (let i = TOP * W; i < N; i++) if (this.foot[i] && SIDES.some(([a, b]) => this.pool[at(Math.max(0, Math.min(W - 1, (i % W) + a)), Math.min(H - 1, Math.floor(i / W) + b))])) out.push([i % W, Math.floor(i / W)]); return out },
    pools: () => [],
    bears: (i) => !this.hot[i],
    stands: (i) => this.foot[i] === 1,
    out: (id, plot) => { const v = this.now!; if (!living(v).some((p) => p.id === id)) return null; const w = this.enter(v, id, false); const c: Cell = [v.plots[plot].x, Math.min(H - 1, v.plots[plot].y + 2)]; if (this.foot[at(...c)]) [w.x, w.y] = c; return w },
    loose: () => true,
    rename: (w, id) => { w.who = id },
    ice: () => { const out: Cell[] = []; for (let i = TOP * W; i < N; i++) if (this.pool[i] && this.freezes) out.push([i % W, Math.floor(i / W)]); return out },
    doors: () => this.built(this.now!).map((h): Cell => [this.now!.plots[h.plot].x, Math.min(H - 1, this.now!.plots[h.plot].y + 2)]).filter((c) => this.foot[at(...c)]),
    waiting: () => this.jobs.reduce((n, j) => n + (this.done.has(j.key) ? 0 : this.urgent(j.what) ? 100 : this.taken.has(j.key) ? 0 : 1), 0),
    rest: (v, w) => (this.asleep(v, w.who) || harsh(v) > 0.72 || this.shelters(v, w)) && this.roofs > 0,
    sandy: true,
  }
  readonly brigade: Brigade<Walker> = new Brigade<Walker>(this.ways)
  readonly snowfolk: Snowfolk<Walker> = new Snowfolk<Walker>(this.ways)
  /** Does the water here freeze over? */
  protected freezes = false
  protected now: Valley | null = null
  protected done = new Set<string>()
  protected waiting = new Map<string, number>()
  protected taken = new Set<string>()
  protected begun = new Map<string, number>()
  protected rested = new Map<string, number>()
  protected clock = 0
  protected looked = -1
  protected hour = 0
  protected jobs: Task[] = []
  byHand = 0
  hurried = 0
  slow = 1
  dark = 0
  haste = 1
  stock = 0
  /** Wild plants that have been eaten, until they grow back. */
  picked = new Set<number>()
  private lean = -999
  regrown = false
  private alarm = false
  protected roofs = 0
  /** Tiles that can be walked on, tiles that burn, and tiles of water. */
  foot = new Uint8Array(N)
  hot = new Uint8Array(N)
  pool = new Uint8Array(N)
  onLoss: (w: Walker, how: 'dies' | 'swept') => void = () => {}
  onDig: (x: number, y: number) => void = () => {}
  /** True once somebody has set out for good. */
  leaving = false
  private ready = false
  private skipped = false


  // ---- What each age decides for itself -------------------------------------
  /** Looks up the plan for this valley. */
  protected abstract begin(v: Valley): void
  /** Marks where anyone can walk, what burns, and where there's water. */
  protected abstract survey(v: Valley): void
  /** What there is to do now, or with `past`, everything that should have been done already. */
  protected abstract wanted(v: Valley, past?: boolean): Task[]
  /** What somebody with nothing to carry and nothing to eat does next. */
  protected abstract choose(v: Valley, w: Walker, luck: number): void
  /** The fire they share, and the corner of the store. */
  protected abstract hearth(v: Valley): { pot: Cell; store: { x: number; y: number } }
  /** Wild food that can be picked now, the best first, and where to stand for each. */
  abstract up(v: Valley): number[]
  protected abstract plant(k: number): Cell
  /** Doorsteps besides those of the village, and where to shelter when there isn't one. */
  protected extra(): Cell[] { return [] }
  protected shelter(_v: Valley): Cell[] { return [] }
  /** Those who have left for good, and when. */
  protected abstract left(v: Valley): { id: number; hour: number }[]
  /** How many are out at once. */
  protected most(v: Valley): number { return v.phase === 'gold' ? 34 : v.phase === 'after' ? 24 : 22 }
  /** Is there a reason to stay up tonight? */
  protected festive(_v: Valley, _id: number) { return false }
  /** Has the ground changed by itself since the last look? */
  protected shifted(_v: Valley) { return false }
  /** Whatever goes on without anyone. */
  protected drift(_v: Valley, _dt: number) {}
  /** After everything done long ago has been counted. */
  protected settle(_v: Valley, _jump: boolean) {}
  /** Something has just been finished. */
  protected finished(_v: Valley, _w: Walker, _j: Task) {}
  /** Is there a wall between these two tiles? */
  protected bars(_i: number, _j: number) { return false }
  /** How much further a step onto this tile counts as, for whoever is choosing a way. */
  protected toll(_i: number) { return 1 }
  /** What becomes of someone who has died, if they aren't just seen to die. */
  protected fate(_w: Walker): 'stays' | 'gone' | null { return null }
  /** Is this person too weak to keep up? */
  protected weak(_w: Walker) { return false }
  /** How much sooner this work is taken on, in tiles it's worth walking for it. */
  protected eager(what: What) { return FIRST[what] ?? 0 }
  /** Is this work that can't wait? */
  protected urgent(_what: What | undefined) { return false }
  /** Does this person want to be under a roof just now? */
  protected shelters(_v: Valley, _w: Walker) { return false }
  /** Everyone sits about in this phase. */
  protected idle(v: Valley) { return v.phase === 'after' }
  /** Is the store still in use? */
  protected feeds(v: Valley) { return v.phase !== 'flood' && v.phase !== 'after' }
  stripped(_plot: number) { return false }

  has(key: string) { return this.done.has(key) }
  /** Nothing of this age is laid in streets. */
  golden(_i: number) { return false }
  house(key: string) {
    if (this.done.has(key)) return 1
    const from = this.begun.get(key)
    if (from === undefined) return this.rested.get(key) ?? -1
    return Math.min(1, (this.clock - from) / (3 * this.slow))
  }
  /** Everywhere that can be walked to from the fire. */
  protected reach(): Uint8Array {
    const seen = new Uint8Array(N)
    const next: number[] = []
    const from = this.doors(this.now!).concat([this.hearth(this.now!).pot]).find((c) => this.foot[at(...c)])
    if (from) { next.push(at(...from)); seen[at(...from)] = 1 }
    for (let n = 0; n < next.length; n++) for (const [dx, dy] of SIDES) { const [x, y] = [(next[n] % W) + dx, Math.floor(next[n] / W) + dy]; if (x >= 0 && x < W && y >= TOP && y < H && this.foot[at(x, y)] && !seen[at(x, y)] && !this.bars(next[n], at(x, y))) { seen[at(x, y)] = 1; next.push(at(x, y)) } }
    return seen
  }

  catchUp(v: Valley, _golden: unknown = null, jump = true) {
    this.now = v
    this.begin(v)
    this.ready = true
    this.soft = v.hour
    if (jump) {
      this.brigade.skip(v)
      this.skipped = true
      this.stock = Math.round(stores(v))
      this.picked.clear()
      this.regrown = false
      const up = this.up(v)
      if (hunger(v) > 0.3) for (const k of up.slice(0, Math.round(up.length * hunger(v) * 0.7))) this.picked.add(k)
      for (const w of this.workers) w.load = undefined
    }
    for (let round = 0; round < 6; round++) {
      this.survey(v)
      const more = this.wanted(v, true)
      if (!more.length) break
      for (const j of more) this.done.add(j.key)
    }
    this.settle(v, jump)
    this.survey(v)
    if (jump && this.skipped) { this.skipped = false; this.snowfolk.skip(v) }
    this.waiting.clear()
    this.taken.clear()
    this.begun.clear()
    this.rested.clear()
    this.jobs = []
    for (const w of this.workers) { w.chore = undefined; w.job = null; w.working = false; w.busy = 0; w.path = [] }
    if (jump && this.workers.some((w) => !w.hidden && !this.foot[at(Math.round(Math.max(0, Math.min(W - 1, w.x))), Math.round(w.y))])) this.workers = []
  }

  // ---- Getting about -------------------------------------------------------
  /** The quickest way there on foot. `on` is false if a tile beside it will do. */
  protected go(w: Walker, [gx, gy]: Cell, on: boolean, through = false): boolean {
    const goal = at(gx, gy)
    const heat = this.brigade.hot
    const near = (i: number) => i === goal || (!on && Math.abs((i % W) - gx) + Math.abs(Math.floor(i / W) - gy) === 1)
    const start = at(clampX(Math.round(w.x)), Math.max(TOP, Math.min(H - 1, Math.round(w.y))))
    BACK.fill(-2)
    BACK[start] = -1
    COST.fill(9e4)
    COST[start] = 0
    const rows: number[][] = [[start]]
    let found = -1
    // The cheapest way comes first: tiles are looked at in order of how far they are, tolls included.
    for (let far = 0, n = 0; far < rows.length; n++) {
      const row = rows[far]
      if (!row || n >= row.length) { far++; n = -1; continue }
      const i = row[n]
      if (COST[i] < far) continue
      if (near(i) && (this.foot[i] || i === start)) { found = i; break }
      const x = i % W
      const y = Math.floor(i / W)
      for (const [dx, dy] of Math.abs(gx - x) > Math.abs(gy - y) ? SIDES : TALL) {
        const [a, b] = [x + dx, y + dy]
        if (a < 0 || a >= W || b < TOP || b >= H) continue
        const j = at(a, b)
        const cost = far + this.toll(j)
        if (COST[j] <= cost || this.bars(i, j) || !(this.foot[j] || (!this.foot[i] && !this.hot[j])) || (!through && heat[j] && j !== goal && !heat[start])) continue
        BACK[j] = i
        COST[j] = cost;
        (rows[cost] ??= []).push(j)
      }
    }
    if (found < 0) return !through && !!this.now?.blaze && this.go(w, [gx, gy], on, true)
    w.path = []
    for (let s = found; s !== start; s = BACK[s]) w.path.unshift([s % W, Math.floor(s / W)])
    return true
  }
  protected drop(w: Walker) {
    w.chore = undefined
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
  /** Moves someone along their path. True when they've arrived. */
  protected move(w: Walker, dt: number, pace: number): boolean {
    let left = pace * dt
    while (left > 0 && w.path.length) {
      const [x, y] = w.path[0]
      if (x >= 0 && x < W && this.hot[at(x, y)] && !this.hot[at(clampX(Math.round(w.x)), Math.round(w.y))]) { this.drop(w); return false }
      const far = Math.hypot(x - w.x, y - w.y)
      if (far <= left) { [w.x, w.y] = [x, y]; left -= far; w.path.shift() } else { w.x += ((x - w.x) / far) * left; w.y += ((y - w.y) / far) * left; left = 0 }
    }
    return !w.path.length
  }

  // ---- Everyday life -------------------------------------------------------
  protected built(v: Valley) { return v.houses.filter((h) => h.burning === undefined && this.done.has(houseKey(h.plot, h.since)) && !this.stripped(h.plot)) }
  /** Every doorstep there is, old and new. */
  protected doors(v: Valley): Cell[] {
    const out = this.built(v).map((h): Cell => [v.plots[h.plot].x, Math.min(H - 1, v.plots[h.plot].y + 2)])
    out.push(...this.extra())
    const good = out.filter((c) => this.foot[at(...c)])
    if (good.length) return good
    const lee = this.shelter(v)
    return lee.length ? lee : [this.hearth(v).pot]
  }
  /** How far a wild plant is from somebody. */
  protected off2(w: Walker, k: number) { const [x, y] = this.plant(k); return Math.hypot(x - w.x, y - w.y) }
  protected near(cells: Cell[], w: Pick<Walker, 'x' | 'y'>) { return cells.reduce((a, b) => (Math.hypot(b[0] - w.x, b[1] - w.y) < Math.hypot(a[0] - w.x, a[1] - w.y) ? b : a)) }
  asleep(v: Valley, id: number): boolean { return !this.alarm && this.roofs > 0 && v.phase !== 'after' && !this.festive(v, id) && abed(v, id, this.dark) }

  protected task(w: Walker, what: What, cell: Cell, takes: number, on = false, slot?: number, cap?: number): boolean {
    w.job = { key: '', x: cell[0], y: cell[1], takes, what, on, slot, cap }
    if (this.go(w, cell, on)) return true
    w.job = null
    return false
  }
  protected pick<T>(list: T[], w: Walker, id: string): T { return list[Math.floor(noise(id, this.clock, w.who) * list.length)] }
  protected ripe(v: Valley): Cell[] { return v.farms.flatMap((f) => f.cells.filter((_, k) => { const c = crop(v, f, k); return typeof c === 'number' && c > 0.86 })) }
  /** Food is brought to the store as it comes in, and carried home as it's eaten. */
  protected larder(v: Valley, w: Walker): boolean {
    if (w.ill || !v.houses.length || !this.feeds(v)) return false
    const { store } = this.hearth(v)
    const front: Cell = [store.x + (w.who % 2), Math.min(H - 1, store.y + 2)]
    if (w.load === 'in') return this.task(w, 'store', front, 0.4)
    if (w.load === 'home') return this.task(w, 'eat', this.near(this.doors(v), w), 0.3)
    const want = stores(v)
    const coming = this.workers.filter((o) => o !== w && (o.job?.what === 'gather' || o.load === 'in')).length
    const going = this.workers.filter((o) => o !== w && o.job?.what === 'fetch').length
    if (coming < 4 && want - this.stock - coming > 0.6) {
      const grain = this.ripe(v)
      if (grain.length && noise('grain', this.clock, w.who) < 0.75) return this.task(w, 'gather', this.pick(grain, w, 'from'), 1)
      // They take the tops, and what's left in the ground grows back.
      const up = this.up(v)
      if (up.length) return this.task(w, 'gather', this.plant(this.pick(up, w, 'cap')), 1.5)
    }
    if (going < 7 && this.stock - going - want > 0.6) return this.task(w, 'fetch', front, 0.5)
    return false
  }
  /** What the hungry do: strip whatever grows wild, wait at the pot, or sit in a doorway. */
  protected scrape(v: Valley, w: Walker, luck: number): boolean {
    const bad = hunger(v)
    if (bad < 0.3 || !v.houses.length || v.phase === 'gold') return false
    if (luck < 0.62 && !w.ill) {
      const claimed = new Set(this.workers.map((o) => o.job?.cap))
      const left = this.up(v).filter((k) => !claimed.has(k))
      if (left.length) { const far = (k: number) => this.off2(w, k); const k = left.reduce((a, b) => (far(b) < far(a) ? b : a)); if (this.task(w, 'pick', this.plant(k), 1, false, undefined, k)) return true }
    }
    if (bad < 0.5 || this.stock - stores(v) > 2) return false
    const line = this.line(v).slice(0, Math.round(bad * 9))
    const slot = line.findIndex((_, k) => !this.workers.some((o) => o.job?.slot === k))
    if (slot >= 0 && luck < 0.9) return this.task(w, 'queue', line[slot], 3, true, slot)
    return bad > 0.6 && this.task(w, 'sit', this.near(this.doors(v), w), 7 + luck * 8, true)
  }
  /** Open ground near the pot, nearest first. */
  protected line(v: Valley): Cell[] {
    const { pot } = this.hearth(v)
    const out: Cell[] = []
    for (let y = pot[1] - 3; y <= pot[1] + 3; y++) for (let x = pot[0] - 4; x <= pot[0] + 4; x++) if (x >= 0 && x < W && y >= TOP && y < H && this.foot[at(x, y)] && !(x === pot[0] && y === pot[1])) out.push([x, y])
    return out.sort((a, b) => Math.hypot(a[0] - pot[0], a[1] - pot[1]) - Math.hypot(b[0] - pot[0], b[1] - pot[1])).slice(0, 9)
  }
  /** What to do when it's dark: sit by the fire, or stay in. Only work that can't wait goes on. */
  protected night(v: Valley, w: Walker, luck: number): boolean {
    if (this.dark <= 0.6 || this.jobs.some((j) => this.urgent(j.what) && !this.taken.has(j.key))) return false
    if (v.phase !== 'gold') { const seats = this.line(v).slice(0, 6); if (seats.length && this.task(w, 'queue', this.pick(seats, w, 'seat'), 12 + luck * 30, true)) return true }
    w.busy = 4 + luck * 8
    return true
  }
  /** Takes on whatever is nearest and has waited longest. */
  protected work(w: Walker): boolean {
    const mine = w.ill ? [] : this.jobs.filter((j) => !this.taken.has(j.key) && !this.done.has(j.key))
    const cost = (j: Task) => Math.hypot(j.x - w.x, j.y - w.y) - (this.waiting.get(j.key) ?? 0) * 1.2 - (this.urgent(j.what) ? 60 : this.eager(j.what))
    mine.sort((a, b) => cost(a) - cost(b))
    for (const job of mine.slice(0, 4)) {
      if (!this.go(w, [job.x, job.y], job.on)) continue
      this.taken.add(job.key)
      w.job = job
      return true
    }
    return false
  }

  protected finish(j: Task) {
    if (!j.key) return
    this.done.add(j.key)
    this.waiting.delete(j.key)
    this.taken.delete(j.key)
    this.begun.delete(j.key)
    this.rested.delete(j.key)
    this.changed = true
    if (['dig', 'strip', 'clear', 'fill', 'dike', 'grave', 'field', 'open', 'join', 'plant', 'pave', 'pry', 'fence', 'stake', 'hack', 'retake', 'chop', 'rid'].includes(j.what)) this.onDig(j.x, j.y)
  }
  protected changed = true
  /** How long work may wait before it counts as done, next to everyone else's. */
  protected patience = 1

  update(v: Valley, dt: number, _golden: unknown = null) {
    if (!this.ready || v.hour - this.hour > 60 || v.hour < this.hour) this.catchUp(v)
    this.hour = v.hour
    dt *= this.haste
    this.clock += dt
    this.now = v
    this.time(v, dt / this.haste)
    this.roofs = this.built(v).length + this.extra().length
    this.alarm = !!v.blaze || this.workers.some((w) => this.hot[at(clampX(Math.round(w.x)), Math.round(w.y))])
    this.brigade.slow = this.slow
    this.brigade.look(v, dt)
    this.snowfolk.slow = this.slow
    this.snowfolk.look(v, dt, this.soft, this.dark)
    const lively = v.empty === null && !this.idle(v)
    if (this.clock - this.looked > 0.3) {
      const passed = this.clock - Math.max(0, this.looked)
      this.looked = this.clock
      if (this.shifted(v) || this.changed || v.blaze || this.sank !== v.fell) { this.survey(v); this.changed = false }
      if (v.fell !== null && this.sank !== v.fell) { this.sank = v.fell; this.crush(v) }
      this.jobs = lively ? this.wanted(v) : []
      if (hunger(v) > 0.15) this.lean = v.hour
      else for (const k of this.picked) if (v.hour - this.lean > 20 + noise('regrow', k) * 4 * DAY) { this.picked.delete(k); this.regrown = true }
      if (harsh(v) < 0.5 && this.dark < 0.5) for (const j of this.jobs) {
        const w = (this.waiting.get(j.key) ?? 0) + passed
        this.waiting.set(j.key, w)
        if (w > PATIENCE * 7 * this.slow * this.patience && !this.taken.has(j.key)) { this.finish(j); this.hurried++ }
      }
      this.match(v)
    }
    this.drift(v, dt)
    for (const w of this.workers) this.act(v, w, dt * (v.phase === 'gold' ? (this.slow > 1 ? 1.35 : 1.6) : 1))
    this.workers = this.workers.filter((w) => { if (!gone.has(w)) return true; this.drop(w); return false })
    gone.clear()
  }
  private sank: number | null = null

  // ---- The clock ---------------------------------
  /** The hour as it is seen, running smoothly up to the hour that has been worked out. */
  soft = 0
  /** The hour to the minute, if whoever draws this knows it. */
  exact: number | null = null
  private tick = 0
  /** Seconds to an hour. */
  per = 0.3
  private heard = -1
  private time(v: Valley, dt: number) {
    this.tick += dt
    if (v.hour !== this.heard) { if (v.hour - this.heard === 1) this.per = Math.max(0.05, this.tick); else if (v.hour - this.heard > 1 && this.heard > 0) this.per = Math.max(0.02, this.tick / (v.hour - this.heard)); this.heard = v.hour; this.tick = 0 }
    if (this.exact !== null) this.soft = Math.max(v.hour - 1, Math.min(v.hour, this.exact - 1))
    else this.soft = Math.max(this.soft > v.hour || this.soft < v.hour - 1.5 ? 0 : this.soft, v.hour - 1 + Math.min(1, this.tick / this.per))
  }
  /** To the nearest safe ground, over anything that isn't burning. */
  protected escape(w: Walker): boolean {
    const start = at(clampX(Math.round(w.x)), Math.max(TOP, Math.min(H - 1, Math.round(w.y))))
    BACK.fill(-2)
    BACK[start] = -1
    OPEN[0] = start
    for (let n = 0, end = 1; n < end; n++) {
      const i = OPEN[n]
      if (this.foot[i]) { w.path = []; for (let s = i; s !== start; s = BACK[s]) w.path.unshift([s % W, Math.floor(s / W)]); return true }
      for (const [dx, dy] of SIDES) { const [x, y] = [(i % W) + dx, Math.floor(i / W) + dy]; if (x >= 0 && x < W && y >= TOP && y < H && BACK[at(x, y)] === -2 && !this.hot[at(x, y)] && !this.bars(i, at(x, y))) { BACK[at(x, y)] = i; OPEN[end++] = at(x, y) } }
    }
    return false
  }
  /** The ring comes down. Whoever died in it was under it, and everybody else close by gets clear. */
  private crush(v: Valley) {
    const under = new Set(v.rubble.map((c) => at(...c)))
    const below = (w: Walker) => !w.hidden && w.x >= 0 && w.x <= W - 1 && under.has(at(Math.round(w.x), Math.round(w.y)))
    const dead = new Set(v.crushed)
    for (const w of this.workers) if (dead.has(w.who) && !below(w)) {
      const other = this.workers.find((o) => below(o) && !dead.has(o.who))
      const id = w.who
      if (other) { w.who = other.who; other.who = id; continue }
      const free = living(v).map((p) => p.id).find((k) => !this.workers.some((o) => o.who === k))
      if (free !== undefined) w.who = free
    }
    for (const w of this.workers) if (!dead.has(w.who) && below(w)) { this.drop(w); const safe = this.doors(v).filter((c) => !under.has(at(...c))); if (safe.length) this.go(w, this.near(safe, w), true) }
  }

  /** Everyone on the map is somebody in the crowd. */
  private match(v: Valley) {
    const people = living(v)
    const here = new Map(people.map((p) => [p.id, p]))
    const seen = new Set(this.workers.map((w) => w.who))
    for (const o of this.left(v)) if (v.hour - o.hour < 20 && !this.off.has(o.id)) {
      this.off.add(o.id)
      const w = this.workers.find((q) => q.who === o.id) ?? (this.workers.length < 70 ? this.enter(v, o.id, false) : null)
      if (!w) continue
      this.drop(w)
      w.hidden = false
      w.leaving = false
      w.going = true
      w.load = undefined
      this.leaving = true
    }
    const grown = people.filter((p) => v.hour - p.born > 5 * LONG * DAY)
    const most = v.empty !== null ? 0 : this.most(v)
    for (const w of this.workers) {
      if (w.going) continue
      const p = here.get(w.who)
      if (!p) { const fate = this.fate(w); w.chore = undefined; if (fate === 'stays') continue; if (!fate) this.onLoss(w, 'dies'); gone.add(w); continue }
      w.ill = isSick(v, p)
      if (years(v, p) === 'old' && w.look !== 10) w.look = 7
    }
    const out = this.workers.filter((w) => !gone.has(w) && !w.leaving && !w.going)
    const fresh = grown.filter((p) => p.came !== undefined && v.hour - p.came < 30 && !seen.has(p.id))
    const rest = grown.filter((p) => !seen.has(p.id) && !fresh.includes(p))
    const over = out.length + fresh.length - most
    if (over > 0) out.filter((w) => !w.job?.key && w.ablaze === undefined && !fresh.some((p) => p.id === w.who) && !(v.hour - (here.get(w.who)?.came ?? -99) < 60)).slice(0, over).forEach((w) => { this.drop(w); w.leaving = true })
    fresh.forEach((p) => this.enter(v, p.id, true))
    rest.slice(0, Math.max(0, most - out.length - fresh.length)).forEach((p) => this.enter(v, p.id, false))
  }
  private off = new Set<number>()

  /** Tiles at the edge of the map that can be walked to. */
  protected edges(): Cell[] {
    const near = this.reach()
    const out: Cell[] = []
    for (let i = (TOP + 1) * W; i < N; i++) { const [x, y] = [i % W, Math.floor(i / W)]; if (near[i] && (x === 0 || x === W - 1 || y === H - 1)) out.push([x, y]) }
    return out
  }
  protected enter(v: Valley, id: number, afar: boolean): Walker {
    const p = living(v).find((o) => o.id === id)
    const w: Walker = { who: id, look: p && years(v, p) === 'old' && lookOf(id) !== 10 ? 7 : lookOf(id), x: 0, y: 0, path: [], job: null, busy: 0, working: false, hidden: false, ill: !!p && isSick(v, p), down: false }
    const edge = afar ? this.edges() : []
    if (edge.length) {
      const [x, y] = edge[Math.floor(noise('edge', id, v.hour) * edge.length)];
      [w.x, w.y] = x === 0 ? [-1.4, y] : x === W - 1 ? [W + 0.4, y] : [x, H + 0.4]
      w.path = [[x, y]]
      w.busy = this.workers.filter((o) => o.x < 0 || o.x > W - 1 || o.y > H - 1).length * 0.8
    } else {
      const h = p && this.built(v).find((o) => o.plot === p.home)
      const home: Cell = h ? [v.plots[h.plot].x, Math.min(H - 1, v.plots[h.plot].y + 2)] : this.pick(this.doors(v), w, 'born');
      [w.x, w.y] = this.foot[at(...home)] ? home : this.doors(v)[0]
      if (this.asleep(v, id)) w.hidden = true
    }
    this.workers.push(w)
    return w
  }

  private act(v: Valley, w: Walker, dt: number) {
    const tile = at(clampX(Math.round(w.x)), Math.max(TOP, Math.min(H - 1, Math.round(w.y))))
    if ((v.blaze || w.ablaze !== undefined || w.bucket) && !w.going && this.brigade.act(v, w, dt)) return
    if (w.chore && !w.going && this.snowfolk.act(v, w, dt)) return
    const pace = PACE
    // Lava is on its way here.
    if (!w.hidden && !this.foot[tile] && w.x >= 0 && w.x <= W - 1 && w.y <= H - 1 && !w.going) {
      if (w.job || !w.path.length || !this.foot[at(...(w.path[w.path.length - 1].map((a, k) => Math.max(0, Math.min(k ? H - 1 : W - 1, a))) as Cell))]) { this.drop(w); this.escape(w) }
      this.move(w, dt, pace * 1.3)
      return
    }
    if (w.going) {
      if (w.busy > 0) { w.busy -= dt; return }
      if (w.x < -1 || w.x > W || w.y > H) { gone.add(w); return }
      if (!w.path.length) {
        if (w.x < 0.1 || w.x > W - 1.1) w.path = w.x < 1 ? [[-1, Math.round(w.y)], [-2, Math.round(w.y)]] : [[W, Math.round(w.y)], [W + 1, Math.round(w.y)]]
        else if (w.y > H - 1.1) w.path = [[Math.round(w.x), H], [Math.round(w.x), H + 1]]
        else {
          const edge = this.edges()
          const to = edge.length ? edge.reduce((a, b) => (Math.hypot(b[0] - w.x, b[1] - w.y) + noise('way', w.who, b[0], b[1]) * 9 < Math.hypot(a[0] - w.x, a[1] - w.y) + noise('way', w.who, a[0], a[1]) * 9 ? b : a)) : null
          if (!to || !this.go(w, to, true) || !w.path.length) { w.busy = 1; if (!edge.length) gone.add(w); return }
        }
      }
      this.move(w, dt, pace * 0.75)
      return
    }
    if (w.leaving && !w.path.length && !w.hidden) {
      const home = this.near(this.doors(v), w)
      if (Math.hypot(home[0] - w.x, home[1] - w.y) < 0.6 || !this.go(w, home, true) || !w.path.length) { gone.add(w); return }
    }
    const bed = this.asleep(v, w.who)
    const hard = harsh(v) > 0.72 && !this.idle(v)
    w.down = false
    if ((bed || hard || this.shelters(v, w)) && this.roofs) {
      if (w.job) this.drop(w)
      if (w.hidden) return
      if (!w.path.length) {
        const home = this.near(this.doors(v), w)
        if (Math.hypot(home[0] - w.x, home[1] - w.y) < 0.6) { w.hidden = true; return }
        if (!this.go(w, home, true)) { w.busy = 1; return }
      }
      this.move(w, dt, pace * (hard ? 1.6 : 1))
      return
    }
    if (w.hidden) {
      if (w.busy > 0) { w.busy -= dt; return }
      w.hidden = false
      w.busy = noise('out', w.x, w.y) * 2
    }
    if (w.path.length) {
      if (w.busy > 0 && (w.x < 0 || w.x > W - 1 || w.y > H - 1)) { w.busy -= dt; return }
      if (this.move(w, dt, pace * (w.ill || hunger(v) > 0.8 || this.weak(w) ? 0.55 : this.urgent(w.job?.what) ? 1.4 : 1)) && w.job) this.start(w)
      return
    }
    if (w.job && !w.working) this.start(w)
    if (w.job?.slot && w.busy > 0) {
      const slot = w.job.slot - 1
      if (!this.workers.some((o) => o.job?.slot === slot)) { const cell = this.line(v)[slot]; if (cell && this.go(w, cell, true)) { w.job.slot = slot; w.job.x = cell[0]; w.job.y = cell[1]; return } }
      if (hunger(v) > 0.4) w.busy = Math.max(w.busy, 2)
    }
    w.busy -= dt
    w.down = w.busy > 0 && (w.job?.what === 'sit' || w.job?.what === 'lost' || w.job?.what === 'stunned' || (w.ill && w.who % 2 === 0 && !w.job?.key))
    if (w.busy > 0) return
    const j = w.job
    if (j) {
      if (j.what === 'gather') { if (stores(v) - this.stock > 0.6) { w.load = 'in'; w.sacks = Math.max(1, Math.min(3, Math.round((stores(v) - this.stock) / 3))) } }
      else if (j.what === 'store') { this.stock = Math.min(STORE, this.stock + (w.sacks ?? 1)); w.load = undefined }
      else if (j.what === 'fetch') { const n = Math.min(this.stock, 3, Math.max(1, Math.round((this.stock - stores(v)) / 2))); if (n > 0) { this.stock -= n; w.sacks = n; w.load = 'home' } }
      else if (j.what === 'eat') w.load = undefined
      else if (j.what === 'pick' && j.cap !== undefined) this.picked.add(j.cap)
      this.finished(v, w, j)
      if (j.key && !this.done.has(j.key)) this.byHand++
      this.finish(j)
      w.job = null
      w.working = false
    }
    if (this.idle(v)) { w.busy = 3 + noise('wait', w.who, this.clock) * 5; return }
    if (w.leaving) return
    if (!w.load && this.snowfolk.take(v, w)) return
    if (!this.larder(v, w)) this.choose(v, w, noise('stroll', this.clock, w.who, w.x, w.y))
  }
  private start(w: Walker) {
    const j = w.job!
    w.working = true
    // Nobody takes their time when it matters.
    w.busy = j.takes * (this.urgent(j.what) ? Math.min(20, this.slow) : j.key ? this.slow : /cut|melt|draw|water/.test(j.what) ? Math.min(6, this.slow) : 1)
    if (j.what === 'house' || j.what === 'raise') { const part = this.rested.get(j.key) ?? 0; this.rested.delete(j.key); this.begun.set(j.key, this.clock - part * 3 * this.slow); w.busy *= 1 - part }
  }
}
const BACK = new Int16Array(N)
const OPEN = new Int16Array(N)
const COST = new Int32Array(N)
const gone = new Set<Walker>()
