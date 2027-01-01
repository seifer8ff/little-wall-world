import { noise } from './rng'
import { pass, type Pastime } from './pastimes'
import { H, TOP, W, at, ring, type Cell, N, SIDES, cellOf } from './land'
import { Brigade, type Hand, type Ways } from './brigade'
import { STORE, abed, stores } from './home'
import { fieldKey, houseKey, reapKey } from './keys'
import { DAY, LONG, crop, harsh, hauling, hunger, isSick, living, years, type Person, type Valley } from './sim'
import { Snowfolk } from './snowfolk'
import { Woodfolk } from './woodfolk'

/**
 * The people who do the work, in every age. The simulation decides what gets
 * built and when. Nothing it decides is shown until someone here has gone over
 * and done it. This runs on watching time, so people stroll at the same pace
 * at any speed.
 *
 * What's here is the same wherever they live: taking on work and leaving it,
 * building a house, eating, sleeping, and coming and going. Each age says what
 * there is to do, how to get there, and what people like doing.
 */
export interface Body extends Hand {
  look: number
  job: Errand | null
  /** What they're carrying. */
  load?: string
  /** How many sacks, up to three. */
  sacks?: number
  /** Leaving this place for good. */
  going?: boolean
  /** How they last passed the time. */
  lately?: string
}
export interface Errand {
  /** Empty for whatever isn't work that has been decided on. */
  key: string
  x: number
  y: number
  /** Seconds of watching, when nothing slows it down. */
  takes: number
  what: string
  /** Must they stand on it, or is beside it near enough? */
  on?: boolean
  /** Their place in the line at the pot. */
  slot?: number
  /** Which mason or miner they are, so that no two stand in one place. */
  post?: number
}
/** Somewhere that needs somebody at it for as long as the building goes on. */
export interface Post { what: 'mason' | 'mine'; post: number; /** Any of these will do to work from. */ from: Cell[] }
type Work<T extends Body> = NonNullable<T['job']>
export const PACE = 2.4
/** If nobody gets to it in this many seconds, it's done out of sight, so the world never falls behind. */
const PATIENCE = 91
/** Seconds it takes one person to build a house. */
const RAISING = 3
export const LOOKS = [5, 10, 9, 1, 2]
export const lookOf = (id: number) => LOOKS[id % LOOKS.length]
/** What the wonder is made from, on its way there. */
const RAW = /^(stone|sand|glass)$/
interface Spot { x: number; y: number }
export const clampX = (x: number) => Math.max(0, Math.min(W - 1, x))
/** The tile somebody is on, or the nearest one if they're beyond the edge. */
export const under = (w: Spot) => at(clampX(Math.round(w.x)), Math.max(TOP, Math.min(H - 1, Math.round(w.y))))
export const farFrom = (w: Spot, c: Cell) => Math.hypot(c[0] - w.x, c[1] - w.y)
export const nearest = (cells: Cell[], w: Spot) => cells.reduce((a, b) => (farFrom(w, b) < farFrom(w, a) ? b : a))
/** Every tile of the map that will do. */
export const cellsWhere = (good: (i: number, x: number, y: number) => boolean): Cell[] => { const out: Cell[] = []; for (let i = TOP * W; i < N; i++) if (good(i, i % W, Math.floor(i / W))) out.push(cellOf(i)); return out }

