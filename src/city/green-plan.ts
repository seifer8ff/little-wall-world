import { noise, span } from '../core/rng'
import { H, SIZE, TOP, W, at, inLake, ring, route, type Cell, type Field, type Plot, type Wonder } from '../wonders/land'
import { rim } from './bubble'
import { layPolluted, swell, type Growth, type PollutedPlan } from './polluted-plan'
import type { Ground } from './layout'

/** What was in this valley before: which one it was, the furnace in it, and how far its lake had gone down. */
export interface Before { seed: number; old: Wonder; sunk: number }
/**
 * What goes on one tile of the great garden. s: stone path, w: channel, O: pool,
 * B: bridge, f: fence, b: berry bush, u: shrub. Trees: T round, P pine, p pink,
 * W white, V lilac, Y gold, R red, A fruit. Flowers: r red, y yellow, l lilac, i white, o orange.
 */
export type Sort = 's' | 'w' | 'O' | 'B' | 'f' | 'b' | 'u' | 'T' | 'P' | 'p' | 'W' | 'V' | 'Y' | 'R' | 'A' | 'r' | 'y' | 'l' | 'i' | 'o'
export const TREES = 'TPpWVYRA'
export const FLOWERS = 'rylio'
/** A piece of the garden one person can see to: a few tiles of the same kind, and its turn, from 0 to 1. */
export interface Patch { sort: Sort; cells: Cell[]; turn: number }

/** Where everything goes in the green age. */
export interface GreenPlan extends Ground {
  /** The tile in the middle of the garden, where the tree will come up. */
  heart: Cell
  garden: (Sort | null)[]
  patches: Patch[]
  /** The corner of the leafy pavilion, three tiles by two, if there's room for one. */
  pavilion: Cell | null
  /** Where lanterns and statues stand. */
  lanterns: Cell[]
  statues: Cell[]
  pot: Cell
  store: { x: number; y: number; w: number; h: number }
  /** Where stone is cut, and where it's piled up beside the garden. */
  quarry: Cell
  heap: Cell
  /** The fence around the graves. */
  rail: Cell[]
  /** Trees and bushes that were here before anyone. */
  growth: Growth[]
  /** Where thorns come up when the ground is lost. */
  thorns: Growth[]
  /** The deepest root, from the tree to the mountain that burns. */
  root: Cell[]
  /** What's left from before, and how far a point is from the lake's shore. Under 0 is water. */
  was: PollutedPlan
  lake: (x: number, y: number) => number
  /** How far the tree has to reach to get to a point, in tiles, more or less. */
  reach: (x: number, y: number) => number
  /** The most it can take, so that there's always somewhere left to live. */
  most: number
}
const HOUSE: Cell[] = [[0, 0], [1, 0], [0, 1], [1, 1]]
const SIDES: Cell[] = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const MOUTH: Cell = [27, TOP]
const inside = (x: number, y: number) => x >= 0 && y >= TOP && x < W && y < H

/** Ground for the great tree. What comes after it, a furnace or a pyramid, needs room beside it too. */
function siteFor(seed: number, was: PollutedPlan, sunk: number): Wonder | null {
  const [w, h] = SIZE.tree
  let best: { site: Wonder; score: number } | null = null
  for (const x of [7, 8, 9, 14, 15, 16, 17]) for (let y = TOP + 2; y <= H - h - 3; y++) {
    let ok = true
    for (let b = y; b <= y + h && ok; b++) for (let a = x - 1; a <= x + w && ok; a++) if (was.lake(a + 0.5, b + 0.5) + sunk < 0.2 || (a >= x && a < x + w && inLake(a, b))) ok = false
    if (!ok) continue
    let dry = 0
    for (let b = y - 3; b < y + 14; b++) for (let a = x - 4; a < x + 13; a++) if (inside(a, b) && was.lake(a + 0.5, b + 0.5) + sunk > 0) dry++
    const score = dry * 0.05 + noise(seed, 'heart', x, y) * 4
    if (!best || score > best.score) best = { site: { kind: 'tree', x, y }, score }
  }
  return best?.site ?? null
}
/** How far a lake has to go down before there's room for a garden. */
export function drainFor(seed: number, was: PollutedPlan, sunk: number): number {
  let q = sunk
  while (q < 6 && !siteFor(seed, was, q)) q += 0.25
  return q
}

