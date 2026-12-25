import { noise } from '../core/rng'
import { H, TOP, W, at, inLake, ring, type Cell } from '../wonders/land'
import { door, given, inside, rafts, type Golden } from './layout'
import { DAY, buried, cleared, crop, depth, hunger, isSick, living, snow, stormy, wet, years, type Valley } from './sim'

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
  /** Going in through the nearest door, and out of sight. */
  leaving?: boolean
  /** On the wonder's steps, or on a raft: a place of their own, in tiles, off the ground. */
  aloft?: boolean
  /** Which place on the steps is theirs, in the last flood. */
  perch?: number
  /** Which raft they're lashing together. */
  raft?: number
}
type What = 'clear' | 'grave' | 'lay' | 'raise' | 'road' | 'canal' | 'field' | 'house' | 'patch' | 'path' | 'tend' | 'forage'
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
  /** Rafts finished so far, in the order rafts() gives. */
  lashed = new Set<number>()
  /** Called when someone on the map dies, or is taken by the water. */
  onLoss: (w: Worker, how: 'dies' | 'swept') => void = () => {}
  /** Called where dirt flies. */
  onDig: (x: number, y: number) => void = () => {}

  has(key: string) { return this.done.has(key) }
  /** Has this tile been made golden? */
  golden(i: number) { return this.laid.has(i) }

  /** The golden city, stretch by stretch. A house goes up once all the ground under it is laid. */
  private renewal(v: Valley, g: Golden): Job[] {
    const out: Job[] = []
    v.yard.forEach((_, k) => { if (!this.done.has(graveKey(k))) out.push({ key: graveKey(k), x: v.graves[k][0], y: v.graves[k][1], takes: 0.9, dust: true, what: 'grave' }) })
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
    // Nothing new is laid on ground that rubble still covers.
    const under = new Set(v.fell === null ? [] : v.rubble.map((c) => at(...c)).filter((i) => !this.done.has(clearKey(i))))
    const out: Job[] = []
    const add = (what: What, key: string, [x, y]: Cell, takes: number) => {
      if (this.done.has(key)) return false
      out.push({ key, x, y, takes, dust: what !== 'house' && what !== 'patch', what })
      return true
    }
    const line = (what: What, key: (k: number) => string, cells: Cell[], upTo: number, takes: number, gangs = 1) => {
      for (let k = 0, open = 0; k < cells.length && k < upTo && open < gangs; k++) if (!under.has(at(...cells[k])) && add(what, key(k), cells[k], takes)) open++
    }
    for (const h of v.houses) {
      const p = v.plots[h.plot]
      if (under.has(at(p.x, p.y)) || under.has(at(p.x + 1, p.y)) || under.has(at(p.x, p.y + 1)) || under.has(at(p.x + 1, p.y + 1))) continue
      add('house', houseKey(h.plot, h.since), door(p), 3)
      if (!h.worn && !this.done.has(patchKey(h.plot, v.again)) && v.again) add('patch', patchKey(h.plot, v.again), door(p), 2)
      line('path', (k) => pathKey(h.plot, k), v.paths[h.plot], v.houses.length > 1 ? 99 : 0, 0.15, 2)
    }
    v.farms.forEach((f, n) => line('field', (k) => fieldKey(n, k), f.cells, f.opened === null ? 0 : (v.hour - f.opened) / 3, 0.45, 2))
    v.canals.forEach((c, n) => line('canal', (k) => canalKey(n, k), c, v.dug[n], 0.6))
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
  catchUp(v: Valley, golden: Golden | null = null) {
    if (golden) for (let more = this.renewal(v, golden); more.length; more = this.renewal(v, golden)) for (const j of more) this.finish(j)
    for (let more = this.wanted(v); more.length; more = this.wanted(v)) for (const j of more) { this.done.add(j.key); if (j.what === 'clear') for (const c of j.cells!) this.tread(j, c) }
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
  private walk(v: Valley, w: Worker, to: Cell, swim = false): boolean {
    const blocked = (x: number, y: number) => inLake(x, y) || v.standing.some((o) => ring(o, x, y) === 0) || (v.stones > 0 && ring(v.site, x, y) === 0) || (!swim && (this.water.has(at(x, y)) || deep(v, x, y)))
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
    if (deep(v, w.x, w.y)) {
      // Out of the water first, by the shortest way.
      const dry = DRY.filter(([x, y]) => depth(v, at(x, y)) <= 0)
      const near = dry.length ? dry.reduce((a, b) => (Math.hypot(a[0] - w.x, a[1] - w.y) <= Math.hypot(b[0] - w.x, b[1] - w.y) ? a : b)) : null
      if (near) this.walk(v, w, near, true)
      w.busy = 0.2
      return
    }
    // What's under water waits until it isn't.
    const mine = this.jobs.filter((j) => !this.taken.has(j.key) && !this.done.has(j.key) && !deep(v, j.x, j.y))
    if (mine.length && !w.ill) {
      // The nearest thing, but what has waited longest pulls harder.
      const cost = (j: Job) => Math.hypot(j.x - w.x, j.y - w.y) - (this.waiting.get(j.key) ?? 0) * 1.2 - (j.what === 'house' || j.what === 'raise' ? 5 : j.what === 'clear' ? 4 : j.what === 'patch' ? 3 : 0)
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
    const heap = v.storm ? [...v.houses.flatMap((h) => v.paths[h.plot]), ...(v.stones ? v.roads.flat() : []), ...v.canals.flatMap((c, n) => c.slice(0, v.dug[n]))].filter((c) => buried(v, at(...c))) : []
    if (heap.length && !w.ill) { go('tend', heap, 1.6, true); return }
    const ripe = v.farms.flatMap((f) => f.cells.filter((c0, k) => { if (deep(v, ...c0)) return false; const c = crop(v, f, k); return typeof c === 'number' && c > 0.86 }))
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
    if (v.fell !== null && !this.fell) { this.fell = true; this.crush(v) }
    if (this.clock - this.looked > 0.3) {
      const passed = this.clock - Math.max(0, this.looked)
      this.looked = this.clock
      this.jobs = !lively ? [] : v.phase === 'gold' ? (golden ? this.renewal(v, golden) : []) : this.wanted(v)
      if (!lively && !drowning(v)) this.catchUp(v, golden)
      if (golden) for (const i of this.laid) if (golden.tiles[i] === 'moat' || golden.tiles[i] === 'pool') this.water.add(i)
      if (!stormy(v) && snow(v) < 0.5) for (const j of this.jobs) {
        if (deep(v, j.x, j.y)) continue
        const w = (this.waiting.get(j.key) ?? 0) + passed
        this.waiting.set(j.key, w)
        if (w > PATIENCE && !this.taken.has(j.key)) { this.finish(j); this.hurried++ }
      }
      this.match(v, lively)
    }
    for (const w of this.workers) if (drowning(v)) this.flee(v, w, dt); else this.act(v, w, dt * (v.phase === 'gold' ? 1.35 : 1), golden)
    this.workers = this.workers.filter((w) => !gone.has(w))
    gone.clear()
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
    const grown = people.filter((p) => v.hour - p.born > 5 * DAY)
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
    if (over > 0) out.filter((w) => !w.job?.key && !fresh.some((p) => p.id === w.who) && !(v.hour - (here.get(w.who)!.came ?? -99) < 60)).slice(0, over).forEach((w) => { w.leaving = true; w.job = null; w.path = []; w.working = false; w.busy = 0 })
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
    this.workers.push(w)
  }

  /** One tile of a long job is done: a street laid, or rubble cleared. */
  private tread(j: Job, c: Cell) { if (j.what === 'clear') this.done.add(clearKey(at(...c))); else this.laid.add(at(...c)) }

  private finish(j: Job) {
    if (!j.key) return
    this.done.add(j.key)
    this.waiting.delete(j.key)
    this.taken.delete(j.key)
    this.begun.delete(j.key)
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
    if (w.leaving && !w.path.length && !w.hidden) {
      // Home, and in through the door.
      const doors = v.houses.map((h) => door(v.plots[h.plot]))
      const far = (c: Cell) => Math.hypot(c[0] - w.x, c[1] - w.y)
      const home = doors.length ? doors.reduce((p, q) => (far(q) < far(p) ? q : p)) : null
      if (!home || far(home) < 0.6 || !this.walk(v, w, home) || !w.path.length) { gone.add(w); return }
    }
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
          if (w.working && w.job?.cells) { const k = w.job.cells.findIndex(([a, b]) => a === x && b === y); if (k > 0) this.tread(w.job, w.job.cells[k - 1]); this.onDig(x, y) }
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
    if (!w.leaving) this.next(v, w, golden)
  }
}
/** Too deep to work or walk in. */
const deep = (v: Valley, x: number, y: number) => (v.high !== null || v.water > 0) && depth(v, at(Math.round(x), Math.max(TOP, Math.min(H - 1, Math.round(y))))) > 0.3
const DRY: Cell[] = Array.from({ length: W * H }, (_, i): Cell => [i % W, Math.floor(i / W)]).filter(([x, y]) => inside(x, y) && !inLake(x, y))
/** Off the map by the end of this step. */
const gone = new Set<Worker>()
const drowning = (v: Valley) => v.phase === 'flood' || v.phase === 'after'
/** Dry places on the steps, from the top down, in tiles from the wonder's corner. The water stops well below the last. */
export const PERCH: Cell[] = [8, 19, 30, 41, 52, 62].flatMap((y) => {
  const half = y * 0.5 - 4
  const n = Math.max(1, Math.floor((half * 2) / 10) + 1)
  return Array.from({ length: n }, (_, k): Cell => [3.5 + (n === 1 ? 0 : (k / (n - 1) - 0.5) * half * 2) / 16, (y - 12) / 16])
})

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
/** Rubble taken away from a tile. */
export const clearKey = (i: number) => `x${i}`
export const graveKey = (n: number) => `y${n}`
export const canalKey = (n: number, k: number) => `c${n}:${k}`
/** A house or palace of the golden city. */
export const raiseKey = (n: number) => `g${n}`