export abstract class Folk<T extends Body> {
  workers: T[] = []
  /** Whoever is fighting a fire, or on fire, whoever is out in the snow, and whoever is after wood. */
  readonly brigade: Brigade<T>
  readonly woodfolk: Woodfolk<T>
  readonly snowfolk: Snowfolk<T>
  constructor() {
    const ways: Ways<T> = {
      hands: () => this.workers,
      walk: (w, to) => this.go(w, to, true),
      move: (w, dt, pace) => { this.move(w, dt, pace) },
      drop: (w) => this.drop(w),
      out: (id, plot) => {
        const v = this.now!
        if (!living(v).some((p) => p.id === id)) return null
        const w = this.enter(v, id, false)
        const c = this.step(v, plot)
        if (ways.stands(at(...c))) [w.x, w.y] = c
        return w
      },
      loose: () => true,
      rename: (w, id) => this.rename(w, id),
      doors: () => this.built(this.now!).map((h) => this.step(this.now!, h.plot)).filter((c) => ways.stands(at(...c))),
      waiting: () => this.jobs.reduce((n, j) => n + (this.taken.has(j.key) || this.done.has(j.key) ? 0 : 1), 0),
      rest: (v, w) => this.roofs > 0 && (this.asleep(v, w.who) || this.hides(v, w)),
      sandy: true,
      ...this.ground(),
    }
    this.brigade = new Brigade<T>(ways)
    this.woodfolk = new Woodfolk<T>(ways)
    this.snowfolk = new Snowfolk<T>(ways, this.woodfolk)
  }
  protected now: Valley | null = null
  protected done = new Set<string>()
  protected waiting = new Map<string, number>()
  protected taken = new Set<string>()
  /** When work on each house began, in seconds of watching, and how far along it was when its builder had to leave it. */
  private begun = new Map<string, number>()
  private rested = new Map<string, number>()
  protected clock = 0
  private looked = -1
  protected hour = 0
  protected jobs: Work<T>[] = []
  /** For the tests: how many jobs were done by hand, and how many had to be hurried. */
  byHand = 0
  hurried = 0
  /** How much longer each job takes on the clock on the wall, where a house shouldn't go up in seconds. */
  slow = 1
  /** How dark it is, from 0 to 1. */
  dark = 0
  /** When the clock runs fast, so do they. */
  haste = 1
  /** Sacks and baskets in the store. Each was carried in by somebody, and is carried off by somebody. */
  stock = 0
  /** What hungry people have stripped, until it grows back. */
  picked = new Set<number>()
  /** When there was last too little to eat, in hours. */
  private lean = -999
  /** True once something has grown back. */
  regrown = false
  /** Something's on fire, and nobody can sleep. */
  protected alarm = false
  /** How many houses there are to sleep in. */
  protected roofs = 0
  /** Has the ground changed since it was last looked over? */
  protected changed = true
  /** Off the map by the end of this step. */
  protected readonly gone = new Set<T>()
  /** Called when someone on the map dies, or is taken by the water. */
  onLoss: (w: T, how: 'dies' | 'swept') => void = () => {}
  /** Called where dirt flies. */
  onDig: (x: number, y: number) => void = () => {}

  // ---- What each age decides for itself -------------------------------------
  /** What the ground is like here, for whoever fights fires, clears snow or cuts wood. */
  protected abstract ground(): Pick<Ways<T>, 'banks' | 'pools' | 'stands' | 'bears' | 'ice'> & Partial<Ways<T>>
  /** Everything decided on so far has been done, as after a jump in time. */
  abstract catchUp(v: Valley, golden?: unknown): void
  /** Looks over the ground, and at what there is to do. */
  protected abstract look(v: Valley, golden: unknown): void
  /** What one person does in the next moment. */
  protected abstract act(v: Valley, w: T, dt: number): void
  /** What somebody does once they're free. */
  protected abstract next(v: Valley, w: T): void
  /** Finds a way there. `on` is false if a tile beside it will do, and `must` is for when they have to go, whatever it takes. */
  protected abstract go(w: T, to: Cell, on: boolean, must?: boolean): boolean
  /** The doorstep of a house. */
  protected abstract step(v: Valley, plot: number): Cell
  /** Every doorstep there is, or wherever they gather when there isn't one. */
  protected abstract doors(v: Valley): Cell[]
  /** Where people wait to be fed, the front of the line first. */
  protected abstract line(v: Valley): Cell[]
  /** Where sacks are put down and picked up. */
  protected abstract front(v: Valley, w: T): Cell | null
  /** Sends somebody for food. */
  protected abstract supply(v: Valley, w: T): boolean
  /** Sends somebody hungry to strip whatever grows wild. */
  protected abstract forage(v: Valley, w: T): boolean
  /** Puts somebody on the map: out of a door, or from `afar`. */
  protected abstract enter(v: Valley, id: number, afar: boolean): T
  /** How many are out at once. */
  protected abstract most(v: Valley): number
  /** Whatever goes on without anyone. */
  protected drift(_v: Valley, _dt: number) {}
  /** Is the store in use? */
  protected feeds(v: Valley) { return v.phase !== 'flood' && v.phase !== 'after' }
  /** Where they eat what they've carried home, and where they sit when there's nothing. */
  protected table(v: Valley, w: T): Cell { return nearest(this.doors(v), w) }
  protected stoop(v: Valley, w: T): Cell { return nearest(this.doors(v), w) }
  /** Is there a reason to stay up tonight? */
  protected wakeful(v: Valley, _id: number) { return v.phase === 'after' }
  /** Does this person want to be under a roof just now, whatever the hour? */
  protected hides(v: Valley, _w: T) { return harsh(v) > 0.72 }
  /** Is something burning, so that nobody can sleep? */
  protected alarmed(v: Valley) { return !!v.blaze || v.houses.some((h) => h.burning !== undefined) }
  /** Everyone sits about in this phase. */
  protected idle(v: Valley) { return v.phase === 'after' }
  /** Can anything get done in this weather? If not, nobody minds that it waits. */
  protected fine(v: Valley) { return harsh(v) < 0.5 && this.dark < 0.5 }
  /** How many times longer than usual work may wait. */
  protected patience = 1
  /** How much sooner this work is taken on, in tiles it's worth walking for it. */
  protected rush(_j: Work<T>) { return 0 }
  /** Can this be done just now? */
  protected open(_v: Valley, _j: Work<T>) { return true }
  /** Must this really be done by somebody, however long it takes? */
  protected waits(_v: Valley, _j: Work<T>) { return false }
  /** How long this takes, in seconds. */
  protected lasts(j: Work<T>) { return j.takes * (j.key ? this.slow : j.what === 'cut' ? Math.min(6, this.slow) : 1) }
  /** Can they walk on to this tile after all? */
  protected clear(_w: T, _to: Cell) { return true }
  /** They've reached the next tile of their path. True if they stay there a while. */
  protected treads(_w: T, _to: Cell) { return false }
  /** They're at it. Called at every step, with the time that has passed. */
  protected toils(_v: Valley, _w: T, _dt: number) {}
  /** Something has just been done. False if it hasn't, after all. */
  protected finished(_v: Valley, _w: T, _j: Work<T>): boolean | void {}
  /** Is this person sitting down, too weak to stand? */
  protected limp(w: T) { return w.job?.what === 'sit' || (w.ill && w.who % 2 === 0 && !w.job?.key) }
  /** Is this person too weak to keep up? */
  protected weak(v: Valley, w: T) { return w.ill || hunger(v) > 0.8 }
  /** They've left whatever they were doing. */
  protected dropped(_w: T) {}
  /** This turns out to be somebody else. */
  protected rename(w: T, id: number) { w.who = id }
  /** What becomes of someone who has died, if they aren't just seen to die. */
  protected fate(_v: Valley, _w: T): 'stays' | 'gone' | null { return null }
  /** Is this no time to send this person home, to make room for somebody else? */
  protected bound(_w: T) { return false }