const plans = new Map<string, GreenPlan>()
export function layGreen(seed: number, before: Before): GreenPlan {
  const key = `${seed}:${before.seed}:${before.old.x},${before.old.y}:${before.sunk}`
  let plan = plans.get(key)
  if (!plan) {
    const roomy = (p: GreenPlan) => Math.min(14, p.plots.length) + Math.min(6, p.fields.length) * 1.5
    plan = planGreen(seed, before)
    for (let n = 1; n < 8 && roomy(plan) < 18; n++) { const other = planGreen(seed + n * 7919, before); if (roomy(other) > roomy(plan)) plan = other }
    if (plans.size >= 40) plans.delete(plans.keys().next().value!)
    plans.set(key, plan)
  }
  return plan
}

// ---- The garden ------------------------------------------------------------------
/** What fills one part of the garden, from -1 to 1 across and down, the same on both sides of its middle. */
type Theme = (u: number, v: number, x: number, y: number) => Sort | null
const beds = (outer: Sort, inner: Sort, tree: Sort): Theme => (u, v, x, y) => (Math.abs(v) < 0.4 && Math.abs(u) > 0.2 && Math.abs(u) < 0.65 && y % 2 === 0) || (v < -0.4 && Math.abs(u) < 0.2) ? tree : Math.max(Math.abs(u), Math.abs(v)) > 0.62 ? outer : (x + y) % 7 === 0 ? 'u' : inner
const THEMES: Theme[] = [
  beds('r', 'y', 'W'),
  beds('l', 'i', 'V'),
  beds('o', 'y', 'R'),
  beds('i', 'r', 'p'),
  // An orchard, a row and then half a step over.
  (_u, _v, x, y) => ((x + (y % 2)) % 2 === 0 ? 'A' : (x + y * 3) % 5 === 0 ? 'y' : null),
  // Berries in rows, with flowers between them.
  (u, _v, x, y) => (y % 2 === 0 ? 'b' : Math.abs(u) < 0.2 ? 'Y' : x % 2 ? 'i' : 'l'),
  // A pine wood with lilac under it.
  (u, v, x, y) => ((x + y) % 2 === 0 && Math.abs(u) + Math.abs(v) > 0.5 ? 'P' : 'l'),
  // Blossom of every kind around a round bed.
  (u, v, x, y) => { const q = Math.abs(u) + Math.abs(v); return q < 0.55 ? 'r' : q < 0.95 ? 'o' : (['p', 'W', 'V'] as const)[(x + y) % 3] },
]

