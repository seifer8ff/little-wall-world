import { noise } from '../core/rng'
import { H, TOP, W, at, ring, type Cell } from '../wonders/land'
import { Brigade, type Hand } from './brigade'
import { PACE, PATIENCE, STORE, abed, clearKey, fieldKey, graveKey, houseKey, lookOf, patchKey, pathKey, roadKey, stores } from './crew'
import { FESTIVAL, LETS, ashen, ashy, capAt, lava, planOf } from './magma'
import type { MagmaPlan } from './magma-plan'
import { DAY, LONG, cleared, crop, famished, harsh, hauling, hunger, isSick, living, years, type Valley } from './sim'

/**
 * The people of the age of magma. As in the other ages, nothing is shown until
 * one of them has gone and done it. They go everywhere on foot, and never over lava.
 */
export interface Digger extends Hand {
  look: number
  path: Cell[]
  job: Task | null
  /** Walking off the map for good. */
  going?: boolean
  load?: 'in' | 'home' | 'stone' | 'lantern'
  sacks?: number
  /** Which color of lantern. */
  tint?: number
}
type What = 'house' | 'patch' | 'path' | 'road' | 'field' | 'grave' | 'dike' | 'fill' | 'sweep' | 'clear' | 'strip' | 'dig' | 'bridge' | 'raise'
  | 'tend' | 'gather' | 'store' | 'fetch' | 'eat' | 'pick' | 'queue' | 'sit' | 'stroll' | 'warm' | 'cut' | 'stack' | 'lantern'
interface Task { key: string; x: number; y: number; takes: number; what: What; /** Must they stand on it, or is beside it near enough? */ on: boolean; slot?: number; cap?: number }

export const dikeKey = (from: number, i: number) => `k${from}:${i}`
export const fillKey = (hour: number, i: number) => `c${hour}:${i}`
export const sweepKey = (from: number, i: number) => `a${from}:${i}`
export const digKey = (n: number, k: number) => `d${n}:${k}`
export const bridgeKey = (n: number, k: number) => `b${n}:${k}`
export const raiseKey = (n: number) => `g${n}`
const stripKey = (plot: number) => `s${plot}`
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const TALL = [[0, 1], [0, -1], [1, 0], [-1, 0]]
const HOUSE: Cell[] = [[0, 0], [1, 0], [0, 1], [1, 1]]
const N = W * H
/** Which canal each one is filled from, and how far that one has to be full first. */
const FEEDS: [number, number][] = [[-1, 0], [0, 1], [1, 0.5], [2, 0.45], [2, 0.45], [2, 0.7], [2, 0.7]]

export class Diggers {
  workers: Digger[] = []
  readonly brigade: Brigade<Digger> = new Brigade<Digger>({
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
    sandy: true,
  })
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
  /** Mushrooms that have been eaten, until they grow back. */
  picked = new Set<number>()
  private lean = -999
  regrown = false
  private alarm = false
  private roofs = 0
  /** Tiles that can be walked on, tiles that burn, and tiles of water. */
  foot = new Uint8Array(N)
  hot = new Uint8Array(N)
  pool = new Uint8Array(N)
  /** How far each canal has filled with lava, from 0 to 1. */
  full: number[] = []
  onLoss: (w: Digger, how: 'dies' | 'swept') => void = () => {}
  onDig: (x: number, y: number) => void = () => {}
  onLantern: (x: number, y: number, tint: number) => void = () => {}
  /** Lanterns in the air right now, if whoever draws them says so. */
  aloft = 0
  released = 0
  left = false
  private plan!: MagmaPlan
  private bridged = new Set<number>()

  has(key: string) { return this.done.has(key) }
  /** Nothing of this age is laid in streets. */
  golden(_i: number) { return false }
  house(key: string) {
    if (this.done.has(key)) return 1
    const from = this.begun.get(key)
    if (from === undefined) return this.rested.get(key) ?? -1
    return Math.min(1, (this.clock - from) / (3 * this.slow))
  }
  stripped(plot: number) { return this.done.has(stripKey(plot)) }

