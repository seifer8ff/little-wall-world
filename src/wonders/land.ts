import { noise } from '../core/rng'

/** Lays out an age: where the wonder goes, then a city around it, fields around that, and quarries at the end of the roads. */
export const W = 35
export const H = 22
/** The mountains fill everything above this row. */
export const TOP = 4
export type Cell = [number, number]

export type WonderKind = 'pyramid' | 'ring' | 'spires' | 'angel' | 'tree'
/** Size on the map, in tiles. */
export const SIZE: Record<WonderKind, [number, number]> = { pyramid: [8, 8], ring: [9, 6], spires: [9, 6], angel: [6, 6], tree: [9, 6] }
export interface Wonder { kind: WonderKind; x: number; y: number }
/** One people's quarter of the city. Its road runs from the quarry to the wonder. */
export interface Quarter { road: Cell[]; slots: Cell[]; fields: Cell[] }
export interface City { quarters: Quarter[]; streets: Cell[] }

export const at = (x: number, y: number) => y * W + x
export const inLake = (x: number, y: number) => (x - 3) ** 2 / 9 + (y - 12) ** 2 / 3 < 1.1
const inside = (x: number, y: number) => x >= 0 && y >= TOP && x < W && y < H
const covers = (w: Wonder, x: number, y: number, edge = 0) => {
  const [a, b] = SIZE[w.kind]
  return x >= w.x - edge && x < w.x + a + edge && y >= w.y - edge && y < w.y + b + edge
}
const middle = (w: Wonder): Cell => [w.x + SIZE[w.kind][0] / 2 - 0.5, w.y + SIZE[w.kind][1] / 2 - 0.5]
/** Tiles from a wonder's walls: 1 is the yard right beside it. */
export function ring(o: Wonder, x: number, y: number): number {
  const [w, h] = SIZE[o.kind]
  return Math.max(o.x - x, x - (o.x + w - 1), o.y - y, y - (o.y + h - 1), 0)
}
const between = (a: Cell, b: Cell) => Math.hypot(a[0] - b[0], a[1] - b[1])

const clearFor = (x: number, y: number, w: number, h: number, standing: Wonder[]) => {
  if (x < 1 || y < TOP || x + w > W - 1 || y + h > H - 1) return false
  for (let b = y; b <= y + h; b++) for (let a = x; a < x + w; a++) if (inLake(a, b) || standing.some((o) => covers(o, a, b, 1))) return false
  return true
}
/** Is there still a gap big enough for the biggest wonder? */
function roomLeft(standing: Wonder[]) {
  for (let y = TOP; y < H - 8; y++) for (let x = 1; x < W - 9; x++) if (clearFor(x, y, 9, 8, standing)) return true
  return false
}

/**
 * Finds ground for a wonder: anywhere free, but it likes room for a city
 * around it. `staying` are those that will still stand in the next age, which
 * must find a gap of its own.
 */
export function findSite(seed: number, kind: WonderKind, standing: Wonder[], staying: Wonder[]): Wonder {
  const [w, h] = SIZE[kind]
  const sites: { site: Wonder; score: number }[] = []
  for (let y = TOP; y < H - h; y++) for (let x = 1; x < W - w; x++) {
    if (!clearFor(x, y, w, h, standing)) continue
    let room = 0
    let near = 0
    for (let b = y - 5; b < y + h + 5; b++) for (let a = x - 5; a < x + w + 5; a++) {
      near++
      if (inside(a, b) && !inLake(a, b) && !standing.some((o) => covers(o, a, b))) room++
    }
    const site: Wonder = { kind, x, y }
    sites.push({ site, score: noise(seed, 'site', kind, x, y) + (room / near) * 5 })
  }
  sites.sort((a, b) => b.score - a.score)
  const best = sites.find((s) => roomLeft([...staying, s.site])) ?? sites[0]
  if (!best) throw new Error(`No room for the ${kind}`)
  return best.site
}

/** Shortest way between two tiles, walking on roads where it can. */
function route(from: Cell, to: Cell, blocked: (x: number, y: number) => boolean, roads: Set<number>): Cell[] | null {
  const cost = new Map([[at(...from), 0]])
  const back = new Map<number, number>()
  const open: Cell[] = [from]
  while (open.length) {
    open.sort((a, b) => cost.get(at(...b))! - cost.get(at(...a))!)
    const [x, y] = open.pop()!
    if (x === to[0] && y === to[1]) {
      const out: Cell[] = []
      for (let i: number | undefined = at(x, y); i !== undefined; i = back.get(i)) out.push([i % W, Math.floor(i / W)])
      return out.reverse()
    }
    const last = back.get(at(x, y))
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [a, b] = [x + dx, y + dy]
      if (!inside(a, b) || blocked(a, b)) continue
      const turns = last !== undefined && at(x, y) - last !== at(a, b) - at(x, y)
      const c = cost.get(at(x, y))! + (roads.has(at(a, b)) ? 0.4 : 1) + (turns ? 0.6 : 0)
      if (c < (cost.get(at(a, b)) ?? Infinity)) { cost.set(at(a, b), c); back.set(at(a, b), at(x, y)); open.push([a, b]) }
    }
  }
  return null
}