/** Lays the garden out: water and paths first, then the four parts between them, each with a look of its own, and trees all around. */
function layGarden(seed: number, heart: Cell, dry: (x: number, y: number) => boolean) {
  const garden: (Sort | null)[] = Array(W * H).fill(null)
  const [cx, cy] = heart
  const half: Cell = [7 + Math.floor(noise(seed, 'wide') * 2), 6 + Math.floor(noise(seed, 'deep') * 3)]
  const style = Math.floor(noise(seed, 'style') * 3)
  // A pool wider than it's deep, or as deep as it's wide.
  const pool: Cell = noise(seed, 'pool') < 0.6 ? [2, 1] : [2, 2]
  const free = (x: number, y: number) => inside(x, y) && dry(x, y)
  const set = (x: number, y: number, s: Sort) => { if (free(x, y)) garden[at(x, y)] = s }
  const here = (x: number, y: number) => garden[at(x, y)]
  const [hw, hh] = half
  // How far out the paths across the garden run, just past the pool.
  const [px, py] = [pool[0] + 1, pool[1] + 1]
  const lanes = { up: style !== 1, across: style !== 2 }
  for (let y = cy - hh; y <= cy + hh; y++) for (let x = cx - hw; x <= cx + hw; x++) {
    const [a, b] = [Math.abs(x - cx), Math.abs(y - cy)]
    if (a <= pool[0] && b <= pool[1]) { set(x, y, 'O'); continue }
    const [side, over] = [lanes.up ? a === 1 : a <= 1, lanes.across ? b === py : b <= 0]
    if (b > pool[1] && a === 0 && lanes.up) set(x, y, b === py ? 'B' : 'w')
    else if (a > pool[0] && b === 0 && lanes.across) set(x, y, a === px ? 'B' : 'w')
    else if (a <= px && b <= py) set(x, y, 's')
    else if (side || over) set(x, y, 's')
  }
  // The four parts, or what's left of them beside the lake.
  const order = THEMES.map((_, k) => k).sort((a, b) => noise(seed, 'theme', a) - noise(seed, 'theme', b))
  const top = (lanes.across ? py : 0) + 1
  let part = 0
  for (const sy of [-1, 1]) for (const sx of [-1, 1]) {
    const [x0, x1] = [2, hw - 1]
    const [y0, y1] = [top, hh]
    const theme = THEMES[order[part++]]
    for (let b = y0; b <= y1; b++) for (let a = x0; a <= x1; a++) {
      const [x, y] = [cx + sx * a, cy + sy * b]
      if (!free(x, y) || here(x, y)) continue
      const edge = b === y0 || b === y1
      const post = a === x0 || a === x1
      if (post) set(x, y, (a + b) % 3 === 0 ? 'u' : 'b')
      else if (edge) { if (Math.abs(a - Math.round((x0 + x1) / 2)) > 0) set(x, y, 'f') }
      else { const s = theme((a - (x0 + x1) / 2) / Math.max(1, (x1 - x0) / 2 - 0.5), ((b - (y0 + y1) / 2) / Math.max(1, (y1 - y0) / 2 - 0.5)) * sy, a, b); if (s) set(x, y, s) }
    }
  }
  // Low planting beside the channel across, where there's a gap.
  for (let a = px + 1; a <= hw; a++) for (const s of [-1, 1]) for (const b of [-1, 1]) { const [x, y] = [cx + s * a, cy + b]; if (free(x, y) && !here(x, y)) set(x, y, (['l', 'u', 'P', 'u'] as const)[(a - px - 1) % 4]) }
  // Two rows of trees around the outside, thick toward the mountains, and paths left open.
  const ways = (x: number, y: number) => (Math.abs(x - cx) <= 1 && !lanes.up) || (Math.abs(x - cx) === 1 && lanes.up) || (lanes.across ? Math.abs(y - cy) === py : Math.abs(y - cy) <= 0)
  for (let y = cy - hh - 2; y <= cy + hh + 1; y++) for (let x = cx - hw - 2; x <= cx + hw + 1; x++) {
    if (!free(x, y) || here(x, y)) continue
    const far = Math.max(Math.abs(x - cx) - hw + 1, Math.abs(y - cy) - hh)
    if (far < 1 || far > 2) continue
    if (ways(x, y) && far < 2) { set(x, y, 's'); continue }
    if (ways(x, y)) continue
    const luck = noise(seed, 'belt', x, y)
    if (far === 1) set(x, y, (x + y) % 2 === 0 ? 'T' : luck < 0.45 ? 'p' : luck < 0.8 ? 'b' : 'u')
    else if (luck < 0.72) set(x, y, luck < 0.36 ? 'T' : luck < 0.58 ? 'P' : 'u')
  }
  return { garden, half, pool, lanes, px, py }
}

/** Cuts the garden into pieces of work, from the middle outward: water and paths before anything is planted beside them. */
function piecesOf(garden: (Sort | null)[], [cx, cy]: Cell, half: Cell): Patch[] {
  const out: Patch[] = []
  const done = new Set<number>()
  for (let y = TOP; y < H; y++) for (let x = 0; x < W; x++) {
    const sort = garden[at(x, y)]
    if (!sort || done.has(at(x, y))) continue
    const cells: Cell[] = [[x, y]]
    const most = FLOWERS.includes(sort) ? 4 : /[swOf]/.test(sort) ? 3 : 1
    for (let a = x + 1; cells.length < most && a < W && garden[at(a, y)] === sort && !done.has(at(a, y)); a++) cells.push([a, y])
    for (const c of cells) done.add(at(...c))
    const far = Math.max(Math.abs(x - cx) / half[0], Math.abs(y - cy) / half[1])
    const first = /[O]/.test(sort) ? 0 : /[wsB]/.test(sort) ? 0.08 : sort === 'f' ? 0.3 : TREES.includes(sort) ? 0.34 : 0.42
    out.push({ sort, cells, turn: Math.min(0.999, first + Math.min(1.4, far) * 0.36 + noise('turn', x, y) * 0.05) })
  }
  return out.sort((a, b) => a.turn - b.turn)
}