  // ---- From one moment to the next --------------------------------------------
  update(v: Valley, dt: number, golden: unknown = null) {
    if (!this.now || v.hour - this.hour > 60 || v.hour < this.hour) this.catchUp(v, golden)
    this.hour = v.hour
    this.now = v
    this.time(v, dt)
    dt *= this.haste
    this.clock += dt
    this.roofs = this.built(v).length
    this.alarm = this.alarmed(v)
    this.seasons(v, dt)
    const falls = v.fell !== null && this.sank !== v.fell
    if (falls || this.clock - this.looked > 0.3) {
      const passed = this.clock - Math.max(0, this.looked)
      this.looked = this.clock
      this.look(v, golden)
      if (falls) { this.sank = v.fell; this.crush(v) }
      this.harvest(v)
      this.regrow(v)
      if (this.fine(v)) this.overdue(v, passed)
      this.match(v)
    }
    this.drift(v, dt)
    for (const w of this.workers) this.act(v, w, dt * (v.phase !== 'gold' ? 1 : this.slow > 1 ? 1.35 : 1.6))
    this.sweepOut()
  }
  /** Fires, snow and wood, which work the same everywhere. */
  protected seasons(v: Valley, dt: number) {
    this.brigade.slow = this.snowfolk.slow = this.woodfolk.slow = this.slow
    this.brigade.look(v, dt)
    this.snowfolk.look(v, dt, this.soft, this.dark)
    this.woodfolk.look(v, dt, this.soft, this.dark)
  }
  /** Nobody is in the middle of anything, as after a jump in time. */
  protected reset(v: Valley) {
    this.now = v
    this.sank = v.fell
    this.soft = v.hour
    this.brigade.skip(v)
    this.stock = Math.round(stores(v))
    this.picked.clear()
    this.ears.clear()
    this.regrown = false
    this.waiting.clear()
    this.stuck.clear()
    this.taken.clear()
    this.begun.clear()
    this.rested.clear()
    this.jobs = []
    for (const w of this.workers) { this.drop(w); w.load = undefined }
  }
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