  // ---- The map as it is now ------------------------------------------------
  private survey(v: Valley) {
    const { plan, foot, hot, pool } = this
    foot.fill(0)
    hot.fill(0)
    pool.fill(0)
    for (let i = TOP * W; i < N; i++) { const [x, y] = [i % W, Math.floor(i / W)]; if (!(v.stones > 0 && ring(v.site, x, y) === 0) && !v.standing.some((o) => ring(o, x, y) === 0)) foot[i] = 1 }
    plan.springs.forEach(([x, y], n) => { const o = v.magma!.open[n]; if (o !== null && this.soft >= o) for (let k = 0; k < 6; k++) { const i = at(x + (k % 3), y + Math.floor(k / 3)); foot[i] = 0; pool[i] = 1 } })
    const wall = (x: number, y: number) => { if (x >= 0 && x < W && y >= TOP && y < H) foot[at(x, y)] = 0 }
    for (const h of v.houses) if (this.house(houseKey(h.plot, h.since)) === 1 && !this.stripped(h.plot)) { const p = v.plots[h.plot]; for (const [a, b] of HOUSE) wall(p.x + a, p.y + b) }
    plan.homes.forEach(([x, y], k) => { if (this.done.has(raiseKey(k))) for (let b = Math.floor(y); b <= y + 2; b++) for (let a = Math.floor(x); a <= x + 2; a++) if (a + 0.5 > x && a + 0.5 < x + 2 && b + 0.5 > y + 0.2 && b + 0.5 < y + 2) wall(a, b) })
    this.bridged.clear()
    plan.bridges.forEach((b, n) => { if (b.cells.every((_, k) => this.done.has(bridgeKey(n, k)))) for (const k of b.cells) this.bridged.add(at(...plan.ducts[b.canal].cells[k])) })
    plan.ducts.forEach((c, n) => { if (this.full[n] > 0) for (const o of c.cells) if (!this.bridged.has(at(...o))) { foot[at(...o)] = 0; hot[at(...o)] = 1 } })
    // Nobody steps where lava is, or is about to be.
    const now = lava(v, this.soft).hot
    const soon = lava(v, this.soft + 2.5).hot
    for (let i = TOP * W; i < N; i++) { if (now[i] >= 0) hot[i] = 1; if (now[i] >= 0 || soon[i] >= 0) foot[i] = 0 }
  }
  /** Everywhere that can be walked to from the fire. */
  private reach(): Uint8Array {
    const seen = new Uint8Array(N)
    const next: number[] = []
    const from = this.doors(this.now!).concat([this.plan.pot]).find((c) => this.foot[at(...c)])
    if (from) { next.push(at(...from)); seen[at(...from)] = 1 }
    for (let n = 0; n < next.length; n++) for (const [dx, dy] of SIDES) { const [x, y] = [(next[n] % W) + dx, Math.floor(next[n] / W) + dy]; if (x >= 0 && x < W && y >= TOP && y < H && this.foot[at(x, y)] && !seen[at(x, y)]) { seen[at(x, y)] = 1; next.push(at(x, y)) } }
    return seen
  }