// ---- The ground --------------------------------------------------------------------
function planGreen(seed: number, before: Before): GreenPlan {
  const was = layPolluted(before.seed, before.old)
  const sunk = before.sunk
  const lake = (x: number, y: number) => was.lake(x, y) + sunk
  const site = siteFor(seed, was, sunk) ?? siteFor(seed, was, 6) ?? { kind: 'tree', x: 7, y: 7 }
  const heart: Cell = [site.x + 4, site.y + 5]
  const wet = (x: number, y: number) => inside(x, y) && lake(x + 0.5, y + 0.5) < 0
  const { garden, half } = layGarden(seed, heart, (x, y) => !wet(x, y))
  const used = new Uint8Array(W * H)
  const free = (x: number, y: number) => inside(x, y) && !used[at(x, y)] && !wet(x, y)
  const take = (x: number, y: number) => { if (inside(x, y)) used[at(x, y)] = 1 }
  garden.forEach((s, i) => { if (s) used[i] = 1 })
  // Nothing else is put inside the garden, even where it has a gap.
  for (let y = heart[1] - half[1]; y <= heart[1] + half[1]; y++) for (let x = heart[0] - half[0]; x <= heart[0] + half[0]; x++) take(x, y)

  // ---- Channels run on to the lake, if it's near enough, so the garden is watered from it.
  const channels = garden.flatMap((s, i): Cell[] => (s === 'w' || s === 'O' ? [[i % W, Math.floor(i / W)]] : []))
  let mouth: Cell | null = null
  for (let far = 0; far < 14 && !mouth; far++) for (const s of [-1, 1]) for (const c of [[heart[0] + s * (half[0] + far), heart[1]], [heart[0], heart[1] + s * (half[1] + far)]] as Cell[]) if (!mouth && channels.length && wet(...c)) mouth = c
  if (mouth) {
    const [dx, dy] = [Math.sign(mouth[0] - heart[0]), Math.sign(mouth[1] - heart[1])]
    for (let [x, y] = heart; !(x === mouth[0] && y === mouth[1]); x += dx, y += dy) if (inside(x, y) && !wet(x, y)) { const s = garden[at(x, y)]; if (s === 's') garden[at(x, y)] = 'B'; else if (s !== 'O' && s !== 'B') garden[at(x, y)] = 'w'; take(x, y) }
  }

  // ---- Fields: against the lake, or a channel.
  const watery = (x: number, y: number) => wet(x, y) || (inside(x, y) && (garden[at(x, y)] === 'w' || garden[at(x, y)] === 'O'))
  const fields: Field[] = []
  const could: { x: number; y: number; w: number; h: number; good: number }[] = []
  for (const [w, h] of [[3, 2], [2, 2], [4, 1], [3, 1], [2, 3]]) for (let y = TOP + 1; y <= H - h - 1; y++) for (let x = 0; x <= W - w; x++) {
    const cells = Array.from({ length: w * h }, (_, k): Cell => [x + (k % w), y + Math.floor(k / w)])
    if (!cells.every((c) => free(...c))) continue
    const banks = cells.filter(([a, b]) => SIDES.some(([dx, dy]) => watery(a + dx, b + dy))).length
    if (banks) could.push({ x, y, w, h, good: w * h * 0.35 + banks * 0.3 + noise(seed, 'field', x, y, w) * 1.6 })
  }
  for (const f of could.sort((a, b) => b.good - a.good)) {
    if (fields.length >= 7) break
    const cells = Array.from({ length: f.w * f.h }, (_, k): Cell => [f.x + (k % f.w), f.y + Math.floor(k / f.w)])
    if (!cells.every((c) => free(...c)) || fields.some((o) => o.cells.some(([a, b]) => cells.some(([p, q]) => Math.abs(a - p) + Math.abs(b - q) <= 1)))) continue
    for (const c of cells) take(...c)
    fields.push({ cells, canal: -1, reach: 0 })
  }

  // ---- Stone comes from the foot of the mountains.
  const [hx, hy] = heart
  const walls = new Set<number>()
  const blocked = (x: number, y: number) => !inside(x, y) || walls.has(at(x, y)) || wet(x, y) || fields.some((f) => f.cells.some((c) => c[0] === x && c[1] === y)) || (garden[at(x, y)] !== null && garden[at(x, y)] !== 's' && garden[at(x, y)] !== 'B' && ring(site, x, y) === 0)
  // The pavilion looks down the garden from its far end.
  const roof: Cell = [hx - 1, Math.max(TOP, hy - half[1] - 2)]
  const under = [0, 1, 2, 3, 4, 5].map((k): Cell => [roof[0] + (k % 3), roof[1] + Math.floor(k / 3)])
  const clear = under.every((c) => inside(...c) && !wet(...c)) && roof[1] < hy - half[1]
  if (clear) for (const c of under) { garden[at(...c)] = null; take(...c); walls.add(at(...c)) }
  const doors = garden.flatMap((s, i): Cell[] => { const [x, y] = [i % W, Math.floor(i / W)]; return s === 's' && SIDES.some(([a, b]) => free(x + a, y + b)) ? [[x, y]] : [] })
  const gate = doors.length ? doors.reduce((a, b) => (b[1] * 0.6 - Math.abs(b[0] - W / 2) * 0.1 + noise(seed, 'gate', ...b) * 3 > a[1] * 0.6 - Math.abs(a[0] - W / 2) * 0.1 + noise(seed, 'gate', ...a) * 3 ? b : a)) : ([hx, Math.min(H - 1, hy + half[1])] as Cell)
  const paths: Cell[][] = []
  const trodden = new Set<number>()
  let road: Cell[] = [gate]
  const cuts = Array.from({ length: W - 2 }, (_, k): Cell => [k + 1, TOP]).filter((c) => !wet(...c)).sort((a, b) => Math.abs(a[0] - gate[0]) * 0.3 + noise(seed, 'cut', a[0]) * 5 + (used[at(...a)] ? 5 : 0) - Math.abs(b[0] - gate[0]) * 0.3 - noise(seed, 'cut', b[0]) * 5 - (used[at(...b)] ? 5 : 0))
  for (const c of cuts) { const r = route(seed, c, gate, (x, y) => blocked(x, y) || (garden[at(x, y)] !== null && garden[at(x, y)] !== 's' && garden[at(x, y)] !== 'B' && y > TOP), new Set()); if (r) { road = r; break } }
  for (const c of road) { take(...c); trodden.add(at(...c)); const s = garden[at(...c)]; if (s && s !== 's' && s !== 'B') garden[at(...c)] = 's' }

  // ---- Houses, with room around them for a yard full of green.
  const plots: Plot[] = []
  /** Where the old bubble's wall is. Nobody builds into that. */
  const walled = (x: number, y: number) => Math.abs(rim(was.bubble, x + 0.5, y + 0.5) - 1) < 0.13
  const settle = ([x, y]: Cell) => {
    const from: Cell = [x, y + 2]
    const own = new Set(HOUSE.map(([a, b]) => at(x + a, y + b)))
    const ends = plots.length ? plots.map((p): Cell => [p.x, p.y + 2]) : [gate]
    const near = [...ends, gate].reduce((a, b) => (span(b[0] - from[0], b[1] - from[1]) < span(a[0] - from[0], a[1] - from[1]) ? b : a))
    const way = route(seed, from, near, (a, b) => blocked(a, b) || own.has(at(a, b)) || (garden[at(a, b)] !== null && garden[at(a, b)] !== 's' && garden[at(a, b)] !== 'B'), trodden)
    if (!way || way.length > 26) return false
    plots.push({ x, y, yard: [] })
    paths.push(way)
    for (const [a, b] of HOUSE) { walls.add(at(x + a, y + b)); take(x + a, y + b) }
    for (const c of way) { trodden.add(at(...c)); take(...c) }
    return true
  }
  const places = (gap: number) => {
    const out: Cell[] = []
    for (let y = TOP + 1; y < H - 2; y++) for (let x = 0; x < W - 1; x++) {
      if (!HOUSE.every(([a, b]) => free(x + a, y + b) && !walled(x + a, y + b)) || blocked(x, y + 2) || walls.has(at(x + 1, y + 2)) || (used[at(x, y + 2)] && !trodden.has(at(x, y + 2)))) continue
      if (plots.every((p) => Math.abs(p.x - x) > gap || Math.abs(p.y - y) > gap)) out.push([x, y])
    }
    return out
  }
  // The town keeps together, where there's most room beside the garden, so that one wall can go around it.
  let town: Cell = gate
  let room = -1
  for (let y = TOP + 4; y < H - 4; y++) for (let x = 3; x < W - 3; x++) {
    let n = noise(seed, 'town', x, y) * 6
    for (let b = y - 7; b <= y + 7; b++) for (let a = x - 5; a <= x + 5; a++) if (free(a, b)) n++
    if (n > room) { room = n; town = [x, y] }
  }
  const luck = (x: number, y: number) => noise(seed, 'next', x, y, plots.length) * 3.2
  for (const gap of [3, 2]) while (plots.length < 15) {
    const home = plots[0]
    // Not in line with the others, if there's a choice.
    const cost = ([x, y]: Cell) => (home ? Math.min(...plots.map((o) => span(o.x - x, o.y - y))) * 0.6 + (plots.some((o) => o.y === y || o.x === x) ? 1.4 : 0) : 0) + span(x - town[0], (y - town[1]) * 0.6) * 0.8 - Math.min(9, span(x - hx, y - hy)) * 0.2 + luck(x, y)
    if (!places(gap).map((c): [Cell, number] => [c, cost(c)]).sort((a, b) => a[1] - b[1]).slice(0, 30).some(([c]) => settle(c))) break
  }

  // ---- The fire and the store, by the first house.
  const home: Cell = plots.length ? [plots[0].x, plots[0].y + 2] : gate
  const all = Array.from({ length: W * H }, (_, i): Cell => [i % W, Math.floor(i / W)])
  const spare = (c: Cell) => free(...c) && c[1] < H - 1
  const near = (list: Cell[], to: Cell) => list.reduce((a, b) => (span(b[0] - to[0], b[1] - to[1]) < span(a[0] - to[0], a[1] - to[1]) ? b : a))
  const yards = all.filter(([x, y]) => y < H - 2 && HOUSE.every(([a, b]) => free(x + a, y + b)) && !blocked(x, y + 2))
  const corner = yards.length ? near(yards, [home[0] + 2, home[1]]) : home
  const store = { x: corner[0], y: corner[1], w: 2, h: 2 }
  for (const [a, b] of HOUSE) { take(store.x + a, store.y + b); walls.add(at(store.x + a, store.y + b)) }
  const open = all.filter(spare)
  const pot = open.length ? near(open, [home[0] + 1, home[1] + 1]) : home
  take(...pot)
  const piles = all.filter((c) => spare(c) && span(c[0] - gate[0], c[1] - gate[1]) < 6)
  const heap = piles.length ? near(piles, gate) : gate
  take(...heap)

  const reach = (x: number, y: number) => span(x - hx - 0.5, (y - hy - 0.2) * 1.2) * (0.86 + swell('grasp', x, y, 5) * 0.28) + (swell(`claw${seed}`, x, y, 2.6) - 0.5) * 4.4

  // ---- Graves together, a good way from the garden, with a fence around them.
  const lawn = all.filter(spare)
  const thick = (c: Cell) => lawn.reduce((n, o) => n + (span(o[0] - c[0], o[1] - c[1]) < 2.4 ? 1 : 0), 0)
  const yard = lawn.length ? lawn.map((c): [Cell, number] => [c, thick(c) * 0.9 + Math.min(16, span(c[0] - hx, c[1] - hy)) * 0.5]).reduce((a, b) => (b[1] > a[1] ? b : a))[0] : gate
  const graves = [...lawn].sort((a, b) => span(a[0] - yard[0], a[1] - yard[1]) - span(b[0] - yard[0], b[1] - yard[1])).slice(0, 16)
  for (const c of graves) take(...c)
  const dead = new Set(graves.map((c) => at(...c)))
  const rail = all.filter((c) => spare(c) && [-1, 0, 1].some((a) => [-1, 0, 1].some((b) => inside(c[0] + a, c[1] + b) && dead.has(at(c[0] + a, c[1] + b)))))
  // One gap, on the side nearest the houses.
  if (rail.length > 3) rail.splice(rail.indexOf(near(rail, home)), 1)

  // ---- What stands around the pool.
  const bare = (c: Cell) => garden[at(...c)] === 's' && inside(...c)
  const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]] as Cell[]
  const [qx, qy] = [Math.max(...garden.map((s, i) => (s === 'O' ? (i % W) - hx : 0))) + 1, Math.max(...garden.map((s, i) => (s === 'O' ? Math.floor(i / W) - hy : 0))) + 1]
  const lanterns = corners.map(([a, b]): Cell => [hx + a * (qx + 0), hy + b * qy]).filter(bare)
  const statues = corners.slice(0, 2).map(([a, b]): Cell => [hx + a * (qx + 1), hy + b * (qy + 0)]).filter((c) => bare(c) && !lanterns.some((o) => o[0] === c[0] && o[1] === c[1]))

  // ---- Yards: whatever is free beside each house, most of it green.
  const GREEN = ['T1,18', 'T4,21', 'T1,18', 'A0,1', 'T7,5', '=seedling', 'T4,28', 'T8,28', 'T4,20']
  for (const p of plots) for (let b = -1; b <= 2; b++) for (let a = -1; a <= 2; a++) {
    const [x, y] = [p.x + a, p.y + b]
    if (!free(x, y) || (b === 2 && a === 0) || noise(seed, 'thing', x, y) > 0.5) continue
    take(x, y)
    p.yard.push({ x, y, what: GREEN[Math.floor(noise(seed, 'good', x, y) * GREEN.length)] })
  }

  // ---- Not too much of a wood to begin with, and berries here and there.
  const growth: Growth[] = []
  const thorns: Growth[] = []
  for (let y = TOP; y < H; y++) for (let x = 0; x < W; x++) {
    if (wet(x, y)) continue
    const [px, py] = [x + 0.3 + noise(seed, 'px', x, y) * 0.4, y + 0.8 + noise(seed, 'py', x, y) * 0.2]
    const look = Math.floor(noise(seed, 'look', x, y) * 4)
    const big = noise(seed, 'big', x, y)
    const apart = (list: Growth[], d: number) => !list.some((t) => span(t.x - px, (t.y - py) * 1.4) < d)
    if (!trodden.has(at(x, y)) && !walls.has(at(x, y)) && apart(growth, 1.5) && noise(seed, 'tree', x, y) < (swell(`wood${seed}`, x, y, 3.4) > 0.62 ? 0.36 : 0.08)) growth.push({ x: px, y: py, size: 20 + Math.floor(big * 4) * 2, look, bush: noise(seed, 'bush', x, y) < 0.46 })
    if (ring(site, x, y) > 0 && apart(thorns, 1.7) && noise(seed, 'thorn', x, y) < 0.42) thorns.push({ x: px, y: py, size: 20 + Math.floor(big * 6) * 2, look, bush: false })
  }

  // On dry land and clear of the houses, if it can be: lava comes back down it in the end.
  const housed = (x: number, y: number) => walls.has(at(x, y)) || walls.has(at(x, Math.max(TOP, y - 1)))
  const deepest = (shut: (x: number, y: number) => boolean) => route(seed, [Math.min(W - 1, site.x + 7), site.y + 5], MOUTH, (x, y) => !inside(x, y) || shut(x, y), new Set())
  const root = deepest((x, y) => housed(x, y) || wet(x, y)) ?? deepest(housed) ?? deepest(() => false) ?? [heart, MOUTH]
  const far = plots.map((p) => reach(p.x + 1, p.y + 1)).sort((a, b) => b - a)
  return {
    site, standing: [], plots, paths, fields: plots.length ? fields.sort((a, b) => span(a.cells[0][0] - plots[0].x, a.cells[0][1] - plots[0].y) - span(b.cells[0][0] - plots[0].x, b.cells[0][1] - plots[0].y)) : fields, canals: [], roads: [road], lanes: [], graves, sphinx: null,
    heart, garden, patches: piecesOf(garden, heart, half), pavilion: clear ? roof : null, lanterns, statues, pot, store, quarry: road[0], heap, rail, growth, thorns, root, was, lake, reach,
    most: (far[Math.min(3, far.length - 1)] ?? 20) - 1.4,
  }
}