  // ---- Work -----------------------------------------------------------------
  has(key: string) { return this.done.has(key) }
  /** Has this tile been laid in the streets of a golden city? */
  golden(_i: number) { return false }
  /** Has this old house been taken down? */
  stripped(_plot: number) { return false }
  /** How far along a house looks, from 0 to 1, or -1 if nobody has started. */
  house(key: string) {
    if (this.done.has(key)) return 1
    const from = this.begun.get(key)
    if (from === undefined) return this.rested.get(key) ?? -1
    return Math.min(1, (this.clock - from) / (RAISING * this.slow))
  }
  /** They leave their work as it is. A house half built stays half built. */
  protected drop(w: T) {
    w.chore = w.timber = undefined
    if (w.job) {
      const from = this.begun.get(w.job.key)
      if (from !== undefined) { this.rested.set(w.job.key, Math.min(1, (this.clock - from) / (RAISING * this.slow))); this.begun.delete(w.job.key) }
      this.taken.delete(w.job.key)
    }
    w.job = null
    w.working = false
    w.path = []
    w.busy = 0
    this.dropped(w)
  }
  /** They're there, and set to work. A house is carried on with from where it was left. */
  protected start(w: T) {
    const j = w.job as Work<T>
    w.working = true
    w.busy = this.lasts(j)
    if (j.what !== 'house' && j.what !== 'raise') return
    const part = this.rested.get(j.key) ?? 0
    this.rested.delete(j.key)
    this.begun.set(j.key, this.clock - part * RAISING * this.slow)
    w.busy *= 1 - part
  }
  protected finish(j: Work<T>) {
    if (!j.key) return
    // A tile of grain, and whatever they can reach from it.
    if (j.what === 'reap') { for (const [a, b] of [[0, 0], ...SIDES]) this.ears.delete(at(j.x + a, j.y + b)); this.onDig(j.x, j.y) }
    this.done.add(j.key)
    this.waiting.delete(j.key)
    this.stuck.delete(j.key)
    this.taken.delete(j.key)
    this.begun.delete(j.key)
    this.rested.delete(j.key)
    this.changed = true
  }
  /** Work that somebody couldn't get to, and until when nobody tries again. Without this, whatever has waited longest would keep everyone from the rest. */
  private stuck = new Map<string, number>()
  /** Takes on whatever is nearest and has waited longest. */
  protected work(v: Valley, w: T): boolean {
    const mine = w.ill ? [] : this.jobs.filter((j) => !this.taken.has(j.key) && !this.done.has(j.key) && this.woodfolk.ready(v, j.what) && !(this.stuck.get(j.key)! > this.clock) && this.open(v, j))
    const cost = new Map(mine.map((j) => [j, Math.hypot(j.x - w.x, j.y - w.y) - (this.waiting.get(j.key) ?? 0) * 1.2 - this.rush(j)]))
    for (const job of mine.sort((a, b) => cost.get(a)! - cost.get(b)!).slice(0, 4)) {
      if (!this.woodfolk.by(v, w, job.what, () => this.go(w, [job.x, job.y], job.on ?? true))) { this.stuck.set(job.key, this.clock + Math.min(4, this.slow * 0.6)); continue }
      this.taken.add(job.key)
      w.job = job
      this.woodfolk.sets(w, job)
      return true
    }
    return false
  }
  /** What nobody gets to for a very long time is done out of sight in the end. */
  private overdue(v: Valley, passed: number) {
    for (const j of this.jobs) {
      if (j.what === 'reap' || this.waits(v, j)) continue
      const w = (this.waiting.get(j.key) ?? 0) + passed
      this.waiting.set(j.key, w)
      if (w > PATIENCE * this.patience * this.slow && !this.taken.has(j.key)) { this.finish(j); this.hurried++ }
    }
  }
  /** Moves someone along their path. True when they've arrived. */
  protected move(w: T, dt: number, pace: number): boolean {
    let left = pace * dt
    while (left > 0 && w.path.length) {
      const [x, y] = w.path[0]
      if (!this.clear(w, [x, y])) { this.drop(w); return false }
      const far = farFrom(w, [x, y])
      if (far <= left) { [w.x, w.y] = [x, y]; w.path.shift(); left = this.treads(w, [x, y]) ? 0 : left - far } else { w.x += ((x - w.x) / far) * left; w.y += ((y - w.y) / far) * left; left = 0 }
    }
    return !w.path.length
  }
  /** Goes to where their work is, does it, and finds something else to do. */
  protected toil(v: Valley, w: T, dt: number, pace: number) {
    if (w.path.length) { if (this.move(w, dt, pace) && w.job) this.start(w); return }
    if (w.job && !w.working) this.start(w)
    if (w.path.length || this.shuffle(v, w)) return
    this.toils(v, w, dt)
    w.busy -= dt
    w.down = w.busy > 0 && this.limp(w)
    if (w.busy > 0) return
    const j = w.job as Work<T> | null
    if (j) {
      this.handle(v, w, j.what)
      if (this.finished(v, w, j) === false) return
      if (j.key && !this.done.has(j.key)) this.byHand++
      this.finish(j)
      w.job = null
      w.working = false
    }
    if (w.leaving) return
    if (this.idle(v)) { if (!this.larder(v, w) && !this.pass(w, this.pastimes(v, w))) w.busy = 3 + noise('wait', w.who, this.clock) * 5 } else this.next(v, w)
  }

