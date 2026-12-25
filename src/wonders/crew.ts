import { hash, noise } from '../core/rng'
import { H, TOP, W, at, inLake, ring, type Cell } from './land'
import { DAY, buried, crop, stormy, type Age } from './sim'

/**
 * The people who do the work. The simulation decides what gets built and when.
 * Nothing it decides is shown until someone here has walked over and done it.
 * Runs on watching time, so people stroll at the same pace at any speed.
 */
export interface Worker {
  town: number
  look: number
  /** In tiles. */
  x: number
  y: number
  path: Cell[]
  job: Job | null
  /** Seconds left at the job, or left standing about. */
  busy: number
  working: boolean
  /** Sheltering indoors, out of sight. */
  hidden: boolean
}
interface Job { key: string; x: number; y: number; takes: number; dust: boolean; kind: 'road' | 'canal' | 'field' | 'house' | 'tend' }

const PACE = 2.3
/** If nobody gets to it in this many seconds, it's done out of sight, so the world never falls behind. */
const PATIENCE = 14

export class Crew {
  workers: Worker[] = []
  /** Everything that has been done, by key. */
  private done = new Set<string>()
  private waiting = new Map<string, number>()
  private taken = new Set<string>()
  /** When work on each house began, in seconds of watching. */
  private begun = new Map<string, number>()
  private clock = 0
  private looked = -1
  private hour = 0
  private jobs: Job[] = []
  /** For the tests: how many jobs were done by hand, and how many had to be hurried. */
  byHand = 0
  hurried = 0
  /** Called where dirt flies. */
  onDig: (x: number, y: number) => void = () => {}

  has(key: string) { return this.done.has(key) }
  /** How far along a house looks, from 0 to 1, or -1 if nobody has started. */
  house(key: string) {
    if (this.done.has(key)) return 1
    const from = this.begun.get(key)
    return from === undefined ? -1 : Math.min(1, (this.clock - from) / 3)
  }

  /** What the simulation has decided on that nobody has done yet. Things in a line are done in order. */
  private wanted(a: Age): Job[] {
    const out: Job[] = []
    const days = a.hour / DAY
    const add = (kind: Job['kind'], key: string, [x, y]: Cell, takes: number) => {
      if (this.done.has(key)) return false
      out.push({ key, x, y, takes, dust: kind !== 'house', kind })
      return true
    }
    let city = 1
    a.towns.forEach((t, n) => {
      for (const h of t.houses) {
        const p = t.plots[h.plot]
        const key = houseKey(n, h.plot, h.since)
        if (!add('house', key, [p.x, p.y + 2], 3)) city = Math.max(city, ring(a.site, p.x, p.y))
      }
      // Two gangs lay each road, from the wonder out and from the quarry in.
      const { road } = t
      const laid = Math.min(road.length, Math.floor((days - 2.2) * 12))
      for (let k = 0, open = 0; k < laid && open < 2; k++) if (add('road', roadKey(n, road.length - 1 - k), road[road.length - 1 - k], 0.3)) open++
      t.farms.forEach((f, b) => { for (let k = 0, open = 0; k < f.cells.length && open < 2; k++) if (crop(a, f, k) !== null && add('field', fieldKey(n, b, k), f.cells[k], 0.45)) open++ })
    })
    a.canals.forEach((c, n) => { for (let k = 0; k < c.length && k < a.dug[n]; k++) if (add('canal', canalKey(n, k), c[k], 0.6)) break })
    let open = 0
    for (const c of a.lanes) if (open < 4 && ring(a.site, ...c) <= city && add('road', laneKey(at(...c)), c, 0.3)) open++
    return out
  }

  /** Marks everything as done, as after a jump in time. */
  catchUp(a: Age) {
    for (let more = this.wanted(a); more.length; more = this.wanted(a)) for (const j of more) this.done.add(j.key)
    this.waiting.clear()
    this.taken.clear()
    this.begun.clear()
    this.jobs = []
    for (const w of this.workers) { w.job = null; w.working = false; w.busy = 0; w.path = [] }
  }

