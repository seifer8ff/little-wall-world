import { noise } from '../core/rng'
import { H, TOP, W, at, inLake, ring, type Cell } from '../wonders/land'
import { door, given, inside, type Golden } from './layout'
import { DAY, buried, crop, hunger, isSick, living, snow, stormy, wet, years, type Valley } from './sim'

/**
 * The people who do the work. The simulation decides what gets built and when.
 * Nothing it decides is shown until someone here has walked over and done it.
 * Runs on watching time, so people stroll at the same pace at any speed.
 */
export interface Worker {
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
}
type What = 'lay' | 'raise' | 'road' | 'canal' | 'field' | 'house' | 'patch' | 'path' | 'tend' | 'forage'
interface Job { key: string; x: number; y: number; takes: number; dust: boolean; what: What; cells?: Cell[] }

const PACE = 2.4
/** If nobody gets to it in this many seconds, it's done out of sight, so the world never falls behind. */
const PATIENCE = 13
export const LOOKS = [5, 10, 9, 1, 2]
export const lookOf = (id: number) => LOOKS[id % LOOKS.length]

export class Crew {
  workers: Worker[] = []
  private done = new Set<string>()
  private waiting = new Map<string, number>()
  private taken = new Set<string>()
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
  /** When the clock runs fast, so do they. */
  haste = 1
  /** Called where dirt flies. */
  onDig: (x: number, y: number) => void = () => {}

  has(key: string) { return this.done.has(key) }
  /** Has this tile been made golden? */
  golden(i: number) { return this.laid.has(i) }

  /** The golden city, stretch by stretch. A house goes up once all the ground under it is laid. */
  private renewal(v: Valley, g: Golden): Job[] {
    const out: Job[] = []
    for (let i = 0; i < g.ring.length; i++) if (g.tiles[i] && v.rings > g.ring[i] + 0.5 && (g.ring[i] === 0 || given(v.standing, i % W, Math.floor(i / W)))) this.laid.add(i)
    g.strips.forEach((s, n) => {
      if (s.ring > v.rings || this.done.has(`s${n}`)) return
      out.push({ key: `s${n}`, x: s.cells[0][0], y: s.cells[0][1], takes: 0, dust: true, what: 'lay', cells: s.cells })
    })
    g.things.forEach((o, n) => {
      if ((o.what !== 'house' && o.what !== 'palace') || this.done.has(raiseKey(n))) return
      const w = o.what === 'house' ? 2 : 3
      for (let k = 0; k < w * 2; k++) if (!this.laid.has(at(o.x + (k % w), o.y + Math.floor(k / w)))) return
      out.push({ key: raiseKey(n), x: o.x, y: Math.min(H - 1, o.y + 2), takes: 3, dust: false, what: 'raise' })
    })
    return out
  }
  /** How far along a house looks, from 0 to 1, or -1 if nobody has started. */
  house(key: string) {
    if (this.done.has(key)) return 1
    const from = this.begun.get(key)
    return from === undefined ? -1 : Math.min(1, (this.clock - from) / 3)
  }

  /** What has been decided on that nobody has done yet. Things in a line are done in order. */
  private wanted(v: Valley): Job[] {
    const out: Job[] = []
    const add = (what: What, key: string, [x, y]: Cell, takes: number) => {
      if (this.done.has(key)) return false
      out.push({ key, x, y, takes, dust: what !== 'house' && what !== 'patch', what })
      return true
    }
    const line = (what: What, key: (k: number) => string, cells: Cell[], upTo: number, takes: number, gangs = 1) => {
      for (let k = 0, open = 0; k < cells.length && k < upTo && open < gangs; k++) if (add(what, key(k), cells[k], takes)) open++
    }
    for (const h of v.houses) {
      const p = v.plots[h.plot]
      add('house', houseKey(h.plot, h.since), door(p), 3)
      if (!h.worn && !this.done.has(patchKey(h.plot, v.again)) && v.again) add('patch', patchKey(h.plot, v.again), door(p), 2)
      line('path', (k) => pathKey(h.plot, k), v.paths[h.plot], v.houses.length > 1 ? 99 : 0, 0.15, 2)
    }
    v.farms.forEach((f, n) => line('field', (k) => fieldKey(n, k), f.cells, f.opened === null ? 0 : (v.hour - f.opened) / 3, 0.45, 2))
    v.canals.forEach((c, n) => line('canal', (k) => canalKey(n, k), c, v.dug[n], 0.6))
    if (v.stones > 0) v.roads.forEach((r, n) => line('road', (k) => roadKey(n, k), [...r].reverse(), 99, 0.25, 2))
    const n = v.houses.length
    if (n >= 10) line('road', (k) => laneKey(at(...v.lanes[k])), v.lanes, (n - 9) * 9, 0.25, 3)
    return out
  }