  // ---- Passing the time --------------------------------------------------------
  protected pass(w: T, list: Pastime[]) { return pass(w, this.workers, list, this.clock) }
  /** Something done for a while at any one of these places. */
  protected spell(w: T, what: string, most: number, cells: Cell[], takes: number): Pastime {
    const long = this.slow > 1 ? takes * (0.7 + noise('spell', this.clock, w.who) * 0.6) : Math.min(2, takes / 6)
    return { what, most, go: () => cells.length > 0 && this.task(w, what as Work<T>['what'], this.pick(cells, w, what), long, true) }
  }
  /** What there is to do in any age while it ends. Each age adds its own. */
  protected pastimes(v: Valley, w: T): Pastime[] {
    const doors = this.doors(v)
    const some = Math.ceil(this.workers.length / 3)
    const near = this.workers.filter((o) => o !== w && !o.hidden && o.job && !o.job.key && /^(sit|pack)$/.test(o.lately ?? '') && !o.path.length).map((o): Cell => [clampX(Math.round(o.x) + (o.who % 2 ? 1 : -1)), Math.round(o.y)])
    return [
      this.spell(w, 'sit', Math.ceil(some / 2), [this.stoop(v, w)], 22),
      this.spell(w, 'stroll', some, doors, 5),
      this.spell(w, 'visit', some, near, 14),
      // Whatever they own goes into a bundle, and whatever food is left is shared out.
      this.spell(w, 'pack', some, doors, 24),
      ...(this.stock > 0 && !w.ill ? [this.spell(w, 'fetch', 2, [this.front(v, w)].filter((c) => c !== null), 2)] : []),
    ]
  }
  /** An evening by the fire. Most of them sit there, but now and then somebody gets up. */
  protected evening(v: Valley, w: T, seats: Cell[], luck: number): boolean {
    const settle = { what: 'queue', most: 99, go: () => this.task(w, 'queue', this.pick(seats, w, 'seat'), 12 + luck * 30, true) }
    return seats.length > 0 && (this.pass(w, [
      settle,
      this.spell(w, 'stoke', 1, seats, 6),
      this.spell(w, 'stroll', 3, this.doors(v), 7),
      this.spell(w, 'visit', 2, [this.stoop(v, w)], 12),
    ]) || settle.go())
  }

