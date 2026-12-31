import { H, TOP, W, at, inLake, ring, type Cell, SIDES, inside } from './land'
import { noise } from './rng'
import { layHearth, spare, type Store } from './hearth'
import { planFor } from './plans'
import { living, type Valley } from './sim'
import { block } from './town'

/**
 * What everybody shares: the pot, the store, the line in front of it, and
 * whatever grows wild around the town. On land it's all fitted in around the
 * houses. Every other age has it in its plan.
 */
/** Where the shared pot stands, and where food is kept. */
export const potAt = (v: Valley): Cell => (planFor(v) ?? layHearth(v)).pot
export const storeAt = (v: Valley): Store => (planFor(v) ?? layHearth(v)).store

/** How many sacks the store should hold: as full as the valley is fed, and bigger for a bigger village. */
export function stores(v: Valley): number {
  if ((v.phase !== 'grow' && v.phase !== 'build') || !v.houses.length) return 0
  return Math.min(STORE, 4 + living(v).length / 7) * Math.min(1, v.food / 6)
}
export const STORE = 15

/** The tiles the store stands on. */
export const storeTiles = (v: Valley) => { const { x, y, w, h } = storeAt(v); return block(x, y, w, h).map((c) => at(...c)) }
const lines = new Map<string, Cell[]>()
/** The line at the pot: straight out from it, whichever way there's most room. */
export function lineAt(v: Valley): Cell[] {
  const key = `${v.seed}:${v.houses.length}:${v.standing.length}:${v.fell}`
  const known = lines.get(key)
  if (known) return known
  const [px, py] = potAt(v)
  const shut = new Set([...v.houses.map((h) => v.plots[h.plot]).flatMap((p) => [at(p.x, p.y), at(p.x + 1, p.y), at(p.x, p.y + 1), at(p.x + 1, p.y + 1)]), ...v.rubble.map((c) => at(...c))])
  for (const i of storeTiles(v)) shut.add(i)
  const free = (x: number, y: number) => inside(x, y) && !inLake(x, y) && !shut.has(at(x, y)) && !v.standing.some((o) => ring(o, x, y) === 0) && ring(v.site, x, y) > 0
  let best: Cell[] = []
  for (const [x, y, dx, dy] of [[px + 2, py, 1, 0], [px - 1, py, -1, 0], [px, py + 1, 0, 1], [px + 2, py + 1, 1, 0], [px - 1, py + 1, -1, 0]]) {
    const out: Cell[] = []
    for (let k = 0; k < 9 && free(x + dx * k, y + dy * k); k++) out.push([x + dx * k, y + dy * k])
    if (out.length > best.length) best = out
  }
  if (best.length < 5) {
    // No room for a straight one, so it winds between the houses.
    const from = new Map<number, number>()
    const open: Cell[] = []
    const reach = (x: number, y: number, back: number) => { if (free(x, y) && !from.has(at(x, y))) { from.set(at(x, y), back); open.push([x, y]) } }
    for (let r = 1; r < 4 && !open.length; r++) for (let y = py - 1 - r; y <= py + r; y++) for (let x = px - r; x <= px + 1 + r; x++) reach(x, y, -1)
    open.splice(1)
    for (const k of [...from.keys()]) if (!open.length || k !== at(...open[0])) from.delete(k)
    for (let n = 0; n < open.length; n++) { const [x, y] = open[n]; for (const [dx, dy] of SIDES) reach(x + dx, y + dy, at(x, y)) }
    const way = (c: Cell) => { const out: Cell[] = []; for (let i = at(...c); i >= 0; i = from.get(i)!) out.push([i % W, Math.floor(i / W)]); return out.reverse() }
    const longest = open.map(way).reduce<Cell[]>((p, q) => (q.length <= 9 && q.length > p.length ? q : p), [])
    if (longest.length > best.length) best = longest
  }
  lines.clear()
  lines.set(key, best)
  return best
}
interface Growth { cell: Cell; plot?: number; canal?: [number, number]; berries: boolean }
const grown = new Map<string, Growth[]>()
/** Garden plants, by the names of their pictures. */
export const GREENS = /^(A0,1|A0,2|=seedling|T4,2[01]|T1,18|T0,18)/
/** Is this tile green because the lake is near? */
export const lakeside = (i: number) => Math.sqrt(((i % W) - 3) ** 2 / 9 + (Math.floor(i / W) - 12) ** 2 / 3) - noise('edge', i) * 0.35 < 1.65
/** A cactus or a bush out on the sand. */
export const shrub = (v: Valley, i: number) => noise(v.seed, 'plant', i) < 0.06
/** Everything that grows wild, and might be eaten: the green beside the lake and canals, and bushes on the sand. */
export function growth(v: Valley): Growth[] {
  const key = `${v.seed}:${v.plots.length}`
  let out = grown.get(key)
  if (out) return out
  out = []
  const used = spare(v)
  for (const i of storeTiles(v)) used[i] = 1
  v.plots.forEach((p, plot) => { for (const o of p.yard) if (GREENS.test(o.what)) out!.push({ cell: [o.x, o.y], plot, berries: false }) })
  const bank = new Map<number, [number, number]>()
  v.canals.forEach((c, n) => c.forEach(([x, y], k) => { for (const [a, b] of SIDES) if (inside(x + a, y + b) && !bank.has(at(x + a, y + b))) bank.set(at(x + a, y + b), [n, k]) }))
  for (let i = TOP * W; i < W * H; i++) {
    if (used[i]) continue
    const cell: Cell = [i % W, Math.floor(i / W)]
    if (lakeside(i) || shrub(v, i)) out.push({ cell, berries: lakeside(i) })
    else if (bank.has(i)) out.push({ cell, canal: bank.get(i), berries: false })
  }
  if (grown.size > 4) grown.clear()
  grown.set(key, out)
  return out
}
/** Some go to bed early and some late, and they get up the same way. In golden times more stay out. */
export const abed = (v: Valley, id: number, dark: number) => dark > 0.3 + noise('bed', id) * 0.55 && noise('owl', id) > (v.phase === 'gold' ? 0.4 : 0.1)