  // ---- What there is to do -------------------------------------------------
  private wanted(v: Valley, past = false): Task[] {
    const out: Task[] = []
    const { plan } = this
    const m = v.magma!
    const add = (what: What, key: string, [x, y]: Cell, takes: number, on = false) => {
      if (this.done.has(key)) return false
      out.push({ key, x, y, takes, what, on })
      return true
    }
    const some = (list: [What, string, Cell, number][], most: number) => { let n = 0; for (const [what, key, c, takes] of list) if (past || n < most) { if (add(what, key, c, takes)) n++ } else break }
    const cell = (i: number): Cell => [i % W, Math.floor(i / W)]
    for (const f of m.flows) if (f.dikes && (f.stop === null || past)) for (const i of f.dikes) add('dike', dikeKey(f.from, i), cell(i), 1)
    const graves = () => v.yard.forEach((_, k) => add('grave', graveKey(k), v.graves[k], 1))
    const golden = v.phase !== 'grow' && v.phase !== 'build'
    if (golden && v.phase !== 'gold' && !past) return out
    if (famished(v) && !past) { graves(); return out }
    if ((v.blaze || ashen(v) > 0.4) && !past) return out
    if (m.ash && v.hour >= m.ash.to) some(this.swept(v).map((i) => ['sweep', sweepKey(m.ash!.from, i), cell(i), 0.4]), 9)
    if (m.crack && v.hour > m.crack.hour + 9) some(m.crack.cells.map((i) => ['fill', fillKey(m.crack!.hour, i), cell(i), 0.7]), 4)
    if (v.fell !== null) some(v.rubble.slice(0, golden ? v.rubble.length : cleared(v)).map((c) => ['clear', clearKey(at(...c)), c, 0.5]), 7)
    if (v.phase !== 'grow') v.roads.forEach((r, n) => some(r.map((c, k) => ['road', roadKey(n, k), c, 0.4]), 4))
    for (const h of v.houses) {
      const p = v.plots[h.plot]
      const door: Cell = [p.x, Math.min(H - 1, p.y + 2)]
      if (golden && this.stripped(h.plot)) continue
      add('house', houseKey(h.plot, h.since), door, 3, true)
      if (!h.worn && v.again) add('patch', patchKey(h.plot, v.again), door, 2, true)
      if (this.done.has(houseKey(h.plot, h.since)) || past) some(v.paths[h.plot].map((c, k) => ['path', pathKey(h.plot, k), c, 0.3]), 3)
    }
    v.farms.forEach((f, n) => { if (f.opened !== null) some(f.cells.slice(0, Math.floor((v.hour - f.opened) / 3) + 1).map((c, k) => ['field', fieldKey(n, k), c, 0.8]), 2) })
    graves()
    if (!golden) return out
    for (const s of m.strip) if (v.rings >= s.step && v.houses.some((h) => h.plot === s.plot)) add('strip', stripKey(s.plot), [v.plots[s.plot].x, Math.min(H - 1, v.plots[s.plot].y + 2)], 2)
    const clear = (c: Cell) => !v.houses.some((h) => !this.stripped(h.plot) && HOUSE.some(([a, b]) => v.plots[h.plot].x + a === c[0] && v.plots[h.plot].y + b === c[1]))
    plan.ducts.forEach((d, n) => { if (v.rings >= m.digs[n]) some(d.cells.flatMap((c, k): [What, string, Cell, number][] => (clear(c) || past ? [['dig', digKey(n, k), c, 0.7]] : [])), 5) })
    plan.bridges.forEach((b, n) => { if (this.dug(b.canal)) some(b.cells.map((k, j) => ['bridge', bridgeKey(n, j), plan.ducts[b.canal].cells[k], 1]), 3) })
    plan.homes.forEach(([x, y], k) => {
      if (v.rings < m.raises[k]) return
      if (!past && v.houses.some((h) => !this.stripped(h.plot) && Math.abs(v.plots[h.plot].x - x) < 2.1 && Math.abs(v.plots[h.plot].y - y) < 2.3)) return
      add('raise', raiseKey(k), this.step(k), 3)
    })
    return out
  }
  /** The doorstep of a golden house. */
  private step(k: number): Cell { const [x, y] = this.plan.homes[k]; return [Math.min(W - 1, Math.round(x + 0.5)), Math.min(H - 1, Math.floor(y + 2.2))] }
  dug(n: number) { return this.plan.ducts[n].cells.every((_, k) => this.done.has(digKey(n, k))) }
  /** The ground around the houses, where ash is swept up. */
  private swept(v: Valley): number[] {
    const out: number[] = []
    for (let i = TOP * W; i < N; i++) {
      const [x, y] = [i % W, Math.floor(i / W)]
      if (this.foot[i] && ashy(v, i) && (v.houses.some((h) => { const p = v.plots[h.plot]; return x >= p.x - 1 && x <= p.x + 2 && y >= p.y - 1 && y <= p.y + 3 }) || v.farms.some((f) => f.opened !== null && f.cells.some((c) => c[0] === x && c[1] === y)))) out.push(i)
    }
    return out
  }