  private home(a: Age, w: Worker, luck: number): Cell {
    const { houses, plots } = a.towns[w.town]
    const h = houses[Math.floor(luck * houses.length)]
    if (h) return [plots[h.plot].x, Math.min(H - 1, plots[h.plot].y + 2)]
    const [x, y] = [a.site.x + 3, a.site.y + 4]
    return [Math.min(W - 1, Math.max(0, x + Math.floor((luck - 0.5) * 8))), Math.min(H - 1, y + (w.town % 3) - 1)]
  }

  private walk(a: Age, w: Worker, to: Cell) {
    const wet = (x: number, y: number) => inLake(x, y) || a.standing.some((o) => ring(o, x, y) === 0) || (a.phase !== 'settle' && ring(a.site, x, y) === 0)
    const from: Cell = [Math.round(w.x), Math.round(w.y)]
    const goal = at(...to)
    const back = new Map<number, number>([[at(...from), -1]])
    const open: Cell[] = [from]
    for (let n = 0; n < open.length && !back.has(goal); n++) {
      const [x, y] = open[n]
      // Try the long way first, so paths look like someone walked them.
      const steps: Cell[] = Math.abs(to[0] - x) > Math.abs(to[1] - y) ? [[1, 0], [-1, 0], [0, 1], [0, -1]] : [[0, 1], [0, -1], [1, 0], [-1, 0]]
      for (const [dx, dy] of steps) {
        const [u, v] = [x + dx, y + dy]
        if (u < 0 || u >= W || v < TOP || v >= H || back.has(at(u, v)) || (wet(u, v) && at(u, v) !== goal)) continue
        back.set(at(u, v), at(x, y))
        open.push([u, v])
      }
    }
    w.path = []
    if (!back.has(goal)) { w.path = [to]; return }
    for (let i = goal; i !== -1 && i !== at(...from); i = back.get(i)!) w.path.push([i % W, Math.floor(i / W)])
    w.path.reverse()
  }

  private next(a: Age, w: Worker) {
    const mine = this.jobs.filter((j) => !this.taken.has(j.key) && !this.done.has(j.key))
    if (mine.length) {
      // The nearest thing, but what has waited longest pulls harder.
      const cost = (j: Job) => Math.hypot(j.x - w.x, j.y - w.y) - (this.waiting.get(j.key) ?? 0) * 1.2 - (j.kind === 'house' ? 3 : 0)
      const job = mine.reduce((p, q) => (cost(q) < cost(p) ? q : p))
      this.taken.add(job.key)
      w.job = job
      this.walk(a, w, [job.x, Math.min(H - 1, job.y)])
      return
    }
    const luck = noise('stroll', this.clock, w.town, w.x, w.y)
    // Nothing to build: dig out drifts, bring in the harvest, or wander.
    const heap = a.storm ? [...a.towns[w.town].road, ...a.canals.flat()].filter((c) => buried(a, at(...c))) : []
    const ripe = a.towns[w.town].farms.flatMap((f) => f.cells.filter((_, k) => (crop(a, f, k) ?? 0) > 0.86))
    const spots = heap.length ? heap : luck < 0.8 ? ripe : []
    if (spots.length) {
      const [x, y] = spots[hash('spot', this.clock, w.x) % spots.length]
      w.job = { key: '', x, y, takes: 1.6, dust: heap.length > 0, kind: 'tend' }
      this.walk(a, w, [x, y])
      return
    }
    this.walk(a, w, this.home(a, w, luck))
    w.busy = 1.5 + luck * 4
  }

