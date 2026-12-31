import { H, HOUSE, TOP, W, at, inLake, inside, ring, type Cell } from './land'
import { door, rubbleOf } from './layout'
import { span } from './rng'
import type { Valley } from './sim'
import { block } from './town'

/** Where food is kept. */
export interface Store { x: number; y: number; w: number; h: number }

/** Ground nobody has plans for. */
export function spare(v: Valley, yards = true): Uint8Array {
  const used = new Uint8Array(W * H)
  const take = (x: number, y: number) => { if (inside(x, y)) used[at(x, y)] = 1 }
  for (const p of v.plots) { if (p === v.plots[v.green ?? -1]) continue; for (const [a, b] of HOUSE) take(p.x + a, p.y + b); if (yards) for (const o of p.yard) take(o.x, o.y) }
  for (const c of [...v.farms.flatMap((f) => f.cells), ...v.canals.flat(), ...v.roads.flat(), ...v.lanes, ...v.graves]) take(...c)
  for (let i = 0; i < W * H; i++) { const [x, y] = [i % W, Math.floor(i / W)]; if (!inside(x, y) || inLake(x, y) || ring(v.site, x, y) === 0 || v.standing.some((o) => ring(o, x, y) === 0)) used[i] = 1 }
  return used
}
/**
 * On the first map, the pot and the store are fitted in around the houses that
 * will come. It's decided once, when the valley begins. Every other age has
 * them in its plan.
 */
export function layHearth(v: Valley): { pot: Cell; store: Store } {
  const [x0, y0] = door(v.plots[0])
  const want: Cell = [Math.min(W - 3, x0 + 1), Math.min(H - 3, y0 + 1)]
  const used = spare(v, false)
  // The pot stands in front of the first cabin, on dry land, with room for a big one, and not on anybody's doorstep.
  let pot = want
  let top = Infinity
  for (let y = TOP + 1; y < H - 2; y++) for (let x = 0; x < W - 2; x++) {
    if (block(x, y - 1, 2, 2).some((c) => used[at(...c)])) continue
    const far = span(x - want[0], y - want[1])
    if (far < top) { top = far; pot = [x, y] }
  }
  // The store is close by. Big if there's room, or small and piled high. Somebody's garden can make way for it.
  const [px, py] = pot
  for (const c of [...block(px, py - 1, 2, 2), ...v.paths[0], ...(v.paths[1] ?? []), [x0, y0] as Cell]) used[at(...c)] = 1
  if (v.wood?.pile) for (const a of [0, 1]) used[at(...v.wood.pile) + a] = 1
  // Not where the old wonder will come down.
  const danger = new Set((v.standing[0] ? rubbleOf(v.standing[0], v.way, v.site) : v.rubble).map((c) => at(...c)))
  let store: Store = { x: Math.min(W - 2, px + 2), y: py, w: 2, h: 1 }
  top = Infinity
  for (const [w, h, cost] of [[3, 2, 0], [2, 2, 1.2], [3, 1, 1.8], [2, 1, 3]]) for (let y = TOP; y < H - h; y++) for (let x = 0; x <= W - w; x++) {
    const cells = block(x, y, w, h).map((c) => at(...c))
    if (cells.some((i) => used[i])) continue
    const far = cost + span(x + w / 2 - 0.5 - px, y + h / 2 - 0.5 - py) + (cells.some((i) => danger.has(i)) ? 40 : 0) + (ring(v.site, x + 1, y) < 3 ? 2 : 0)
    if (far < top) { top = far; store = { x, y, w, h } }
  }
  return { pot, store }
}
