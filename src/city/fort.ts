import { span } from '../core/rng'
import { H, SIZE, TOP, W, at, type Cell } from '../wonders/land'
import type { GreenPlan } from './green-plan'

/** A wall of logs around part of the town, with one gate. It can run off the map, or up against the mountains. */
export interface Fort {
  x0: number
  y0: number
  x1: number
  y1: number
  /** Where logs go up, from the gate around both ways. The lake needs none. */
  wall: Cell[]
  gate: Cell
  /** Which stretches have a tower: beside the gate, at the corners, and here and there between. */
  towers: number[]
}
export const within = (f: Fort, i: number) => { const [x, y] = [i % W, Math.floor(i / W)]; return x >= f.x0 && x <= f.x1 && y >= f.y0 && y <= f.y1 }

const HOUSE: Cell[] = [[0, 0], [1, 0], [0, 1], [1, 1]]
type Box = [number, number, number, number]
const forts = new WeakMap<GreenPlan, Fort[]>()
/** The big fort, and the small one inside it to fall back to, if there's room for one. */
export function fortsOf(plan: GreenPlan): Fort[] {
  let out = forts.get(plan)
  if (!out) {
    const big = lay(plan, [8, 19], [8, 20], null)
    const small = big && lay(plan, [7, 12], [6, 11], big)
    out = [big, small].filter((f): f is Fort => !!f)
    connect(plan, out)
    out.forEach((f, k) => watchtowers(f, k ? 6.5 : 5.5))
    forts.set(plan, out)
  }
  return out
}
function lay(plan: GreenPlan, [w0, w1]: [number, number], [h0, h1]: [number, number], around: Fort | null): Fort | null {
  const { site, heart, plots, store, pot, garden } = plan
  const [sw, sh] = SIZE[site.kind]
  const solid = new Uint8Array(W * H)
  const wet = new Uint8Array(W * H)
  const inner = new Uint8Array(W * H)
  const block = (x: number, y: number) => { for (const [a, b] of HOUSE) if (y + b < H) solid[at(x + a, y + b)] = 1 }
  for (const p of plots) { block(p.x, p.y); if (p.y + 2 < H) inner[at(p.x, p.y + 2)] = 1 }
  block(store.x, store.y)
  solid[at(...pot)] = 1
  for (let y = TOP; y < H; y++) for (let x = 0; x < W; x++) if (plan.lake(x + 0.5, y + 0.5) < 0) wet[at(x, y)] = 1
  // The big gate has to stay clear.
  if (around) for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const [x, y] = [around.gate[0] + a, around.gate[1] + b]; if (x >= 0 && x < W && y >= TOP && y < H) solid[at(x, y)] = 1 }
  const near = Float64Array.from({ length: W * H }, (_, i) => (i < TOP * W ? 0 : plan.reach((i % W) + 0.5, Math.floor(i / W) + 0.5)))
  const could: { score: number; box: Box }[] = []
  /** How much of what's inside hangs together. The lake can cut a town in two. */
  const whole = ([x0, y0, x1, y1]: Box) => {
    const left = new Set<number>()
    for (let y = Math.max(TOP, y0 + 1); y < Math.min(H, y1); y++) for (let x = Math.max(0, x0 + 1); x < Math.min(W, x1); x++) if (!wet[at(x, y)] && !solid[at(x, y)]) left.add(at(x, y))
    const all = left.size
    let most = 0
    for (const i of left) { const open = [i]; left.delete(i); for (const k of open) for (const n of [k % W ? k - 1 : -1, k % W < W - 1 ? k + 1 : -1, k - W, k + W]) if (left.delete(n)) open.push(n); most = Math.max(most, open.length) }
    return all ? most / all : 0
  }
  const inside = (x: number, y: number) => x >= 0 && x < W && y >= TOP && y < H
  const lap = (x0: number, y0: number, x1: number, y1: number, visit: (x: number, y: number) => boolean) => {
    for (let x = x0; x <= x1; x++) if (!visit(x, y0) || !visit(x, y1)) return false
    for (let y = y0 + 1; y < y1; y++) if (!visit(x0, y) || !visit(x1, y)) return false
    return true
  }
  const [ax, ay, bx, by] = around ? [around.x0, around.y0, around.x1, around.y1] : [-1, TOP - 1, W, H]
  for (let h = h0; h <= h1; h++) for (let w = w0; w <= w1; w++) for (let y0 = ay; y0 + h - 1 <= by; y0++) for (let x0 = ax; x0 + w - 1 <= bx; x0++) {
    const [x1, y1] = [x0 + w - 1, y0 + h - 1]
    if (around && w >= around.x1 - around.x0 && h >= around.y1 - around.y0) continue
    // Well clear of the tree.
    if (x0 <= site.x + sw && x1 >= site.x - 1 && y0 <= site.y + sh && y1 >= site.y - 1) continue
    let water = 0
    let edge = 0
    let logs = 0
    let close = 99
    if (!lap(x0, y0, x1, y1, (x, y) => { if (!inside(x, y)) return true; const i = at(x, y); if (solid[i]) return false; logs++; water += wet[i]; edge += inner[i]; close = Math.min(close, near[i]); return true })) continue
    const holds = (x: number, y: number) => x > x0 && x + 1 < x1 && y > y0 && y + 2 < y1
    const homes = plots.filter((p) => holds(p.x, p.y)).length
    if (homes < 2) continue
    let lake = 0
    for (let y = Math.max(TOP, y0); y <= Math.min(H - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) lake += wet[at(x, y)]
    const score = homes * 3.4 + (holds(store.x, store.y) ? 8 : 0) + (pot[0] > x0 && pot[0] < x1 && pot[1] > y0 && pot[1] < y1 ? 8 : 0) - water * 0.35 - edge * 1.5 - lake * 0.12 - logs * (around ? 0.3 : 0.12) + Math.min(9, close) * 0.8
    could.push({ score, box: [x0, y0, x1, y1] })
  }
  if (!could.length) return null
  const best = could.sort((a, b) => b.score - a.score).slice(0, 60).map((o) => ({ ...o, score: o.score + whole(o.box) * 26 })).reduce((a, b) => (b.score > a.score ? b : a))
  const [x0, y0, x1, y1] = best.box
  const ringed: Cell[] = []
  for (let x = x0; x <= x1; x++) ringed.push([x, y0])
  for (let y = y0 + 1; y <= y1; y++) ringed.push([x1, y])
  for (let x = x1 - 1; x >= x0; x--) ringed.push([x, y1])
  for (let y = y1 - 1; y > y0; y--) ringed.push([x0, y])
  const dry = (x: number, y: number) => x >= 0 && x < W && y >= TOP && y < H && !wet[at(x, y)] && !solid[at(x, y)] && garden[at(x, y)] !== 'O'
  const roads = new Set([...plan.paths.flat(), ...plan.roads.flat()].map((c) => at(...c)))
  // The gate looks toward the tree, on a path if there is one.
  const gates = ringed.filter(([x, y]) => { const side = x === x0 || x === x1; const cap = y === y0 || y === y1; return side !== cap && inside(x, y) && dry(x, y) && (side ? dry(x - 1, y) && dry(x + 1, y) : dry(x, y - 1) && dry(x, y + 1)) })
  if (!gates.length) return null
  /** How many tiles can be walked to from here without crossing the wall. */
  const walk = (start: Cell | undefined) => {
    const seen = new Set<number>()
    if (!start) return seen
    const open = [start]
    seen.add(at(...start))
    for (const [x, y] of open) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [p, q] = [x + a, y + b]
      if (!dry(p, q) || seen.has(at(p, q)) || p === x0 || p === x1 || q === y0 || q === y1) continue
      if ((p > x0 && p < x1 && q > y0 && q < y1) !== (x > x0 && x < x1 && y > y0 && y < y1)) continue
      seen.add(at(p, q))
      open.push([p, q])
    }
    return seen
  }
  const sides = ([x, y]: Cell): [Cell, Cell] => { const n: Cell = x === x0 ? [1, 0] : x === x1 ? [-1, 0] : y === y0 ? [0, 1] : [0, -1]; return [[x + n[0], y + n[1]], [x - n[0], y - n[1]]] }
  const from1 = around && walk([[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]): Cell => [around.gate[0] + a, around.gate[1] + b]).find(([x, y]) => x > around.x0 && x < around.x1 && y > around.y0 && y < around.y1))
  const cost = (c: Cell) => { const [i, o] = sides(c); return span(c[0] - heart[0], c[1] - heart[1]) - (roads.has(at(...c)) ? 3 : 0) - walk(i).size * 0.6 + (from1 && !from1.has(at(...o)) ? 60 : 0) }
  const [gate] = gates.map((c): [Cell, number] => [c, cost(c)]).reduce((a, b) => (b[1] < a[1] ? b : a))
  const from = ringed.indexOf(gate)
  const n = ringed.length
  const wall: Cell[] = []
  for (let k = 1; k <= n >> 1; k++) for (const s of k * 2 === n ? [1] : [1, -1]) { const c = ringed[(from + s * k + n) % n]; if (inside(...c) && !wet[at(...c)]) wall.push(c) }
  return { x0, y0, x1, y1, wall, gate, towers: [] }
}