  update(a: Age, dt: number) {
    if (a.hour - this.hour > 60 || a.hour < this.hour) this.catchUp(a)
    this.hour = a.hour
    this.clock += dt
    const working = a.phase === 'settle' || a.phase === 'build' || a.phase === 'gold'
    if (this.clock - this.looked > 0.3) {
      const passed = this.clock - Math.max(0, this.looked)
      this.looked = this.clock
      this.jobs = working ? this.wanted(a) : []
      if (!working && a.phase !== 'camp') this.catchUp(a)
      if (!stormy(a)) for (const j of this.jobs) {
        const w = (this.waiting.get(j.key) ?? 0) + passed
        this.waiting.set(j.key, w)
        if (w > PATIENCE && !this.taken.has(j.key)) { this.finish(j); this.hurried++ }
      }
    }
    const crowd = a.phase === 'settle' ? 5 : working ? 4 : 0
    a.towns.forEach((t, n) => {
      const mine = this.workers.filter((w) => w.town === n)
      if (mine.length < crowd) {
        const w: Worker = { town: n, look: t.look, x: 0, y: 0, path: [], job: null, busy: mine.length * 0.3, working: false, hidden: false };
        const luck = noise('from', n, mine.length)
        if (a.phase === 'settle') {
          // The first ones come in on foot from the left, strung out along the way, above or below the lake.
          w.x = 0
          w.y = n === 1 ? 5 + Math.floor(luck * 4) : 16 + Math.floor(luck * 5)
          w.busy = mine.length * 1.1 + luck * 1.5
          w.hidden = true
        } else [w.x, w.y] = this.home(a, w, luck)
        this.workers.push(w)
      } else if (mine.length > crowd) {
        const idle = mine.find((w) => !w.job)
        if (idle || !working) this.workers.splice(this.workers.indexOf(idle ?? mine[0]), 1)
      }
    })
    for (const w of this.workers) this.act(a, w, dt)
    this.workers = this.workers.filter((w) => a.height[at(Math.round(w.x), Math.min(H - 1, Math.round(w.y)))] > a.water)
  }

  private finish(j: Job) {
    if (!j.key) return
    this.done.add(j.key)
    this.waiting.delete(j.key)
    this.taken.delete(j.key)
    this.begun.delete(j.key)
  }

  private act(a: Age, w: Worker, dt: number) {
    if (stormy(a)) {
      // Drop everything and get indoors.
      if (w.job) { this.taken.delete(w.job.key); w.job = null; w.working = false; w.path = []; w.busy = 0 }
      if (w.hidden) return
      if (!w.path.length) {
        if (w.busy < 0) { w.hidden = true; return }
        // Any door will do, so long as it's close.
        const doors = a.towns.flatMap((t) => t.houses.map((h): Cell => [t.plots[h.plot].x, Math.min(H - 1, t.plots[h.plot].y + 2)]))
        const far = (c: Cell) => Math.hypot(c[0] - w.x, c[1] - w.y)
        this.walk(a, w, doors.length ? doors.reduce((p, q) => (far(q) < far(p) ? q : p)) : [Math.round(w.x), Math.round(w.y)])
        w.busy = -1
      }
    } else if (w.hidden) {
      // Still on the way, beyond the edge.
      if (w.busy > 0) { w.busy -= dt; return }
      w.hidden = false
      w.busy = noise('out', w.x, w.y) * 2
    }
    if (w.path.length) {
      let left = PACE * dt * (stormy(a) ? 1.5 : 1)
      while (left > 0 && w.path.length) {
        const [x, y] = w.path[0]
        const far = Math.hypot(x - w.x, y - w.y)
        if (far <= left) { [w.x, w.y] = [x, y]; w.path.shift(); left -= far } else { w.x += ((x - w.x) / far) * left; w.y += ((y - w.y) / far) * left; left = 0 }
      }
      if (!w.path.length && w.job) { w.working = true; w.busy = w.job.takes; if (w.job.kind === 'house') this.begun.set(w.job.key, this.clock) }
      return
    }
    if (stormy(a)) return
    const was = Math.floor(w.busy * 2)
    w.busy -= dt
    if (w.working && w.job?.dust && Math.floor(w.busy * 2) !== was) this.onDig(w.x, w.y)
    if (w.busy > 0) return
    if (w.job) { if (w.job.key && !this.done.has(w.job.key)) this.byHand++; this.finish(w.job); w.job = null; w.working = false }
    this.next(a, w)
  }
}

export const houseKey = (town: number, plot: number, since: number) => `h${town}:${plot}:${since}`
export const roadKey = (town: number, k: number) => `r${town}:${k}`
export const laneKey = (i: number) => `l${i}`
export const fieldKey = (town: number, farm: number, k: number) => `f${town}:${farm}:${k}`
export const canalKey = (n: number, k: number) => `c${n}:${k}`
