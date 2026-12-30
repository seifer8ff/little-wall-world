import { noise } from '../core/rng'
import { H, TOP, W, at, inLake, ring, type Cell } from '../wonders/land'
import { fireproof } from './blaze'
import { planOf as greenPlan } from './green'
import { houseKey } from './crew'
import { door, inside } from './layout'
import { planOf as magmaPlan } from './magma'
import { planOf as pollutedPlan } from './polluted'
import { DAY, type Valley } from './sim'
import { fell, treeAt } from './wood'

/**
 * Footpaths, the same in every age on land. Whatever people walk to all day,
 * a house, a field, the quarry, the store or the graves, gets a path to the
 * nearest one there is already, so that all of it is one network that grows
 * with the town. What's decided here is where they go. People lay them.
 */
export interface Trail {
  /** What it leads to: `h3` is the house on plot 3, and `f2` field 2. */
  to: string
  /** From there to the rest. Empty if they already touch, or if there's no way yet. */
  cells: Cell[]
  since: number
  /** Nothing could be found. They look again the next day. */
  shut?: boolean
}
const N = W * H
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const HOUSE = [[0, 0], [1, 0], [0, 1], [1, 1]]
export const trailKey = (to: string, k: number) => `t${to}:${k}`

const plan = (v: Valley) => (v.magma ? magmaPlan(v) : v.polluted ? pollutedPlan(v) : v.wild ? greenPlan(v) : null)
/** Every tile there's a path on, or a road. With `joined`, only the roads that have been led to the rest. */
export function network(v: Valley, joined?: Set<string>): Set<number> {
  const out = new Set((v.trails ?? []).flatMap((t) => t.cells.map((c) => at(...c))))
  if (v.phase !== 'grow') v.roads.forEach((r, n) => { if (!joined || joined.has(`r${n}`)) for (const c of r) out.add(at(...c)) })
  return out
}

/** How hard it would be to lead a path over each tile, or 0 where none can go. */
function going(v: Valley): Float64Array {
  const out = new Float64Array(N)
  const shut = fireproof(v)
  for (let i = TOP * W; i < N; i++) out[i] = shut[i] ? 0 : 1 + noise(v.seed, 'way', i)
  const set = (c: Cell, cost: number) => { if (inside(...c) && out[at(...c)]) out[at(...c)] += cost }
  // Where the town was planned to have one is best.
  for (const p of v.paths) for (const c of p) if (inside(...c) && out[at(...c)]) out[at(...c)] = 0.55
  // Over a canal there has to be a bridge, so they cross it once and don't walk along it.
  for (const c of v.canals) for (const [x, y] of c) if (!inLake(x, y)) out[at(x, y)] = 16
  for (const f of v.farms) for (const c of f.cells) set(c, 12)
  for (const c of v.graves) set(c, 9)
  for (const p of v.plots) for (const o of p.yard) set([o.x, o.y], 3)
  for (const t of v.wood?.trees ?? []) if (treeAt(v, t) === 1) set([t.i % W, Math.floor(t.i / W)], 4)
  const o = plan(v)
  if (o) { set(o.pot, 14); for (const [a, b] of HOUSE) set([o.store.x + a, o.store.y + b], 14) }
  if (v.magma) for (const d of magmaPlan(v).ducts) for (const c of d.cells) set(c, 6)
  if (v.polluted) { for (const c of pollutedPlan(v).river) set(c, 5); for (const r of pollutedPlan(v).rooms) { out[at(...r.spring)] = 0; for (const c of r.run) set(c, 8) } }
  // Through where a house may stand one day only if there's no other way, and never through one that does.
  for (const p of v.plots) for (const [a, b] of HOUSE) set([p.x + a, p.y + b], 20)
  for (const h of v.houses) for (const [a, b] of HOUSE) if (inside(v.plots[h.plot].x + a, v.plots[h.plot].y + b)) out[at(v.plots[h.plot].x + a, v.plots[h.plot].y + b)] = 0
  // The bubble is built over the town, and everything else beside it.
  if (!v.polluted) for (let i = TOP * W; i < N; i++) if (ring(v.site, i % W, Math.floor(i / W)) === 0) out[i] = 0
  return out
}

/** The easiest way from any of these tiles to one that's in `goal`, both ends included. */
function lead(cost: Float64Array, from: Cell[], goal: Set<number>): Cell[] | null {
  const far = new Float64Array(N).fill(Infinity)
  const back = new Int16Array(N).fill(-1)
  const open = new Set<number>()
  for (const c of from) { far[at(...c)] = 0; open.add(at(...c)) }
  while (open.size) {
    let i = -1
    for (const j of open) if (i < 0 || far[j] < far[i]) i = j
    open.delete(i)
    if (goal.has(i)) { const out: Cell[] = []; for (let j = i; j >= 0; j = back[j]) out.push([j % W, Math.floor(j / W)]); return out.reverse() }
    for (const [a, b] of SIDES) {
      const [x, y] = [(i % W) + a, Math.floor(i / W) + b]
      if (!inside(x, y)) continue
      const j = at(x, y)
      const step = cost[j] || (goal.has(j) ? 1 : 0)
      if (step && far[i] + step < far[j]) { far[j] = far[i] + step; back[j] = i; open.add(j) }
    }
  }
  return null
}