/** Ground that the walls would cut off, across a corner of the lake or between the two, gets a gap of its own. */
function connect(plan: GreenPlan, all: Fort[]) {
  if (!all.length) return
  const shut = new Uint8Array(W * H).fill(1)
  for (let y = TOP; y < H; y++) for (let x = 0; x < W; x++) if (plan.lake(x + 0.5, y + 0.5) >= 0) shut[at(x, y)] = 0
  for (const [x, y] of [...plan.plots.map((p): Cell => [p.x, p.y]), [plan.store.x, plan.store.y] as Cell]) for (const [a, b] of HOUSE) shut[at(x + a, y + b)] = 1
  for (const f of all) for (const c of f.wall) shut[at(...c)] = 1
  const next = (i: number) => [i % W ? i - 1 : -1, i % W < W - 1 ? i + 1 : -1, i - W, i + W].filter((n) => n >= TOP * W && n < W * H)
  const seen = new Set<number>()
  const flood = (from: number) => { const open = [from]; seen.add(from); for (const i of open) for (const n of next(i)) if (!shut[n] && !seen.has(n)) { seen.add(n); open.push(n) } return open }
  flood(at(...all[0].gate))
  for (let again = true; again; ) {
    again = false
    for (const f of all) for (const c of f.wall) {
      const i = at(...c)
      if (again || !next(i).some((n) => seen.has(n))) continue
      const other = next(i).find((n) => !shut[n] && !seen.has(n))
      if (other === undefined) continue
      const was = new Set(seen)
      const part = flood(other)
      if (part.length < 6) { seen.clear(); for (const n of was) seen.add(n); for (const n of part) shut[n] = 1; continue }
      f.wall = f.wall.filter((o) => o !== c)
      shut[i] = 0
      flood(i)
      again = true
    }
  }
}
function watchtowers(f: Fort, gap: number) {
  const corner = ([x, y]: Cell) => (x === f.x0 || x === f.x1) && (y === f.y0 || y === f.y1)
  f.wall.forEach((c, k) => { if (k < 2 || corner(c) || f.towers.every((t) => span(f.wall[t][0] - c[0], f.wall[t][1] - c[1]) > gap)) f.towers.push(k) })
}
