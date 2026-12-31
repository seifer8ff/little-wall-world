import { noise, span } from './rng'
import { H, TOP, W, at, inLake, ring, type Cell, N, inside } from './land'
import { flames, raging } from './blaze'
import { atWar, planOf as greenPlan } from './green'
import { door, shore } from './layout'
import { lava, planOf as magmaPlan } from './magma'
import { layHearth } from './hearth'
import { planFor } from './plans'
import { planOf as pollutedPlan, poison } from './polluted'
import { planOf as seaPlan } from './sea'
import { struck } from './sea-plan'
import { DAY, SAND, famished, harsh, living, type Valley } from './sim'
import { snow } from './sim'

/**
 * Wood, in every age that has something to cut down. The trees nearest the
 * houses go first, so the woods thin out around a growing town, and come back
 * where they've been left alone. What's decided here is which tree is next.
 * Building never waits for it: when there's little left they only walk farther.
 */
export interface Tree { i: number; /** When it was cut down, last time. */ cut: number | null; /** Burnt, so there was nothing to carry home. */ lost?: boolean }
export interface Wood { trees: Tree[]; /** Where logs are stacked: this tile, and the one to its right. */ pile: Cell | null; /** How many have been cut so far. */ felled: number }

/** Days until a stump sends up a new shoot, and until that's a tree that can be cut again. */
export const STUMP = 4
export const GROWN = 11
const HOUSE = [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 2]]

/** Woods in the first age: in clumps, and on nobody's plans. Only some of them outlast the sand. */
const clump = (v: Valley, i: number) => noise(v.seed, 'wood', (i % W) >> 2, Math.floor(i / W) >> 1) < 0.6 && noise('tree', i) < 0.5
export const hardy = (i: number) => noise('tree', i) < 0.4

function plant(v: Valley): Wood {
  const shut = new Uint8Array(N)
  const take = (x: number, y: number) => { if (inside(x, y)) shut[at(x, y)] = 1 }
  for (const p of v.plots) { for (const [a, b] of HOUSE) take(p.x + a, p.y + b); for (const o of p.yard) take(o.x, o.y) }
  for (const c of [...v.farms.flatMap((f) => f.cells), ...v.canals.flat(), ...v.roads.flat(), ...v.lanes, ...v.graves, ...v.paths.flat()]) take(...c)
  const plan = v.sea ? null : planFor(v)
  if (plan) { take(...plan.pot); for (const [a, b] of HOUSE) take(plan.store.x + a, plan.store.y + b) }
  if (v.sphinx) take(...v.sphinx)
  if (v.magma) for (const [x, y] of magmaPlan(v).springs) for (let b = -1; b < 3; b++) for (let a = -1; a < 4; a++) take(x + a, y + b)
  if (v.polluted) { const o = pollutedPlan(v); for (const c of [...o.pond, o.pit, o.kiln, ...o.gate, ...o.river]) take(...c) }
  const free = (i: number) => { const [x, y] = [i % W, Math.floor(i / W)]; return i >= TOP * W && !shut[i] && !inLake(x, y) && (v.polluted || ring(v.site, x, y) > 0) && !v.standing.some((o) => ring(o, x, y) === 0) }
  const trees: number[] = []
  if (v.polluted || v.wild) { for (const g of (v.polluted ? pollutedPlan(v) : greenPlan(v)).growth) { const i = at(Math.floor(g.x), Math.min(H - 1, Math.floor(g.y))); if (!g.bush && free(i)) trees.push(i) } }
  else if (v.magma) { for (let i = TOP * W; i < N; i++) if (free(i) && noise(v.seed, 'grove', (i % W) >> 2, Math.floor(i / W) >> 1) < 0.62 && noise(v.seed, 'stalk', i) < 0.62 && !trees.some((j) => j === i - 1 || j === i - W)) trees.push(i) }
  else if (!v.sea) for (let i = TOP * W; i < N; i++) if (free(i) && clump(v, i) && shore(i % W, Math.floor(i / W)) > 1.25) trees.push(i)
  // The logs go near the fire and the store, where nobody means to build.
  const near: Cell = plan ? plan.pot : door(v.plots[v.green ?? 0])
  let pile: Cell | null = null
  let top = Infinity
  for (let i = TOP * W; i < N - W; i++) {
    const [x, y] = [i % W, Math.floor(i / W)]
    if (v.sea || x > W - 2 || !free(i) || !free(i + 1) || Math.abs(x - near[0]) < 2 && Math.abs(y - near[1]) < 2) continue
    const far = span(x + 0.5 - near[0], (y - near[1]) * 1.2) + (v.polluted && poison(v, x, y) > -1.5 ? 9 : 0) + (v.standing.some((o) => ring(o, x, y) < 5) ? 6 : 0)
    if (far < top) { top = far; pile = [x, y] }
  }
  if (v.sea) {
    // On the decks, out of the way of the doors.
    const { start, decks, pot, store } = seaPlan(v)
    const own = new Set(v.plots.flatMap((p) => HOUSE.map(([a, b]) => at(p.x + a, p.y + b))).concat(HOUSE.map(([a, b]) => at(store.x + a, store.y + b)), at(...pot)))
    const deck = new Set([...start, ...decks.flat(), ...v.paths.flat()].map((c) => at(...c)).filter((i) => !own.has(i) && !(v.old && struck(v.old, i % W, Math.floor(i / W)))))
    for (const i of deck) { const far = span((i % W) + 0.5 - pot[0], Math.floor(i / W) - pot[1]); if (deck.has(i + 1) && i % W < W - 1 && far < top) { top = far; pile = [i % W, Math.floor(i / W)] } }
  }
  return { trees: trees.filter((i) => !pile || (i !== at(...pile) && i !== at(...pile) + 1)).map((i) => ({ i, cut: null })), pile, felled: 0 }
}