  /** Marks everything as done, as after a jump in time. */
  catchUp(v: Valley, golden: Golden | null = null) {
    if (golden) for (let more = this.renewal(v, golden); more.length; more = this.renewal(v, golden)) for (const j of more) this.finish(j)
    for (let more = this.wanted(v); more.length; more = this.wanted(v)) for (const j of more) this.done.add(j.key)
    this.waiting.clear()
    this.taken.clear()
    this.begun.clear()
    this.jobs = []
    for (const w of this.workers) { w.job = null; w.working = false; w.busy = 0; w.path = [] }
  }

  /** Moats and pools that have been dug, which people walk around. */
  private water = new Set<number>()

  private home(v: Valley, w: Worker, luck: number): Cell {
    const h = v.houses.length ? v.houses[Math.floor(luck * v.houses.length)] : null
    return h ? door(v.plots[h.plot]) : door(v.plots[0])
  }

  /** Finds a way on foot. False if there isn't one. */
  private walk(v: Valley, w: Worker, to: Cell): boolean {
    const blocked = (x: number, y: number) => inLake(x, y) || v.standing.some((o) => ring(o, x, y) === 0) || (v.stones > 0 && ring(v.site, x, y) === 0) || this.water.has(at(x, y))
    const from: Cell = [Math.round(w.x), Math.round(w.y)]
    const goal = at(...to)
    const back = new Map<number, number>([[at(...from), -1]])
    const open: Cell[] = [from]
    for (let n = 0; n < open.length && !back.has(goal); n++) {
      const [x, y] = open[n]
      // Try the long way first, so paths look like someone walked them.
      const steps: Cell[] = Math.abs(to[0] - x) > Math.abs(to[1] - y) ? [[1, 0], [-1, 0], [0, 1], [0, -1]] : [[0, 1], [0, -1], [1, 0], [-1, 0]]
      for (const [dx, dy] of steps) {
        const [a, b] = [x + dx, y + dy]
        if (!inside(a, b) || back.has(at(a, b)) || (blocked(a, b) && at(a, b) !== goal)) continue
        back.set(at(a, b), at(x, y))
        open.push([a, b])
      }
    }
    w.path = []
    if (!back.has(goal)) return false
    for (let i = goal; i !== -1 && i !== at(...from); i = back.get(i)!) w.path.push([i % W, Math.floor(i / W)])
    w.path.reverse()
    return true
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
        go('forage', walks, 1 + luck * 3, false)
        return
      }
    }
    const mine = this.jobs.filter((j) => !this.taken.has(j.key) && !this.done.has(j.key))
    if (mine.length && !w.ill) {
      // The nearest thing, but what has waited longest pulls harder.
      const cost = (j: Job) => Math.hypot(j.x - w.x, j.y - w.y) - (this.waiting.get(j.key) ?? 0) * 1.2 - (j.what === 'house' || j.what === 'raise' ? 5 : j.what === 'patch' ? 3 : 0)
      const job = mine.reduce((p, q) => (cost(q) < cost(p) ? q : p))
      this.taken.add(job.key)
      w.job = job
      if (!this.walk(v, w, [job.x, Math.min(H - 1, job.y)])) {
        w.job = null
        this.taken.delete(job.key)
        // Walled in by new canals: they turn up again beside somebody else.
        const free = golden && this.workers.find((o) => o !== w && !o.hidden && o.job)
        if (free) { [w.x, w.y] = [Math.round(free.x), Math.round(free.y)]; w.hidden = true; w.busy = 0.6 } else { this.finish(job); this.hurried++ }
      }
      return
    }
    if (hunger(v) > 0.7 && luck < 0.75 && v.houses.length) {
      // They gather around the empty pot, and sit down.
      const [px, py] = potAt(v)
      const seats = [[-1, 0], [2, 0], [-1, 1], [2, 1], [0, 2], [1, 2], [-2, 1], [3, 1], [0, -1], [1, -1]].map(([a, b]): Cell => [px + a, py + b]).filter(([x, y]) => inside(x, y) && !inLake(x, y))
      if (seats.length) { go('forage', seats, 5 + luck * 5, false); return }
    }
    // Nothing to build: dig out drifts, bring in the harvest, pick berries, or wander.
    const heap = v.storm ? [...v.roads.flat(), ...v.canals.flat()].filter((c) => this.done.size && buried(v, at(...c))) : []
    if (heap.length && !w.ill) { go('tend', heap, 1.6, true); return }
    const ripe = v.farms.flatMap((f) => f.cells.filter((_, k) => { const c = crop(v, f, k); return typeof c === 'number' && c > 0.86 }))
    if (ripe.length && luck < 0.55 && !w.ill) { go('tend', ripe, 1.6, false); return }
    if (living(v).length < 26 && luck < 0.85 && !w.ill) { go('forage', BUSHES.filter(([x, y]) => !wet(v, at(x, y))).slice(0, 40), 2.2, false); return }
    this.walk(v, w, this.home(v, w, luck))
    w.busy = 1.5 + luck * 4
  }

  update(v: Valley, dt: number, golden: Golden | null) {
    if (v.hour - this.hour > 60 || v.hour < this.hour) this.catchUp(v, golden)
    this.hour = v.hour
    dt *= this.haste
    this.clock += dt
    const lively = (v.phase === 'grow' || v.phase === 'build' || v.phase === 'gold') && v.empty === null
    if (this.clock - this.looked > 0.3) {
      const passed = this.clock - Math.max(0, this.looked)
      this.looked = this.clock
      this.jobs = !lively ? [] : v.phase === 'gold' ? (golden ? this.renewal(v, golden) : []) : this.wanted(v)
      if (!lively) this.catchUp(v, golden)
      if (golden) for (const i of this.laid) if (golden.tiles[i] === 'moat' || golden.tiles[i] === 'pool') this.water.add(i)
      if (!stormy(v) && snow(v) < 0.5) for (const j of this.jobs) {
        const w = (this.waiting.get(j.key) ?? 0) + passed
        this.waiting.set(j.key, w)
        if (w > PATIENCE && !this.taken.has(j.key)) { this.finish(j); this.hurried++ }
      }
      this.match(v, lively)
    }
    for (const w of this.workers) this.act(v, w, dt * (v.phase === 'gold' ? 1.35 : 1), golden)
    this.workers = this.workers.filter((w) => !wet(v, at(Math.round(w.x), Math.min(H - 1, Math.round(w.y)))) || inLake(Math.round(w.x), Math.round(w.y)))
  }

  /** The first people in the crowd are the ones you see on the map. */
  private match(v: Valley, lively: boolean) {
    // Babies stay home until they've grown a little.
    const grown = living(v).filter((p) => v.hour - p.born > 5 * DAY)
    const crowd = lively ? Math.min(grown.length, v.phase === 'gold' ? 40 : v.phase === 'build' ? 15 : 17) : 0
    const cast = grown.slice(0, crowd)
    this.workers = this.workers.filter((w) => {
      const p = cast.find((o) => o.id === w.who)
      if (p) { w.ill = isSick(v, p); w.look = years(v, p) === 'old' && w.look !== 10 ? 7 : w.look; return true }
      if (w.job) this.taken.delete(w.job.key)
      return false
    })
    for (const p of cast) {
      if (this.workers.some((w) => w.who === p.id)) continue
      const w: Worker = { who: p.id, look: lookOf(p.id), x: 0, y: 0, path: [], job: null, busy: 0, working: false, hidden: false, ill: isSick(v, p), down: false }
      const luck = noise('from', p.id, v.again)
      if (grown.length < 4 && v.hour - v.since < 3 * DAY || v.again && grown.length < 6) {
        // New people come in on foot from the left, above or below the lake.
        w.y = door(v.plots[0])[1] < 12 ? 7 : 16
        w.hidden = true
        w.busy = this.workers.length * 0.8 + 0.1
      } else [w.x, w.y] = this.home(v, w, luck)
      this.workers.push(w)
    }
  }

  private finish(j: Job) {
    if (!j.key) return
    this.done.add(j.key)
    this.waiting.delete(j.key)
    this.taken.delete(j.key)
    this.begun.delete(j.key)
    if (j.cells) for (const c of j.cells) this.laid.add(at(...c))
  }

  private act(v: Valley, w: Worker, dt: number, golden: Golden | null) {
    const shelter = stormy(v) || snow(v) > 0.72
    w.down = false
    if (shelter) {
      // Drop everything and get indoors.
      if (w.job) { this.taken.delete(w.job.key); w.job = null; w.working = false; w.path = []; w.busy = 0 }
      if (w.hidden) return
      if (!w.path.length) {
        if (w.busy < 0) { w.hidden = true; return }
        const doors = v.houses.map((h) => door(v.plots[h.plot]))
        const far = (c: Cell) => Math.hypot(c[0] - w.x, c[1] - w.y)
        this.walk(v, w, doors.length ? doors.reduce((p, q) => (far(q) < far(p) ? q : p)) : [Math.round(w.x), Math.round(w.y)])
        w.busy = -1
      }
    } else if (w.hidden) {
      if (w.busy > 0) { w.busy -= dt; return }
      w.hidden = false
      w.busy = noise('out', w.x, w.y) * 2
    }
    const weak = w.ill || hunger(v) > 0.8
    if (w.path.length) {
      let left = PACE * dt * (shelter ? 1.5 : weak ? 0.55 : w.working ? 0.9 : 1)
      while (left > 0 && w.path.length) {
        const [x, y] = w.path[0]
        const far = Math.hypot(x - w.x, y - w.y)
        if (far <= left) {
          [w.x, w.y] = [x, y]
          w.path.shift()
          left -= far
          // Laying a street: each tile is done as they step off it.
          if (w.working && w.job?.cells) { const k = w.job.cells.findIndex(([a, b]) => a === x && b === y); if (k > 0) this.laid.add(at(...w.job.cells[k - 1])); this.onDig(x, y) }
        } else { w.x += ((x - w.x) / far) * left; w.y += ((y - w.y) / far) * left; left = 0 }
      }
      if (!w.path.length && w.job) {
        if (w.job.cells && !w.working) w.path = w.job.cells.slice(1)
        w.working = true
        w.busy = w.job.takes
        if (w.job.what === 'house' || w.job.what === 'raise') this.begun.set(w.job.key, this.clock)
      }
      return
    }
    if (shelter) return
    const was = Math.floor(w.busy * 2)
    w.busy -= dt
    w.down = weak && w.busy > 0 && w.who % 2 === 0 && !w.job?.key
    if (w.working && w.job?.dust && Math.floor(w.busy * 2) !== was) this.onDig(w.x, w.y)
    if (w.busy > 0) return
    if (w.job) { if (w.job.key && !this.done.has(w.job.key)) this.byHand++; this.finish(w.job); w.job = null; w.working = false }
    this.next(v, w, golden)
  }
}

/** Ground beside the lake where berries grow. */
export const BUSHES: Cell[] = Array.from({ length: W * H }, (_, i): Cell => [i % W, Math.floor(i / W)])
  .filter(([x, y]) => inside(x, y) && !inLake(x, y) && Math.sqrt((x - 3) ** 2 / 9 + (y - 12) ** 2 / 3) < 1.9)
/** Where the shared pot stands: in front of the first cabin. */
export function potAt(v: Valley): Cell {
  const [x, y] = door(v.plots[0])
  return [Math.min(W - 3, x + 1), Math.min(H - 3, y + 1)]
}

export const houseKey = (plot: number, since: number) => `h${plot}:${since}`
export const patchKey = (plot: number, again: number) => `p${plot}:${again}`
export const pathKey = (plot: number, k: number) => `t${plot}:${k}`
export const roadKey = (n: number, k: number) => `r${n}:${k}`
export const laneKey = (i: number) => `l${i}`
export const fieldKey = (farm: number, k: number) => `f${farm}:${k}`
export const canalKey = (n: number, k: number) => `c${n}:${k}`
/** A house or palace of the golden city. */
export const raiseKey = (n: number) => `g${n}`