  catchUp(v: Valley, _golden: unknown = null, jump = true) {
    this.now = v
    this.plan = planOf(v)
    this.soft = v.hour
    if (!this.full.length) this.full = this.plan.ducts.map(() => 0)
    if (jump) {
      this.brigade.skip(v)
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
    if (v.phase === 'gold') this.full = this.full.map((q, n) => (v.rings > LETS[n] + 0.3 ? 1 : q))
    else if (v.phase === 'flood' || v.phase === 'after') this.full.fill(1)
    this.survey(v)
    this.waiting.clear()
    this.taken.clear()
    this.begun.clear()
    this.rested.clear()
    this.jobs = []
    for (const w of this.workers) { w.job = null; w.working = false; w.busy = 0; w.path = [] }
    if (jump && this.workers.some((w) => !w.hidden && !this.foot[at(Math.round(Math.max(0, Math.min(W - 1, w.x))), Math.round(w.y))])) this.workers = []
  }

  // ---- Getting about -------------------------------------------------------
  /** The quickest way there on foot. `on` is false if a tile beside it will do. */
  private go(w: Digger, [gx, gy]: Cell, on: boolean, through = false): boolean {
    const goal = at(gx, gy)
    const heat = this.brigade.hot
    const near = (i: number) => i === goal || (!on && Math.abs((i % W) - gx) + Math.abs(Math.floor(i / W) - gy) === 1)
    const start = at(Math.max(0, Math.min(W - 1, Math.round(w.x))), Math.max(TOP, Math.min(H - 1, Math.round(w.y))))
    BACK.fill(-2)
    BACK[start] = -1
    OPEN[0] = start
    let end = 1
    let found = -1
    for (let n = 0; n < end; n++) {
      const i = OPEN[n]
      if (near(i) && (this.foot[i] || i === start)) { found = i; break }
      const x = i % W
      const y = Math.floor(i / W)
      for (const [dx, dy] of Math.abs(gx - x) > Math.abs(gy - y) ? SIDES : TALL) {
        const [a, b] = [x + dx, y + dy]
        if (a < 0 || a >= W || b < TOP || b >= H) continue
        const j = at(a, b)
        if (BACK[j] !== -2 || !(this.foot[j] || (!this.foot[i] && !this.hot[j])) || (!through && heat[j] && j !== goal && !heat[start])) continue
        BACK[j] = i
        OPEN[end++] = j
      }
    }
    if (found < 0) return !through && !!this.now?.blaze && this.go(w, [gx, gy], on, true)
    w.path = []
    for (let s = found; s !== start; s = BACK[s]) w.path.unshift([s % W, Math.floor(s / W)])
    return true
  }
  private drop(w: Digger) {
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
  private move(w: Digger, dt: number, pace: number): boolean {
    let left = pace * dt
    while (left > 0 && w.path.length) {
      const [x, y] = w.path[0]
      if (x >= 0 && x < W && this.hot[at(x, y)] && !this.hot[at(Math.max(0, Math.min(W - 1, Math.round(w.x))), Math.round(w.y))]) { this.drop(w); return false }
      const far = Math.hypot(x - w.x, y - w.y)
      if (far <= left) { [w.x, w.y] = [x, y]; left -= far; w.path.shift() } else { w.x += ((x - w.x) / far) * left; w.y += ((y - w.y) / far) * left; left = 0 }
    }
    return !w.path.length
  }

  // ---- Everyday life -------------------------------------------------------
  private built(v: Valley) { return v.houses.filter((h) => h.burning === undefined && this.done.has(houseKey(h.plot, h.since)) && !this.stripped(h.plot)) }
  /** Every doorstep there is, old and new. */
  private doors(v: Valley): Cell[] {
    const out = this.built(v).map((h): Cell => [v.plots[h.plot].x, Math.min(H - 1, v.plots[h.plot].y + 2)])
    this.plan.homes.forEach((_, k) => { if (this.done.has(raiseKey(k))) out.push(this.step(k)) })
    const good = out.filter((c) => this.foot[at(...c)])
    if (good.length) return good
    // Before there is a house, in the shelter of the ring.
    const o = v.old!
    const lee: Cell[] = []
    for (let y = o.y - 1; y <= Math.min(H - 1, o.y + 7); y++) for (let x = Math.max(0, o.x); x < Math.min(W, o.x + 9); x++) if (ring(o, x, y) === 1 && this.foot[at(x, y)] && y > o.y + 4) lee.push([x, y])
    return lee.length ? lee : [this.plan.pot]
  }
  private near(cells: Cell[], w: Digger) { return cells.reduce((a, b) => (Math.hypot(b[0] - w.x, b[1] - w.y) < Math.hypot(a[0] - w.x, a[1] - w.y) ? b : a)) }
  private feast(v: Valley) { const h = v.hour % DAY; return v.phase === 'gold' && v.rings > FESTIVAL && h >= 19 && h < 23 }
  asleep(v: Valley, id: number): boolean { return !this.alarm && this.roofs > 0 && v.phase !== 'after' && !(this.feast(v) && noise('feast', id) < 0.75) && abed(v, id, this.dark) }

  private task(w: Digger, what: What, cell: Cell, takes: number, on = false, slot?: number, cap?: number): boolean {
    w.job = { key: '', x: cell[0], y: cell[1], takes, what, on, slot, cap }
    if (this.go(w, cell, on)) return true
    w.job = null
    return false
  }
  private pick<T>(list: T[], w: Digger, id: string): T { return list[Math.floor(noise(id, this.clock, w.who) * list.length)] }
  private ripe(v: Valley): Cell[] { return v.farms.flatMap((f) => f.cells.filter((_, k) => { const c = crop(v, f, k); return typeof c === 'number' && c > 0.86 })) }
  /** Which mushrooms are up, nearest the springs first. */
  up(v: Valley): number[] { return this.plan.caps.map((_, k) => k).filter((k) => capAt(v, this.plan.caps[k].by, this.plan.caps[k].turn, k) > 0 && !this.picked.has(k)) }

  /** Food is brought to the store as it comes in, and carried home as it's eaten. */
  private larder(v: Valley, w: Digger): boolean {
    if (w.ill || !v.houses.length || v.phase === 'flood' || v.phase === 'after') return false
    const { store } = this.plan
    const front: Cell = [store.x + (w.who % 2), Math.min(H - 1, store.y + 2)]
    if (w.load === 'in') return this.task(w, 'store', front, 0.4)
    if (w.load === 'home') return this.task(w, 'eat', this.near(this.doors(v), w), 0.3)
    const want = stores(v)
    const coming = this.workers.filter((o) => o !== w && (o.job?.what === 'gather' || o.load === 'in')).length
    const going = this.workers.filter((o) => o !== w && o.job?.what === 'fetch').length
    if (coming < 4 && want - this.stock - coming > 0.6) {
      const grain = this.ripe(v)
      if (grain.length && noise('grain', this.clock, w.who) < 0.75) return this.task(w, 'gather', this.pick(grain, w, 'from'), 1)
      // They cut the caps, and what's left in the ground grows back.
      const up = this.up(v)
      if (up.length) { const k = this.pick(up, w, 'cap'); const c = this.plan.caps[k]; return this.task(w, 'gather', [Math.floor(c.x), Math.min(H - 1, Math.floor(c.y - 0.1))], 1.5) }
    }
    if (going < 7 && this.stock - going - want > 0.6) return this.task(w, 'fetch', front, 0.5)
    return false
  }
  /** What the hungry do: strip the mushrooms, wait at the pot, or sit in a doorway. */
  private scrape(v: Valley, w: Digger, luck: number): boolean {
    const bad = hunger(v)
    if (bad < 0.3 || !v.houses.length || v.phase === 'gold') return false
    if (luck < 0.62 && !w.ill) {
      const claimed = new Set(this.workers.map((o) => o.job?.cap))
      const left = this.up(v).filter((k) => !claimed.has(k))
      if (left.length) { const far = (k: number) => Math.hypot(this.plan.caps[k].x - w.x, this.plan.caps[k].y - w.y); const k = left.reduce((a, b) => (far(b) < far(a) ? b : a)); const c = this.plan.caps[k]; if (this.task(w, 'pick', [Math.floor(c.x), Math.min(H - 1, Math.floor(c.y - 0.1))], 1, false, undefined, k)) return true }
    }
    if (bad < 0.5 || this.stock - stores(v) > 2) return false
    const line = this.line().slice(0, Math.round(bad * 9))
    const slot = line.findIndex((_, k) => !this.workers.some((o) => o.job?.slot === k))
    if (slot >= 0 && luck < 0.9) return this.task(w, 'queue', line[slot], 3, true, slot)
    return bad > 0.6 && this.task(w, 'sit', this.near(this.doors(v), w), 7 + luck * 8, true)
  }
  /** Open ground near the pot, nearest first. */
  private line(): Cell[] {
    const { pot } = this.plan
    const out: Cell[] = []
    for (let y = pot[1] - 3; y <= pot[1] + 3; y++) for (let x = pot[0] - 4; x <= pot[0] + 4; x++) if (x >= 0 && x < W && y >= TOP && y < H && this.foot[at(x, y)] && !(x === pot[0] && y === pot[1])) out.push([x, y])
    return out.sort((a, b) => Math.hypot(a[0] - pot[0], a[1] - pot[1]) - Math.hypot(b[0] - pot[0], b[1] - pot[1])).slice(0, 9)
  }
  /** The square in front of the furnace. */
  square(v: Valley): Cell[] {
    const { x, y } = v.site
    const out: Cell[] = []
    for (let b = y + 7; b <= y + 11; b++) for (let a = x + 1; a <= x + 7; a++) if (b < H && this.foot[at(a, b)] && Math.abs(a - x - 4) > 0) out.push([a, b])
    return out.length ? out : this.doors(v)
  }

  private choose(v: Valley, w: Digger, luck: number) {
    if (this.feast(v) && !w.ill) {
      // Each lets go of one or two a night, never all at the same moment.
      if (w.load === 'lantern') { if (this.task(w, 'lantern', this.pick(this.square(v), w, 'square'), (1 + luck * 3) * (this.slow > 100 ? 7 : 1), true)) return }
      else if (this.aloft < 22 && luck < 0.5) { w.load = 'lantern'; w.tint = [2, 4, 0, 2, 1, 3, 4][Math.floor(noise('tint', this.clock, w.who) * 7)]; w.busy = 0.5; return }
    } else if (w.load === 'lantern') w.load = undefined
    if (this.dark > 0.6 && !this.jobs.some((j) => j.what === 'dike' && !this.taken.has(j.key))) {
      if (v.phase !== 'gold') { const seats = this.line().slice(0, 6); if (seats.length && this.task(w, 'queue', this.pick(seats, w, 'seat'), 12 + luck * 30, true)) return }
      w.busy = 4 + luck * 8
      return
    }
    if (w.load === 'stone') { this.stack(v, w); return }
    const mine = w.ill ? [] : this.jobs.filter((j) => !this.taken.has(j.key) && !this.done.has(j.key))
    if (mine.length) {
      const cost = (j: Task) => Math.hypot(j.x - w.x, j.y - w.y) - (this.waiting.get(j.key) ?? 0) * 1.2 - (j.what === 'dike' ? 60 : j.what === 'house' || j.what === 'raise' ? 5 : j.what === 'strip' || j.what === 'bridge' ? 3 : 0)
      mine.sort((a, b) => cost(a) - cost(b))
      for (const job of mine.slice(0, 4)) {
        if (!this.go(w, [job.x, job.y], job.on)) continue
        this.taken.add(job.key)
        w.job = job
        return
      }
    }
    if (this.scrape(v, w, luck)) return
    const cutters = this.workers.filter((o) => o !== w && (o.job?.what === 'cut' || o.load === 'stone')).length
    if (hauling(v) && !w.ill && cutters < Math.min(9, Math.ceil(living(v).length / 10)) && harsh(v) < 0.4) { if (this.task(w, 'cut', this.pick(this.face(), w, 'cut'), 2.5)) return }
    const plots = v.farms.flatMap((f, n) => (f.opened !== null ? f.cells.filter((_, k) => this.done.has(fieldKey(n, k))) : []))
    if (plots.length && luck < 0.6 && !w.ill) { if (this.task(w, 'tend', this.pick(plots, w, 'hoe'), this.slow > 1 ? 14 + luck * 40 : 2)) return }
    if (luck < 0.8) {
      // Warm water, and somebody to talk to.
      const pools = this.plan.springs.filter((_, n) => v.magma!.open[n] !== null)
      if (pools.length) { const [x, y] = this.pick(pools, w, 'bath'); if (this.task(w, 'warm', [x + Math.floor(luck * 29) % 3, y + (w.who % 2)], 4 + luck * 9)) return }
    }
    if (v.phase === 'gold' && luck < 0.92) { if (this.task(w, 'stroll', this.pick(this.square(v), w, 'plaza'), 2 + luck * 5, true)) return }
    if (this.task(w, 'stroll', this.pick(this.doors(v), w, 'door'), 1.5 + luck * 4, true)) return
    w.busy = 2
  }
  /** Where stone is cut, and the ground on either side. */
  private face(): Cell[] { const [x, y] = this.plan.quarry[0]; return [x - 1, x, x + 1].filter((a) => a >= 0 && a < W && this.foot[at(a, y)]).map((a): Cell => [a, y]).concat([[x, y]]) }
  /** Stone is handed up to the masons from beside the furnace. */
  private stack(v: Valley, w: Digger) {
    const { x, y } = v.site
    const spots = ([[x + 1, y + 6], [x + 3, y + 6], [x + 5, y + 6], [x + 7, y + 6], [x - 1, y + 4], [x + 9, y + 4], [x - 1, y + 2], [x + 9, y + 2]] as Cell[]).filter(([a, b]) => a >= 0 && a < W && b < H && this.foot[at(a, b)])
    if (spots.length && this.task(w, 'stack', this.near(spots, w), 1.2, true)) return
    w.load = undefined
  }

  private finish(j: Task) {
    if (!j.key) return
    this.done.add(j.key)
    this.waiting.delete(j.key)
    this.taken.delete(j.key)
    this.begun.delete(j.key)
    this.rested.delete(j.key)
    this.changed = true
    if (['dig', 'strip', 'clear', 'fill', 'dike', 'grave', 'field'].includes(j.what)) this.onDig(j.x, j.y)
  }
  private changed = true

  update(v: Valley, dt: number, _golden: unknown = null) {
    if (!this.plan || v.hour - this.hour > 60 || v.hour < this.hour) this.catchUp(v)
    this.hour = v.hour
    dt *= this.haste
    this.clock += dt
    this.now = v
    this.time(v, dt / this.haste)
    this.roofs = this.built(v).length + this.plan.homes.filter((_, k) => this.done.has(raiseKey(k))).length
    this.alarm = !!v.blaze || this.workers.some((w) => this.hot[at(Math.max(0, Math.min(W - 1, Math.round(w.x))), Math.round(w.y))])
    this.brigade.slow = this.slow
    this.brigade.look(v, dt)
    const lively = v.empty === null && v.phase !== 'after'
    if (this.clock - this.looked > 0.3) {
      const passed = this.clock - Math.max(0, this.looked)
      this.looked = this.clock
      const flowing = v.magma!.flows.some((f) => this.soft > f.from - 3 && (f.stop === null ? this.soft < f.from + (f.cells.length + 2) * f.pace : true))
      if (this.changed || flowing || v.blaze || this.sank !== v.fell || this.sprung !== v.magma!.open.filter((o) => o !== null).length || this.poured !== this.full.filter(Boolean).length) { this.sprung = v.magma!.open.filter((o) => o !== null).length; this.poured = this.full.filter(Boolean).length; this.survey(v); this.changed = false }
      if (v.fell !== null && this.sank !== v.fell) { this.sank = v.fell; this.crush(v) }
      this.jobs = lively ? this.wanted(v) : []
      if (hunger(v) > 0.15) this.lean = v.hour
      else for (const k of this.picked) if (v.hour - this.lean > 20 + noise('regrow', k) * 4 * DAY) { this.picked.delete(k); this.regrown = true }
      if (harsh(v) < 0.5 && this.dark < 0.5) for (const j of this.jobs) {
        const w = (this.waiting.get(j.key) ?? 0) + passed
        this.waiting.set(j.key, w)
        if (w > PATIENCE * 7 * this.slow && !this.taken.has(j.key)) { this.finish(j); this.hurried++ }
      }
      this.match(v)
    }
    this.fill(v, dt)
    for (const w of this.workers) this.act(v, w, dt * (v.phase === 'gold' ? (this.slow > 1 ? 1.35 : 1.6) : 1))
    this.workers = this.workers.filter((w) => { if (!gone.has(w)) return true; this.drop(w); return false })
    gone.clear()
  }
  private sank: number | null = null
  private sprung = -1
  private poured = -1
  /** Lava runs into a canal only when all of it has been dug and bridged, and nobody is still down there. */
  private fill(v: Valley, dt: number) {
    if (v.phase !== 'gold') return
    this.plan.ducts.forEach((d, n) => {
      if (this.full[n] >= 1) return
      const [from, share] = FEEDS[n]
      if (!this.full[n]) {
        if (v.rings < LETS[n] || (from >= 0 && this.full[from] < share) || !this.dug(n) || this.plan.bridges.some((b, k) => b.canal === n && !b.cells.every((_, j) => this.done.has(bridgeKey(k, j))))) return
        const inside = new Set(d.cells.map((c) => at(...c)))
        for (const c of d.cells) if (!this.bridged.has(at(...c))) this.foot[at(...c)] = 0
        const slow = this.workers.filter((w) => !w.hidden && w.x >= 0 && w.x < W && inside.has(at(Math.round(w.x), Math.round(w.y))) && !this.bridged.has(at(Math.round(w.x), Math.round(w.y))))
        if (slow.length) { this.changed = false; for (const w of slow) if (!w.path.length || w.job) { this.drop(w); this.escape(w) } return }
      }
      this.full[n] = Math.min(1, this.full[n] + dt / (d.cells.length * 1.1 * Math.min(24, this.slow)))
    })
  }

  // ---- The clock, and what the mountain does ---------------------------------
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
  private escape(w: Digger): boolean {
    const start = at(Math.max(0, Math.min(W - 1, Math.round(w.x))), Math.max(TOP, Math.min(H - 1, Math.round(w.y))))
    BACK.fill(-2)
    BACK[start] = -1
    OPEN[0] = start
    for (let n = 0, end = 1; n < end; n++) {
      const i = OPEN[n]
      if (this.foot[i]) { w.path = []; for (let s = i; s !== start; s = BACK[s]) w.path.unshift([s % W, Math.floor(s / W)]); return true }
      for (const [dx, dy] of SIDES) { const [x, y] = [(i % W) + dx, Math.floor(i / W) + dy]; if (x >= 0 && x < W && y >= TOP && y < H && BACK[at(x, y)] === -2 && !this.hot[at(x, y)]) { BACK[at(x, y)] = i; OPEN[end++] = at(x, y) } }
    }
    return false
  }
  /** The ring comes down. Whoever died in it was under it, and everybody else close by gets clear. */
  private crush(v: Valley) {
    const under = new Set(v.rubble.map((c) => at(...c)))
    const below = (w: Digger) => !w.hidden && w.x >= 0 && w.x <= W - 1 && under.has(at(Math.round(w.x), Math.round(w.y)))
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
    for (const o of v.magma!.left) if (v.hour - o.hour < 20 && !this.off.has(o.id)) {
      this.off.add(o.id)
      const w = this.workers.find((q) => q.who === o.id) ?? (this.workers.length < 70 ? this.enter(v, o.id, false) : null)
      if (!w) continue
      this.drop(w)
      w.hidden = false
      w.leaving = false
      w.going = true
      w.load = undefined
      this.left = true
    }
    const grown = people.filter((p) => v.hour - p.born > 5 * LONG * DAY)
    const most = v.empty !== null ? 0 : v.phase === 'gold' ? 34 : v.phase === 'after' ? 24 : 22
    for (const w of this.workers) {
      if (w.going) continue
      const p = here.get(w.who)
      if (!p) { this.onLoss(w, 'dies'); gone.add(w); continue }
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
  private edges(): Cell[] {
    const near = this.reach()
    const out: Cell[] = []
    for (let i = (TOP + 1) * W; i < N; i++) { const [x, y] = [i % W, Math.floor(i / W)]; if (near[i] && (x === 0 || x === W - 1 || y === H - 1)) out.push([x, y]) }
    return out
  }
  private enter(v: Valley, id: number, afar: boolean): Digger {
    const p = living(v).find((o) => o.id === id)
    const w: Digger = { who: id, look: p && years(v, p) === 'old' && lookOf(id) !== 10 ? 7 : lookOf(id), x: 0, y: 0, path: [], job: null, busy: 0, working: false, hidden: false, ill: !!p && isSick(v, p), down: false }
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

  private act(v: Valley, w: Digger, dt: number) {
    const tile = at(Math.max(0, Math.min(W - 1, Math.round(w.x))), Math.max(TOP, Math.min(H - 1, Math.round(w.y))))
    if ((v.blaze || w.ablaze !== undefined || w.bucket) && !w.going && this.brigade.act(v, w, dt)) return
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
    const hard = harsh(v) > 0.72 && v.phase !== 'after'
    w.down = false
    if ((bed || hard) && this.roofs) {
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
      if (this.move(w, dt, pace * (w.ill || hunger(v) > 0.8 ? 0.55 : w.job?.what === 'dike' ? 1.4 : 1)) && w.job) this.start(w)
      return
    }
    if (w.job && !w.working) this.start(w)
    if (w.job?.slot && w.busy > 0) {
      const slot = w.job.slot - 1
      if (!this.workers.some((o) => o.job?.slot === slot)) { const cell = this.line()[slot]; if (cell && this.go(w, cell, true)) { w.job.slot = slot; w.job.x = cell[0]; w.job.y = cell[1]; return } }
      if (hunger(v) > 0.4) w.busy = Math.max(w.busy, 2)
    }
    w.busy -= dt
    w.down = w.busy > 0 && (w.job?.what === 'sit' || (w.ill && w.who % 2 === 0 && !w.job?.key))
    if (w.busy > 0) return
    const j = w.job
    if (j) {
      if (j.what === 'gather') { if (stores(v) - this.stock > 0.6) { w.load = 'in'; w.sacks = Math.max(1, Math.min(3, Math.round((stores(v) - this.stock) / 3))) } }
      else if (j.what === 'store') { this.stock = Math.min(STORE, this.stock + (w.sacks ?? 1)); w.load = undefined }
      else if (j.what === 'fetch') { const n = Math.min(this.stock, 3, Math.max(1, Math.round((this.stock - stores(v)) / 2))); if (n > 0) { this.stock -= n; w.sacks = n; w.load = 'home' } }
      else if (j.what === 'eat' || j.what === 'stack') w.load = undefined
      else if (j.what === 'cut') w.load = 'stone'
      else if (j.what === 'pick' && j.cap !== undefined) this.picked.add(j.cap)
      else if (j.what === 'lantern') { w.load = undefined; this.released++; this.onLantern(w.x, w.y, w.tint ?? 0) }
      if (j.key && !this.done.has(j.key)) this.byHand++
      this.finish(j)
      w.job = null
      w.working = false
    }
    if (v.phase === 'after') { w.busy = 3 + noise('wait', w.who, this.clock) * 5; return }
    if (w.leaving) return
    if (!this.larder(v, w)) this.choose(v, w, noise('stroll', this.clock, w.who, w.x, w.y))
  }
  private start(w: Digger) {
    const j = w.job!
    w.working = true
    // Nobody takes their time over stones to stop the lava.
    w.busy = j.takes * (j.what === 'dike' ? Math.min(20, this.slow) : j.key ? this.slow : j.what === 'cut' ? Math.min(6, this.slow) : 1)
    if (j.what === 'house' || j.what === 'raise') { const part = this.rested.get(j.key) ?? 0; this.rested.delete(j.key); this.begun.set(j.key, this.clock - part * 3 * this.slow); w.busy *= 1 - part }
  }
}
const BACK = new Int16Array(N)
const OPEN = new Int16Array(N)
const gone = new Set<Digger>()