  // ---- Everyday life ----------------------------------------------------------
  /** Is this person in bed? Everyone goes at a time of their own, and a few sit up by the fire. */
  asleep(v: Valley, id: number): boolean { return !this.alarm && this.roofs > 0 && !this.wakeful(v, id) && abed(v, id, this.dark) }
  /** Houses somebody has finished building, and that still stand. */
  protected built(v: Valley) { return v.houses.filter((h) => h.left === undefined && !(h.burning !== undefined && v.blaze) && this.done.has(houseKey(h.plot, h.since)) && !this.stripped(h.plot)) }
  /** Sets out to do something of their own. */
  protected task(w: T, what: Work<T>['what'], [x, y]: Cell, takes: number, on = false, more?: Partial<Work<T>>): boolean {
    w.job = { key: '', x, y, takes, what, on, ...more } as T['job']
    if (this.go(w, [x, y], on)) return true
    w.job = null
    return false
  }
  protected pick<P>(list: P[], w: T, id: string): P { return list[Math.floor(noise(id, this.clock, w.who) * list.length)] }
  /** Grain ready to be brought in. */
  protected ripe(v: Valley): Cell[] { return v.farms.flatMap((f, n) => f.cells.filter((_, k) => { const c = this.crop(v, n, k); return typeof c === 'number' && c > 0.86 })) }
  /** Tiles of grain that stand ripe, and the hour when it was decided to bring them in, if it has been. */
  private ears = new Map<number, number | null>()
  /** What can be seen growing on a tile. Grain stands there until somebody has really cut it. */
  crop(v: Valley, farm: number, k: number) {
    const c = crop(v, v.farms[farm], k)
    return typeof c === 'number' && this.ears.has(at(...v.farms[farm].cells[k])) ? 1 : c
  }
  /** Can anything be cut here yet? */
  protected tilled(farm: number, k: number) { return this.done.has(fieldKey(farm, k)) }
  /** Sends people out to every ripe field as its turn comes. */
  private harvest(v: Valley) {
    const out: Errand[] = []
    v.farms.forEach((f, n) => f.cells.forEach((c, k) => {
      const i = at(...c)
      const now = this.tilled(n, k) ? crop(v, f, k) : null
      if (typeof now !== 'number') { this.ears.delete(i); return }
      if (now > 0.86) { if (!this.ears.has(i)) this.ears.set(i, null); return }
      const since = this.ears.get(i)
      if (since === undefined) return
      if (since === null) this.ears.set(i, v.hour)
      out.push({ key: reapKey(i, since ?? v.hour), x: c[0], y: c[1], takes: 0.7, what: 'reap', on: false })
    }))
    if (v.empty === null && this.fine(v)) this.jobs.push(...(out as Work<T>[]))
  }
  /** Where masons and miners are wanted now. */
  protected stations(_v: Valley): Post[] { return [] }
  /** Three masons on the wonder, as long as it's being built. */
  protected masons(v: Valley, stands: (i: number) => boolean): Post[] {
    if (!hauling(v)) return []
    const from = cellsWhere((i, x, y) => ring(v.site, x, y) === 1 && stands(i))
    return from.length ? [0, 1, 2].map((post) => ({ what: 'mason', post, from })) : []
  }
  /** Goes for stone, unless enough people are fetching it already. */
  protected cart(w: T, rock: Cell[], most: number, on = true): boolean {
    const out = this.workers.filter((o) => o !== w && (o.job?.what === 'cut' || (o.load && RAW.test(o.load)))).length
    return !w.ill && !w.load && !this.starved(this.now!) && rock.length > 0 && out < most && this.task(w, 'cut', this.pick(rock, w, 'cut'), 2.5, on)
  }
  /** Brings what they're carrying to the nearest of these places, and hands it over there. */
  protected handOver(w: T, spots: Cell[], takes: number, on = true): boolean {
    if (spots.length && this.task(w, 'stack', nearest(spots, w), takes, on)) return true
    w.load = undefined
    return false
  }
  /** Is finding something to eat more pressing than the wonder? */
  private starved(v: Valley) { return hunger(v) > 0.4 }
  /** What comes out of the rock. */
  protected ore(_v: Valley) { return 'stone' }
  /** Takes a free place on the scaffolding or in the quarry, for a good while. */
  protected man(v: Valley, w: T): boolean {
    if (w.ill || w.load || w.leaving || this.dark > 0.5 || this.starved(v)) return false
    // A small town has other things to do first.
    if (this.workers.filter((o) => o.job?.post !== undefined).length >= this.workers.length * 0.3) return false
    const free = this.stations(v).filter((p) => !this.workers.some((o) => o.job?.what === p.what && o.job.post === p.post))
    if (!free.length) return false
    const { what, post, from } = this.pick(free, w, 'post')
    return this.task(w, what, nearest(from, w), this.slow > 1 ? 240 : 14, true, { post } as Partial<Work<T>>)
  }