const YARD = 1
/** A street runs all the way round, between the inner houses and the outer ones. */
const STREET = 4
const EDGE = 6

export function settle(seed: number, standing: Wonder[], site: Wonder, count: number): City {
  const wall = (x: number, y: number) => inLake(x, y) || [...standing, site].some((o) => covers(o, x, y))
  const free = (x: number, y: number) => inside(x, y) && !wall(x, y)
  const tiles = Array.from({ length: W * (H - TOP) }, (_, i): Cell => [i % W, TOP + Math.floor(i / W)]).filter(([x, y]) => free(x, y))
  const yard = tiles.filter(([x, y]) => ring(site, x, y) === YARD)
  // Everywhere that can be walked to from the yard.
  const reach = new Set(yard.map((c) => at(...c)))
  for (const open = [...yard]; open.length;) {
    const [x, y] = open.pop()!
    for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as Cell[]) if (free(a, b) && !reach.has(at(a, b))) { reach.add(at(a, b)); open.push([a, b]) }
  }
  const quarries: Cell[] = []
  while (quarries.length < count) {
    let best: Cell | null = null
    let top = -Infinity
    for (const [x, y] of tiles) {
      if (!reach.has(at(x, y)) || (y !== TOP && y !== H - 1 && x !== 0 && x !== W - 1)) continue
      const near = Math.min(...quarries.map((c) => between(c, [x, y])), 22)
      const score = near * 0.12 + Math.min(ring(site, x, y), 9) * 0.1 + (y === TOP ? 0.5 : 0) + noise(seed, 'quarry', quarries.length, x, y) * 0.9
      if (score > top) { top = score; best = [x, y] }
    }
    quarries.push(best!)
  }
  const roads = new Set<number>()
  const paths = quarries.map((from) => {
    const gate = yard.filter((c) => reach.has(at(...c))).reduce((a, b) => (between(b, from) < between(a, from) ? b : a))
    const r = route(from, gate, wall, roads) ?? [from]
    for (const t of r) roads.add(at(...t))
    return r
  })
  const owner = (x: number, y: number) => {
    let best = 0
    let near = Infinity
    paths.forEach((r, n) => r.forEach((t) => { const d = between(t, [x, y]); if (d < near) { near = d; best = n } }))
    return best
  }
  const streets = tiles.filter(([x, y]) => ring(site, x, y) === STREET && reach.has(at(x, y)) && !roads.has(at(x, y)))
  const used = new Set([...roads, ...streets.map((c) => at(...c))])
  const slots: Cell[][] = paths.map(() => [])
  for (const [x, y] of tiles) {
    const r = ring(site, x, y)
    if (r > YARD && r < EDGE && !used.has(at(x, y)) && noise(seed, 'gap', x, y) < 0.94) slots[owner(x, y)].push([x, y])
  }
  const far = (c: Cell) => ring(site, ...c) + noise(seed, 'slot', ...c) * 1.7
  // Fields lie outside the houses, in blocks with a path between them.
  const shapes: Cell[] = [[5, 2], [3, 3], [4, 2], [2, 4], [4, 3], [3, 2], [2, 3], [2, 2]]
  const fields: Cell[][] = paths.map(() => [])
  for (let tries = 0; tries < 24; tries++) {
    let best: Cell[] | null = null
    let top = -Infinity
    for (const [w, h] of shapes) for (let y = TOP; y <= H - h; y++) for (let x = 0; x <= W - w; x++) {
      const away = ring(site, x + (w >> 1), y + (h >> 1))
      if (away < EDGE || away > 14) continue
      let clear = true
      for (let b = y; b < y + h && clear; b++) for (let a = x; a < x + w; a++) if (!free(a, b) || used.has(at(a, b)) || ring(site, a, b) < EDGE) { clear = false; break }
      if (!clear) continue
      const score = w * h * 0.35 - away * 0.35 + noise(seed, 'field', tries, x, y, w) * 1.5
      if (score > top) { top = score; best = Array.from({ length: w * h }, (_, i): Cell => [x + (i % w), y + Math.floor(i / w)]) }
    }
    if (!best) break
    // Shared out evenly, so nobody goes without.
    const least = fields.reduce((a, f, n) => (f.length < fields[a].length ? n : a), 0)
    fields[least].push(...best)
    for (const [a, b] of best) for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if (u === 0 || v === 0) used.add(at(a + u, b + v))
  }
  return { streets, quarters: paths.map((road, n) => ({ road, slots: slots[n].sort((a, b) => far(a) - far(b)), fields: fields[n] })) }
}

/** How high each tile stands, from 0 in the lake to 1 beside the new wonder. The mountains never flood. */
export function heights(site: Wonder): number[] {
  const [cx, cy] = middle(site)
  return Array.from({ length: W * H }, (_, i) => {
    const x = i % W
    const y = Math.floor(i / W)
    if (y < TOP) return 9
    if (inLake(x, y)) return 0
    const near = Math.max(0, 1 - Math.hypot(x - cx, (y - cy) * 1.2) / 16)
    const lake = Math.min(1, Math.hypot(x - 3, y - 12) / 28)
    return Math.min(0.97, 0.06 + 0.5 * near + 0.33 * lake + 0.1 * noise('height', x, y))
  })
}