/** How much of this tree there is, from 0 for a stump to 1 for one that's worth cutting. */
export function treeAt(v: Valley, t: Tree, hour = v.hour): number {
  if (t.cut === null) return 1
  const days = (hour - t.cut) / DAY
  return days >= GROWN ? 1 : days < STUMP ? 0 : 0.1 + ((days - STUMP) / (GROWN - STUMP)) * 0.89
}
/** In the first age the sand is on its way from the start, and buries most of what isn't cut. */
const sandy = (v: Valley) => !v.magma && !v.polluted && !v.wild && !v.sea
/** This one comes down now, if it's still standing. */
export function fell(v: Valley, i: number, lost = false) {
  const t = v.wood?.trees.find((o) => o.i === i)
  if (!t || treeAt(v, t) < 0.5) return
  if (sandy(v) && !hardy(i)) lost = true
  t.cut = v.hour
  if (lost) t.lost = true
  else { delete t.lost; v.wood!.felled++ }
}

/** One hour of it. */
export function timber(v: Valley) {
  const w = (v.wood ??= plant(v))
  if (!planFor(v)) v.hearth = layHearth(v)
  if (!w.trees.length) return
  if (sandy(v) && (v.arid || v.hour > SAND + 4 * DAY) && w.trees.some((t) => !hardy(t.i))) w.trees = w.trees.filter((t) => hardy(t.i))
  // Fire and lava take whatever they reach.
  if (v.blaze) for (const i of flames(v)) fell(v, i, true)
  if (v.magma && v.hour % 3 === 0) {
    const { hot } = lava(v)
    for (const t of w.trees) if ([0, 1, -1, W, -W].some((d) => hot[t.i + d] >= 0)) { t.cut = v.hour; t.lost = true }
  }
  const hour = v.hour % DAY
  const n = living(v).length
  if (hour < 7 || hour > 17 || v.hour % 2 || !n || raging(v) || famished(v) || harsh(v) > 0.4 || snow(v) > 0.8 || atWar(v)) return
  // Enough for the houses there are and the next one, and for the fire every day.
  // In the sand, where there's so little of it, they burn as much dung as wood.
  const sand = sandy(v)
  const need = 2 + Math.floor(v.houses.length * 1.3) + Math.floor(((v.hour - (v.founded ?? v.hour)) / DAY) * Math.min(1.2, 0.35 + n / 80) * (sand ? 0.4 : 1))
  if (w.felled >= need) return
  let best = -1
  let top = Infinity
  for (const t of w.trees) {
    if (treeAt(v, t) < 1 || (sand && !hardy(t.i))) continue
    const [x, y] = [t.i % W, Math.floor(t.i / W)]
    const homes = v.houses.length ? v.houses.map((h) => v.plots[h.plot]) : [v.plots[0]]
    const far = Math.min(...homes.map((p) => span(p.x + 0.5 - x, p.y + 1 - y))) + noise(v.hour, 'next', t.i) * 2.5 + (v.polluted && poison(v, x + 0.5, y + 0.5) > 0 ? 6 : 0)
    if (far < top) { top = far; best = t.i }
  }
  if (best >= 0) fell(v, best)
}