  /** Food is carried to the store as it comes in, and home again as it's eaten. */
  protected larder(v: Valley, w: T): boolean {
    if (w.ill || w.leaving || !v.houses.length) return false
    const front = this.front(v, w)
    if (!front) return false
    if (w.load === 'in') return this.task(w, 'store', front, 0.4)
    if (w.load === 'home') return this.task(w, 'eat', this.table(v, w), 0.3)
    if (!this.feeds(v)) return false
    const want = stores(v)
    const count = (some: (o: T) => boolean) => this.workers.reduce((n, o) => n + (o !== w && some(o) ? 1 : 0), 0)
    const coming = count((o) => o.job?.what === 'gather' || o.job?.what === 'fish' || o.load === 'in')
    if (coming < this.porters(v) && want - this.stock - coming > 0.6 && this.supply(v, w)) return true
    const going = count((o) => o.job?.what === 'fetch')
    return going < 7 && this.stock - going - want > 0.6 && this.task(w, 'fetch', front, 0.5)
  }
  /** How many can be out for food at once. */
  protected porters(_v: Valley) { return 4 }
  /** What becomes of a sack, once they've got to where they were taking it. */
  private handle(v: Valley, w: T, what: string) {
    const lacks = stores(v) - this.stock
    if (what === 'gather' || what === 'fish' || what === 'reap') { if (lacks > 0.6) { w.load = 'in'; w.sacks = Math.max(1, Math.min(3, Math.round(lacks / 3))) } }
    else if (what === 'store') { this.stock = Math.min(STORE, this.stock + (w.sacks ?? 1)); w.load = undefined }
    else if (what === 'fetch') { const n = Math.min(this.stock, 3, Math.max(1, Math.round(-lacks / 2))); if (n > 0) { this.stock -= n; w.sacks = n; w.load = 'home' } }
    else if (what === 'cut') w.load = this.ore(v)
    else if (what === 'eat' || what === 'stack') w.load = undefined
  }
  /** What the hungry do: strip whatever grows wild, wait at the pot, or sit in a doorway. */
  protected scrape(v: Valley, w: T, luck: number): boolean {
    const bad = hunger(v)
    if (bad < 0.3 || !v.houses.length || v.phase === 'gold') return false
    if (luck < 0.62 && !w.ill && this.forage(v, w)) return true
    if (bad < 0.5 || this.stock - stores(v) > 2) return false
    const line = this.line(v).slice(0, Math.round(bad * 9))
    const slot = line.findIndex((_, k) => !this.workers.some((o) => o.job?.slot === k))
    if (slot >= 0 && luck < 0.9) return this.task(w, 'queue', line[slot], 3, true, { slot } as Partial<Work<T>>)
    return bad > 0.6 && this.task(w, 'sit', this.stoop(v, w), 7 + luck * 8, true)
  }
  /** The line at the pot moves up. True if they're on their way to the next place in it. */
  private shuffle(v: Valley, w: T): boolean {
    const j = w.job
    if (!j?.slot || w.busy <= 0) return false
    const slot = j.slot - 1
    if (!this.workers.some((o) => o.job?.slot === slot)) { const cell = this.line(v)[slot]; if (cell && this.go(w, cell, true)) { j.slot = slot; [j.x, j.y] = cell; return true } }
    // Nobody is served until they're at the front.
    if (hunger(v) > 0.4) w.busy = Math.max(w.busy, 2)
    return false
  }
  /** Once they're fed again, it all grows back, some of it sooner. */
  private regrow(v: Valley) {
    if (hunger(v) > 0.15) this.lean = v.hour
    else for (const k of this.picked) if (v.hour - this.lean > 20 + noise('regrow', k) * 4 * DAY) { this.picked.delete(k); this.regrown = true }
  }
  /** Home for good, through the nearest door. True if they're off the map now. */
  protected retire(v: Valley, w: T): boolean {
    if (!w.leaving || w.path.length || w.hidden) return false
    const home = nearest(this.doors(v), w)
    if (farFrom(w, home) >= 0.6 && this.go(w, home, true, true) && w.path.length) return false
    this.gone.add(w)
    return true
  }
  /** Drops everything and gets indoors when it's time to, and comes out again in their own time. True if that's all they do now. */
  protected goIn(v: Valley, w: T, dt: number, pace: number): boolean {
    w.down = false
    const hides = this.hides(v, w)
    if (this.roofs && (hides || this.asleep(v, w.who))) {
      if (w.job) this.drop(w)
      if (w.hidden) return true
      if (!w.path.length) {
        const home = nearest(this.doors(v), w)
        if (farFrom(w, home) < 0.6 && this.lands(w)) { w.hidden = true; return true }
        if (!this.go(w, home, true, true)) { w.busy = 1; return true }
      }
      this.move(w, dt, pace * (hides ? 1.6 : 1))
      return true
    }
    if (!w.hidden) return false
    if (w.busy > 0) { w.busy -= dt; return true }
    w.hidden = false
    w.busy = noise('out', w.x, w.y) * 2
    return false
  }
  /** Are they on their own two feet? */
  protected lands(_w: T) { return true }