/** Everything that ought to have a path to it by now, and the tiles it can start from. */
function* wanted(v: Valley, cost: () => Float64Array): Generator<[string, () => Cell[]]> {
  const beside = (cells: Cell[]) => {
    const own = new Set(cells.map((c) => at(...c)))
    return cells.flatMap(([x, y]) => SIDES.map(([a, b]): Cell => [x + a, y + b])).filter((c) => inside(...c) && !own.has(at(...c)) && cost()[at(...c)] > 0)
  }
  for (const h of v.houses) yield [`h${h.plot}`, () => [door(v.plots[h.plot])]]
  for (const [n, f] of v.farms.entries()) if (f.opened !== null && !f.weeds) yield [`f${n}`, () => beside(f.cells)]
  const [o, green, pile] = [plan(v), v.green, v.wood?.pile]
  if (o) yield ['store', () => beside([o.pot, ...HOUSE.map(([a, b]): Cell => [o.store.x + a, o.store.y + b])])]
  else if (green !== undefined) yield ['store', () => [door(v.plots[green])]]
  if (pile) yield ['wood', () => beside([pile, [pile[0] + 1, pile[1]]])]
  if (v.yard.length) yield ['graves', () => beside(v.graves.slice(0, v.yard.length))]
  if (v.phase === 'build') {
    if (v.polluted) yield ['pit', () => beside([pollutedPlan(v).pit])]
    for (const [n, r] of v.roads.entries()) yield [`r${n}`, () => r]
  }
  if (v.magma) for (const [n, [x, y]] of magmaPlan(v).springs.entries()) if (v.magma.open[n] !== null && n < 2) yield [`s${n}`, () => beside([[x, y + 1], [x + 1, y + 1], [x + 2, y + 1]])]
}

/** One hour of it: at most one new path. */
export function tread(v: Valley) {
  if (v.sea || !v.houses.length) return
  v.trails ??= []
  if (v.hour % DAY === 9) v.trails = v.trails.filter((t) => !t.shut)
  const has = new Set(v.trails.map((t) => t.to))
  let cost: Float64Array | null = null
  for (const [to, start] of wanted(v, () => (cost ??= going(v)))) {
    if (has.has(to)) continue
    const from = start()
    // A road that leads nowhere yet is no use to anyone, not even to another road.
    const goal = network(v, has)
    // The first one goes wherever it was planned to: down to the water, more often than not.
    const cells = goal.size ? (from.some((c) => goal.has(at(...c))) ? [] : lead(cost ??= going(v), from, goal)) : v.paths[Number(to.slice(1))] ?? from
    v.trails.push({ to, cells: cells ?? [], since: v.hour, ...(cells ? {} : { shut: true }) })
    // Any tree in the way comes down for it.
    for (const c of cells ?? []) fell(v, at(...c))
    return
  }
}
/** Is there a path to this house, as far as `has` knows? */
export const joined = (v: Valley, plot: number, has: (key: string) => boolean) => !!v.trails?.some((t) => t.to === `h${plot}` && t.cells.every((_, k) => has(trailKey(t.to, k))))
/** Every bit of path that ought to be there by now, as `[key, tile]`. The one to a house waits until there's a house. */
export function laying(v: Valley, has: (key: string) => boolean): [string, Cell][] {
  const built = (to: string) => { const h = to[0] === 'h' ? v.houses.find((o) => `h${o.plot}` === to) : undefined; return !h || has(houseKey(h.plot, h.since)) }
  // From door to door first, and then to everything else.
  const doors = (t: Trail, k: number) => (t.to[0] === 'h' && k ? 0 : 1)
  const all = v.trails ?? []
  return [...all.filter((t, k) => !doors(t, k)), ...all.filter(doors)].flatMap((t) => (built(t.to) ? t.cells.map((c, k): [string, Cell] => [trailKey(t.to, k), c]) : []))
}

/**
 * Where there's a path underfoot, or is going to be, for whoever is choosing a
 * way. Feet make a path as well as hands do: a bit that's still to be made is
 * in `due`, and it's there as soon as somebody has walked over it.
 */
export class Footing {
  readonly trod = new Uint8Array(N)
  private due = new Map<number, string[]>()
  look(v: Valley, has: (key: string) => boolean) {
    this.trod.fill(0)
    this.due.clear()
    for (const [key, c] of laying(v, has)) {
      const i = at(...c)
      this.trod[i] = 1
      if (!has(key)) this.due.set(i, [...(this.due.get(i) ?? []), key])
    }
  }
  /** What somebody has just made by standing here. */
  under(w: { x: number; y: number; hidden: boolean }): string[] {
    if (!this.due.size || w.hidden) return []
    const i = at(Math.round(w.x), Math.round(w.y))
    const keys = this.due.get(i) ?? []
    this.due.delete(i)
    return keys
  }
}