  // ---- Coming and going -------------------------------------------------------
  protected body(v: Valley, id: number): Body {
    const p = living(v).find((o) => o.id === id)
    return { who: id, look: p && years(v, p) === 'old' && lookOf(id) !== 10 ? 7 : lookOf(id), x: 0, y: 0, path: [], job: null, busy: 0, working: false, hidden: false, ill: !!p && isSick(v, p), down: false }
  }
  /** Out of their own door, or in bed behind it. */
  protected atHome(v: Valley, w: T) {
    const plot = living(v).find((o) => o.id === w.who)?.home
    const doors = this.doors(v)
    const own = this.built(v).some((h) => h.plot === plot) ? this.step(v, plot!) : null;
    [w.x, w.y] = own && doors.some((c) => c[0] === own[0] && c[1] === own[1]) ? own : this.pick(doors, w, 'born')
    if (this.asleep(v, w.who)) w.hidden = true
  }
  /** Everyone on the map is somebody in the crowd. */
  protected match(v: Valley, room = 99) {
    const people = living(v)
    const here = new Map(people.map((p) => [p.id, p]))
    for (const w of this.workers) {
      if (w.going) continue
      const p = here.get(w.who)
      if (!p) {
        if (this.doomed.get(w)! > this.clock && w.path.length) continue
        this.doomed.delete(w)
        const fate = this.fate(v, w)
        w.chore = w.timber = undefined
        if (fate === 'stays') continue
        if (!fate) this.onLoss(w, 'dies')
        this.gone.add(w)
        continue
      }
      w.ill = isSick(v, p)
      if (years(v, p) === 'old' && w.look !== 10) w.look = 7
    }
    const seen = new Set(this.workers.map((w) => w.who))
    const out = this.workers.filter((w) => !this.gone.has(w) && !w.leaving && !w.going)
    // Babies stay home until they've grown a little.
    const grown = people.filter((p) => v.hour - p.born > 5 * LONG * DAY && !seen.has(p.id))
    // Newcomers are always seen coming, and somebody else goes home to make room.
    const ago = (p?: Person) => v.hour - (p?.came ?? -99)
    const fresh = grown.filter((p) => ago(p) < 30)
    const most = v.empty !== null ? 0 : this.most(v)
    const over = out.length + fresh.length - most
    if (over > 0) out.filter((w) => !w.job?.key && w.ablaze === undefined && !this.bound(w) && ago(here.get(w.who)) >= 60).slice(0, over).forEach((w) => { this.drop(w); w.leaving = true })
    for (const p of fresh) this.enter(v, p.id, true)
    for (const p of grown.filter((p) => ago(p) >= 30).slice(0, Math.max(0, Math.min(room, most - fresh.length) - out.length))) this.enter(v, p.id, false)
  }
  /** Sets out for good. */
  protected setOut(v: Valley, id: number): boolean {
    const w = this.workers.find((q) => q.who === id) ?? (this.workers.length < 70 ? this.enter(v, id, false) : null)
    if (!w) return false
    this.drop(w)
    w.hidden = w.leaving = false
    w.going = true
    w.load = undefined
    return true
  }
  /** Those who will die under it, but aren't there yet, and when it's over for them either way. */
  private doomed = new Map<T, number>()
  /** When the old wonder was last seen to come down. */
  protected sank: number | null = null
  /** Which tiles it comes down on, and where to run to. */
  protected falling(v: Valley): (x: number, y: number) => boolean { const rubble = new Set(v.rubble.map((c) => at(...c))); return (x, y) => rubble.has(at(x, y)) }
  protected clearing(v: Valley): Cell[] { return this.doors(v) }
  /** The old wonder comes down. Whoever died in it was under it, and everybody else close by runs clear. */
  private crush(v: Valley) {
    const below = this.falling(v)
    const hit = (w: T) => !w.hidden && w.x >= 0 && w.x <= W - 1 && below(Math.round(w.x), Math.round(w.y))
    const dead = new Set(v.crushed)
    // Nobody drops dead far from it: they turn out to be somebody else.
    for (const w of this.workers) if (dead.has(w.who) && !hit(w)) {
      const other = this.workers.find((o) => hit(o) && !dead.has(o.who))
      const id = w.who
      if (other) { this.rename(w, other.who); this.rename(other, id); continue }
      const free = living(v).map((p) => p.id).find((k) => !this.workers.some((o) => o.who === k))
      if (free !== undefined) { this.rename(w, free); continue }
      // Everyone there is can be seen, and nobody else was under it. They run to help, and the last of it comes down on them.
      this.doomed.set(w, this.clock + 12)
      this.drop(w)
      this.go(w, nearest(v.rubble, w), true, true)
    }
    const safe = this.clearing(v).filter((c) => !below(...c))
    if (safe.length) for (const w of this.workers) if (!dead.has(w.who) && hit(w)) { this.drop(w); this.go(w, nearest(safe, w), true, true) }
  }
  private sweepOut() {
    if (!this.gone.size) return
    this.workers = this.workers.filter((w) => { if (!this.gone.has(w)) return true; this.drop(w); this.vanished(w); return false })
    this.gone.clear()
  }
  /** Someone is off the map for good, with whatever they had with them. */
  protected vanished(_w: T) {}
}
